/**
 * Play Meridian Strait alone against three computer players: `npm run play` (builds the client, then runs this).
 * Opens the game in your browser. Start Solo, Continue and Play Again are on the home screen.
 *   --port 5175        port (default 5175, so a group room on 5174 can run at the same time)
 *   --dir <folder>     where solo games are kept (default .room/solo)
 *   --no-open          don't open the browser
 *
 * Only this machine can reach a solo game (it listens on 127.0.0.1). For a group game use `npm run room`.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRoomServer } from '../src/server/http.js';
import { SoloHost } from '../src/server/solo.js';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1]! : dflt;
};

const port = Number(opt('--port', '5175'));
const dir = opt('--dir', '.room/solo');
const solo = new SoloHost(dir);
const clientDir = fileURLToPath(new URL('../dist/client', import.meta.url));
const server = createRoomServer(null, { clientDir, solo, log: (l) => console.log(`[solo] ${l}`) });

server.listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}`;
  const s = solo.status();
  console.log('');
  console.log('  Meridian Strait: solo play');
  console.log(`  Open ${url}`);
  console.log(s.current ? `  Game in progress: ${s.current.nation}, round ${s.current.round} (Continue on the home screen)` : '  No game in progress: pick a nation on the home screen.');
  console.log(`  Games and your flagged moments are kept in ${dir}/`);
  console.log('  Stop with Ctrl+C. Running `npm run play` again continues where you left off.');
  console.log('');
  if (!flag('--no-open') && process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
});
