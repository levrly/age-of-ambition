/**
 * Start the local room: `npm run room` (builds the client, then runs this).
 *   --port 5174        port (default 5174)
 *   --lan              listen on the local network so players can use their own devices
 *   --new              discard the saved room and start a new game
 *   --save <file>      save file (default .room/room.json)
 *   --rules 0.1|0.2|0.3 ruleset for a NEW room (default 0.3: capital in hundreds, carrier fees); a saved room keeps its own
 *   --no-bots          v0.2: leave empty seats empty instead of letting the computer play them
 */
import { existsSync, renameSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Room } from '../src/server/room.js';
import { RULES_V0_1, RULES_V0_2, RULES_V0_3, RULES_V0_4, RULES_V0_5, RULES_V0_6 } from '../src/scenario/rulesets.js';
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
  // Archive under a new name even when the save file has no .json extension (otherwise the old room would resume).
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const archived = /\.json$/.test(saveFile) ? saveFile.replace(/\.json$/, `.${stamp}.json`) : `${saveFile}.${stamp}`;
  renameSync(saveFile, archived);
  console.log(`Previous room archived to ${archived}`);
}

const rulesArg = opt('--rules', '0.6');
const rules = rulesArg === '0.1' ? RULES_V0_1 : rulesArg === '0.2' ? RULES_V0_2 : rulesArg === '0.3' ? RULES_V0_3 : rulesArg === '0.4' ? RULES_V0_4 : rulesArg === '0.5' ? RULES_V0_5 : rulesArg === '0.6' ? RULES_V0_6 : null;
if (!rules) throw new Error(`--rules must be 0.1, 0.2, 0.3, 0.4, 0.5 or 0.6 (got ${rulesArg})`);
const room = new Room({ saveFile, rules: rules.version, bots: !flag('--no-bots') });
const clientDir = fileURLToPath(new URL('../dist/client', import.meta.url));
const server = createRoomServer(room, { clientDir, log: (l) => console.log(`[room] ${l}`) });

server.listen(port, host, () => {
  const local = `http://localhost:${port}`;
  const lan = flag('--lan')
    ? Object.values(networkInterfaces())
        .flat()
        .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
        .map((i) => i!.address)
        // Home Wi-Fi addresses (192.168.x.x) first: that is where players' phones and laptops usually are.
        .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')))
        .map((a) => `http://${a}:${port}`)
    : [];
  room.joinUrls = lan;
  console.log('');
  console.log('  Meridian Strait local room');
  console.log(`  Rules: ${room.game.scenarioVersion}${room.flow ? ` · computer players ${room.flow.botsEnabled ? 'on' : 'off'}` : ''}`);
  console.log(`  Round ${room.game.round} · ${room.game.phase} · ${room.commands.length} commands so far`);
  console.log('');
  console.log(`  Room code:         ${room.roomCode}`);
  console.log(`  Players join at:   ${local}${lan.length ? `  (other devices: ${lan.join(', ')})` : ''}`);
  console.log(`  Facilitator:       ${local}/#f=${room.facilitatorKey}`);
  console.log('');
  console.log(`  Saved to ${saveFile} after every action. Restarting resumes this game; --new starts another.`);
  console.log('');
});
