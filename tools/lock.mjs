// One browser at a time, whoever asks. Waits for its turn; a lock left by a process that is gone is taken over.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const dir = '/tmp/steepside-browser.lock', alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
export async function turn(limit = 400000) {
  const t = Date.now();
  for (;;) {
    try { mkdirSync(dir); writeFileSync(dir + '/pid', String(process.pid)); break; } catch { let pid = 0; try { pid = +readFileSync(dir + '/pid', 'utf8'); } catch {} if (pid && !alive(pid)) { rmSync(dir, { recursive: true, force: true }); continue; } if (Date.now() - t > limit) throw new Error('waited too long for the browser'); await new Promise((r) => setTimeout(r, 400 + Math.random() * 400)); }
  }
  process.on('exit', () => rmSync(dir, { recursive: true, force: true })); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1)); if (Date.now() - t > 1000) console.log('waited', Date.now() - t, 'ms for the browser');
}
