/** The rows of an OpenHI time series ("2026-12-26 13:15,0.2,FLAGS", clock always UTC+2), oldest first. */
export function parseOpenHi(csv: string): { time: number; mm: number }[] {
  return csv
    .split(/\r?\n/)
    .map((line) => /^(\d{4}-\d\d-\d\d) (\d\d:\d\d)(?::\d\d)?,([\d.]+)/.exec(line))
    .filter((m) => m !== null)
    .map((m) => ({ time: Date.parse(`${m[1]}T${m[2]}:00+02:00`), mm: Number(m[3]) }))
    .filter((r) => Number.isFinite(r.time) && Number.isFinite(r.mm));
}
