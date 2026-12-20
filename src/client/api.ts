/** Client ↔ room API. Session tokens live in sessionStorage: one per tab, kept across a refresh. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommandBody, NationId } from '../engine/types.js';
import type { RoomMeta, RoomView } from '../server/protocol.js';

export type Session = { kind: 'seat'; token: string; nation: NationId; rejoinCode: string } | { kind: 'facilitator'; token: string };

const KEY = 'meridian-strait-session';

export function loadSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null;
    return s && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}
export function saveSession(s: Session) {
  sessionStorage.setItem(KEY, JSON.stringify(s));
}
export function clearSession() {
  sessionStorage.removeItem(KEY);
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = Record<string, unknown>>(path: string, token?: string | null, body?: unknown): Promise<T> {
  const init: RequestInit = {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    // One retry for a dropped connection. Commands carry a requestId, so a retry is never applied twice.
    await new Promise((r) => setTimeout(r, 400));
    try {
      res = await fetch(path, init);
    } catch {
      throw new ApiError(0, 'OFFLINE', 'Cannot reach the room server');
    }
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json['ok'] === false) throw new ApiError(Number(json['status'] ?? res.status), String(json['code'] ?? 'ERROR'), String(json['message'] ?? res.statusText));
  return json as T;
}

/**
 * crypto.randomUUID exists only on secure pages (https or localhost). On the LAN address the room is
 * plain http, so build the id from crypto.getRandomValues, which every page has.
 */
export function newRequestId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface CommandOutcome {
  accepted: boolean;
  code?: string;
  message?: string;
}

/** Poll the room once a second. Returns the latest view and a connection status. */
export function useRoom(session: Session | null, onLost: () => void) {
  // The view is stored with the token it was fetched for. After a switch (a seat tab opening the facilitator link,
  // say) nothing from the old session is shown, even if one of its requests answers late.
  const [state, setState] = useState<{ token: string; view: RoomView } | null>(null);
  const view = session && state?.token === session.token ? state.view : null;
  const [offline, setOffline] = useState(false);
  const rev = useRef(0);
  const clockSkew = useRef(0);
  const lostRef = useRef(onLost);
  lostRef.current = onLost;
  const current = useRef(session?.token ?? null);
  current.current = session?.token ?? null;

  const refresh = useCallback(async () => {
    if (!session) return;
    const token = session.token;
    try {
      // The facilitator always fetches in full so seat connection lights stay current.
      const since = session.kind === 'seat' && rev.current ? `?since=${rev.current}` : '';
      const r = await api<{ unchanged?: boolean; rev: number; serverNow: number; view?: RoomView } & Partial<RoomMeta>>(`/api/state${since}`, token);
      if (current.current !== token) return; // answered after a session switch
      setOffline(false);
      clockSkew.current = (r.view?.serverNow ?? r.serverNow) - Date.now();
      if (r.unchanged) {
        // Game state unchanged; the room metadata (clock, connection lights, time-up) may still have moved.
        const { ok: _ok, unchanged: _u, view: _v, ...meta } = r as Record<string, unknown>;
        setState((s) => (s && s.token === token ? { token, view: { ...s.view, ...(meta as Partial<RoomMeta>) } } : s));
        return;
      }
      if (r.view) {
        rev.current = r.view.rev;
        setState({ token, view: r.view });
      }
    } catch (e) {
      if (current.current !== token) return;
      if (e instanceof ApiError && e.status === 401) lostRef.current();
      else setOffline(true);
    }
  }, [session]);

  useEffect(() => {
    rev.current = 0;
    setState(null);
    if (!session) return;
    void refresh();
    const t = setInterval(() => void refresh(), 1000);
    return () => clearInterval(t);
  }, [session, refresh]);

  const send = useCallback(
    async (type: CommandBody['type'], payload?: unknown): Promise<CommandOutcome> => {
      if (!session || !view) return { accepted: false, code: 'NOT_READY', message: 'Not connected yet' };
      try {
        const r = await api<CommandOutcome>('/api/command', session.token, {
          requestId: newRequestId(),
          type,
          payload,
          expectedRound: view.projection.round,
          expectedPhase: view.projection.phase,
        });
        await refresh();
        return r;
      } catch (e) {
        await refresh();
        if (e instanceof ApiError) return { accepted: false, code: e.code, message: e.message };
        return { accepted: false, code: 'ERROR', message: String(e) };
      }
    },
    [session, view, refresh],
  );

  return { view, offline, refresh, send, serverNow: () => Date.now() + clockSkew.current };
}
