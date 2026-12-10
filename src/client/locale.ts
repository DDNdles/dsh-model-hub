export type LocaleDictionary = Record<string, unknown>;

export function flattenDictionary(input: LocaleDictionary, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out[next] = value;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flattenDictionary(value as LocaleDictionary, next));
    }
  }
  return out;
}
