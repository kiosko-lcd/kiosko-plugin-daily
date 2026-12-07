/**
 * One of each a day: what a widget showed today is kept in the plugin's
 * cache folder, so a restart or a second screen shows the same and asks
 * nothing again. A new day asks once, early; a failure keeps yesterday's and
 * asks again in a while.
 */
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The local day of a moment, `YYYY-MM-DD`. */
export function localDay(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The day before, `YYYY-MM-DD`. */
export function dayBefore(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return localDay(d.getTime());
}

/** After a failure, before asking again. */
export const RETRY_MS = 20 * 60_000;

interface Entry<T> {
  day: string;
  value: T | null;
  /** A failure: when it may be asked again. */
  retryAt?: number;
}

/**
 * Today's value of `key` (a kind and its options): kept, or got with `get`
 * once. While `get` fails, the last value of an earlier day is given (and
 * the error only when there is none).
 */
export async function daily<T>(cacheDir: string, key: string, now: number, get: () => Promise<T>): Promise<{ value: T; day: string }> {
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, `${key.replace(/[^a-z0-9-]+/gi, '_')}.json`);
  let kept: Entry<T> | null = null;
  try {
    kept = JSON.parse(readFileSync(file, 'utf8')) as Entry<T>;
  } catch {
    /* none yet */
  }
  const day = localDay(now);
  if (kept?.day === day && kept.value !== null && kept.retryAt === undefined) return { value: kept.value, day };
  if (kept?.retryAt !== undefined && now < kept.retryAt && kept.value !== null) return { value: kept.value, day: kept.day };
  try {
    const value = await get();
    write(file, { day, value });
    return { value, day };
  } catch (err) {
    if (kept?.value != null) {
      write(file, { ...kept, retryAt: now + RETRY_MS });
      return { value: kept.value, day: kept.day };
    }
    throw err;
  }
}

function write(file: string, e: Entry<unknown>): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(e));
  renameSync(tmp, file);
}

/** Forgets what no widget asked for in a week (keys of options no longer used). */
export function tidy(cacheDir: string, now: number): void {
  try {
    for (const f of readdirSync(cacheDir)) {
      if (!f.endsWith('.json')) continue;
      try {
        const e = JSON.parse(readFileSync(join(cacheDir, f), 'utf8')) as Entry<unknown>;
        if (Date.parse(`${e.day}T12:00:00`) < now - 7 * 86_400_000) unlinkSync(join(cacheDir, f));
      } catch {
        /* someone else's or broken: leave it */
      }
    }
  } catch {
    /* no folder yet */
  }
}
