import type { Forecast, History, Place } from "@snow/shared";

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api${path}`, { signal });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const at = (p: Place) => `lat=${p.lat}&lon=${p.lon}`;

export const api = {
  featured: () => get<Place[]>("/places/featured"),
  search: (q: string, signal?: AbortSignal) => get<Place[]>(`/places?q=${encodeURIComponent(q)}`, signal),
  forecast: (p: Place, signal?: AbortSignal) => get<Forecast>(`/forecast?${at(p)}`, signal),
  history: (p: Place, signal?: AbortSignal) => get<History>(`/history?${at(p)}`, signal),
};
