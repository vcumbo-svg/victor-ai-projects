/** Format a ms-epoch as a short wall-clock time. */
export function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** Human "3s ago" style relative time. */
export function relativeTime(fromMs: number, nowMs: number = Date.now()): string {
  const secs = Math.max(0, Math.round((nowMs - fromMs) / 1000));
  if (secs < 1) return 'just now';
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  return `${mins}m ago`;
}
