// Schema definitions.
//
// These mirror the portable payload shapes published with the upstream schema
// package (version 0.5.0): npm manifest fields for bundles, profile manifests,
// Hub listing drafts, preset drafts and releases, immutable version records and
// the Hub's structured plugin source descriptors.
//
// Protocol field names (`dsh.bundle.patch`, `dsh.profile.bundles`, `dsh.client`)
// are kept verbatim: they are wire-level identifiers that downstream registries
// and manifests already publish.

import {
  CONTENT_HASH,
  EXACT_SEMVER,
  INPUT_KEY,
  NPM_NAME,
  REPOSITORY,
  SLUG,
} from './validate.mjs'

export const npmPackageName = {
  kind: 'string',
  min: 1,
  max: 214,
  pattern: [NPM_NAME, 'invalid npm package name'],
}

export const exactSemver = {
  kind: 'string',
  pattern: [EXACT_SEMVER, 'expected an exact semantic version such as 1.2.3'],
}

export const slug = { kind: 'string', pattern: [SLUG, 'expected a kebab-case slug'] }

const nonEmpty = { kind: 'string', min: 1 }

export function optional(schema) {
  return { ...schema, optional: true }
}

function stringList(items = nonEmpty) {
  return { kind: 'array', items }
}

const CHANNELS = ['stable', 'next', 'beta', 'canary']
const PLATFORMS = ['darwin', 'linux', 'win32']
const SURFACES = ['web', 'headless', 'desktop', 'any']

export const bundleSchema = {
  kind: 'object',
  label: 'bundle block',
  unknown: 'strict',
  properties: {
    patch: { kind: 'string', min: 1 },
  },
}

export const clientSchema = {
  kind: 'object',
  label: 'client block',
  unknown: 'passthrough',
  properties: {
    inject: { kind: 'array', items: npmPackageName, default: [] },
    platform: { kind: 'string', enum: SURFACES, default: 'any' },
  },
}

export const packageManifestSchema = {
  kind: 'object',
  unknown: 'passthrough',
  properties: {
    name: npmPackageName,
    version: exactSemver,
    description: optional({ kind: 'string', max: 2000 }),
    license: optional({ kind: 'string', max: 100 }),
    main: optional({ kind: 'string', min: 1 }),
    exports: optional({ kind: 'any' }),
    files: optional({ kind: 'array', items: { kind: 'string' } }),
    sideEffects: optional({
      kind: 'union',
      options: [{ kind: 'boolean' }, { kind: 'array', items: { kind: 'string' } }],
      label: 'a boolean or an array of glob strings',
    }),
    repository: optional({
      kind: 'union',
      options: [
        { kind: 'string', min: 1 },
        {
          kind: 'object',
          unknown: 'passthrough',
          properties: {
            type: optional({ kind: 'string' }),
            url: { kind: 'string', min: 1 },
          },
        },
      ],
      label: 'a string or a { type?, url } object',
    }),
    dsh: {
      kind: 'object',
      unknown: 'passthrough',
      properties: {
        bundle: bundleSchema,
        client: optional(clientSchema),
      },
    },
  },
}

export const profileManifestSchema = {
  kind: 'object',
  unknown: 'passthrough',
  properties: {
    name: npmPackageName,
    private: optional({ kind: 'boolean' }),
    dependencies: {
      kind: 'record',
      keys: npmPackageName,
      values: { kind: 'string', min: 1 },
      default: {},
    },
    dsh: {
      kind: 'object',
      unknown: 'passthrough',
      properties: {
        profile: {
          kind: 'object',
          unknown: 'strict',
          properties: {
            bundles: { kind: 'array', items: npmPackageName, min: 1 },
          },
        },
      },
    },
  },
}

export const screenshotSchema = {
  kind: 'object',
  label: 'screenshot descriptor',
  unknown: 'strict',
  properties: {
    url: { kind: 'string', format: 'url' },
    alt: { kind: 'string', min: 1, max: 300 },
    width: optional({ kind: 'number', int: true, positive: true }),
    height: optional({ kind: 'number', int: true, positive: true }),
  },
}

export const compatibilitySchema = {
  kind: 'object',
  label: 'compatibility block',
  unknown: 'strict',
  properties: {
    dsh: { kind: 'string', min: 1, default: '*' },
    node: optional({ kind: 'string', min: 1 }),
    platforms: { kind: 'array', items: { kind: 'string', enum: PLATFORMS }, default: [] },
    surfaces: { kind: 'array', items: { kind: 'string', enum: SURFACES }, default: ['any'] },
    hmr: { kind: 'string', enum: ['full', 'config', 'refresh', 'restart'], default: 'restart' },
  },
}

export const hubListingSchema = {
  kind: 'object',
  unknown: 'strict',
  properties: {
    schemaVersion: { kind: 'number', const: 1, default: 1 },
    displayName: optional({ kind: 'string', min: 1, max: 120 }),
    summary: optional({ kind: 'string', min: 1, max: 300 }),
    description: optional({ kind: 'string', max: 20000 }),
    homepage: optional({ kind: 'string', format: 'url' }),
    categories: {
      kind: 'array',
      items: { kind: 'string', min: 1, max: 60 },
      max: 12,
      default: [],
    },
    keywords: {
      kind: 'array',
      items: { kind: 'string', min: 1, max: 60 },
      max: 30,
      default: [],
    },
    iconUrl: optional({ kind: 'string', format: 'url' }),
    screenshots: { kind: 'array', items: screenshotSchema, max: 8, default: [] },
    compatibility: optional(compatibilitySchema),
    entryIds: { kind: 'array', items: nonEmpty, max: 100, default: [] },
    before: { kind: 'array', items: npmPackageName, default: [] },
    after: { kind: 'array', items: npmPackageName, default: [] },
    channel: { kind: 'string', enum: CHANNELS, default: 'stable' },
  },
}

export const pluginSourceSchema = {
  kind: 'union',
  key: 'kind',
  options: [
    {
      kind: 'object',
      unknown: 'strict',
      properties: {
        kind: { kind: 'string', const: 'npm' },
        packageName: npmPackageName,
        version: exactSemver,
        tarballUrl: { kind: 'string', format: 'url' },
        integrity: optional({ kind: 'string', min: 1 }),
        installSpec: { kind: 'string', min: 1 },
      },
    },
    {
      kind: 'object',
      unknown: 'strict',
      properties: {
        kind: { kind: 'string', const: 'github' },
        repository: { kind: 'string', pattern: [REPOSITORY, 'expected an owner/repository name'] },
        ref: { kind: 'string', min: 1 },
        commit: optional({ kind: 'string', pattern: [/^[0-9a-f]{40}$/i, 'expected a 40 character hex commit'] }),
        subdirectory: optional({ kind: 'string', min: 1 }),
        installSpec: { kind: 'string', min: 1 },
      },
    },
    {
      kind: 'object',
      unknown: 'strict',
      properties: {
        kind: { kind: 'string', const: 'r2' },
        objectKey: { kind: 'string', min: 1 },
        tarballUrl: { kind: 'string', format: 'url' },
        integrity: { kind: 'string', min: 1 },
        installSpec: { kind: 'string', min: 1 },
      },
    },
  ],
}

export const pluginVersionSchema = {
  kind: 'object',
  unknown: 'strict',
  properties: {
    version: exactSemver,
    channel: { kind: 'string', enum: CHANNELS, default: 'stable' },
    manifest: packageManifestSchema,
    source: pluginSourceSchema,
    compatibility: compatibilitySchema,
    entryIds: { kind: 'array', items: nonEmpty, default: [] },
    before: { kind: 'array', items: npmPackageName, default: [] },
    after: { kind: 'array', items: npmPackageName, default: [] },
    publishedAt: { kind: 'string', format: 'datetime' },
    yanked: { kind: 'boolean', default: false },
    unpackedSize: optional({ kind: 'number', int: true, nonnegative: true }),
    fileCount: optional({ kind: 'number', int: true, nonnegative: true }),
  },
}

export const profileRuntimeSchema = {
  kind: 'object',
  label: 'runtime block',
  unknown: 'strict',
  properties: {
    range: { kind: 'string', min: 1, default: '*' },
    version: optional(exactSemver),
    integrity: optional({ kind: 'string', min: 1 }),
  },
}

export const profileBundleSchema = {
  kind: 'object',
  label: 'bundle entry',
  unknown: 'strict',
  properties: {
    packageName: npmPackageName,
    selector: { kind: 'string', min: 1, default: 'latest' },
    version: optional(exactSemver),
    installSpec: optional({ kind: 'string', min: 1 }),
    integrity: optional({ kind: 'string', min: 1 }),
    sourceKind: optional({ kind: 'string', enum: ['npm', 'github', 'builtin'] }),
    before: { kind: 'array', items: npmPackageName, default: [] },
    after: { kind: 'array', items: npmPackageName, default: [] },
  },
}

export const profileInputSchema = {
  kind: 'object',
  label: 'input declaration',
  unknown: 'strict',
  properties: {
    key: { kind: 'string', pattern: [INPUT_KEY, 'expected an upper snake case key such as API_BASE_URL'] },
    label: { kind: 'string', min: 1, max: 120 },
    description: optional({ kind: 'string', max: 500 }),
    required: { kind: 'boolean', default: true },
    secret: { kind: 'boolean', default: true },
  },
}

export const profileVerificationSchema = {
  kind: 'object',
  label: 'verification block',
  unknown: 'strict',
  properties: {
    structural: { kind: 'string', const: 'passed' },
    composition: optional({ kind: 'string', enum: ['local_required', 'locally_verified'] }),
    activation: { kind: 'string', enum: ['local_required', 'locally_verified'] },
    platform: optional({ kind: 'string', enum: PLATFORMS }),
    verifiedAt: optional({ kind: 'string', format: 'datetime' }),
  },
}

const presetBase = {
  name: { kind: 'string', min: 1, max: 120 },
  description: { kind: 'string', max: 2000, default: '' },
  dsh: { kind: 'string', min: 1, default: '*' },
  runtime: optional(profileRuntimeSchema),
  bundles: { kind: 'array', items: profileBundleSchema, min: 1 },
  patch: { kind: 'array', items: { kind: 'record', keys: { kind: 'string' }, values: { kind: 'any' } }, default: [] },
  patchYaml: optional({ kind: 'string', max: 200000 }),
  inputs: { kind: 'array', items: profileInputSchema, default: [] },
}

export const profileDraftSchema = {
  kind: 'object',
  unknown: 'strict',
  properties: {
    schemaVersion: { kind: 'number', const: 1, default: 1 },
    slug,
    visibility: { kind: 'string', enum: ['public', 'unlisted', 'private'], default: 'public' },
    ...presetBase,
    updatedAt: optional({ kind: 'string', format: 'datetime' }),
  },
}

export const hubProfileVersionSchema = {
  kind: 'object',
  unknown: 'strict',
  properties: {
    schemaVersion: { kind: 'number', const: 1 },
    version: exactSemver,
    ...presetBase,
    verification: optional(profileVerificationSchema),
    contentHash: optional({ kind: 'string', pattern: [CONTENT_HASH, 'expected sha256:<64 hex characters>'] }),
    publishedAt: { kind: 'string', format: 'datetime' },
  },
}

export const publisherMetadataSchema = {
  kind: 'object',
  label: 'publisher metadata',
  unknown: 'strict',
  properties: {
    compatibility: optional({
      kind: 'object',
      label: 'compatibility declaration',
      unknown: 'strict',
      properties: {
        dsh: optional({ kind: 'string', min: 1, max: 120 }),
        hmr: optional({ kind: 'string', enum: ['full', 'config', 'refresh', 'restart'] }),
      },
    }),
  },
}

export const pluginCapabilitiesSchema = {
  kind: 'object',
  label: 'capability inventory',
  unknown: 'strict',
  properties: {
    cordisModules: { kind: 'array', items: { kind: 'string' } },
    cordisServices: { kind: 'array', items: { kind: 'string' } },
    clientPackages: { kind: 'array', items: { kind: 'string' } },
    environmentVariables: { kind: 'array', items: { kind: 'string' } },
    networkHosts: { kind: 'array', items: { kind: 'string' } },
    dynamicConfig: { kind: 'boolean' },
    executablePatch: { kind: 'boolean' },
    filesystemAccess: { kind: 'boolean' },
    shellExecution: { kind: 'boolean' },
    registersModelTools: { kind: 'boolean' },
    sessionAccess: { kind: 'boolean' },
  },
}

export const securityAssessmentSchema = {
  kind: 'object',
  label: 'security assessment',
  unknown: 'strict',
  properties: {
    status: {
      kind: 'string',
      enum: ['pending', 'processing', 'passed', 'failed', 'incomplete', 'skipped', 'error'],
    },
    version: exactSemver,
    scannerVersion: { kind: 'string', min: 1 },
    integrityVerified: { kind: 'boolean' },
    staticAnalyzed: { kind: 'boolean' },
    capabilityAnalyzed: { kind: 'boolean' },
    dependencyInventoryComplete: { kind: 'boolean' },
    advisoryScanned: { kind: 'boolean' },
    behaviorAnalyzed: { kind: 'boolean' },
    capabilities: pluginCapabilitiesSchema,
    updatedAt: { kind: 'string', format: 'datetime' },
  },
}

const downloadCounter = { kind: 'number', int: true, nonnegative: true, default: 0 }

export const pluginRecordSchema = {
  kind: 'object',
  label: 'plugin record',
  unknown: 'strict',
  properties: {
    id: { kind: 'string', format: 'uuid' },
    slug,
    packageName: npmPackageName,
    displayName: { kind: 'string', min: 1, max: 120 },
    summary: { kind: 'string', min: 1, max: 300 },
    description: { kind: 'string', max: 20000, default: '' },
    repository: { kind: 'string', pattern: [REPOSITORY, 'expected an owner/repository name'] },
    github: optional({
      kind: 'object',
      label: 'repository trust signals',
      unknown: 'strict',
      properties: {
        stars: { kind: 'number', int: true, nonnegative: true },
        pushedAt: optional({ kind: 'string', format: 'datetime' }),
      },
    }),
    weeklyDownloads: downloadCounter,
    dailyDownloads: downloadCounter,
    dailyDownloadsDelta: downloadCounter,
    securityPassed: optional({ kind: 'boolean', const: true }),
    security: optional(securityAssessmentSchema),
    homepage: optional({ kind: 'string', format: 'url' }),
    license: optional({ kind: 'string', max: 100 }),
    categories: { kind: 'array', items: { kind: 'string', min: 1 }, default: [] },
    keywords: { kind: 'array', items: { kind: 'string', min: 1 }, default: [] },
    iconUrl: optional({ kind: 'string', format: 'url' }),
    screenshots: { kind: 'array', items: screenshotSchema, max: 8, default: [] },
    publisherMetadata: { ...publisherMetadataSchema, default: {} },
    claimed: { kind: 'boolean', default: false },
    verified: { kind: 'boolean', default: false },
    deprecated: { kind: 'boolean', default: false },
    replacement: optional(npmPackageName),
    latestVersion: exactSemver,
    distTags: {
      kind: 'record',
      keys: { kind: 'string' },
      values: exactSemver,
      default: {},
    },
    versions: { kind: 'array', items: pluginVersionSchema, min: 1 },
    createdAt: { kind: 'string', format: 'datetime' },
    updatedAt: { kind: 'string', format: 'datetime' },
  },
}

/** Search results carry the record without its (large) version list. */
export const pluginRecordSummarySchema = {
  ...pluginRecordSchema,
  properties: Object.fromEntries(
    Object.entries(pluginRecordSchema.properties).filter(([key]) => key !== 'versions'),
  ),
}

export const hubProfileSchema = {
  kind: 'object',
  label: 'preset record',
  unknown: 'strict',
  properties: {
    id: { kind: 'string', format: 'uuid' },
    slug,
    packageName: optional(npmPackageName),
    repository: optional({ kind: 'string', pattern: [REPOSITORY, 'expected an owner/repository name'] }),
    owner: { kind: 'string', min: 1 },
    claimed: { kind: 'boolean', default: false },
    visibility: { kind: 'string', enum: ['public', 'unlisted', 'private'], default: 'public' },
    latestVersion: exactSemver,
    versions: { kind: 'array', items: hubProfileVersionSchema, min: 1 },
    createdAt: { kind: 'string', format: 'datetime' },
    updatedAt: { kind: 'string', format: 'datetime' },
  },
}

export const profileCatalogItemSchema = {
  kind: 'object',
  label: 'preset catalog item',
  unknown: 'strict',
  properties: {
    id: { kind: 'string', format: 'uuid' },
    slug,
    packageName: optional(npmPackageName),
    owner: { kind: 'string', min: 1 },
    claimed: { kind: 'boolean', default: false },
    latestVersion: exactSemver,
    name: { kind: 'string', min: 1, max: 120 },
    description: { kind: 'string', max: 2000 },
    bundleCount: { kind: 'number', int: true, nonnegative: true },
    updatedAt: { kind: 'string', format: 'datetime' },
  },
}

export const profileSearchResponseSchema = {
  kind: 'object',
  label: 'preset search response',
  unknown: 'strict',
  properties: {
    items: { kind: 'array', items: profileCatalogItemSchema },
  },
}

export const registrySearchResponseSchema = {
  kind: 'object',
  label: 'plugin search response',
  unknown: 'strict',
  properties: {
    items: { kind: 'array', items: pluginRecordSummarySchema },
    nextCursor: { kind: 'string', nullable: true },
    total: optional({ kind: 'number', int: true, nonnegative: true }),
  },
}

export const SCHEMAS = {
  package_manifest: packageManifestSchema,
  profile_manifest: profileManifestSchema,
  hub_listing: hubListingSchema,
  plugin_source: pluginSourceSchema,
  plugin_version: pluginVersionSchema,
  profile_draft: profileDraftSchema,
  profile_version: hubProfileVersionSchema,
  screenshot: screenshotSchema,
  publisher_metadata: publisherMetadataSchema,
  plugin_capabilities: pluginCapabilitiesSchema,
  security_assessment: securityAssessmentSchema,
  plugin_record: pluginRecordSchema,
  hub_profile: hubProfileSchema,
  profile_catalog_item: profileCatalogItemSchema,
  profile_search: profileSearchResponseSchema,
  registry_search: registrySearchResponseSchema,
}

/**
 * Keep only fields the Hub needs to install and describe a bundle. npm's
 * version endpoint adds maintainer emails and internal operational metadata to
 * package.json; those fields must never be mirrored into the public registry.
 */
export function sanitizePackageManifest(manifest) {
  const repository =
    typeof manifest.repository === 'string'
      ? manifest.repository
      : manifest.repository
        ? {
            type: manifest.repository.type,
            url: manifest.repository.url,
            ...(typeof manifest.repository.directory === 'string'
              ? { directory: manifest.repository.directory }
              : {}),
          }
        : undefined
  return {
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    license: manifest.license,
    main: manifest.main,
    exports: manifest.exports,
    files: manifest.files,
    sideEffects: manifest.sideEffects,
    repository,
    dsh: {
      bundle: { patch: manifest.dsh.bundle.patch },
      ...(manifest.dsh.client
        ? {
            client: {
              inject: manifest.dsh.client.inject,
              platform: manifest.dsh.client.platform,
            },
          }
        : {}),
    },
  }
}
