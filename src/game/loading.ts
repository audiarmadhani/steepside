import { ImageLoader } from "three";

declare const SIZES: Record<string, number>;
/** Filled in by vite.config.ts. Without it the sizes are guessed. */
const size = (name: string) => (typeof SIZES === "undefined" ? undefined : SIZES[name]) ?? 250000;
const el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A file that could not be had, after three tries. */
class Missing extends Error {}

const real = window.fetch.bind(window), OURS = /\/((?:sky|riders|tex|props|courses)\/[^/?#]+)$/;
/** Bytes that have arrived, and bytes asked for, since the last course was opened. */
const sum = { got: 0, all: 0 };
/** One whole file. Gives up when nothing has come in for twenty seconds. */
async function whole(what: RequestInfo | URL, how: RequestInit | undefined, name: string, tell: (n: number) => void): Promise<Response> {
  const stop = new AbortController(); let idle = 0; const alive = () => { clearTimeout(idle); idle = window.setTimeout(() => stop.abort(), 20000); }; alive();
  try {
    const r = await real(what, { ...how, signal: stop.signal }), type = r.headers.get("content-type") ?? "";
    // Many servers answer with the start page when a file isn't there.
    if (!r.ok || type.startsWith("text/html")) throw new Missing(`${name}: ${r.status}`); if (!r.body) return r; const parts: BlobPart[] = [], from = r.body.getReader();
    for (;;) { const { done, value } = await from.read(); if (done) break; alive(); parts.push(value); tell(value.length); } return new Response(new Blob(parts, { type }), { status: 200, headers: { "content-type": type } });
  } finally { clearTimeout(idle); }
}
async function steady(what: RequestInfo | URL, how?: RequestInit): Promise<Response> {
  const name = OURS.exec(what instanceof Request ? what.url : String(what))?.[1]; if (!name) return real(what, how); const big = size(name); sum.all += big;
  for (let go = 1; ; go++) { let got = 0; try { const r = await whole(what, how, name, (n) => { got += n; sum.got += n; }); sum.got += big - got; return r; } catch (e) { sum.got -= got; if (go > 2) throw e instanceof Missing ? e : new Missing(`${name}: ${e}`); await wait(500 * go * go); } }
}
/** From here on every file of the game, whoever asks for it, is tried three times and counted. */
window.fetch = steady; const plain = ImageLoader.prototype.load;
ImageLoader.prototype.load = function (url, done, progress, fail) { if (!OURS.test(url)) return plain.call(this, url, done, progress, fail); const i = new Image(); steady(url).then((r) => r.blob()).then((b) => { const u = URL.createObjectURL(b); i.onload = () => { URL.revokeObjectURL(u); done?.(i); }; i.onerror = (e) => fail?.(e); i.src = u; }).catch((e) => fail?.(e)); return i; };

const box = el("#load"), bar = el("#load i"), text = el("#load p"), button = el<HTMLButtonElement>("#load button"); let failed = false, tick = 0, shown = 0;
const draw = (t: string, k: number) => { if (failed) return; text.textContent = t; shown = Math.max(shown, k); bar.style.transform = `scaleX(${shown.toFixed(3)})`; }, mb = (n: number) => (n / 1e6).toFixed(0);
/** The orange screen: how far along things are, and what to do when they stop. */
export const loading = {
  show(name: string) { shown = 0; draw(name, 0); box.classList.remove("gone"); },
  /** The steps of building a course, from 0 to 1. The files come first and take most of the bar. */
  note(t: string, k: number) {
    clearInterval(tick); if (k > 0.1) { draw(t, 0.65 + ((k - 0.4) / 0.6) * 0.35); return; }
    sum.got = sum.all = 0; draw("Loading", 0.02); tick = window.setInterval(() => { if (sum.all > 1e6) draw(`Loading, ${mb(Math.min(sum.got, sum.all))} of ${mb(sum.all)} MB`, 0.02 + 0.6 * Math.min(1, sum.got / sum.all)); }, 120);
  },
  done() { clearInterval(tick); if (!failed) box.classList.add("gone"); },
  fail(title: string, more: string, label = "Try again") { clearInterval(tick); failed = true; box.classList.remove("gone"); box.classList.add("failed"); text.innerHTML = `<b>${title}</b><br>${more}`; button.textContent = label; button.hidden = false; button.onclick = () => location.reload(); button.focus(); },
  get failed() { return failed; },
};
/** Does something the game can't go on without. If it fails, says so and never comes back. */
export async function must<T>(job: () => T | Promise<T>): Promise<T> {
  try { return await job(); } catch (e) {
    console.error(e); const m = String((e as Error)?.message ?? e);
    if (/webgl|context/i.test(m)) loading.fail("This browser can't draw the game.", "It needs WebGL 2. Try a recent Chrome, Edge, Firefox or Safari with graphics acceleration switched on.");
    else if (e instanceof Missing || /fetch|import|network/i.test(m) || !navigator.onLine) loading.fail("Couldn't load the game.", "Check your connection."); else loading.fail("Something went wrong.", "Trying again usually helps.");
    return new Promise<T>(() => {});
  }
}
