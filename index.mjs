// AGH community plugin: portable bundle, preset and Hub API schemas.
//
// The upstream package publishes Zod schemas for portable manifests (a package
// declaring `dsh.bundle.patch`), profile manifests, Hub listing drafts, preset
// drafts and immutable release records. There is no server and no runtime side
// effect: it is a validation library. This conversion exposes that library as
// fourteen read-only AGH tools plus one skill, using a dependency-free
// re-implementation of the same schema vocabulary in `lib/validate.mjs`.
//
// Contract: every tool returns `{ content: [{ type: "text", text }] }`, and
// every failure returns readable field-level issues with `isError: true`
// instead of throwing.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseJsonText, validate } from './lib/validate.mjs'
import {
  SCHEMAS,
  hubListingSchema,
  hubProfileSchema,
  hubProfileVersionSchema,
  packageManifestSchema,
  pluginCapabilitiesSchema,
  pluginRecordSchema,
  pluginVersionSchema,
  profileCatalogItemSchema,
  profileDraftSchema,
  profileManifestSchema,
  profileSearchResponseSchema,
  publisherMetadataSchema,
  registrySearchResponseSchema,
  securityAssessmentSchema,
  sanitizePackageManifest,
} from './lib/schemas.mjs'

const Kind = Symbol.for('TypeBox.Kind')
const Optional = Symbol.for('TypeBox.Optional')
const here = path.dirname(fileURLToPath(import.meta.url))
const SKILL_NAME = 'hub-schema-alignment'

/** Local, offline validation: nothing is fetched, written or mutated. */
function readOnlyMeta() {
  return {
    isReadOnly: true,
    isDestructive: false,
    isConcurrencySafe: true,
    isOpenWorld: false,
  }
}

function str(description) {
  return { [Kind]: 'String', type: 'string', description }
}

function optStr(description) {
  return { [Kind]: 'String', [Optional]: 'Optional', type: 'string', description }
}

function optBool(description) {
  return { [Kind]: 'Boolean', [Optional]: 'Optional', type: 'boolean', description }
}

function params(properties, required = []) {
  return {
    [Kind]: 'Object',
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  }
}

function text(value) {
  return { content: [{ type: 'text', text: value }] }
}

function failure(value) {
  return { content: [{ type: 'text', text: value }], isError: true }
}

const PAYLOAD_NOTE =
  'Pass the payload as JSON text, for example {"name":"@scope/pkg","version":"1.2.3"}. ' +
  'Call schema_catalog to see every accepted field.'

function formatIssues(issues) {
  return issues.map((item, index) => `${index + 1}. ${item}`).join('\n')
}

/** Validate JSON text against one schema, returning a plain result object. */
function checkPayload(label, schemaName, schema, payloadText) {
  const parsed = parseJsonText(payloadText)
  if (!parsed.ok) {
    return { ok: false, text: `${label}: ${parsed.error}. ${PAYLOAD_NOTE}` }
  }
  const result = validate(schema, parsed.value)
  if (!result.ok) {
    return {
      ok: false,
      text:
        `${label}: ${result.issues.length} problem(s) found.\n${formatIssues(result.issues)}\n\n` +
        `The "${schemaName}" schema rejected this payload. Call schema_catalog with ` +
        `schema="${schemaName}" for the accepted fields and defaults.`,
    }
  }
  return { ok: true, value: result.value }
}

function validationTool({ name, description, schemaName, schema, label }) {
  return {
    name,
    description,
    parameters: params(
      {
        manifestJson: str(`Payload to validate as JSON text. ${PAYLOAD_NOTE}`),
      },
      ['manifestJson'],
    ),
    meta: readOnlyMeta(),
    async execute(args = {}) {
      try {
        const result = checkPayload(label, schemaName, schema, args.manifestJson)
        if (!result.ok) return failure(result.text)
        return text(
          `${label}: valid.\n\nNormalized payload (defaults applied):\n` +
            `${JSON.stringify(result.value, null, 2)}`,
        )
      } catch (err) {
        return failure(
          `${label}: the validator itself failed (${err && err.message ? err.message : String(err)}). ` +
            'This is a plugin defect rather than a payload defect; retry with the payload unchanged and report the input shape.',
        )
      }
    },
  }
}

function typeLabel(schema) {
  if (!schema) return 'any'
  if (schema.nullable) return `${typeLabel({ ...schema, nullable: false })} or null`
  switch (schema.kind) {
    case 'string': {
      const bits = ['string']
      if (schema.enum) bits.push(`one of ${schema.enum.join(' | ')}`)
      if (schema.const !== undefined) bits.push(`literal ${JSON.stringify(schema.const)}`)
      if (schema.format) bits.push(schema.format)
      if (schema.pattern) bits.push('pattern')
      if (schema.min !== undefined) bits.push(`min length ${schema.min}`)
      if (schema.max !== undefined) bits.push(`max length ${schema.max}`)
      return bits.join(', ')
    }
    case 'number': {
      const bits = [schema.int ? 'integer' : 'number']
      if (schema.const !== undefined) bits.push(`literal ${JSON.stringify(schema.const)}`)
      if (schema.positive) bits.push('positive')
      if (schema.nonnegative) bits.push('non-negative')
      return bits.join(', ')
    }
    case 'boolean':
      return schema.const === undefined ? 'boolean' : `boolean ${JSON.stringify(schema.const)}`
    case 'array': {
      const bounds = [
        schema.min !== undefined ? `min ${schema.min}` : null,
        schema.max !== undefined ? `max ${schema.max}` : null,
      ].filter(Boolean)
      return `array of ${typeLabel(schema.items)}${bounds.length > 0 ? ` (${bounds.join(', ')})` : ''}`
    }
    case 'record':
      return `object keyed by ${typeLabel(schema.keys)} with ${typeLabel(schema.values)} values`
    case 'object':
      if (schema.label) {
        return `${schema.label}${schema.unknown === 'strict' ? ' (no unknown fields)' : ''}`
      }
      return schema.unknown === 'strict' ? 'object (no unknown fields)' : 'object (extra fields preserved)'
    case 'union':
      return schema.key
        ? `object discriminated by "${schema.key}"`
        : schema.options.map((item) => typeLabel(item)).join(' or ')
    default:
      return 'any JSON value'
  }
}

function fieldLines(schema) {
  if (!schema) return ['  (any JSON value)']
  if (schema.kind === 'union' && schema.key) {
    const tags = schema.options.map((item) => item.properties?.[schema.key]?.const)
    return [`  - ${schema.key}: discriminator, one of ${tags.map((tag) => JSON.stringify(tag)).join(' | ')}`]
  }
  if (schema.kind !== 'object') return [`  ${typeLabel(schema)}`]
  const lines = []
  for (const [key, child] of Object.entries(schema.properties || {})) {
    const hasDefault = 'default' in child
    const suffix = hasDefault
      ? `, default ${JSON.stringify(child.default)}`
      : child.optional
        ? ', optional'
        : ', required'
    lines.push(`  - ${key}: ${typeLabel(child)}${suffix}`)
  }
  return lines
}

const CATALOG = [
  {
    name: 'package_manifest',
    purpose:
      'npm package.json for a portable bundle: requires name, version and dsh.bundle.patch; accepts an optional dsh.client inject list and platform.',
  },
  {
    name: 'profile_manifest',
    purpose:
      'npm package.json for a preset/profile package: requires name, dsh.profile.bundles (order is preserved) and accepts a dependencies map.',
  },
  {
    name: 'hub_listing',
    purpose:
      'Editorial listing draft for a published package: display name, summary, categories, keywords, screenshots, compatibility and channel.',
  },
  {
    name: 'plugin_source',
    purpose:
      'Structured install source, a strict object discriminated by "kind": npm tarball, git host ref, or object storage key.',
  },
  {
    name: 'plugin_version',
    purpose:
      'Immutable version record: version, channel, package manifest, install source, compatibility, publication time and yank flag.',
  },
  {
    name: 'profile_draft',
    purpose:
      'Draft preset: slug, visibility, bundle list, patch documents, declared inputs and defaults.',
  },
  {
    name: 'profile_version',
    purpose:
      'Published preset release: schemaVersion 1, exact version, bundle list, patch documents, inputs, verification block and content hash.',
  },
  {
    name: 'screenshot',
    purpose: 'One screenshot descriptor: absolute URL, alt text and optional pixel dimensions.',
  },
  {
    name: 'publisher_metadata',
    purpose:
      'Publisher-supplied metadata attached to a plugin record: an optional compatibility block naming a host version range and a hot-reload scope.',
  },
  {
    name: 'plugin_capabilities',
    purpose:
      'Capability inventory: which modules, services, client packages, environment variables and network hosts a version reaches for, plus six boolean access flags.',
  },
  {
    name: 'security_assessment',
    purpose:
      'Named security assurance contract: a seven-value status, scanner version, six analysis booleans, the capability inventory and an update timestamp.',
  },
  {
    name: 'plugin_record',
    purpose:
      'Complete catalog record for a published plugin: identity, slugs, download counters, optional repository trust signals, security assessment, dist tags and at least one version.',
  },
  {
    name: 'hub_profile',
    purpose:
      'Published preset record: owner, claimed and visibility flags, latest version and at least one immutable release.',
  },
  {
    name: 'profile_catalog_item',
    purpose:
      'Compact preset row used by preset search results: owner, latest version, display name, bundle count and update time.',
  },
  {
    name: 'profile_search',
    purpose: 'Preset search response envelope: an items array of compact preset rows and nothing else.',
  },
  {
    name: 'registry_search',
    purpose:
      'Plugin search response envelope: item records without their version list, a nullable next cursor, and an optional total for numbered pagination.',
  },
]

function renderCatalog(name) {
  const entries = name ? CATALOG.filter((entry) => entry.name === name) : CATALOG
  if (entries.length === 0) {
    return (
      `Unknown schema "${name}". Available schemas: ` +
      `${CATALOG.map((entry) => entry.name).join(', ')}.`
    )
  }
  const blocks = entries.map((entry) => {
    const schema = SCHEMAS[entry.name]
    return [`${entry.name} — ${entry.purpose}`, ...fieldLines(schema)].join('\n')
  })
  const header =
    entries.length === 1
      ? `Schema "${entries[0].name}".`
      : `Schema catalog (${CATALOG.length} schemas). Validation is local and offline.`
  return `${header}\n\n${blocks.join('\n\n')}`
}

const sanitizeTool = {
  name: 'bundle_manifest_sanitize',
  description:
    'Reduce a bundle package.json to the fields a public registry may mirror, dropping author emails and internal metadata. ' +
    'Returns the sanitized manifest and re-validates it against the bundle schema.',
  parameters: params(
    {
      manifestJson: str(`Full package.json payload as JSON text. ${PAYLOAD_NOTE}`),
    },
    ['manifestJson'],
  ),
  meta: readOnlyMeta(),
  async execute(args = {}) {
    try {
      const result = checkPayload('Bundle manifest sanitize', 'package_manifest', packageManifestSchema, args.manifestJson)
      if (!result.ok) return failure(result.text)
      const source = result.value
      const sanitized = sanitizePackageManifest(source)
      const revalidated = validate(packageManifestSchema, sanitized)
      if (!revalidated.ok) {
        return failure(
          `Bundle manifest sanitize: the reduced manifest no longer satisfies the schema:\n` +
            `${formatIssues(revalidated.issues)}`,
        )
      }
      return text(
        `Bundle manifest sanitize: safe to mirror into the public registry.\n\n` +
          `${JSON.stringify(revalidated.value, null, 2)}\n\n` +
          `Dropped fields: anything outside name, version, description, license, main, exports, files, ` +
          `sideEffects, repository (type, url, directory) and dsh.bundle / dsh.client.`,
      )
    } catch (err) {
      return failure(
        `Bundle manifest sanitize: the sanitizer itself failed (${err && err.message ? err.message : String(err)}). ` +
          'This is a plugin defect rather than a payload defect; report the input shape.',
      )
    }
  },
}

const catalogTool = {
  name: 'schema_catalog',
  description:
    'List the accepted payload schemas with their fields, defaults and required flags. Pass a schema name to show only that one.',
  parameters: params({
    schema: optStr(
      `Optional schema name: ${CATALOG.map((entry) => entry.name).join(', ')}. Omit to list every schema.`,
    ),
  }),
  meta: readOnlyMeta(),
  async execute(args = {}) {
    try {
      const requested = typeof args.schema === 'string' && args.schema.trim() !== '' ? args.schema.trim() : null
      const rendered = renderCatalog(requested)
      return requested && !SCHEMAS[requested] ? failure(rendered) : text(rendered)
    } catch (err) {
      return failure(
        `Schema catalog: could not render the catalog (${err && err.message ? err.message : String(err)}).`,
      )
    }
  },
}

const draftTool = {
  name: 'profile_draft_validate',
  description:
    'Validate a preset draft (slug, visibility, bundles, patch documents, inputs) or, with asVersion=true, a published preset release record.',
  parameters: params(
    {
      manifestJson: str(`Preset payload as JSON text. ${PAYLOAD_NOTE}`),
      asVersion: optBool(
        'true validates the published release shape (schemaVersion, version, publishedAt, verification, contentHash); false or omitted validates the draft shape.',
      ),
    },
    ['manifestJson'],
  ),
  meta: readOnlyMeta(),
  async execute(args = {}) {
    const asVersion = args.asVersion === true
    const schema = asVersion ? hubProfileVersionSchema : profileDraftSchema
    const schemaName = asVersion ? 'profile_version' : 'profile_draft'
    const label = asVersion ? 'Preset release' : 'Preset draft'
    try {
      const result = checkPayload(label, schemaName, schema, args.manifestJson)
      if (!result.ok) return failure(result.text)
      return text(
        `${label}: valid.\n\nNormalized payload (defaults applied):\n` +
          `${JSON.stringify(result.value, null, 2)}`,
      )
    } catch (err) {
      return failure(
        `${label}: the validator itself failed (${err && err.message ? err.message : String(err)}). ` +
          'This is a plugin defect rather than a payload defect; report the input shape.',
      )
    }
  },
}

const SEARCH_KINDS = {
  profile: {
    schemaName: 'profile_search',
    schema: profileSearchResponseSchema,
    label: 'Preset search response',
  },
  registry: {
    schemaName: 'registry_search',
    schema: registrySearchResponseSchema,
    label: 'Plugin search response',
  },
}

const searchTool = {
  name: 'hub_search_validate',
  description:
    'Validate a Hub search response envelope: kind="profile" for preset results (compact catalog rows), kind="registry" for plugin results (records without their version list, a nullable nextCursor and an optional total).',
  parameters: params(
    {
      manifestJson: str(`Search response payload as JSON text. ${PAYLOAD_NOTE}`),
      kind: {
        [Kind]: 'String',
        [Optional]: 'Optional',
        type: 'string',
        enum: ['profile', 'registry'],
        description: 'Which envelope to check: "profile" for preset results, "registry" for plugin results. Defaults to "profile".',
      },
    },
    ['manifestJson'],
  ),
  meta: readOnlyMeta(),
  async execute(args = {}) {
    const kind = args.kind === 'registry' ? 'registry' : 'profile'
    const entry = SEARCH_KINDS[kind]
    try {
      const result = checkPayload(entry.label, entry.schemaName, entry.schema, args.manifestJson)
      if (!result.ok) return failure(result.text)
      return text(
        `${entry.label}: valid.\n\nNormalized payload (defaults applied):\n` +
          `${JSON.stringify(result.value, null, 2)}`,
      )
    } catch (err) {
      return failure(
        `${entry.label}: the validator itself failed (${err && err.message ? err.message : String(err)}). ` +
          'This is a plugin defect rather than a payload defect; report the input shape.',
      )
    }
  },
}

const TOOLS = [
  validationTool({
    name: 'bundle_manifest_validate',
    description:
      'Validate a portable bundle package.json: requires name, version and dsh.bundle.patch, plus an optional dsh.client inject list and platform.',
    schemaName: 'package_manifest',
    schema: packageManifestSchema,
    label: 'Bundle manifest',
  }),
  sanitizeTool,
  validationTool({
    name: 'profile_manifest_validate',
    description:
      'Validate a preset/profile package.json: requires name and dsh.profile.bundles (order preserved), plus an optional dependencies map.',
    schemaName: 'profile_manifest',
    schema: profileManifestSchema,
    label: 'Profile manifest',
  }),
  validationTool({
    name: 'hub_listing_validate',
    description:
      'Validate an editorial Hub listing draft: display name, summary, categories, keywords, screenshots, compatibility and channel, with defaults applied.',
    schemaName: 'hub_listing',
    schema: hubListingSchema,
    label: 'Hub listing',
  }),
  validationTool({
    name: 'plugin_version_validate',
    description:
      'Validate an immutable version record: version, channel, package manifest, install source discriminated by kind, compatibility, publication time and yank flag.',
    schemaName: 'plugin_version',
    schema: pluginVersionSchema,
    label: 'Plugin version record',
  }),
  draftTool,
  validationTool({
    name: 'plugin_record_validate',
    description:
      'Validate a complete Hub plugin record: identity, slug, download counters, optional repository trust signals, the security assessment, dist tags and at least one version record.',
    schemaName: 'plugin_record',
    schema: pluginRecordSchema,
    label: 'Plugin record',
  }),
  validationTool({
    name: 'security_assessment_validate',
    description:
      'Validate the named security assurance block of a plugin record: seven-value status, scanner version, six analysis booleans, nested capability inventory and update time.',
    schemaName: 'security_assessment',
    schema: securityAssessmentSchema,
    label: 'Security assessment',
  }),
  validationTool({
    name: 'plugin_capabilities_validate',
    description:
      'Validate a capability inventory on its own: module and service ids, client packages, environment variables, network hosts and the six boolean access flags.',
    schemaName: 'plugin_capabilities',
    schema: pluginCapabilitiesSchema,
    label: 'Plugin capabilities',
  }),
  validationTool({
    name: 'publisher_metadata_validate',
    description:
      'Validate a publisher metadata block: an optional declared compatibility carrying a host version string and a hot-reload scope.',
    schemaName: 'publisher_metadata',
    schema: publisherMetadataSchema,
    label: 'Publisher metadata',
  }),
  validationTool({
    name: 'hub_profile_validate',
    description:
      'Validate a published preset record: owner, claimed and visibility flags, latest version and at least one immutable release with its bundle list.',
    schemaName: 'hub_profile',
    schema: hubProfileSchema,
    label: 'Preset record',
  }),
  validationTool({
    name: 'profile_catalog_item_validate',
    description:
      'Validate one compact preset catalog row: owner, latest version, display name, description, bundle count and update time.',
    schemaName: 'profile_catalog_item',
    schema: profileCatalogItemSchema,
    label: 'Preset catalog item',
  }),
  searchTool,
  catalogTool,
]

const SKILL_DESCRIPTION =
  'When to validate portable plugin manifests, Hub listings, preset drafts and release records with this package’s tools, ' +
  'which schema each payload needs, and how to read the field-level issues they return.'

function loadSkillBody() {
  const raw = readFileSync(path.join(here, 'SKILL.md'), 'utf8')
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
}

/** Register the fourteen read-only validation tools and the alignment skill. */
export const main = {
  name: 'hub-schemas',
  inject: ['tools', 'skills'],
  apply(ctx) {
    ctx.skills.register({
      name: SKILL_NAME,
      description: SKILL_DESCRIPTION,
      body: loadSkillBody(),
    })
    for (const tool of TOOLS) ctx.tools.register(tool)
  },
}
