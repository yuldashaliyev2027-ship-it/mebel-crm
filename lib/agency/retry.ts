// Qayta urinish: vaqtinchalik xatolar (tarmoq, 429, 5xx) uchun eksponensial kechikish.

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "HttpError";
  }
}

export function isRetryable(e: unknown): boolean {
  if (e instanceof HttpError) return e.status === 429 || e.status >= 500;
  if (e instanceof Error) return /fetch failed|ECONNRESET|ETIMEDOUT|network|timeout/i.test(e.message);
  return false;
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: { retries?: number; baseMs?: number; sleep?: (ms: number) => Promise<void>; onRetry?: (e: unknown, attempt: number) => void } = {},
): Promise<T> {
  const retries = opts.retries ?? 3;
  const base = opts.baseMs ?? 500;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last: unknown;
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      last = e;
      if (attempt > retries || !isRetryable(e)) throw e;
      opts.onRetry?.(e, attempt);
      await sleep(base * 2 ** (attempt - 1));
    }
  }
  throw last;
}
