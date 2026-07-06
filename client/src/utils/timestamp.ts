/** ISO 8601 string with millisecond precision. */
export function isoNow(): string {
  return new Date().toISOString();
}

/** Filesystem-safe timestamp string: 2026-05-26T14-32-01-123 */
export function fsTimestamp(): string {
  return new Date()
    .toISOString()
    .replace(/:/g, '-')
    .replace('.', '-')
    .replace('Z', '');
}

/** Formats ms as MM:SS for display */
export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}