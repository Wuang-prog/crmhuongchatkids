// Rate-limit login in-memory: 5 lần sai / 15 phút theo username+IP.
// Per-instance trên serverless (chấp nhận theo quyết định 1C).
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();

function prune(now: number) {
  if (fails.size < 1000) return;
  for (const [key, arr] of fails) {
    if (arr.length === 0 || now - arr[arr.length - 1] > WINDOW_MS) {
      fails.delete(key);
    }
  }
}

export function isRateLimited(key: string): boolean {
  const now = Date.now();
  const arr = (fails.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  fails.set(key, arr);
  return arr.length >= MAX_FAILS;
}

export function recordFail(key: string) {
  const now = Date.now();
  prune(now);
  const arr = (fails.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  fails.set(key, arr);
}

export function clearFails(key: string) {
  fails.delete(key);
}
