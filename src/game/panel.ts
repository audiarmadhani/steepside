import type { Press } from "./controls";

export interface Row { label: string; value?: () => string; colour?: () => string | null; shut?: () => boolean; change?: (way: number) => void; act?: () => void; minor?: boolean; note?: () => string }
export interface Page { name: string; title?: string; lead?: () => string; table?: () => string; tableKind?: string; rows: Row[]; note?: () => string; back?: () => void; right?: boolean }
const el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T;
/** The one menu panel. It shows a page of rows, worked by keys, pad or mouse. */
export class Panel {
  private root = el("#menu"); private list = el("#panel ul"); private at = 0; get row() { return this.page?.rows[this.at]?.label ?? ""; } page: Page | null = null; onMove: () => void = () => {}; onAct: () => void = () => {};
  open(p: Page, at = 0) { this.page = p; this.at = at; this.root.className = `on ${p.name}${p.right ? " right" : ""}`; this.draw(true); }
  close() { this.page = null; this.root.classList.remove("on"); }
  /** Draws again after something it shows has changed. */
  draw(fresh = false) {
    const p = this.page; if (!p) return; el("#panel h2").textContent = p.title ?? ""; el("#panel .lead").textContent = p.lead?.() ?? ""; const t = el("#panel .table"); t.className = `table ${p.tableKind ?? ""}`; t.innerHTML = p.table?.() ?? "";
    if (fresh) { this.list.replaceChildren(...p.rows.map((r, i) => { const li = document.createElement("li"); li.setAttribute("role", "menuitem"); li.tabIndex = -1; if (r.minor) li.className = "minor"; li.append(r.label); const s = document.createElement("span"); li.append(s); li.onpointermove = () => this.go(i); li.onclick = (e) => { this.go(i); if (r.act) this.act(); else if (r.change) { const b = s.getBoundingClientRect(); this.turn(e.clientX < b.left + b.width / 2 ? -1 : 1); } }; return li; })); }
    p.rows.forEach((r, i) => { const li = this.list.children[i] as HTMLElement, s = li.querySelector("span")!; li.classList.toggle("on", i === this.at); if (i === this.at && li !== document.activeElement) li.focus({ preventScroll: true }); const c = r.colour?.(); s.replaceChildren(); if (c) { const d = document.createElement("i"); d.style.background = c; s.append(d); } const v = r.value?.(); if (v) s.append(v); s.classList.toggle("shut", !!r.shut?.()); });
    el("#panel .note").innerHTML = p.rows[this.at]?.note?.() || p.note?.() || "";
  }
  private go(i: number) { if (i === this.at) return; this.at = i; this.onMove(); this.draw(); }
  private act() { const r = this.page?.rows[this.at]; if (r?.act) { this.onAct(); r.act(); } else if (r?.change) this.turn(1); }
  private turn(way: number) { const r = this.page?.rows[this.at]; if (r?.change) { r.change(way); this.onMove(); this.draw(); } }
  press(k: Press) { const p = this.page; if (!p) return; const n = p.rows.length; if (k === "up") this.go((this.at + n - 1) % n); else if (k === "down") this.go((this.at + 1) % n); else if (k === "left") this.turn(-1); else if (k === "right") this.turn(1); else if (k === "ok") this.act(); else if (k === "cancel" || k === "pause") p.back?.(); }
}
