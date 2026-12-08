/** Big text that fits its tile, a small heading and the credit: what every widget of the plugin paints. */
import type { Box, Graphics, RenderContext } from '@kiosko/sdk';

type Ctx = RenderContext<any, any>;

/** The biggest size (from `max` down to `min`) at which all of `text` fits in `w` × `h`, and its lines. Line breaks are kept. */
export function fitText(g: Graphics, ctx: Ctx, text: string, w: number, h: number, family: string, max: number, min = 9, lead = 1.22): { size: number; lines: string[] } {
  const paras = text.split('\n').map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const want = paras.join(' ').length;
  const wrap = (size: number) => {
    const out: string[] = [];
    let room = Math.max(1, Math.floor(h / (size * lead)));
    for (const p of paras) {
      if (room <= 0) break;
      const ls = ctx.kit.wrapLines(g, p, w, room, { size, family });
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
  let hi = Math.max(min, Math.min(Math.round(max), Math.floor((100 * w) / widest)));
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
  const font = { size, family: theme.fonts.sans, color: theme.colors.inkFaint };
  const line = lines.find((s) => kit.measureTracked(g, s, font) <= box.w) ?? kit.truncate(g, lines[lines.length - 1] ?? '', box.w, font);
  kit.drawTracked(g, line, box.x + box.w, box.y + box.h - Math.round(size * 0.3), { ...font, align: 'right' });
  return Math.round(size * 1.5);
}

/** A small heading at the top ("Did you know…", "Word of the day"). Returns the height it takes. */
export function drawHead(g: Graphics, ctx: Ctx, text: string, box: Box = ctx.box): number {
  const { kit, theme } = ctx;
  const size = Math.round(Math.max(9, Math.min(20, box.h * 0.075)));
  kit.drawTracked(g, kit.truncate(g, text, box.w, { size, family: theme.fonts.sans, smallCaps: true, tracking: 0.6 }), box.x, box.y + size, { size, family: theme.fonts.sans, color: theme.colors.inkDim, smallCaps: true, tracking: 0.6 });
  return Math.round(size * 1.7);
}

/** Lines of text from (x, top), `size` apart by `lead`. */
export function drawLines(g: Graphics, ctx: Ctx, lines: string[], x: number, top: number, size: number, family: string, color: string, lead = 1.22): number {
  lines.forEach((l, i) => ctx.kit.drawTracked(g, l, x, top + size * (0.92 + i * lead), { size, family, color }));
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
