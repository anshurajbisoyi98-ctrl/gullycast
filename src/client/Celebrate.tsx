import { useEffect, useState } from 'react';
import { Icon } from './icons.tsx';
import { cue, toggleSound, useSound } from './sound.ts';
import type { LiveMatch } from './useMatch.ts';

const LASTS = 1700;

/** A four or six fills the screen for under two seconds. Only for the ball being bowled now: a fan catching up never sees a queue of them. */
export function Celebrate({ match }: { match: LiveMatch }) {
  const ball = match.justBowled;
  const [shown, setShown] = useState<{ seq: number; six: boolean; who: string } | null>(null);
  useEffect(() => {
    if (!ball) return;
    const kind = ball.wicket ? 'wicket' : ball.runsBat === 6 ? 'six' : ball.runsBat === 4 ? 'four' : null;
    if (!kind) return;
    cue(kind);
    // Never over someone who is typing or reading a sheet.
    if (kind === 'wicket' || document.hidden || document.querySelector('dialog[open]') || document.activeElement?.matches('input, select') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setShown({ seq: ball.seq, six: kind === 'six', who: ball.batter });
    const done = setTimeout(() => setShown(null), LASTS);
    return () => { clearTimeout(done); setShown(null); };
  }, [ball]);
  if (!shown) return null;
  return (
    <div className="burst" key={shown.seq} data-six={shown.six || undefined} aria-hidden="true">
      {Array.from({ length: shown.six ? 18 : 12 }, (_, i, all = shown.six ? 18 : 12) => <i key={i} style={{ rotate: `${(i / all) * 360}deg` }} />)}
      <p><b>{shown.six ? 'Six!' : 'Four!'}</b><span>{shown.who}</span></p>
    </div>
  );
}

export function SoundSwitch() {
  const on = useSound();
  return <button className="pill sound" aria-pressed={on} onClick={toggleSound}><Icon name={on ? 'sound' : 'mute'} />{on ? 'Sound and buzz are on' : 'Sound and buzz for big moments'}</button>;
}
