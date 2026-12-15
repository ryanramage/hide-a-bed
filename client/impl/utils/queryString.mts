import { ViewOptions } from '../../schema/couch/couch.input.schema.ts'

const KEYS_TO_QUOTE: (keyof ViewOptions)[] = ['endkey', 'key', 'keys', 'startkey']

/**
 * Serialize CouchDB view options into a URL-safe query string, quoting values CouchDB expects as JSON.
 * @param options The view options to serialize
 * @param params The list of option keys that require JSON quoting
 * @returns The serialized query string
 */
export function queryString(options: ViewOptions = {}): string {
  const searchParams = new URLSearchParams()
  const parsedOptions = ViewOptions.parse(options)
  Object.entries(parsedOptions).forEach(([key, rawValue]) => {
    // JSON.stringify escapes embedded quotes, backslashes and control characters
    // in scalar and nested keys. Document-ID cursor bounds are raw strings.
    const value = KEYS_TO_QUOTE.includes(key as keyof ViewOptions)
      ? JSON.stringify(rawValue)
      : rawValue
    searchParams.set(key, String(value))
  })
  return searchParams.toString()
}
