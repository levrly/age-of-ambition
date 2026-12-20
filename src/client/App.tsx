import { useCallback, useEffect, useState } from 'react';
import type { NationId } from '../engine/types.js';
import type { RoomMeta } from '../server/protocol.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import { api, ApiError, clearSession, loadSession, saveSession, useRoom, type Session } from './api.js';
import { FacilitatorView } from './FacilitatorView.js';
import { HowToPlayButton } from './Guide.js';
import { SeatView } from './SeatView.js';
import { SoloHome } from './Solo.js';
import type { SoloStatus } from '../server/protocol.js';
import { COLOR, NATIONS, Notice } from './ui.js';

function takeFacilitatorKeyFromHash(): Session | null {
  const m = /[#&]f=([0-9a-f]{16,})/.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', location.pathname); // keep the key out of the address bar
  const s: Session = { kind: 'facilitator', token: m[1]! };
  saveSession(s);
  return s;
}

export function App() {
  const [session, setSession] = useState<Session | null>(() => takeFacilitatorKeyFromHash() ?? loadSession());
  const [lostMsg, setLostMsg] = useState<string | null>(null);
  const leave = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);
  const lost = useCallback(() => {
    clearSession();
    setSession(null);
    setLostMsg('This tab no longer controls a seat. It may have moved to another tab with its rejoin code, or the facilitator freed it.');
  }, []);
  const room = useRoom(session, lost);

  // A solo server (npm run play) answers /api/solo/status; a group room does not.
  const [solo, setSolo] = useState<SoloStatus | null | undefined>(undefined);
  const loadSolo = useCallback(() => {
    api<SoloStatus & { ok: true }>('/api/solo/status').then(setSolo, () => setSolo(null));
  }, []);
  useEffect(loadSolo, [loadSolo, session]);

  // Opening the facilitator link in a tab already on this page changes only the #fragment (no reload).
  useEffect(() => {
    const onHash = () => {
      const s = takeFacilitatorKeyFromHash();
      if (s) {
        setLostMsg(null);
        setSession(s);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (solo === undefined && !session) return <div className="loading"><p>Loading…</p></div>;
  if (solo && !session)
    return (
      <SoloHome
        status={solo}
        refresh={loadSolo}
        onPlay={(s) => {
          saveSession(s);
          setLostMsg(null);
          setSession(s);
        }}
      />
    );
  if (!session)
    return (
      <Join
        message={lostMsg}
        onJoined={(s) => {
          saveSession(s);
          setLostMsg(null);
          setSession(s);
        }}
      />
    );
  if (!room.view)
    return (
      <div className="loading">
        <p>{room.offline ? 'Cannot reach the room server. Retrying…' : 'Connecting to the room…'}</p>
        <button className="btn ghost" onClick={leave}>
          Back to join
        </button>
      </div>
    );
  if (session.kind === 'facilitator') return <FacilitatorView session={session} view={room.view} send={room.send} serverNow={room.serverNow} offline={room.offline} onLeave={leave} />;
  return <SeatView session={session} view={room.view} send={room.send} serverNow={room.serverNow} offline={room.offline} onLeave={leave} />;
}

const PROFILE: Record<NationId, string> = {
  IRON: 'Iron mines and a factory. Short of food and fuel.',
  MERIDIAN: 'Two factories and the largest merchant fleet. Short of raw materials.',
  CONTINENTAL: 'Grain farms and a mine. Little industry.',
  AZHAR: 'Oil wells. Needs partners to turn fuel into capital.',
};

function Join({ onJoined, message }: { onJoined: (s: Session) => void; message: string | null }) {
  const [lobby, setLobby] = useState<RoomMeta | null>(null);
  const [code, setCode] = useState('');
  const [nation, setNation] = useState<NationId | null>(null);
  const [rejoin, setRejoin] = useState('');
  const [mode, setMode] = useState<'join' | 'rejoin'>('join');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () => api<RoomMeta & { ok: true }>('/api/lobby').then(setLobby, () => setLobby(null));
    void load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);

  const submit = async () => {
    if (mode === 'join' && !nation) return;
    setBusy(true);
    setErr(null);
    try {
      const r =
        mode === 'join'
          ? await api<{ token: string; rejoinCode: string; nation: NationId }>('/api/join', null, { roomCode: code, nation })
          : await api<{ token: string; rejoinCode: string; nation: NationId }>('/api/rejoin', null, { roomCode: code, rejoinCode: rejoin });
      onJoined({ kind: 'seat', token: r.token, nation: r.nation, rejoinCode: r.rejoinCode });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const claimed = (n: NationId) => lobby?.seats.find((s) => s.nation === n)?.claimed ?? false;
  return (
    <div className="join">
      <div className="join-card">
        <p className="eyebrow">Age of Ambition</p>
        <h1>Meridian Strait</h1>
        <p className="lede">Four nations, two harbors, five rounds. Pick your seat.</p>
        {message && <Notice kind="warn">{message}</Notice>}
        <label className="field">
          Room code
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="from the facilitator" maxLength={8} autoFocus />
        </label>
        {mode === 'join' && <div className="nation-pick">
          {NATIONS.map((n) => {
            const taken = claimed(n);
            const bot = lobby?.seats.find((s) => s.nation === n)?.bot ?? false;
            const selectable = !taken;
            return (
              <button key={n} className={`pick ${nation === n ? 'on' : ''}`} style={{ ['--c' as string]: COLOR[n] }} disabled={!selectable} onClick={() => setNation(n)}>
                <b>{S.nations[n].name}</b>
                <span>{PROFILE[n]}</span>
                <small>{taken ? 'taken' : bot ? 'open · computer for now' : 'open'}</small>
              </button>
            );
          })}
        </div>}
        {mode === 'rejoin' && (
          <label className="field">
            Your rejoin code
            <input value={rejoin} onChange={(e) => setRejoin(e.target.value.toUpperCase())} maxLength={8} placeholder="shown on your seat, or ask the facilitator" />
          </label>
        )}
        {err && <Notice kind="err">{err}</Notice>}
        <div className="join-actions">
          <button className="btn primary" disabled={busy || !code || (mode === 'join' ? !nation : rejoin.trim().length < 4)} onClick={submit}>
            {mode === 'join' ? 'Take this seat' : 'Get my seat back'}
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              setMode(mode === 'join' ? 'rejoin' : 'join');
              setNation(null);
              setErr(null);
            }}
          >
            {mode === 'join' ? 'I already have a seat' : 'Take a new seat instead'}
          </button>
        </div>
        {!lobby && <p className="muted small">Waiting for the room server…</p>}
        <HowToPlayButton className="btn ghost" rules={lobby?.flow?.rules} />
        <p className="muted small">Each seat is controlled by one tab at a time. A refresh keeps your seat. To move to another tab or device, choose "I already have a seat" and enter your rejoin code. The facilitator can see every code.</p>
      </div>
    </div>
  );
}
