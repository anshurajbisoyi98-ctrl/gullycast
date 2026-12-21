import { useCallback, useEffect, useRef } from 'react';
import { CHEERS, type Side } from '../shared/types.ts';
import { Icon } from './icons.tsx';
import type { LiveMatch } from './useMatch.ts';

const short = new Intl.NumberFormat('en', { notation: 'compact' });
const fans = (n: number) => `${short.format(n)} ${n === 1 ? 'fan' : 'fans'} here`;

export function Watching({ match }: { match: LiveMatch }) {
  const { crowd, status } = match;
  return <p className="watching" data-live={status === 'live' || undefined}><b>Live</b>{crowd && status === 'live' && <span>{short.format(crowd.watching)} watching</span>}</p>;
}

/** Pick a side, and see how the room is split. The numbers are the fans connected right now. */
export function Sides({ match }: { match: LiveMatch }) {
  const { data, crowd, side, support } = match;
  if (!data) return null;
  const { a, b } = crowd ?? { a: 0, b: 0 };
  const button = (s: Side, team: string, n: number) =>
    <button data-side={s} aria-pressed={side === s} onClick={() => support(side === s ? null : s)}><b>{team}</b><span>{fans(n)}</span></button>;
  return (
    <section className="page sides" aria-label="Pick your side">
      <h2>{side ? `You’re with ${side === 'a' ? data.match.teamA : data.match.teamB}` : 'Who are you with?'}</h2>
      <div className="sides-pick">{button('a', data.match.teamA, a)}{button('b', data.match.teamB, b)}</div>
      <div className="split" aria-hidden="true">{a + b > 0 ? <><i data-side="a" style={{ flexGrow: a }} /><i data-side="b" style={{ flexGrow: b }} /></> : <i />}</div>
    </section>
  );
}

const NAMES = ['fire', 'bat', 'party', 'love', 'applause'];
const MOST = 40; // emoji in the air at once, so a big crowd cannot slow a small phone

/** Tap an emoji and it floats up on every fan's screen. */
export function Cheers({ match, onTalk }: { match: LiveMatch; onTalk: () => void }) {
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
      <button className="talk" aria-label="Talk to other fans" onClick={onTalk}><Icon name="talk" /></button>
    </div>
  );
}
