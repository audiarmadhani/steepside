import { noInput, type Input } from "../sim/skater";

const KEYS: Record<string, string> = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "jump", KeyJ: "flip", KeyK: "grab", KeyL: "grind", ShiftLeft: "boost", ShiftRight: "boost", KeyQ: "shoveL", KeyE: "shoveR", KeyC: "back", KeyR: "reset", Escape: "pause", KeyP: "pause", Enter: "ok" };
export type Press = "left" | "right" | "up" | "down" | "ok" | "cancel" | "pause" | "prev" | "next";
/** What the buttons are called: on the keyboard by place, on a gamepad by what is printed there. */
const NAMES = { left: ["KeyA", "◂", "◂"], right: ["KeyD", "▸", "▸"], steer: ["", "Left stick", "Left stick"], tuck: ["KeyW", "RT", "R2"], brake: ["KeyS", "LT", "L2"], jump: ["Space", "A", "✕"], flip: ["KeyJ", "X", "□"], grab: ["KeyK", "B", "○"], grind: ["KeyL", "Y", "△"], boost: ["Shift", "RB", "R1"], shoveL: ["KeyQ", "LB", "L1"], shoveR: ["KeyE", "LB", "L1"], prev: ["KeyQ", "LB", "L1"], next: ["KeyE", "RB", "R1"], back: ["KeyC", "Select", "Share"], again: ["KeyR", "", ""], pause: ["Esc", "Start", "Options"], ok: ["Enter", "A", "✕"], cancel: ["Esc", "B", "○"] } as const;
export type Name = keyof typeof NAMES;
const DIRS = ["left", "right", "up", "down"];
type Pad = Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } };
/** Keyboard and gamepad, turned into the same buttons. */
export class Controls {
  readonly input: Input = noInput(); back = false; again = false; pad = false; private held = new Set<string>(); private wait = false; private was: boolean[] = []; private stick = ""; private x = 0; private sony = false; private there = false; private odd = ""; private letters: { get(code: string): string | undefined } | null = null;
  /** The direction being held in a menu, and when it counts again. */
  private repeat: { way: Press; code: string; next: number } | null = null;
  /** `soft` is a button that also does something while riding, so it may have been meant for that. */
  onPress: (p: Press, soft: boolean) => void = () => {};
  /** Any key or button at all. Returns true if that was all it was for. */
  onAny: () => boolean | void = () => {};
  /** Which side somebody to shove is on, 1 for the right. A gamepad has one button for both sides. */
  side: () => number = () => 0; private arm = 0;
  /** The gamepad in use is gone; or one is there that can't be used. */
  onLost: () => void = () => {}; onOdd: () => void = () => {};
  constructor() {
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; const k = KEYS[e.code]; if (k !== undefined) e.preventDefault(); if (e.repeat) return; this.pad = false; if (k !== undefined) this.held.add(e.code); if (this.onAny() || k === undefined) return;
      if (DIRS.includes(k)) { this.repeat = { way: k as Press, code: e.code, next: performance.now() + 350 }; this.onPress(k as Press, false); } else if (k === "ok" || k === "pause") this.onPress(k, false); else if (k === "jump") this.onPress("ok", true); else if (k === "shoveL") this.onPress("prev", true); else if (k === "shoveR") this.onPress("next", true);
    });
    addEventListener("keyup", (e) => { this.held.delete(e.code); if (this.repeat?.code === e.code) this.repeat = null; }); addEventListener("blur", () => { this.held.clear(); this.repeat = null; });
    addEventListener("gamepaddisconnected", () => this.look()); addEventListener("gamepadconnected", () => this.look());
    // Letters differ from country to country, the places of the keys don't.
    const k = (navigator as unknown as { keyboard?: { getLayoutMap?(): Promise<{ get(code: string): string | undefined }> } }).keyboard; k?.getLayoutMap?.().then((m) => { this.letters = m; }, () => {});
  }
  /** The name of a button on whatever was used last. */
  name(n: Name): string { const [code, xbox, sony] = NAMES[n]; if (this.pad) return this.sony ? sony : xbox; const l = this.letters?.get(code); return l && l.trim() ? l.toUpperCase() : code.replace(/^Key/, ""); }
  key(...n: Name[]): string { return n.map((q) => `<kbd>${this.name(q)}</kbd>`).join(" "); }
  /** Forgets a held jump, so choosing something in a menu doesn't also make the rider jump, and a held direction, so it doesn't run through the next menu. */
  release() { for (const c of this.held) if (KEYS[c] === "jump") this.held.delete(c); this.wait = true; this.repeat = null; }
  private find(): Pad | undefined { return [...navigator.getGamepads()].find((g) => g?.connected && g.mapping === "standard") as Pad | undefined; }
  private look() { const p = this.find(); if (!p && this.there) { this.there = false; if (this.pad) { this.pad = false; this.was = []; this.stick = ""; if (this.repeat?.code === "pad") this.repeat = null; this.onLost(); } } if (p && !this.there) { this.there = true; this.sony = /054c|dualshock|dualsense|playstation/i.test(p.id); } const odd = p ? undefined : [...navigator.getGamepads()].find((g) => g?.connected && g.mapping !== "standard"); if (odd && this.odd !== odd.id) { this.odd = odd.id; this.onOdd(); } else if (!odd) this.odd = ""; }
  read(dt: number): Input {
    const now = performance.now(); if (this.repeat && now >= this.repeat.next) { this.repeat.next = now + 90; this.onPress(this.repeat.way, false); }
    const i = this.input, h = (k: string) => { for (const c of this.held) if (KEYS[c] === k) return true; return false; }, x = (h("right") ? 1 : 0) - (h("left") ? 1 : 0); this.x += (x - this.x) * Math.min(1, dt * (x ? 9 : 16)); i.x = Math.abs(this.x) < 0.02 ? 0 : this.x; i.y = (h("up") ? 1 : 0) - (h("down") ? 1 : 0); i.jump = h("jump"); i.flip = h("flip"); i.grab = h("grab"); i.grind = h("grind"); i.boost = h("boost"); i.shoveL = h("shoveL"); i.shoveR = h("shoveR"); this.back = h("back"); this.again = h("reset");
    this.look(); const p = this.find(); if (!p) return i; const b = p.buttons.map((q) => q.pressed || q.value > 0.4), dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
    let ax = dead(p.axes[0]), ay = -dead(p.axes[1]); if (b[14]) ax = -1; if (b[15]) ax = 1; if (b[12]) ay = 1; if (b[13]) ay = -1; if (ax || ay || b.some(Boolean)) this.pad = true; const eaten = b.some((v, n) => v && !this.was[n]) && this.onAny(); if (ax) i.x = ax; if (ay) i.y = ay; if (b[7]) i.y = Math.max(i.y, 1); if (b[6]) i.y = -1;
    if (!b[0]) this.wait = false; i.jump ||= b[0] && !this.wait; i.flip ||= b[2]; i.grab ||= b[1]; i.grind ||= b[3]; i.boost ||= b[5] || b[10] || b[11]; if (!b[4]) this.arm = 0; else if (!this.arm) this.arm = this.side() || Math.sign(i.x) || 1; i.shoveL ||= this.arm < 0; i.shoveR ||= this.arm > 0; this.back ||= b[8];
    const way = (Math.abs(ax) > 0.6 ? (ax < 0 ? "left" : "right") : Math.abs(ay) > 0.6 ? (ay > 0 ? "up" : "down") : "") as Press | "", was = this.was, turned = way !== this.stick; this.was = b; this.stick = way; if (turned && this.repeat?.code === "pad") this.repeat = null; if (eaten) return i;
    // What a button leads to may already look at the buttons again, so they are noted down first.
    if (way && turned) { this.repeat = { way, code: "pad", next: performance.now() + 350 }; this.onPress(way, false); } const down = (n: number) => b[n] && !was[n]; if (down(0)) this.onPress("ok", true); if (down(1)) this.onPress("cancel", true); if (down(9)) this.onPress("pause", false); if (down(4)) this.onPress("prev", true); if (down(5)) this.onPress("next", true); return i;
  }
  /** A short buzz on pads that can. */
  buzz(strong: number, ms: number) { if (this.pad) this.find()?.vibrationActuator?.playEffect("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.7 }).catch(() => {}); }
}
