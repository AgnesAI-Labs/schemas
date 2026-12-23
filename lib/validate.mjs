// Declarative validation engine.
//
// The upstream package describes every portable payload with a small Zod
// vocabulary: string tokens (length, regex, enum, literal), integers, booleans,
// arrays, records, unions and objects that are either strict (unknown fields
// rejected) or passthrough (unknown fields preserved). This module reproduces
// exactly that vocabulary locally so the plugin stays dependency free.
//
// `check(schema, value, path, ctx)` returns the normalised value: defaults are
// materialised, passthrough fields are copied, and strip-mode unknown fields are
// dropped. Every problem is appended to `ctx.issues` as "path: message" so tools
// can report all field-level problems in one readable answer.

export const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/
export const EXACT_SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const REPOSITORY = /^[^/\s]+\/[^/\s]+$/
export const CONTENT_HASH = /^sha256:[0-9a-f]{64}$/
export const INPUT_KEY = /^[A-Z][A-Z0-9_]*$/
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

const MAX_ISSUES = 40

export function newContext() {
  return { issues: [] }
}

export function issue(ctx, path, message) {
  if (ctx.issues.length >= MAX_ISSUES) return
  ctx.issues.push(path ? `${path}: ${message}` : message)
}

export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function clone(value) {
  if (Array.isArray(value)) return value.map((item) => clone(item))
  if (isPlainObject(value)) {
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = clone(item)
    return out
  }
  return value
}

function describe(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'an array'
  if (typeof value === 'object') return 'an object'
  if (typeof value === 'string') return `string ${JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value)}`
  return `${typeof value} ${String(value)}`
}

function checkString(schema, value, path, ctx) {
  if (typeof value !== 'string') {
    issue(ctx, path, `expected a string, received ${describe(value)}`)
    return undefined
  }
  if (schema.min !== undefined && value.length < schema.min) {
    issue(ctx, path, `expected at least ${schema.min} character(s)`)
    return undefined
  }
  if (schema.max !== undefined && value.length > schema.max) {
    issue(ctx, path, `expected at most ${schema.max} character(s)`)
    return undefined
  }
  if (schema.pattern) {
    const [re, message] = schema.pattern
    if (!re.test(value)) {
      issue(ctx, path, message)
      return undefined
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    issue(ctx, path, `expected one of ${schema.enum.map((item) => JSON.stringify(item)).join(', ')}`)
    return undefined
  }
  if (schema.const !== undefined && value !== schema.const) {
    issue(ctx, path, `expected ${JSON.stringify(schema.const)}`)
    return undefined
  }
  if (schema.format === 'url' && !isUrl(value)) {
    issue(ctx, path, 'expected an absolute URL')
    return undefined
  }
  if (schema.format === 'uuid' && !UUID.test(value)) {
    issue(ctx, path, 'expected a UUID')
    return undefined
  }
  if (schema.format === 'datetime' && (!ISO_DATETIME.test(value) || Number.isNaN(Date.parse(value)))) {
    issue(ctx, path, 'expected an ISO 8601 date-time such as 2026-01-02T03:04:05.000Z')
    return undefined
  }
  return value
}

function isUrl(value) {
  try {
    const parsed = new URL(value)
    return Boolean(parsed.protocol && parsed.protocol !== 'about:')
  } catch {
    return false
  }
}

function checkNumber(schema, value, path, ctx) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    issue(ctx, path, `expected a number, received ${describe(value)}`)
    return undefined
  }
  if (schema.int && !Number.isInteger(value)) {
    issue(ctx, path, 'expected an integer')
    return undefined
  }
  if (schema.positive && value <= 0) {
    issue(ctx, path, 'expected a positive number')
    return undefined
  }
  if (schema.nonnegative && value < 0) {
    issue(ctx, path, 'expected a non-negative number')
    return undefined
  }
  if (schema.min !== undefined && value < schema.min) {
    issue(ctx, path, `expected a value >= ${schema.min}`)
    return undefined
  }
  if (schema.max !== undefined && value > schema.max) {
    issue(ctx, path, `expected a value <= ${schema.max}`)
    return undefined
  }
  if (schema.const !== undefined && value !== schema.const) {
    issue(ctx, path, `expected ${JSON.stringify(schema.const)}`)
    return undefined
  }
  return value
}

function checkArray(schema, value, path, ctx) {
  if (!Array.isArray(value)) {
    issue(ctx, path, `expected an array, received ${describe(value)}`)
    return undefined
  }
  if (schema.min !== undefined && value.length < schema.min) {
    issue(ctx, path, `expected at least ${schema.min} item(s)`)
    return undefined
  }
  if (schema.max !== undefined && value.length > schema.max) {
    issue(ctx, path, `expected at most ${schema.max} item(s)`)
    return undefined
  }
  const out = []
  for (let index = 0; index < value.length; index += 1) {
    const child = check(schema.items, value[index], `${path}[${index}]`, ctx)
    if (child !== undefined) out.push(child)
  }
  return out
}

function checkRecord(schema, value, path, ctx) {
  if (!isPlainObject(value)) {
    issue(ctx, path, `expected an object, received ${describe(value)}`)
    return undefined
  }
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    const keyed = check(schema.keys, key, `${path} key ${JSON.stringify(key)}`, ctx)
    const child = check(schema.values, item, path ? `${path}.${key}` : key, ctx)
    if (keyed !== undefined && child !== undefined) out[key] = child
  }
  return out
}

function checkObject(schema, value, path, ctx) {
  if (!isPlainObject(value)) {
    issue(ctx, path, `expected an object, received ${describe(value)}`)
    return undefined
  }
  const out = {}
  const properties = schema.properties || {}
  for (const [key, childSchema] of Object.entries(properties)) {
    const present = Object.prototype.hasOwnProperty.call(value, key) && value[key] !== undefined
    const childPath = path ? `${path}.${key}` : key
    if (!present) {
      if ('default' in childSchema) {
        out[key] = clone(childSchema.default)
        continue
      }
      if (childSchema.optional) continue
      issue(ctx, childPath, 'field is required')
      continue
    }
    const child = check(childSchema, value[key], childPath, ctx)
    if (child !== undefined) out[key] = child
  }
  for (const [key, item] of Object.entries(value)) {
    if (Object.prototype.hasOwnProperty.call(properties, key)) continue
    if (item === undefined) continue
    const childPath = path ? `${path}.${key}` : key
    if (schema.unknown === 'strict') {
      issue(ctx, childPath, 'unknown field is not allowed')
    } else if (schema.unknown === 'passthrough') {
      out[key] = clone(item)
    }
  }
  return out
}

function unionKey(value) {
  return isPlainObject(value) ? value : null
}

function checkUnion(schema, value, path, ctx) {
  if (schema.key) {
    const candidate = unionKey(value)
    if (!candidate) {
      issue(ctx, path, `expected an object, received ${describe(value)}`)
      return undefined
    }
    const tag = candidate[schema.key]
    const option = schema.options.find((item) => item.properties?.[schema.key]?.const === tag)
    if (!option) {
      const allowed = schema.options.map((item) => JSON.stringify(item.properties?.[schema.key]?.const)).join(', ')
      issue(ctx, path, `${schema.key} must be one of ${allowed}`)
      return undefined
    }
    return check(option, value, path, ctx)
  }
  for (const option of schema.options) {
    const attempt = { issues: [] }
    const parsed = check(option, value, path, attempt)
    if (attempt.issues.length === 0) return parsed
  }
  issue(ctx, path, schema.message || `expected ${schema.label || 'one of the allowed shapes'}`)
  return undefined
}

export function check(schema, value, path, ctx) {
  if (!schema) return value
  // `z.string().nullable()` is the one nullable contract upstream uses (a
  // pagination cursor may be an explicit null). Only `null` short-circuits;
  // every other value still has to satisfy the wrapped schema.
  if (value === null && schema.nullable) return null
  switch (schema.kind) {
    case 'any':
      return clone(value)
    case 'string':
      return checkString(schema, value, path, ctx)
    case 'number':
      return checkNumber(schema, value, path, ctx)
    case 'boolean':
      if (typeof value !== 'boolean') {
        issue(ctx, path, `expected a boolean, received ${describe(value)}`)
        return undefined
      }
      if (schema.const !== undefined && value !== schema.const) {
        issue(ctx, path, `expected ${JSON.stringify(schema.const)}`)
        return undefined
      }
      return value
    case 'array':
      return checkArray(schema, value, path, ctx)
    case 'record':
      return checkRecord(schema, value, path, ctx)
    case 'object':
      return checkObject(schema, value, path, ctx)
    case 'union':
      return checkUnion(schema, value, path, ctx)
    default:
      issue(ctx, path, `internal schema error: unknown kind ${String(schema.kind)}`)
      return undefined
  }
}

/** Validate one payload against one schema and return { ok, issues, value }. */
export function validate(schema, value) {
  const ctx = newContext()
  const parsed = check(schema, value, '', ctx)
  return { ok: ctx.issues.length === 0, issues: ctx.issues, value: parsed }
}

/** Parse JSON text, reporting a readable issue instead of throwing. */
export function parseJsonText(text) {
  if (typeof text !== 'string') return { ok: false, error: 'payload must be a JSON string' }
  const trimmed = text.trim()
  if (trimmed === '') return { ok: false, error: 'payload is empty' }
  try {
    return { ok: true, value: JSON.parse(trimmed) }
  } catch (err) {
    return { ok: false, error: `payload is not valid JSON (${err.message})` }
  }
}
