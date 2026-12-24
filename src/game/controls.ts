import { noInput, type Input } from "../sim/skater";

const KEYS: Record<string, string> = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "jump", KeyJ: "flip", KeyK: "grab", KeyL: "grind", ShiftLeft: "boost", ShiftRight: "boost", KeyQ: "shoveL", KeyE: "shoveR", KeyC: "back", KeyR: "reset", Escape: "pause", KeyP: "pause", Enter: "ok" };
export type Press = "left" | "right" | "up" | "down" | "ok" | "cancel" | "pause";
/** Keyboard and gamepad, turned into the same buttons. */
export class Controls {
  readonly input: Input = noInput(); back = false; again = false; pad = false; private held = new Set<string>(); private wait = false; private was: boolean[] = []; private stick = ""; private x = 0; onPress: (p: Press) => void = () => {}; onAny: () => void = () => {};
  constructor() {
    addEventListener("keydown", (e) => { const k = KEYS[e.code]; if (k === undefined || e.metaKey || e.ctrlKey) return; if ((e.target as HTMLElement)?.tagName === "INPUT") return; e.preventDefault(); this.pad = false; this.onAny(); if (e.repeat) return; this.held.add(e.code); if (["left", "right", "up", "down", "ok"].includes(k)) this.onPress(k as Press); if (k === "jump") this.onPress("ok"); if (k === "pause") this.onPress("pause"); });
    addEventListener("keyup", (e) => { this.held.delete(e.code); }); addEventListener("blur", () => this.held.clear());
  }
  /** Forgets a held jump, so choosing something in a menu doesn't also make the rider jump. */
  release() { for (const c of this.held) if (KEYS[c] === "jump") this.held.delete(c); this.wait = true; }
  read(dt: number): Input {
    const i = this.input, h = (k: string) => { for (const c of this.held) if (KEYS[c] === k) return true; return false; }, x = (h("right") ? 1 : 0) - (h("left") ? 1 : 0); this.x += (x - this.x) * Math.min(1, dt * (x ? 9 : 16)); i.x = Math.abs(this.x) < 0.02 ? 0 : this.x; i.y = (h("up") ? 1 : 0) - (h("down") ? 1 : 0); i.jump = h("jump"); i.flip = h("flip"); i.grab = h("grab"); i.grind = h("grind"); i.boost = h("boost"); i.shoveL = h("shoveL"); i.shoveR = h("shoveR"); this.back = h("back"); this.again = h("reset");
    const p = [...navigator.getGamepads()].find((g) => g?.connected && g.mapping === "standard"); if (!p) return i; const b = p.buttons.map((q) => q.pressed || q.value > 0.4), hit = (n: number) => b[n] && !this.was[n], dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
    let ax = dead(p.axes[0]), ay = -dead(p.axes[1]); if (b[14]) ax = -1; if (b[15]) ax = 1; if (b[12]) ay = 1; if (b[13]) ay = -1; if (ax || ay || b.some(Boolean)) { this.pad = true; if (b.some((v, n) => v && !this.was[n])) this.onAny(); } if (ax) i.x = ax; if (ay) i.y = ay; if (b[7]) i.y = Math.max(i.y, 1); if (b[6]) i.y = -1;
    if (!b[0]) this.wait = false; i.jump ||= b[0] && !this.wait; i.flip ||= b[2]; i.grab ||= b[1]; i.grind ||= b[3]; i.boost ||= b[10] || b[11]; i.shoveL ||= b[4]; i.shoveR ||= b[5]; this.back ||= b[8];
    const way = Math.abs(ax) > 0.6 ? (ax < 0 ? "left" : "right") : Math.abs(ay) > 0.6 ? (ay > 0 ? "up" : "down") : ""; if (way && way !== this.stick) this.onPress(way as Press); this.stick = way; if (hit(0)) this.onPress("ok"); if (hit(1)) this.onPress("cancel"); if (hit(9)) this.onPress("pause"); this.was = b; return i;
  }
  /** A short buzz on pads that can. */
  buzz(strong: number, ms: number) { const p = [...navigator.getGamepads()].find((g) => g?.connected); (p as unknown as { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } })?.vibrationActuator?.playEffect("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.7 }).catch(() => {}); }
}
