/**
 * One of each a day: what a widget showed today is kept in the plugin's
 * cache folder, so a restart or a second screen shows the same and asks
 * nothing again. A new day asks once, a minute after local midnight; a
 * failure keeps yesterday's and asks again in a while, and so does a
 * stand-in (a wiki whose page for today isn't written yet).
 */
import { HttpError } from '@kiosko/sdk';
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

/** When the next day is asked: a minute after the coming local midnight (summer time included). */
export function nextDayAt(now: number): number {
  const d = new Date(now);
  d.setHours(24, 1, 0, 0);
  return d.getTime();
}

/** After a failure, before asking again; twice as long after each failure in a row, up to `RETRY_MAX_MS`. */
export const RETRY_MS = 20 * 60_000;
export const RETRY_MAX_MS = 6 * 3_600_000;

interface Entry<T> {
  day: string;
  /** null: it failed with nothing to show. */
  value: T | null;
  /** Asked again from then: after a failure, or for a stand-in. */
  retryAt?: number;
  /** The value only stands in for today's (yesterday's page): asked again at `retryAt` and as soon as the day changes. */
  provisional?: boolean;
  /** Failures in a row, and the last one's message. */
  fails?: number;
  error?: string;
}

/** What `daily` gives: the value, the day it is of, and when to ask again. */
export interface Daily<T> {
  value: T;
  day: string;
  next: number;
}

/** What `get` can say about what it got. */
export interface Asking {
  /** Set it when the value only stands in for today's (yesterday's page): kept, and asked again in a while. */
  provisional: boolean;
}

/** Asks of the same key under way: two widgets (or the same widget with other options) wait for one answer. */
const running = new Map<string, Promise<Daily<unknown>>>();

/**
 * Today's value of `key` (a kind and its options): kept, or got with `get`
 * once. While `get` fails, the last value of an earlier day is given (and
 * the error only when there is none); either way it isn't asked again
 * before its time, so a source that keeps failing is asked every 20 min,
 * then less often, never every minute.
 */
export function daily<T>(cacheDir: string, key: string, now: number, get: (asking: Asking) => Promise<T>, signal?: AbortSignal): Promise<Daily<T>> {
  const file = join(cacheDir, `${key.replace(/[^a-z0-9-]+/gi, '_')}.json`);
  const under = running.get(file);
  if (under) return under as Promise<Daily<T>>;
  const p = ask(cacheDir, file, now, get, signal).finally(() => running.delete(file));
  running.set(file, p);
  return p;
}

async function ask<T>(cacheDir: string, file: string, now: number, get: (asking: Asking) => Promise<T>, signal: AbortSignal | undefined): Promise<Daily<T>> {
  mkdirSync(cacheDir, { recursive: true });
  const kept = readEntry<T>(file);
  const day = localDay(now);
  if (kept) {
    if (kept.day === day && kept.value !== null && kept.retryAt === undefined) return { value: kept.value, day, next: nextDayAt(now) };
    const newDay = kept.provisional && kept.day !== day;
    if (kept.retryAt !== undefined && now < kept.retryAt && !newDay) {
      if (kept.value !== null) return { value: kept.value, day: kept.day, next: kept.retryAt };
      throw new Error(`${kept.error ?? 'failed'} (asking again at ${new Date(kept.retryAt).toISOString()})`);
    }
  }
  const asking: Asking = { provisional: false };
  try {
    const value = await get(asking);
    if (asking.provisional) {
      const retryAt = Math.min(now + RETRY_MS, nextDayAt(now));
      write(file, { day, value, retryAt, provisional: true });
      return { value, day, next: retryAt };
    }
    write(file, { day, value });
    return { value, day, next: nextDayAt(now) };
  } catch (err) {
    // Given up by Kiosko (the tile went away, the screen paused): not the source's failure.
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
    const fails = (kept?.fails ?? 0) + 1;
    const wait = Math.min(RETRY_MS * 2 ** (fails - 1), RETRY_MAX_MS);
    const retryAt = Math.max(now + wait, err instanceof HttpError && err.retryAt ? err.retryAt : 0);
    const value = kept?.value ?? null;
    const error = err instanceof Error ? err.message : String(err);
    write(file, { day: value !== null ? kept!.day : day, value, retryAt, fails, error, ...(kept?.provisional && value !== null ? { provisional: true } : {}) });
    if (value !== null) return { value, day: kept!.day, next: retryAt };
    throw err;
  }
}

function readEntry<T>(file: string): Entry<T> | null {
  try {
    const e = JSON.parse(readFileSync(file, 'utf8')) as Entry<T>;
    if (!e || typeof e.day !== 'string' || !('value' in e)) return null;
    if (e.retryAt !== undefined && !Number.isFinite(e.retryAt)) return null;
    return e;
  } catch {
    return null;
  }
}

function write(file: string, e: Entry<unknown>): void {
  try {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(e));
    renameSync(tmp, file);
  } catch {
    /* a cache that can't be written is only a cache */
  }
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
