import { AppError } from '../utils/AppError.js';

/**
 * Per-account sign-in slowdown (5D-2 finding A-1, risk R-23, Stage 5E).
 *
 * The per-IP limit (middleware/rateLimits.js) stops one computer from guessing; this stops many computers guessing
 * ONE account's password. It counts wrong passwords per email address (also for addresses without an account, so
 * the answers never reveal which addresses exist):
 *   - the first FREE_FAILURES wrong passwords within 15 minutes change nothing;
 *   - after that the account must wait before the next try: 15 s, 30 s, 1 min … doubling, at most 15 minutes;
 *   - while it waits, the password is not even checked, so waiting tries teach an attacker nothing;
 *   - it never locks anyone out: after the wait the right password always works, and a success clears the count.
 *
 * Counts live in memory: one API process in production (A-3); a restart simply starts the counts again. The number
 * of remembered addresses is capped, so a flood of made-up addresses cannot fill the memory.
 */
export const LOGIN_THROTTLE = Object.freeze({
  freeFailures: 5,
  windowMs: 15 * 60 * 1000,
  firstWaitMs: 15 * 1000,
  maxWaitMs: 15 * 60 * 1000,
  maxEntries: 50000,
});

/** "45 seconds", "1 minute", "4 minutes" — the wait in words, rounded up. */
export function waitInWords(ms) {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/**
 * @param {{ now?: () => number, limits?: Partial<typeof LOGIN_THROTTLE> }} [options] a clock and limits for tests
 */
export function createLoginThrottle({ now = () => Date.now(), limits = {} } = {}) {
  const config = { ...LOGIN_THROTTLE, ...limits };
  let clock = now;
  /** email → { failures, lastFailureAt, waitUntil } (Map order = oldest first, for the cap) */
  const entries = new Map();
  const keyOf = (email) =>
    String(email ?? '')
      .trim()
      .toLowerCase();

  /**
   * The entry, or null once it has run out: 15 quiet minutes after the last failure AND after the wait ended.
   * (Ending at the wait itself would let someone who simply waits every time start again with free tries.)
   */
  function current(key, t) {
    const entry = entries.get(key);
    if (!entry) return null;
    if (t - entry.lastFailureAt >= config.windowMs && t - entry.waitUntil >= config.windowMs) {
      entries.delete(key);
      return null;
    }
    return entry;
  }

  return {
    /** Throws 429 LOGIN_SLOWED while this account must wait. Call BEFORE checking the password. */
    check(email) {
      const t = clock();
      const entry = current(keyOf(email), t);
      if (entry && t < entry.waitUntil) {
        const waitMs = entry.waitUntil - t;
        throw new AppError(
          429,
          'LOGIN_SLOWED',
          `Too many wrong passwords for this account. Please wait ${waitInWords(waitMs)} and try again.`,
          { retryAfterSeconds: Math.ceil(waitMs / 1000) },
        );
      }
    },

    /** A wrong password (or an unknown address): count it, and set the wait once the free tries are used up. */
    recordFailure(email) {
      const key = keyOf(email);
      const t = clock();
      const entry = current(key, t) ?? { failures: 0, lastFailureAt: t, waitUntil: 0 };
      entry.failures += 1;
      entry.lastFailureAt = t;
      const extra = entry.failures - config.freeFailures;
      if (extra > 0) entry.waitUntil = t + Math.min(config.firstWaitMs * 2 ** (extra - 1), config.maxWaitMs);
      entries.delete(key); // re-insert: the newest entries stay, the oldest go first when the cap is reached
      entries.set(key, entry);
      while (entries.size > config.maxEntries) entries.delete(entries.keys().next().value);
    },

    /** The right password: forget the failures. */
    recordSuccess(email) {
      entries.delete(keyOf(email));
    },

    /** Tests only: forget everything, or use a pretend clock. */
    reset() {
      entries.clear();
    },
    useClock(fn) {
      clock = fn ?? now;
    },
    get size() {
      return entries.size;
    },
  };
}

/** The one throttle of this API process. */
export const loginThrottle = createLoginThrottle();
