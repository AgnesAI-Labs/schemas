# @agh-plugin-hub/schemas

Offline schema validation for portable plugin packages, preset packages and the
records a plugin registry stores about them, exposed as AGH tools.

This package is the AGH conversion of the upstream schema library (version
0.5.0). The upstream library is Zod schemas plus inferred TypeScript types; it
makes no network request and collects no telemetry. The conversion re-implements
the same schema vocabulary without dependencies and registers it as read-only
tools, so an agent can validate payloads while authoring a plugin or a preset.

## Tools

| Tool | What it validates |
| --- | --- |
| `bundle_manifest_validate` | plugin `package.json` with `dsh.bundle.patch` and optional `dsh.client` |
| `bundle_manifest_sanitize` | the registry-safe subset of that manifest |
| `profile_manifest_validate` | preset `package.json` with `dsh.profile.bundles` |
| `hub_listing_validate` | editorial listing draft (name, summary, screenshots, channel) |
| `plugin_version_validate` | immutable version record with a discriminated install source |
| `profile_draft_validate` | preset draft, or a published release when `asVersion` is true |
| `plugin_record_validate` | full plugin record: identity, trust signals, security block, dist tags and versions |
| `security_assessment_validate` | the named security assurance block on its own |
| `plugin_capabilities_validate` | the capability inventory on its own |
| `publisher_metadata_validate` | the publisher metadata block on its own |
| `hub_profile_validate` | published preset record with its immutable releases |
| `profile_catalog_item_validate` | one compact preset catalog row |
| `hub_search_validate` | search response envelope (`kind: "profile"` or `"registry"`) |
| `schema_catalog` | the accepted fields, defaults and enums of every schema above |

Plus the `hub-schema-alignment` skill, which explains which tool to call and how
to read the numbered issues.

Registry-side shapes are covered as well: `plugin_record_validate` accepts the
full catalog record, and `hub_search_validate` distinguishes plugin results
(items without `versions`, a nullable `nextCursor`, an optional `total`) from
preset results (compact catalog rows).

## Behaviour

- Every tool takes the payload as JSON text: `{ "manifestJson": "{\"name\": ...}" }`.
- Success returns the normalized payload with defaults materialized.
- Failure returns numbered `path: message` issues with `isError: true`; nothing
  throws and no exception text is required to understand the problem.
- All validation is local, read-only and offline: no network calls, no file
  writes, no daemon.

## Example

```json
{
  "name": "@scope/my-plugin",
  "version": "1.2.3",
  "type": "module",
  "dsh": {
    "bundle": { "patch": "./bundle.patch.yml" },
    "client": { "inject": ["@scope/client-runtime"], "platform": "web" }
  }
}
```

Validating this with `bundle_manifest_validate` returns the same object with
`dsh.client.platform` set. Dropping `dsh.bundle`, or writing `"version": "^1.2.3"`,
fails with a field-level issue.

## Install

```bash
agh plugins add @agh-plugin-hub/schemas
```

## License

MIT.
