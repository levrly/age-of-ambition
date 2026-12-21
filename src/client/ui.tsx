/** Shared presentation pieces: nation colours, stock chips, steppers, the phase track and the clock. */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Phase, Stock } from '../engine/types.js';
import type { Clock } from '../server/protocol.js';
import { type HarborId, type NationId } from '../scenario/meridian-strait.v0_1.js';
import { S } from '../scenario/active.js';

export const NATIONS: NationId[] = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'];
export const HARBORS: HarborId[] = ['MARAVIA', 'ESTORIA'];
export const STOCK_KEYS = ['capital', 'grain', 'iron', 'fuel'] as const;

export const COLOR: Record<NationId, string> = {
  IRON: '#a8432c',
  MERIDIAN: '#1d6a86',
  CONTINENTAL: '#5f8a34',
  AZHAR: '#c98a1c',
};
export const SHORT: Record<NationId, string> = { IRON: 'Iron', MERIDIAN: 'Meridian', CONTINENTAL: 'Continental', AZHAR: 'Azhar' };
export const nationName = (n: NationId) => S.nations[n].name;
export const harborName = (h: HarborId) => S.harbors[h].name;

export const RES_LABEL: Record<keyof Stock, string> = { capital: 'Capital', grain: 'Grain', iron: 'Iron', fuel: 'Fuel' };
export const RES_GLYPH: Record<keyof Stock, string> = { capital: '◆', grain: '❦', iron: '▲', fuel: '●' };

export const PHASES: Phase[] = ['BRIEFING', 'DIPLOMACY', 'DOMESTIC', 'ORDERS', 'RESOLUTION'];
export const PHASE_LABEL: Record<Phase, string> = {
  BRIEFING: 'Briefing',
  DIPLOMACY: 'Diplomacy & trade',
  DOMESTIC: 'Domestic operations',
  ORDERS: 'Military & investment orders',
  RESOLUTION: 'Resolution',
  FINAL: 'Final reveal',
};
export const TIER_LABEL = { ORDINARY: 'Ordinary access', SECURED: 'Secured access', PREFERENTIAL: 'Preferential (exclusive)', PRIMARY: 'Primary (exclusive)' } as const;

export function NationChip({ n, short }: { n: NationId; short?: boolean }) {
  return (
    <span className="chip" style={{ ['--c' as string]: COLOR[n] }}>
      <i />
      {short ? SHORT[n] : nationName(n)}
    </span>
  );
}

export function StockLine({ s, hideZero, signed }: { s: Partial<Stock>; hideZero?: boolean; signed?: boolean }) {
  const items = STOCK_KEYS.filter((k) => !hideZero || (s[k] ?? 0) !== 0);
  if (!items.length) return <span className="muted">nothing</span>;
  return (
    <span className="stockline">
      {items.map((k) => (
        <span key={k} className={`res res-${k}`} title={RES_LABEL[k]}>
          <b>{RES_GLYPH[k]}</b>
          {signed && (s[k] ?? 0) > 0 ? '+' : ''}
          {s[k] ?? 0}
          <small>{RES_LABEL[k].toLowerCase()}</small>
        </span>
      ))}
    </span>
  );
}

export function Stepper({ value, onChange, min = 0, max, label, disabled, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label?: string; disabled?: boolean; /** What − and + change it by (typing any amount still works). */ step?: number }) {
  const clamp = (v: number) => Math.max(min, max === undefined ? v : Math.min(max, v));
  return (
    <span className="stepper" aria-label={label}>
      <button type="button" disabled={disabled || value <= min} onClick={() => onChange(clamp(value - step))} aria-label={`less ${label ?? ''}`}>
        −
      </button>
      <input
        inputMode="numeric"
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => {
          const v = Number(e.target.value.replace(/\D/g, '') || 0);
          onChange(clamp(v));
        }}
      />
      <button type="button" disabled={disabled || (max !== undefined && value >= max)} onClick={() => onChange(clamp(value + step))} aria-label={`more ${label ?? ''}`}>
        +
      </button>
    </span>
  );
}

export function PhaseTrack({ round, phase }: { round: number; phase: Phase }) {
  return (
    <div className="phasetrack">
      <div className="round">
        Round <b>{phase === 'FINAL' ? 5 : round}</b>
        <span>/5</span>
      </div>
      <ol>
        {PHASES.map((p) => (
          <li key={p} className={p === phase ? 'now' : PHASES.indexOf(p) < PHASES.indexOf(phase) || phase === 'FINAL' ? 'done' : ''}>
            {PHASE_LABEL[p].split(' ')[0]}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ClockFace({ clock, serverNow }: { clock: Clock; serverNow: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const left = clock.running && clock.endsAt ? Math.max(0, Math.ceil((clock.endsAt - serverNow()) / 1000)) : clock.remaining;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className={`clock ${clock.running ? 'running' : 'stopped'} ${left === 0 ? 'zero' : left <= 30 ? 'low' : ''}`} title="Phase timer">
      {mm}:{ss}
      <small>{clock.running ? (left === 0 ? 'time up' : 'left') : left === 0 ? 'time up' : 'timer off'}</small>
    </div>
  );
}

export function Panel({ title, children, aside, className }: { title: ReactNode; children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className ?? ''}`}>
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Notice({ kind, children }: { kind: 'ok' | 'err' | 'info' | 'warn'; children: ReactNode }) {
  return <div className={`notice ${kind}`}>{children}</div>;
}

/** Busy-guarded async button: disabled while its action runs, so a double click cannot send twice. */
export function ActionButton({ onClick, children, kind = 'primary', disabled, title }: { onClick: () => Promise<unknown> | void; children: ReactNode; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; title?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={`btn ${kind}`}
      title={title}
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onClick();
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
    </button>
  );
}

export function addStock(a: Partial<Stock>, b: Partial<Stock>): Stock {
  return { capital: (a.capital ?? 0) + (b.capital ?? 0), grain: (a.grain ?? 0) + (b.grain ?? 0), iron: (a.iron ?? 0) + (b.iron ?? 0), fuel: (a.fuel ?? 0) + (b.fuel ?? 0) };
}

// ---- Version badge (bottom-left corner of every screen) ----

let shownRules: string | null = null;
const rulesListeners = new Set<() => void>();
/** Game views call this so the badge names the ruleset of the game on screen (null when none is). */
export function useShownRules(version: string | null): void {
  useEffect(() => {
    shownRules = version;
    rulesListeners.forEach((f) => f());
    return () => {
      shownRules = null;
      rulesListeners.forEach((f) => f());
    };
  }, [version]);
}

export function VersionBadge() {
  const rules = useSyncExternalStore(
    (f) => (rulesListeners.add(f), () => rulesListeners.delete(f)),
    () => shownRules,
  );
  const b = __BUILD__;
  const built = new Date(b.time);
  const when = built.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const rulesShort = rules ? rules.replace(/^meridian-strait\//, 'v') : null;
  return (
    <div className="version-badge" title={`Build ${b.version} · commit ${b.commit || 'unknown'}${b.dirty ? ' (with uncommitted changes)' : ''} · built ${built.toLocaleString()}${rules ? ` · this game's rules: ${rules}` : ''}`}>
      {rulesShort && <span>Rules {rulesShort}</span>}
      <span>
        Build {b.version}
        {b.commit && ` · ${b.commit}${b.dirty ? '+' : ''}`} · {when}
      </span>
    </div>
  );
}
