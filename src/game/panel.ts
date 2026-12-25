import type { Press } from "./controls";

export interface Row { label: string; value?: () => string; colour?: () => string | null; shut?: () => boolean; change?: (way: number) => void; act?: () => void; minor?: boolean; note?: () => string }
export interface Page {
  name: string; title?: string; lead?: () => string; table?: () => string; tableKind?: string; rows: Row[]; note?: () => string; back?: () => void; right?: boolean;
  /** Left and right on a row that has nothing to change, and the shoulder buttons everywhere. */
  turn?: (way: number) => void;
  /** Small pictures beside the panel, and what a click on one does. */
  strip?: () => string; pick?: (i: number) => void;
}
const el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T;
/** The one menu panel. It shows a page of rows, worked by keys, pad or mouse. */
export class Panel {
  private root = el("#menu"); private box = el("#panel"); private list = el("#panel ul"); private table = el("#panel .table"); private strip = el("#strip"); private at = 0; private shown = new Map<HTMLElement, string>(); private soft = 0; private hard = 0; private timer = 0;
  get row() { return this.page?.rows[this.at]?.label ?? ""; } page: Page | null = null; onMove: () => void = () => {}; onAct: () => void = () => {};
  constructor() { this.table.onscroll = () => this.more(); addEventListener("resize", () => this.more()); this.strip.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]"), p = this.page; if (!b || !p?.pick) return; p.pick(+b.dataset.i!); if (this.page === p) { this.onMove(); this.draw(); } }; }
  open(p: Page, at = 0) { this.page = p; this.at = Math.min(at, p.rows.length - 1); this.root.className = `on ${p.name}${p.right ? " right" : ""}`; this.soft = this.hard = 0; this.root.classList.remove("held"); clearTimeout(this.timer); this.draw(true); this.table.scrollTop = 0; this.more(); this.box.classList.remove("fresh"); void this.box.offsetWidth; this.box.classList.add("fresh"); }
  close() { this.page = null; this.root.classList.remove("on"); }
  /** For a page that opens in the middle of the action: nothing can be chosen for a moment, and longer with buttons that also ride. */
  hold(soft = 1.5, hard = 0.6) { const t = performance.now(); this.soft = t + soft * 1000; this.hard = t + hard * 1000; this.root.classList.add("held"); this.timer = window.setTimeout(() => this.root.classList.remove("held"), hard * 1000); }
  private set(e: HTMLElement, html: string) { if (this.shown.get(e) !== html) { this.shown.set(e, html); e.innerHTML = html; } }
  /** Draws again after something it shows has changed. */
  draw(fresh = false) {
    const p = this.page; if (!p) return; this.set(el("#panel h2"), p.title ?? ""); this.set(el("#panel .lead"), p.lead?.() ?? ""); this.table.className = `table ${p.tableKind ?? ""}`; this.set(this.table, p.table?.() ?? ""); this.set(this.strip, p.strip?.() ?? "");
    if (fresh) this.list.replaceChildren(...p.rows.map((r, i) => {
      const li = document.createElement("li"), s = document.createElement("span"), v = document.createElement("em"), arrow = (way: number) => { const b = document.createElement("b"); b.textContent = way < 0 ? "◂" : "▸"; b.onclick = (e) => { e.stopPropagation(); this.go(i); this.turn(way); }; return b; };
      li.setAttribute("role", "menuitem"); li.tabIndex = 0; if (r.minor) li.className = "minor"; li.append(r.label); if (r.change) { li.classList.add("turns"); s.append(arrow(-1), v, arrow(1)); } else s.append(v); li.append(s); li.onpointermove = li.onfocus = () => this.go(i); li.onclick = () => { this.go(i); if (r.act) this.act(false); }; return li;
    }));
    p.rows.forEach((r, i) => { const li = this.list.children[i] as HTMLElement, s = li.querySelector("span")!, e = li.querySelector("em")!, v = r.value?.() ?? "", c = r.colour?.(); li.classList.toggle("on", i === this.at); if (i === this.at && li !== document.activeElement) li.focus({ preventScroll: true }); e.replaceChildren(); if (c) { const d = document.createElement("i"); d.style.background = c; e.append(d); } e.append(v); s.hidden = !v && !r.change; s.classList.toggle("shut", !!r.shut?.()); if (v) li.setAttribute("aria-label", `${r.label}: ${v}`); });
    this.set(el("#panel .note"), p.rows[this.at]?.note?.() || p.note?.() || ""); this.more();
  }
  /** The lower edge of a long list fades while there is more below it. */
  private more() { const t = this.table; t.toggleAttribute("data-more", t.scrollTop + t.clientHeight < t.scrollHeight - 4); }
  private go(i: number) { if (i === this.at) return; this.at = i; this.onMove(); this.draw(); }
  private act(soft: boolean) { if (performance.now() < (soft ? this.soft : this.hard)) return; const r = this.page?.rows[this.at]; if (r?.act) { this.onAct(); r.act(); } else if (r?.change) this.turn(1); }
  private turn(way: number) { const p = this.page, f = p?.rows[this.at]?.change ?? p?.turn; if (f) { f(way); this.onMove(); this.draw(); } }
  press(k: Press, soft = false) {
    const p = this.page; if (!p) return; const n = p.rows.length, up = k === "up" ? -1 : k === "down" ? 1 : 0;
    // A page with one row and a long list scrolls instead.
    if (up && n === 1 && this.table.scrollHeight > this.table.clientHeight + 2) { this.table.scrollBy({ top: up * 90, behavior: "smooth" }); return; }
    if (up) this.go((this.at + n + up) % n); else if (k === "left") this.turn(-1); else if (k === "right") this.turn(1); else if (k === "prev" || k === "next") { if (p.turn) { p.turn(k === "prev" ? -1 : 1); this.onMove(); this.draw(); } }
    else if (k === "ok") this.act(soft); else if (performance.now() >= (soft ? this.soft : this.hard)) p.back?.();
  }
}
