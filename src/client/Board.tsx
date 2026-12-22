import { useEffect, useState } from 'react';
import { oversText, runRate } from '../shared/scoring.ts';
import { chip, type History, neededRate, onHatTrick, strikeRate } from '../shared/stats.ts';
import { Roll } from './Score.tsx';
import type { LiveMatch } from './useMatch.ts';

export function Freshness({ match }: { match: LiveMatch }) {
  const { status, lastAt } = match;
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ago = Math.max(0, Math.round((now - lastAt) / 1000));
  const text = status === 'live' ? (ago < 2 ? 'Live, updated just now' : `Live, updated ${ago} s ago`)
    : status === 'offline' ? `You’re offline. Score from ${new Date(lastAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : status === 'paused' ? 'Disconnected' : 'Reconnecting. We’ll catch you up';
  return <p className={`fresh ${status}`}><span className="lamp" aria-hidden="true" />{text}</p>;
}

export function Board({ match, heading: Heading = 'h1', fresh = true, past }: { match: LiveMatch; heading?: 'h1' | 'h2'; fresh?: boolean; past?: History | null }) {
  const { card, lastBall, data, status } = match;
  const inn = card.innings.at(-1);
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 5000); return () => clearTimeout(t); }, []);

  if (!data || !inn) {
    return (
      <section className="board" aria-busy={status === 'loading'}>
        {status === 'missing' ? <div className="board-note"><p className="board-team">There’s no match here.</p><a className="button" href="/match/demo">Open the live match</a></div> : status === 'failed'
          ? <div className="board-note" role="alert"><p>We can’t reach the ground. We’ll keep trying.</p><button onClick={() => location.reload()}>Try now</button></div>
          : <><p className="board-team">Getting the score…</p><div className="total waiting" aria-hidden="true"><span /></div><div className="board-note" role="status">{slow && <p>Still trying. If nobody has been here for a while, the server can take a minute to wake up.</p>}</div></>}
      </section>
    );
  }

  const need = inn.target && !inn.complete ? inn.target - inn.runs : null;
  const needed = neededRate(inn);
  const hatTrick = onHatTrick(data.balls, inn);
  const ballsLeft = 120 - inn.legalBalls;
  const over = inn.overs.at(-1)!;
  const at = (name: string | null) => inn.batters.find((b) => b.name === name);
  const bowler = inn.bowlers.find((b) => b.name === over.bowler)!;
  const ball = lastBall!;
  const mood = ball.wicket ? 'wicket' : ball.runsBat === 6 ? 'six' : undefined;
  const legal = over.balls.filter((n) => !/wd|nb/.test(n)).length;

  return (
    <section className="board" aria-label="Scoreboard" data-mood={mood} data-side={inn.battingTeam === data.match.teamA ? 'a' : 'b'}>
      {fresh && <Freshness match={match} />}
      <p className="sr">{inn.battingTeam} {inn.runs} for {inn.wickets} after {oversText(inn.legalBalls)} overs. Run rate {runRate(inn.runs, inn.legalBalls).toFixed(2)}.</p>
      <div className="board-top">
        <Heading className="board-team">{inn.battingTeam}</Heading>
        <div className="total"><Roll value={`${inn.runs}/${inn.wickets}`} /></div>
      </div>
      <dl className="figures" aria-hidden="true">
        <div><dt>Overs</dt><dd><Roll value={oversText(inn.legalBalls)} /></dd></div>
        <div><dt>Run rate</dt><dd><Roll value={runRate(inn.runs, inn.legalBalls).toFixed(2)} /></dd></div>
        {inn.target && <div><dt>Target</dt><dd>{inn.target}</dd></div>}
        {needed !== null && <div><dt>Needed</dt><dd><Roll value={needed.toFixed(2)} /></dd></div>}
      </dl>
      <p className="chase" data-need={need !== null || undefined}>{card.result ?? (need !== null ? `Need ${need} from ${ballsLeft} balls` : `${inn.bowlingTeam} bowling, innings ${inn.number}`)}</p>
      <p className="badges" role="status">{inn.freeHitNext && !inn.complete && <b>Free hit</b>}{hatTrick && <b>Hat-trick ball</b>}</p>
      <ul className="crease" aria-label="Batting">
        {[inn.striker, inn.nonStriker].map((n, i) => {
          const b = at(n);
          return <li key={i} className={i === 0 && n ? 'striker' : ''}>
            <p><span>{n ?? 'New batter coming in'}{i === 0 && n && <span className="sr">, on strike</span>}</span>{n && <b>{b?.runs ?? 0} <small>({b?.balls ?? 0})</small></b>}</p>
            {n && <p className="sub"><small>{b?.balls ? `SR ${strikeRate(b.runs, b.balls)}` : 'Yet to face'}</small>{past !== undefined && <Lately past={past} label="Last scores" items={past?.players[n]?.scores.map(chip)} />}</p>}
          </li>;
        })}
      </ul>
      <ul className="crease" aria-label="Bowling">
        <li><p><span>{bowler.name}</span><b>{bowler.wickets}/{bowler.runs} <small>({oversText(bowler.legalBalls)} ov)</small></b></p>
          <p className="sub"><small>{bowler.legalBalls > 0 ? `Econ ${runRate(bowler.runs, bowler.legalBalls).toFixed(1)}` : 'First ball to come'}</small>{past !== undefined && <Lately past={past} label="Last figures" items={past?.players[bowler.name]?.figures.map((f) => `${f.wickets}/${f.runs}`)} />}</p></li>
      </ul>
      <div className="over-now">
        <span aria-hidden="true">Over {over.over}</span>
        <ol className="this-over" aria-label={`Over ${over.over} so far`}>
          {over.balls.map((n, i) => <li key={`${over.over}.${i}`} data-kind={kindOf(n)}>{n}</li>)}
          {Array.from({ length: Math.max(0, 6 - legal) }, (_, i) => <li key={`left${i}`} className="left" aria-hidden="true" />)}
        </ol>
      </div>
      <p className="last-ball" key={ball.seq}><span>{ball.commentary}</span></p>
    </section>
  );
}

/** What this player did in the last three matches they had a part in. The line keeps its place while it loads. */
function Lately({ past, label, items }: { past: History | null; label: string; items?: string[] }) {
  return <span className="lately" title={items?.length ? label : undefined}>{!past ? '\u00a0' : items?.length ? <><span className="sr">{label}</span>{items.slice(0, 3).map((s, i) => <b key={i}>{s}</b>)}</> : 'No earlier matches'}</span>;
}

export const kindOf = (n: string) => (n === 'W' ? 'wicket' : /^[46]$/.test(n) ? 'boundary' : /[a-z]/.test(n) ? 'extra' : undefined);
