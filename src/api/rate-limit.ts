const windowMs = 60_000;
const maxAttempts = 30;

export function createVoteLimiter() {
  const attempts = new Map<string, number[]>();
  let nextCleanup = 0;

  return function retryAfterSeconds(ip: string) {
    const now = Date.now();
    const cutoff = now - windowMs;
    if (now >= nextCleanup) {
      for (const [address, times] of attempts) {
        if (times[times.length - 1] <= cutoff) attempts.delete(address);
      }
      nextCleanup = now + windowMs;
    }

    const recent = (attempts.get(ip) ?? []).filter(time => time > cutoff);
    if (recent.length >= maxAttempts) return Math.ceil((recent[0] - cutoff) / 1000);
    recent.push(now);
    attempts.set(ip, recent);
    return 0;
  };
}
