/** Pixels drawn, and pixels shown, per point of the window. The upscaler fills in the difference. */
export const SHARP: [number, number][] = [[0.7, 1.4], [0.8, 1.5], [0.9, 1.6], [1, 1.75], [1.1, 2], [1.25, 2], [1.5, 2]];
const LATE = 19.2, SOON = 7000;
/** Decides how sharp the picture may be so that it keeps up: less when pictures come late, more again after a good spell. A step up that didn't last is tried again later and later, so a warm machine isn't pushed back and forth. */
export class Pace {
  level = 3; /** Can't keep up even with the coarsest picture. Told once. */ onSlow: () => void = () => {};
  private mean = 16; private slow = 0; private good = 0; private wait = SOON; /** The level that was too much last time. */ private bad = 99; private raised = Infinity; private lowered = Infinity; private from = 0; private held = 0; private calm = 0; private rest = Infinity; private pause = SOON; private arrived = false; private quick = 0; private crawl = 0; private told = false;
  constructor(private readonly dots: () => number) {}
  set(level: number) { this.level = level; this.mean = 16; this.slow = this.good = this.from = this.held = this.quick = this.crawl = 0; this.rest = Infinity; this.wait = this.pause = SOON; this.bad = 99; this.raised = this.lowered = Infinity; this.arrived = false; }
  private go(level: number) { this.level = level; this.slow = this.good = 0; this.mean = Math.min(this.mean, 16); return true; }
  /** Takes how long the last picture took, in ms. True when the level has changed. */
  step(ms: number): boolean {
    // One long frame is a hiccup. Ten in a row are a machine that can't keep up.
    if (ms > 120) { if (++this.crawl !== 10) return false; if (!this.told) { this.told = true; this.onSlow(); } this.wait = 30000; this.bad = 1; this.from = this.held = 0; this.arrived = false; return this.level > 0 && this.go(0); }
    this.crawl = Math.max(0, this.crawl - 0.2); this.mean += (ms - this.mean) * 0.06; this.raised += ms; this.lowered += ms; const { mean } = this;
    // Where drawing less gained nothing, it's the screen that is slow (30 or 50 a second) or the script. Then sharpness is worth more, until that changes. Each time it turns out the same, longer is waited before the next try.
    this.rest += ms; if (this.held) { this.calm += (ms - this.calm) * 0.015; if (this.rest < this.pause || (this.calm > this.held * 0.8 && this.calm < this.held * 1.25)) return false; this.held = this.slow = this.rest = 0; }
    // On a screen that shows more than 60 a second, a sharper picture isn't worth losing that.
    if (mean > (this.quick ? Math.min(LATE, this.quick * 1.3) : LATE)) {
      this.good = 0; this.slow += ms; if (this.slow <= (this.arrived && !this.level ? 2000 : 700)) return false;
      if (this.level > 0) { if (this.lowered > 5000) this.from = mean; this.lowered = 0; if (this.raised < 60000) { this.wait = Math.min(this.wait * 2, 240000); this.bad = this.level; } this.raised = Infinity; this.quick = 0; this.arrived = this.level === 1; return this.go(this.level - 1); }
      if (this.arrived) { this.arrived = false; if (mean > this.from * 0.95) { this.held = this.calm = mean; this.pause = this.rest < 120000 ? Math.min(this.pause * 2, 240000) : SOON; this.slow = this.rest = 0; this.level = 3; return true; } } return false;
    }
    this.slow = Math.max(0, this.slow - ms); this.good += ms; if (this.raised > 60000 && this.raised < Infinity) { this.wait = SOON; this.raised = Infinity; }
    if (this.good > (this.level + 1 < this.bad ? SOON : this.wait) && this.level < SHARP.length - 1 && SHARP[this.level][0] < this.dots()) { this.quick = mean < 12 ? mean : 0; this.raised = 0; this.arrived = false; return this.go(this.level + 1); } return false;
  }
}
