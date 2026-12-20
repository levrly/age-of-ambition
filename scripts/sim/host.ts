/**
 * Simulated playtest host: `npx tsx scripts/sim/host.ts --session A --port 5190`
 *
 * Opens a fresh v0.2 room, claims all four seats (so no computer players), writes each seat's token to
 * .room/sim/<session>/seats.json for the seat CLI (scripts/sim/seat.ts), and starts the game. The room
 * keeps running until stopped. Everything under .room/ stays out of git: it holds tokens and the facilitator key.
 *
 * This is a SIMULATED playtest: AI players act through a text view of their own seat. It is not a human test.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Room } from '../../src/server/room.js';
import { createRoomServer } from '../../src/server/http.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1]! : dflt;
};
const session = opt('--session', 'A').replace(/[^A-Za-z0-9-]/g, '');
const port = Number(opt('--port', '5190'));
const dir = `.room/sim/${session}`;
if (existsSync(dir)) rmSync(dir, { recursive: true });
mkdirSync(dir, { recursive: true });

const room = new Room({ saveFile: `${dir}/room.json`, rules: RULES_V0_2.version, bots: false });
const seats: Record<string, { token: string }> = {};
for (const n of NATION_IDS) {
  const r = room.join(room.roomCode, n);
  if (!r.ok) throw new Error(r.message);
  seats[n] = { token: r.token };
}
writeFileSync(`${dir}/seats.json`, JSON.stringify({ port, roomCode: room.roomCode, facilitatorKey: room.facilitatorKey, seats }, null, 2));
writeFileSync(`${dir}/talk.jsonl`, '');

const clientDir = fileURLToPath(new URL('../../dist/client', import.meta.url));
const server = createRoomServer(room, { clientDir, log: (l) => console.log(`[${session}] ${l}`) });
server.listen(port, '127.0.0.1', () => {
  // Start the game: the facilitator closes the lobby, which opens round 1 Negotiate.
  const start = room.command(room.facilitatorKey, { requestId: `start-${session}-0001`, type: 'ADVANCE_PHASE', expectedRound: 1, expectedPhase: 'BRIEFING' });
  console.log(`Simulated playtest ${session} on http://localhost:${port} · started: ${start.ok && start.accepted} · round ${room.game.round} ${room.game.phase}`);
  console.log(`Watch it at http://localhost:${port}/#f=<facilitator key in ${dir}/seats.json>`);
});
