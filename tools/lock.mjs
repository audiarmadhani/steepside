// At most two browsers at a time, whoever asks, and only one for anything timed (turn({ alone: true })). Waits for its turn; a lock left by a process that is gone is taken over.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const DIRS = ['/tmp/steepside-browser.lock', '/tmp/steepside-browser2.lock'], alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const grab = (dir) => { try { mkdirSync(dir); writeFileSync(dir + '/pid', String(process.pid)); return true; } catch { let pid = 0; try { pid = +readFileSync(dir + '/pid', 'utf8'); } catch {} if (pid && !alive(pid)) rmSync(dir, { recursive: true, force: true }); return false; } };
export async function turn({ alone = false, limit = 900000 } = {}) {
  const t = Date.now(), mine = []; process.on('exit', () => { for (const d of mine) rmSync(d, { recursive: true, force: true }); }); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
  // Whoever wants both takes them in the same order, so two of them can never wait for each other.
  while (mine.length < (alone ? 2 : 1)) { for (const d of alone ? [DIRS[mine.length]] : DIRS) if (!mine.length || alone) if (grab(d)) { mine.push(d); break; } if (mine.length < (alone ? 2 : 1)) { if (Date.now() - t > limit) throw new Error('waited too long for the browser'); await new Promise((r) => setTimeout(r, 400 + Math.random() * 400)); } }
  if (Date.now() - t > 1000) console.log('waited', Date.now() - t, 'ms for the browser');
}
/** The part of a game address that opens COURSE=<id>. */
export const course = process.env.COURSE ? '&course=' + process.env.COURSE : '';
