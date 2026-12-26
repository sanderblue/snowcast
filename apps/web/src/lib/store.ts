// Choices kept in the browser between visits, or with `visit` only until the tab closes. Storage may be missing, full or
// hold old shapes: every read and write is allowed to fail.
export function load<T>(k: string, ok: (x: unknown) => x is T, visit = false): T | undefined {
  try {
    const v: unknown = JSON.parse((visit ? sessionStorage : localStorage).getItem(`snowcast:${k}`) ?? "null");
    return ok(v) ? v : undefined;
  } catch {
    return undefined;
  }
}
export function save(k: string, v: unknown, visit = false) {
  try {
    (visit ? sessionStorage : localStorage).setItem(`snowcast:${k}`, JSON.stringify(v));
  } catch {}
}

export const isNames = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === "string");
