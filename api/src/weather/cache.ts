/**
 * Remembers an answer for a few minutes, so people who live close together, a check and an open
 * dashboard do not ask the same question twice. A failure is not remembered.
 */
const entries = new Map<string, { at: number; value: Promise<unknown> }>();

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  for (const [k, e] of entries) if (now - e.at > 15 * 60_000) entries.delete(k);
  const hit = entries.get(key);
  if (hit && now - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = load();
  const entry = { at: now, value };
  entries.set(key, entry);
  value.catch(() => {
    if (entries.get(key) === entry) entries.delete(key);
  });
  return value;
}
