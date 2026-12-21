import { useEffect, useState } from 'react';
import { battingOrder, oversText, runRate } from '../shared/scoring.ts';
import { breakdown, chip, currentStand, type History, pair, phases, projected, strikeRate } from '../shared/stats.ts';
import { api } from './api.ts';
import { Page } from './panels.tsx';
import type { LiveMatch } from './useMatch.ts';

const last = (name: string) => name.split(' ').at(-1)!;

/** Asked for once per match, since past matches only change when this one ends. A lost request is tried again. */
export function useHistory(id: string, cycle: number | undefined) {
  const [past, setPast] = useState<History | null>(null);
  useEffect(() => {
    if (cycle === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined, gone = false;
    const ask = (wait: number) => api<History>('GET', `/api/matches/${id}/history`).then((h) => {
      // During an update, a server still on the last version leaves out the figures.
      if (!Object.values(h.players).every((p) => p.figures)) throw new Error('old answer');
      if (!gone) setPast(h);
    }).catch(() => { if (!gone) timer = setTimeout(ask, wait, Math.min(wait * 2, 60_000)); });
    void ask(3000);
    return () => { gone = true; clearTimeout(timer); };
  }, [id, cycle]);
  return past;
}

/** The stand, the duel and where the score is heading. */
export function Middle({ match, past }: { match: LiveMatch; past: History | null }) {
  const { data, card } = match;
  const inn = card.innings.at(-1);
  if (!data || !inn || inn.complete) return null;
  const stand = currentStand(data.balls, inn);
  const [one, two] = stand.by;
  const side = inn.battingTeam === data.match.teamA ? 'a' : 'b';
  const bowler = inn.overs.at(-1)?.bowler;
  const met = past && inn.striker && bowler ? past.matchups[pair(inn.striker, bowler)] : undefined;
  return (
    <section className="page duel" aria-label="In the middle">
      <header><h2>In the middle</h2></header>
      {one && two ? <>
        <p className="lead">Stand for wicket {stand.wicket}: <b>{stand.runs}</b> <small>off {stand.balls}</small></p>
        <div className="split" data-side={side} aria-hidden="true">{one.runs + two.runs > 0 ? <><i style={{ flexGrow: one.runs }} /><i className="pale" style={{ flexGrow: two.runs }} /></> : <i className="none" />}</div>
        <div className="ends"><p>{one.name} <b>{one.runs}</b> <small>off {one.balls}</small></p><p>{two.name} <b>{two.runs}</b> <small>off {two.balls}</small></p></div>
      </> : <p className="hint">A new batter is on the way.</p>}
      {met && met.balls > 0 && <p className="versus">{last(inn.striker!)} against {last(bowler!)} in earlier matches: <b>{met.runs}</b> off {met.balls}, {met.outs === 0 ? 'never out' : met.outs === 1 ? 'out once' : `out ${met.outs} times`}. <small>Strike rate {strikeRate(met.runs, met.balls)}</small></p>}
      {inn.number === 1 && inn.legalBalls >= 6 && <><h3>Heading for</h3><dl className="heading-for">{projected(inn).map((p) => <div key={p.rate ?? 'own'}><dt>{p.rate === null ? 'At this rate' : `At ${p.rate} an over`}</dt><dd>{p.runs}</dd></div>)}</dl></>}
    </section>
  );
}

/** Who plays next and when. The demo plays these two teams again as soon as a match ends, so the time left is worked out from the balls left and the pace so far. */
export function NextMatch({ match, past, onMore }: { match: LiveMatch; past: History | null; onMore?: () => void }) {
  const { data, card } = match;
  const inn = card.innings.at(-1);
  if (!data || !inn) return null;
  const { balls } = data, teams: [string, string] = [data.match.teamA, data.match.teamB];
  const [first] = battingOrder(card.cycle + 1, teams);
  const left = card.result ? 0 : 120 - inn.legalBalls + (inn.number === 1 ? 120 : 0);
  const pace = balls.length > 6 ? (balls.at(-1)!.ts - balls[0].ts) / (balls.length - 1) : null;
  const minutes = pace && Math.round((left * pace) / 60_000);
  const best = teams.map((team) => Object.entries(past?.players ?? {}).filter(([, p]) => p.team === team && p.scores.length).map(([name, p]) => ({ name, runs: p.scores.reduce((t, x) => t + x.runs, 0), times: p.scores.length })).sort((a, b) => b.runs - a.runs)[0]).filter(Boolean);
  return (
    <Page title="Next match" className="next" extra={onMore && <button className="plain" onClick={onMore}>Past matches</button>}>
      <p className="lead">{teams[0]} v {teams[1]}</p>
      <p>{first} bat first. {left === 0 ? 'Starting now.' : !minutes ? 'It starts as soon as this one ends.' : `It starts when this one ends, in about ${minutes} minute${minutes === 1 ? '' : 's'}${inn.number === 2 ? ' or sooner' : ''}.`}</p>
      {!onMore && best.length > 0 && <><h3>In form</h3><ul>{best.map((b) => <li key={b.name}>{b.name} <span><b>{b.runs}</b> runs in {b.times === 1 ? 'one innings' : `the last ${b.times} innings`}</span></li>)}</ul></>}
    </Page>
  );
}

/** The next match, then the ones these two teams have already played here. */
export function Matches({ match, past }: { match: LiveMatch; past: History | null }) {
  return (
    <>
      <NextMatch match={match} past={past} />
      <Page title="Previous matches" className="meetings">
        {!past?.matches ? <p className="empty">{past ? 'These teams are meeting for the first time. Results appear after this match.' : 'Looking up past matches…'}</p>
          : <ol>{past.recent.map((m) => (
            <li key={m.cycle}><b>{m.result}</b><small>{m.innings.map((i) => `${i.team} ${i.runs}/${i.wickets} (${oversText(i.legalBalls)})`).join(', ')}</small></li>
          ))}</ol>}
      </Page>
    </>
  );
}

/** How each player did in the matches before this one. */
export function Players({ match, past }: { match: LiveMatch; past: History | null }) {
  const { data, card } = match;
  const [team, setTeam] = useState<string | null>(null);
  if (!data || !past?.matches) return <Page title="Previous matches, player by player"><p className="empty">{past ? 'These teams are meeting for the first time. Past scores appear after this match.' : 'Looking up past matches…'}</p></Page>;
  const teams = [data.match.teamA, data.match.teamB];
  const shown = team ?? card.innings.at(-1)?.battingTeam ?? teams[0];
  return (
    <Page title="Previous matches, player by player" className="form">
      <div className="pick" role="group" aria-label="Team">{teams.map((t) => <button key={t} className="pill" aria-pressed={shown === t} onClick={() => setTeam(t)}>{t}</button>)}</div>
      <p className="hint">Up to five each, newest first. * means not out.</p>
      <ul>{Object.entries(past.players).filter(([, p]) => p.team === shown).map(([name, p]) => {
        const { catches, runOuts, stumpings } = p.field;
        const field = [catches && `${catches} catch${catches === 1 ? '' : 'es'}`, runOuts && `${runOuts} run-out${runOuts === 1 ? '' : 's'}`, stumpings && `${stumpings} stumping${stumpings === 1 ? '' : 's'}`].filter(Boolean).join(', ');
        const runs = p.scores.reduce((t, s) => t + s.runs, 0), balls = p.scores.reduce((t, s) => t + s.balls, 0);
        const wickets = p.figures.reduce((t, f) => t + f.wickets, 0), given = p.figures.reduce((t, f) => t + f.runs, 0), bowled = p.figures.reduce((t, f) => t + f.legalBalls, 0);
        return (
          <li key={name}>
            <h3>{name}</h3>
            {p.scores.length > 0 && <><p>Batting <small>{runs} runs{balls > 0 && `, strike rate ${strikeRate(runs, balls)}`}</small></p>
              <ol aria-label={`${name}, last scores`}>{p.scores.map((s, i) => <li key={i} data-big={s.runs >= 50 || undefined}>{chip(s)}</li>)}</ol></>}
            {p.figures.length > 0 && <><p>Bowling <small>{wickets} wicket{wickets === 1 ? '' : 's'}{bowled > 0 && `, ${runRate(given, bowled).toFixed(1)} an over`}</small></p>
              <ol aria-label={`${name}, last bowling figures`}>{p.figures.map((f, i) => <li key={i} data-big={f.wickets >= 3 || undefined}>{f.wickets}/{f.runs}</li>)}</ol></>}
            {!p.scores.length && !p.figures.length && <p className="hint">Has not batted or bowled yet.</p>}
            {field && <p className="hint">Fielding: {field}</p>}
          </li>
        );
      })}</ul>
    </Page>
  );
}

/** Six colours that stay apart for colour-blind fans, in the order they were checked in. The numbers are always beside them. */
const SHOTS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];
const R = 62, ROUND = 2 * Math.PI * R;

export function HowScored({ match }: { match: LiveMatch }) {
  const [who, setWho] = useState('');
  const inn = match.card.innings.at(-1)!;
  const batter = inn.batters.some((b) => b.name === who) ? who : undefined;
  const balls = match.data!.balls.filter((b) => b.innings === inn.number);
  const rows = breakdown(balls, batter);
  const total = rows.reduce((t, r) => t + r.runs, 0);
  let from = 0;
  return (
    <Page title="Where the runs came from" extra={<label className="who-for"><span className="sr">Show runs for</span><select value={batter ?? ''} onChange={(e) => setWho(e.target.value)}><option value="">{inn.battingTeam}</option>{inn.batters.map((b) => <option key={b.name}>{b.name}</option>)}</select></label>}>
      <div className="shots">
        <svg viewBox="0 0 160 160" aria-hidden="true">
          {total === 0 && <circle className="ring" cx="80" cy="80" r={R} />}
          {rows.map((r, i) => {
            const share = total ? (r.runs / total) * ROUND : 0;
            const at = from;
            from += share;
            return share > 0 && <circle key={r.name} cx="80" cy="80" r={R} stroke={SHOTS[i]} strokeDasharray={`${Math.max(1, share - (share < ROUND ? 2 : 0))} ${ROUND}`} strokeDashoffset={-at} transform="rotate(-90 80 80)" />;
          })}
          <text x="80" y="90" textAnchor="middle">{total}</text>
        </svg>
        <table><thead className="sr"><tr><th>Shot</th><th>Runs</th><th>Share</th></tr></thead><tbody>{rows.map((r, i) => <tr key={r.name}><th scope="row"><i style={{ background: SHOTS[i] }} />{r.name}</th><td><b>{r.runs}</b></td><td>{total ? Math.round((r.runs / total) * 100) : 0}%</td></tr>)}</tbody></table>
      </div>
    </Page>
  );
}

export function Phases({ match }: { match: LiveMatch }) {
  const sides = match.card.innings.map((n) => ({ n, phases: phases(match.data!.balls.filter((b) => b.innings === n.number)) }));
  return (
    <Page title="Phase by phase">
      <table className="phases">
        <thead><tr><th scope="col">Overs</th>{sides.map(({ n }) => <th key={n.number} scope="col">{n.battingTeam.split(' ')[0]}</th>)}</tr></thead>
        <tbody>{sides[0].phases.map((p, i) => <tr key={p.name}><th scope="row">{p.name}<small>{p.from} to {p.to}</small></th>{sides.map(({ n, phases }) => {
          const x = phases[i];
          return <td key={n.number}>{x.legalBalls || x.runs ? <><b>{x.runs}/{x.wickets}</b><small>{runRate(x.runs, x.legalBalls).toFixed(2)} an over</small></> : <small>Not yet</small>}</td>;
        })}</tr>)}</tbody>
      </table>
    </Page>
  );
}
