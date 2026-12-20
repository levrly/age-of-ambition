/**
 * Start the local room: `npm run room` (builds the client, then runs this).
 *   --port 5174        port (default 5174)
 *   --lan              listen on the local network so players can use their own devices
 *   --new              discard the saved room and start a new game
 *   --save <file>      save file (default .room/room.json)
 */
import { existsSync, renameSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Room } from '../src/server/room.js';
import { createRoomServer } from '../src/server/http.js';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1]! : dflt;
};

const port = Number(opt('--port', '5174'));
const host = flag('--lan') ? '0.0.0.0' : '127.0.0.1';
const saveFile = opt('--save', '.room/room.json');
if (flag('--new') && existsSync(saveFile)) {
  const archived = saveFile.replace(/\.json$/, `.${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  renameSync(saveFile, archived);
  console.log(`Previous room archived to ${archived}`);
}

const room = new Room({ saveFile });
const clientDir = fileURLToPath(new URL('../dist/client', import.meta.url));
const server = createRoomServer(room, { clientDir, log: (l) => console.log(`[room] ${l}`) });

server.listen(port, host, () => {
  const local = `http://localhost:${port}`;
  const lan = flag('--lan')
    ? Object.values(networkInterfaces())
        .flat()
        .filter((i) => i && i.family === 'IPv4' && !i.internal)
        .map((i) => `http://${i!.address}:${port}`)
    : [];
  console.log('');
  console.log('  Meridian Strait local room');
  console.log(`  Round ${room.game.round} · ${room.game.phase} · ${room.commands.length} commands so far`);
  console.log('');
  console.log(`  Room code:         ${room.roomCode}`);
  console.log(`  Players join at:   ${local}${lan.length ? `  (other devices: ${lan.join(', ')})` : ''}`);
  console.log(`  Facilitator:       ${local}/#f=${room.facilitatorKey}`);
  console.log('');
  console.log(`  Saved to ${saveFile} after every action. Restarting resumes this game; --new starts another.`);
  console.log('');
});
