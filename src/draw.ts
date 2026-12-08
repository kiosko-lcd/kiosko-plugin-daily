/** Big text that fits its tile, a small heading and the credit: what every widget of the plugin paints. */
import type { Box, Graphics, RenderContext } from '@kiosko/sdk';

type Ctx = RenderContext<any, any>;
type TextOpts = Parameters<Ctx['kit']['drawTracked']>[4];

/**
 * How far a text's ink goes past where the kit puts it, in whole pixels: its
 * first letter before its start (a "T" or an "A" in some fonts) and its last
 * one past its width (a bold "t"). Measured with the font that paints it, as
 * each system paints with its own, and rounded up.
 */
export function overhang(g: Graphics, kit: Ctx['kit'], text: string, o: TextOpts): { left: number; right: number } {
  const chars = [...text];
  if (!chars.length) return { left: 0, right: 0 };
  const small = o.smallCaps === true && !kit.hasCjk(text);
  const measure = (ch: string) => {
    const lower = small && ch !== ch.toUpperCase() && ch === ch.toLowerCase();
    g.font = `${lower ? o.size * (o.capRatio ?? 0.76) : o.size}px "${o.family}"`;
    return g.measureText(small ? ch.toUpperCase() : ch);
  };
  g.save();
  const first = measure(chars[0]!);
  const last = measure(chars.at(-1)!);
  g.restore();
  return { left: Math.max(0, Math.ceil(first.actualBoundingBoxLeft)), right: Math.max(0, Math.ceil(last.actualBoundingBoxRight - last.width)) };
}

/**
 * A text from `x` (or, right-aligned, up to `x`), cut to `max` wide by its
 * ink rather than its advance, so a text on the tile's edge paints nothing
 * past it whatever the font.
 */
export function drawFitted(g: Graphics, kit: Ctx['kit'], text: string, x: number, y: number, max: number, o: TextOpts): number {
  const whole = overhang(g, kit, text, o);
  const shown = kit.truncate(g, text, Math.max(0, max - whole.left - whole.right), o);
  const ink = shown === text ? whole : overhang(g, kit, shown, o);
  return kit.drawTracked(g, shown, o.align === 'right' ? x - ink.right : x + ink.left, y, o);
}

/** Per font and size, how far each character's ink reaches before its start and past its width. */
const reaches = new Map<string, { left: number; right: number }>();

/** How far the ink of any of `text`'s characters reaches, at most, on each side, in whole pixels. */
export function inkReach(g: Graphics, text: string, family: string, size: number): { left: number; right: number } {
  if (reaches.size > 20_000) reaches.clear();
  let left = 0;
  let right = 0;
  g.save();
  g.font = `${size}px "${family}"`;
  for (const ch of new Set(text)) {
    if (/\s/.test(ch)) continue;
    const key = `${family}\u0000${size}\u0000${ch}`;
    let r = reaches.get(key);
    if (!r) {
      const m = g.measureText(ch);
      reaches.set(key, (r = { left: Math.max(0, m.actualBoundingBoxLeft), right: Math.max(0, m.actualBoundingBoxRight - m.width) }));
    }
    left = Math.max(left, r.left);
    right = Math.max(right, r.right);
  }
  g.restore();
  return { left: Math.ceil(left), right: Math.ceil(right) };
}

/** The biggest size (from `max` down to `min`) at which all of `text` fits in `w` × `h`, and its lines. Line breaks are kept. */
export function fitText(g: Graphics, ctx: Ctx, text: string, w: number, h: number, family: string, max: number, min = 9, lead = 1.22): { size: number; lines: string[] } {
  const paras = text.split('\n').map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const all = paras.join(' ');
  const want = all.length;
  const wrap = (size: number) => {
    const out: string[] = [];
    let room = Math.max(1, Math.floor(h / (size * lead)));
    // Narrower by how far the letters' ink can reach past them (see drawLines).
    const ink = inkReach(g, all, family, size);
    for (const p of paras) {
      if (room <= 0) break;
      const ls = ctx.kit.wrapLines(g, p, w - ink.left - ink.right, room, { size, family });
      out.push(...ls);
      room -= ls.length;
    }
    return out;
  };
  const fits = (lines: string[]) => lines.join(' ').length >= want - 1;
  // The largest size that fits, by halves: smaller text never fits worse.
  // No word cut in two: no larger than the size at which the widest word fills the width (CJK runs wrap anywhere).
  const words = paras.join(' ').split(' ').filter((x) => !/[\u3000-\u9fff\uff00-\uffef]/.test(x));
  const widest = Math.max(1, ...words.map((x) => ctx.kit.measureTracked(g, x, { size: 100, family })));
  let lo = min;
  let hi = Math.max(min, Math.min(Math.round(max), Math.floor((100 * (w - 2)) / widest)));
  if (fits(wrap(hi))) lo = hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fits(wrap(mid))) lo = mid;
    else hi = mid;
  }
  return { size: lo, lines: wrap(lo) };
}

/** The credit, small at the foot, right-aligned: the longest of `lines` that fits. Returns the height it takes. */
export function drawCredit(g: Graphics, ctx: Ctx, lines: string[]): number {
  const { box, kit, theme } = ctx;
  const size = Math.round(Math.max(9, Math.min(16, box.h * 0.06, box.w * 0.035)));
  const font = { size, family: theme.fonts.sans, color: theme.colors.inkFaint, align: 'right' as const };
  const inks = (s: string) => {
    const o = overhang(g, kit, s, font);
    return kit.measureTracked(g, s, font) + o.left + o.right;
  };
  drawFitted(g, kit, lines.find((s) => inks(s) <= box.w) ?? lines[lines.length - 1] ?? '', box.x + box.w, box.y + box.h - Math.round(size * 0.3), box.w, font);
  return Math.round(size * 1.5);
}

/** A small heading at the top ("Did you know…", "Word of the day"). Returns the height it takes. */
export function drawHead(g: Graphics, ctx: Ctx, text: string, box: Box = ctx.box): number {
  const { kit, theme } = ctx;
  const size = Math.round(Math.max(9, Math.min(20, box.h * 0.075)));
  drawFitted(g, kit, text, box.x, box.y + size, box.w, { size, family: theme.fonts.sans, color: theme.colors.inkDim, smallCaps: true, tracking: 0.6 });
  return Math.round(size * 1.7);
}

/**
 * Lines of text from (x, top), `size` apart by `lead`: moved in together by
 * how far a letter's ink can reach before its start, so that, wrapped by
 * `fitText`, none paints outside its box.
 */
export function drawLines(g: Graphics, ctx: Ctx, lines: string[], x: number, top: number, size: number, family: string, color: string, lead = 1.22): number {
  const dx = inkReach(g, lines.join(''), family, size).left;
  lines.forEach((l, i) => ctx.kit.drawTracked(g, l, x + dx, top + size * (0.92 + i * lead), { size, family, color }));
  return lines.length * size * lead;
}

/**
 * Shown or hidden, the second part (a punchline, an answer): after a tap
 * (`view: 'answer'`), or by the clock, `revealMs` of the first part then
 * 15 s of the second, over and over. 0: only with a tap.
 */
export const STEP_MS = 15_000;
export function revealed(view: unknown, revealMs: number, now: number): boolean {
  if (view === 'answer') return true;
  if (!revealMs) return false;
  const first = Math.max(1, Math.round(revealMs / STEP_MS));
  return Math.floor(now / STEP_MS) % (first + 1) === first;
}

/** When `revealed` by the clock next changes (the second part shows or hides), after `now`. */
export function nextReveal(revealMs: number, now: number): number {
  const first = Math.max(1, Math.round(revealMs / STEP_MS));
  const step = Math.floor(now / STEP_MS);
  const pos = step % (first + 1);
  return (pos < first ? step - pos + first : step + 1) * STEP_MS;
}
