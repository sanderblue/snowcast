// Choices kept in the browser between visits. Storage may be missing, full or hold old shapes: every read and write
// is allowed to fail.
export function load<T>(k: string, ok: (x: unknown) => x is T): T | undefined {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`snowcast:${k}`) ?? "null");
    return ok(v) ? v : undefined;
  } catch {
    return undefined;
  }
}
export function save(k: string, v: unknown) {
  try {
    localStorage.setItem(`snowcast:${k}`, JSON.stringify(v));
  } catch {}
}
