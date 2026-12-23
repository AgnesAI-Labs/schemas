---
name: hub-schema-alignment
description: Use before publishing or accepting a portable plugin package, Hub listing draft, preset draft or release record — validate the payload with the local schema tools and fix the field-level issues they report.
---

# Hub schema alignment

This plugin is an offline schema checker for portable plugin packages and the
records a plugin registry stores about them. Nothing is fetched, uploaded or
written: each tool parses the JSON you pass and answers with either a normalized
payload or a numbered list of field problems.

## Pick the tool

| Payload | Tool | Schema |
| --- | --- | --- |
| `package.json` of a plugin that ships a bundle patch | `bundle_manifest_validate` | `package_manifest` |
| Same `package.json`, reduced to registry-safe fields | `bundle_manifest_sanitize` | `package_manifest` |
| `package.json` of a preset/profile package | `profile_manifest_validate` | `profile_manifest` |
| Editorial listing draft (name, summary, screenshots, channel) | `hub_listing_validate` | `hub_listing` |
| Full immutable version record | `plugin_version_validate` | `plugin_version` |
| Preset draft, or `asVersion: true` for a published release | `profile_draft_validate` | `profile_draft` / `profile_version` |
| Full plugin record returned by the Hub API | `plugin_record_validate` | `plugin_record` |
| The named security assurance block alone | `security_assessment_validate` | `security_assessment` |
| The capability inventory alone | `plugin_capabilities_validate` | `plugin_capabilities` |
| The publisher metadata block alone | `publisher_metadata_validate` | `publisher_metadata` |
| Published preset record | `hub_profile_validate` | `hub_profile` |
| One compact preset row | `profile_catalog_item_validate` | `profile_catalog_item` |
| Search response envelope (`kind: "profile"` or `"registry"`) | `hub_search_validate` | `profile_search` / `registry_search` |
| The accepted fields of any schema above | `schema_catalog` | — |

Run `schema_catalog` first when a payload shape is unclear; it prints every
field, whether it is required or optional, its default, and the accepted
enum values.

## What the checks enforce

- **Plugin manifests** need `name`, an exact `version` (`1.2.3`, not `^1.2.3`),
  and `dsh.bundle.patch` pointing at the patch file. A package with an empty
  `dsh` object is a plain dependency, not a plugin, and is rejected.
- **Client injection** lives in `dsh.client.inject` (npm package names) with an
  optional `dsh.client.platform` of `web`, `headless`, `desktop` or `any`.
- **Profile manifests** need `dsh.profile.bundles` with at least one entry.
  Bundle order is preserved: it is the activation order, so do not sort it.
- **Listings** cap categories at 12, keywords at 30 and screenshots at 8;
  `homepage`, `iconUrl` and every screenshot `url` must be absolute URLs, and
  screenshot `alt` text is required.
- **Version records** carry the manifest, an install `source` discriminated by
  `kind` (`npm`, `github`, `r2`), a compatibility block and an ISO 8601
  `publishedAt`.
- **Strict objects reject unknown fields.** A typo such as `compatibilty` is an
  error, not a silently ignored key — that is intentional, because these
  payloads are published and mirrored.

## Hub records and search envelopes

- A plugin record is the Hub catalog row. `versions` must hold at least one
  complete version record, and the download counters, `claimed`, `verified`,
  `deprecated` and `publisherMetadata` are defaulted rather than required.
- Repository trust signals live in `github`, which is strict: `stars` is
  required inside it and `pushedAt` is the only other accepted key.
- The security block is all-or-nothing: a status from `pending`, `processing`,
  `passed`, `failed`, `incomplete`, `skipped` or `error`, every analysis
  boolean, and the complete 11-key capability inventory. `securityPassed: true`
  is still accepted as the deprecated shorthand.
- Search responses are narrower than the records they list. Plugin search items
  omit `versions`, so sending a full record there fails on that key;
  `nextCursor` may be an explicit `null`; `total` is optional and only present
  when the backend supports numbered pagination.

## Reading the answer

A failure returns `isError: true` with numbered issues:

```
Hub listing: 2 problem(s) found.
1. screenshots[0].alt: field is required
2. channel: expected one of "stable", "next", "beta", "canary"
```

Paths are dotted; array indexes appear in brackets. Fix the payload and call the
same tool again — the checks are pure functions, so retrying is free.

A success returns the normalized payload with every default materialized
(`schemaVersion: 1`, `channel: "stable"`, `yanked: false`, and so on). Mirror
that normalized payload rather than the raw input, otherwise the next consumer
will re-derive different defaults.

## Sanitizing before publishing

`bundle_manifest_sanitize` is for the copy that leaves your machine: it keeps
`name`, `version`, `description`, `license`, `main`, `exports`, `files`,
`sideEffects`, `repository` (only `type`, `url`, `directory`) and
`dsh.bundle` / `dsh.client`, and drops everything else. Version endpoints of
package registries add maintainer emails and internal metadata to
`package.json`; that data must never be mirrored into a public registry. If the
sanitized result fails to re-validate, the tool says so instead of returning a
partial payload.
