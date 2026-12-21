import { useEffect, useState } from 'react';
import { notation, oversText, runRate } from '../shared/scoring.ts';
import type { LiveMatch } from './useMatch.ts';

/** A number on tin plates. Each digit is keyed by its value, so only plates that change are flipped. */
export function Plates({ value, pad = 0 }: { value: string | number; pad?: number }) {
  const digits = String(value).padStart(pad, ' ').split('');
  return (
    <span className="plates" aria-hidden="true">
      {digits.map((d, i) => /\d/.test(d) || d === ' '
        ? <span className="plate" key={`${digits.length - i}${d}`}>{d}</span>
        : <span className="slash" key={`s${digits.length - i}`}>{d}</span>)}
    </span>
  );
}

function Freshness({ match }: { match: LiveMatch }) {
  const { status, lastAt } = match;
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ago = Math.max(0, Math.round((now - lastAt) / 1000));
  const text = status === 'live' ? (ago < 2 ? 'Live, updated just now' : `Live, updated ${ago} s ago`)
    : status === 'offline' ? `You’re offline. Score from ${new Date(lastAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : status === 'paused' ? 'Disconnected' : 'Reconnecting. We’ll catch you up';
  return <p className={`fresh ${status}`}><span className="lamp" aria-hidden="true" />{text}</p>;
}

export function Board({ match, heading: Heading = 'h1' }: { match: LiveMatch; heading?: 'h1' | 'h2' }) {
  const { card, lastBall, data, status } = match;
  const inn = card.innings.at(-1);
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 5000); return () => clearTimeout(t); }, []);

  if (!data || !inn) {
    return (
      <section className="board" aria-busy={status === 'loading'}>
        {status === 'missing' ? <div className="board-note"><p className="board-team">There’s no match here.</p><a className="button on-board" href="/match/demo">Open the live match</a></div> : status === 'failed'
          ? <div className="board-note" role="alert"><p>We can’t reach the ground. We’ll keep trying.</p><button className="on-board" onClick={() => location.reload()}>Try now</button></div>
          : <><p className="board-team">Getting the score…</p><div className="total"><Plates value="   " /><Plates value=" " /></div><div className="board-note" role="status">{slow && <p>Still trying. If nobody has been here for a while, the server can take a minute to wake up.</p>}</div></>}
      </section>
    );
  }

  const need = inn.target && !inn.complete ? inn.target - inn.runs : null;
  const ballsLeft = 120 - inn.legalBalls;
  const over = inn.overs.at(-1)!;
  const at = (name: string | null) => inn.batters.find((b) => b.name === name);
  const bowler = inn.bowlers.find((b) => b.name === over.bowler)!;
  const event = lastBall!.wicket ? 'wicket' : lastBall!.runsBat >= 4 ? 'boundary' : '';

  return (
    <section className="board" aria-label="Scoreboard">
      <div className="board-top">
        <Heading className="board-team">{inn.battingTeam}</Heading>
        <Freshness match={match} />
      </div>
      <p className="sr">{inn.battingTeam} {inn.runs} for {inn.wickets} after {oversText(inn.legalBalls)} overs. Run rate {runRate(inn.runs, inn.legalBalls).toFixed(2)}.</p>
      <div className="total">
        <Plates value={inn.runs} />
        <span className="slash big" aria-hidden="true">/</span>
        <Plates value={inn.wickets} />
      </div>
      <dl className="small-plates" aria-hidden="true">
        <div><dt>Overs</dt><dd><Plates value={oversText(inn.legalBalls)} /></dd></div>
        <div><dt>Run rate</dt><dd><Plates value={runRate(inn.runs, inn.legalBalls).toFixed(2)} /></dd></div>
        {inn.target && <div><dt>Target</dt><dd><Plates value={inn.target} /></dd></div>}
      </dl>
      <p className="chase">{card.result ?? (need !== null ? `Need ${need} from ${ballsLeft} balls` : `${inn.bowlingTeam} bowling, innings ${inn.number}`)}</p>
      <div className="middle">
        <ul>
          {[inn.striker, inn.nonStriker].map((n, i) => {
            const b = at(n);
            return <li key={i}><span>{n ?? 'New batter coming in'}{i === 0 && n && <abbr title="on strike">*</abbr>}</span>{n && <b>{b?.runs ?? 0} <small>({b?.balls ?? 0})</small></b>}</li>;
          })}
          <li><span>{bowler.name}</span><b>{bowler.wickets}/{bowler.runs} <small>({oversText(bowler.legalBalls)})</small></b></li>
        </ul>
        <ol className="this-over" aria-label={`Over ${over.over} so far`}>
          {over.balls.map((n, i) => <li key={`${over.over}.${i}`} data-kind={kindOf(n)}>{n}</li>)}
        </ol>
      </div>
      <p className={`last-ball ${event}`} key={lastBall!.seq}><b>{notation(lastBall!)}</b><span>{lastBall!.commentary}</span></p>
    </section>
  );
}

export const kindOf = (n: string) => (n === 'W' ? 'wicket' : /^[46]$/.test(n) ? 'boundary' : /[a-z]/.test(n) ? 'extra' : undefined);
