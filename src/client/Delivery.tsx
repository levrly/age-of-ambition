/**
 * Count changes the engine has confirmed. Everything here is read from events the player can see (their deltas are
 * the engine's own record of what moved); nothing comes from a form or a click, so a draft never looks like a
 * delivery.
 */
import { useEffect, useRef, useState } from 'react';
import { momentText } from '../engine/story.js';
import type { GameEvent, NationId, Stock } from '../engine/types.js';

export const KEYS = ['capital', 'grain', 'iron', 'fuel'] as const;
const ZERO: Stock = { capital: 0, grain: 0, iron: 0, fuel: 0 };

/** The sum of every change these events made to `me`'s stock. */
export function myDeltas(events: GameEvent[], me: NationId): Stock {
  const t = { ...ZERO };
  for (const e of events) for (const d of e.deltas ?? []) if (d.nation === me) for (const k of KEYS) t[k] += d.stock[k] ?? 0;
  return t;
}

export interface ReceiptLine {
  text: string;
  delta: Stock;
}

/** One line per delivered trade that changed `me`'s stock (as party, payer or carrier), with the net change. */
export function settlementReceipt(events: GameEvent[], me: NationId): { lines: ReceiptLine[]; total: Stock } | null {
  const lines = events
    .filter((e) => e.type === 'TRADE_SETTLED')
    .map((e) => ({ text: momentText(e) ?? 'A trade was delivered.', delta: myDeltas([e], me), fee: e.data['fee'] as number, payer: e.data['feePayer'] as NationId | 'SPLIT' | null }))
    .filter((l) => KEYS.some((k) => l.delta[k] !== 0))
    .map((l) => ({ text: l.fee > 0 && l.payer ? `${l.text} Carrier fee ${l.fee}, paid by ${l.payer === 'SPLIT' ? 'both sides, half each' : l.payer === me ? 'you' : l.payer.charAt(0) + l.payer.slice(1).toLowerCase()}.` : l.text, delta: l.delta }));
  if (!lines.length) return null;
  return { lines, total: myDeltas(events.filter((e) => e.type === 'TRADE_SETTLED'), me) };
}

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
export const changeText = (s: Stock) =>
  KEYS.filter((k) => s[k] !== 0)
    .map((k) => `${k} ${signed(s[k])}`)
    .join(', ') || 'no change';

/**
 * Watches the projection's events. Returns the latest confirmed change to show beside the HUD counts (cleared after
 * a few seconds) and the latest delivery receipt (kept until closed). The first render shows nothing: loading a game
 * is not a change.
 */
export function useConfirmedChanges(events: GameEvent[], me: NationId) {
  const seen = useRef<number | null>(null);
  const [flash, setFlash] = useState<{ delta: Stock; at: number } | null>(null);
  const [receipt, setReceipt] = useState<{ lines: ReceiptLine[]; total: Stock } | null>(null);
  const [announce, setAnnounce] = useState('');
  const last = events.length ? events[events.length - 1]!.seq : 0;
  useEffect(() => {
    if (seen.current === null) {
      seen.current = last;
      return;
    }
    if (last <= seen.current) return;
    const fresh = events.filter((e) => e.seq > seen.current!);
    seen.current = last;
    const delta = myDeltas(fresh, me);
    if (KEYS.some((k) => delta[k] !== 0)) {
      setFlash({ delta, at: Date.now() });
      setAnnounce(`Your stock changed: ${changeText(delta)}.`);
    }
    const r = settlementReceipt(fresh, me);
    if (r) setReceipt(r);
  }, [last, events, me]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 6000);
    return () => clearTimeout(t);
  }, [flash]);
  return { flash, receipt, closeReceipt: () => setReceipt(null), announce };
}

export function Receipt({ r, onClose }: { r: { lines: ReceiptLine[]; total: Stock }; onClose: () => void }) {
  return (
    <aside className="receipt" aria-label="Delivered">
      <header className="window-head">
        <b>Delivered</b>
        <button className="win-x" aria-label="Close the delivery receipt" onClick={onClose}>
          ✕
        </button>
      </header>
      <ul>
        {r.lines.map((l, i) => (
          <li key={i}>
            {l.text}
            <br />
            <small>
              You: <b>{changeText(l.delta)}</b>
            </small>
          </li>
        ))}
      </ul>
      <p className="receipt-total">
        Total for you: <b>{changeText(r.total)}</b>
      </p>
    </aside>
  );
}
