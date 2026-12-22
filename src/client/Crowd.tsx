import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { CHEERS, type Side } from '../shared/types.ts';
import type { LiveMatch } from './useMatch.ts';

const short = new Intl.NumberFormat('en', { notation: 'compact' });
const fans = (n: number) => `${short.format(n)} ${n === 1 ? 'fan' : 'fans'}`;

export function Watching({ match }: { match: LiveMatch }) {
  const { crowd, status } = match;
  return <p className="watching" data-live={status === 'live' || undefined}><b>Live</b>{crowd && status === 'live' && <span>{short.format(crowd.watching)} watching</span>}</p>;
}

/** A shield with the team's initials, in the team's colour. The teams are made up, so their badges are too. */
export function Crest({ team, side }: { team: string; side: Side }) {
  const initials = team.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return <svg className="crest" data-side={side} viewBox="0 0 48 54" aria-hidden="true"><path d="M24 2.5 44.5 9.5v16c0 13.5-9 21.5-20.5 26.5C12.5 47 3.5 39 3.5 25.5v-16Z" /><path className="band" d="M3.8 33h40.4" /><text x="24" y="27">{initials}</text></svg>;
}

/** Pick a side, and see how the room is split. The numbers are the fans connected right now. */
export function Sides({ match, children }: { match: LiveMatch; children?: ReactNode }) {
  const { data, crowd, side, support } = match;
  if (!data) return <>{children}</>;
  const { a, b } = crowd ?? { a: 0, b: 0 };
  const button = (s: Side, team: string, n: number) =>
    <button data-side={s} aria-pressed={side === s} onClick={() => support(side === s ? null : s)}><Crest team={team} side={s} /><span className="who"><b>{team}</b><span>{fans(n)}</span></span></button>;
  return (
    <>
      <h2 className="backing" data-side={side ?? undefined}>{side ? `You’re with ${side === 'a' ? data.match.teamA : data.match.teamB}` : 'Tap a team to back it'}</h2>
      <section className="page sides" aria-label="Pick your side">
        <div className="sides-pick">{button('a', data.match.teamA, a)}<span className="vs" aria-hidden="true">vs</span>{button('b', data.match.teamB, b)}</div>
        {children}
      </section>
    </>
  );
}

const NAMES = ['fire', 'bat', 'party', 'love', 'applause'];
const MOST = 40; // emoji in the air at once, so a big crowd cannot slow a small phone

/** Tap an emoji and it floats up on every fan's screen. */
export function Cheers({ match }: { match: LiveMatch }) {
  const { crowd, cheer, onCheer, status } = match;
  const air = useRef<HTMLDivElement>(null);
  const mine = useRef({ counts: CHEERS.map(() => 0), at: 0 });

  const float = useCallback((i: number, delay = 0) => {
    const box = air.current!;
    if (document.hidden || box.childElementCount >= MOST || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const e = document.createElement('span');
    e.textContent = CHEERS[i];
    e.style.left = `${12 + Math.random() * 76}%`;
    box.append(e);
    const drift = (Math.random() - 0.5) * 70, rise = 240 + Math.random() * 160, turn = (Math.random() - 0.5) * 50;
    const flight = e.animate([
      { transform: 'translate(-50%, 0) scale(.4)', opacity: 0 },
      { transform: `translate(calc(-50% + ${drift * 0.3}px), ${-rise * 0.15}px) scale(1.25)`, opacity: 1, offset: 0.15 },
      { transform: `translate(calc(-50% + ${drift}px), ${-rise}px) scale(1) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: 1900 + Math.random() * 900, delay, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'both' });
    flight.onfinish = flight.oncancel = () => e.remove();
  }, []);

  useEffect(() => onCheer((counts) => {
    // Our own taps come back with everyone else's, and have already flown.
    if (Date.now() - mine.current.at > 3000) mine.current.counts.fill(0);
    counts.forEach((n, i) => {
      const own = Math.min(n, mine.current.counts[i]);
      mine.current.counts[i] -= own;
      for (let k = 0; k < Math.min(8, n - own); k++) float(i, Math.random() * 400);
    });
  }), [onCheer, float]);

  const tap = (i: number) => {
    if (!cheer(i)) return;
    mine.current.counts[i]++;
    mine.current.at = Date.now();
    float(i);
  };
  return (
    <div className="cheers" role="group" aria-label="Cheer">
      <div className="air" ref={air} aria-hidden="true" />
      {CHEERS.map((e, i) => (
        <button key={e} disabled={status !== 'live'} aria-label={`Send ${NAMES[i]}, ${crowd?.cheers[i] ?? 0} today`} onClick={() => tap(i)}>
          <span>{e}</span><small>{short.format(crowd?.cheers[i] ?? 0)}</small>
        </button>
      ))}
    </div>
  );
}
