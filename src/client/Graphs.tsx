import { useEffect, useId, useRef, useState } from 'react';
import { chanceOf } from '../shared/chance.ts';
import type { Ball, Innings } from '../shared/types.ts';
import { Page } from './panels.tsx';
import { ShareButton } from './ShareButton.tsx';
import { SIDE, wormCard } from './share.ts';
import { HowScored, Phases } from './Stats.tsx';
import type { LiveMatch } from './useMatch.ts';

type Point = [over: number, value: number];
interface Line { name: string; color: string; points: Point[]; outs?: Point[]; dash?: boolean; fill?: boolean }

const oversIn = (b: Ball) => { const [o, n] = b.score.overs.split('.').map(Number); return o + n / 6; };
const overName = (x: number) => { const n = Math.round(x * 6); return `${Math.floor(n / 6)}.${n % 6}`; };

/** Measured rather than stretched, so text and dots keep their shape at every width. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return [ref, width] as const;
}

const HEIGHT = 216, LEFT = 32, RIGHT = 14, TOP = 12, BOTTOM = 24;
function LineGraph({ lines, max, step, digits = 0, summary }: { lines: Line[]; max: number; step: number; digits?: number; summary: string }) {
  const [ref, width] = useWidth();
  const [over, setOver] = useState<number | null>(null);
  const id = useId();
  const w = width - LEFT - RIGHT, h = HEIGHT - TOP - BOTTOM;
  const x = (v: number) => LEFT + (v / 20) * w;
  const y = (v: number) => TOP + h - (Math.min(max, v) / max) * h;
  const path = (p: Point[]) => p.map(([a, b], i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join('');
  const valueAt = (l: Line, at: number) => (at > (l.points.at(-1)?.[0] ?? -1) + 0.17 ? undefined : l.points.findLast(([a]) => a <= at + 0.001));
  const shown = over === null ? [] : lines.map((l) => ({ l, p: valueAt(l, over) })).filter((s) => s.p);
  return (
    <div className="graph" ref={ref} role="img" aria-label={summary}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOver(Math.min(20, Math.max(0, Math.round(((e.clientX - r.left - LEFT) / w) * 120) / 6))); }}
      onPointerLeave={() => setOver(null)}>
      {w > 0 && <svg width={width} height={HEIGHT} aria-hidden="true">
        <defs>{lines.map((l, i) => l.fill && <linearGradient key={i} id={`${id}${i}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={l.color} stopOpacity=".38" /><stop offset="1" stopColor={l.color} stopOpacity="0" /></linearGradient>)}</defs>
        {Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map((v) => <g key={v}><line className="grid" x1={LEFT} x2={LEFT + w} y1={y(v)} y2={y(v)} /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
        {[0, 5, 10, 15, 20].map((v) => <text key={v} x={x(v)} y={HEIGHT - 5} textAnchor="middle">{v}</text>)}
        {lines.map((l, i) => l.points.length > 1 && <g key={i} style={{ color: l.color }}>
          {l.fill && <path d={`${path(l.points)}L${x(l.points.at(-1)![0])} ${TOP + h}L${x(l.points[0][0])} ${TOP + h}Z`} fill={`url(#${id}${i})`} />}
          <path className="line" d={path(l.points)} strokeDasharray={l.dash ? '2 6' : undefined} />
        </g>)}
        {over !== null && shown.length > 0 && <line className="cross" x1={x(over)} x2={x(over)} y1={TOP} y2={TOP + h} />}
        {lines.map((l, i) => <g key={i}>
          {l.outs?.map(([a, b], n) => <g key={n} className="out" transform={`translate(${x(a)} ${y(b)})`}><rect x="-8" y="-8" width="16" height="16" rx="5" /><text y="4" textAnchor="middle">W</text></g>)}
          {l.points.length > 0 && <circle className="tip" cx={x(l.points.at(-1)![0])} cy={y(l.points.at(-1)![1])} r="5" fill={l.color} />}
        </g>)}
        {shown.map(({ l, p }) => <circle key={l.name} className="tip" cx={x(p![0])} cy={y(p![1])} r="4.5" fill={l.color} />)}
      </svg>}
      {over !== null && shown.length > 0 && <div className="tooltip" style={x(over) > width / 2 ? { right: width - x(over) + 12 } : { left: x(over) + 12 }}>
        <span>After {overName(over)} overs</span>
        {shown.map(({ l, p }) => <p key={l.name}><i style={{ background: l.color }} />{l.name} <b>{p![1].toFixed(digits)}</b></p>)}
      </div>}
    </div>
  );
}

const Key = ({ lines }: { lines: { name: string; color: string; value: string; dash?: boolean }[] }) =>
  <ul className="key">{lines.map((l) => <li key={l.name}><i style={{ color: l.color }} data-dash={l.dash || undefined} />{l.name} <b>{l.value}</b></li>)}</ul>;

export function WinChance({ match }: { match: LiveMatch }) {
  const { data, lastBall, card } = match;
  const chance = data && chanceOf(data.match.teamA, lastBall);
  if (!data || chance === null) return null;
  // Nothing is certain until it is over.
  const a = card.result ? Math.round(chance * 100) : Math.min(99, Math.max(1, Math.round(chance * 100)));
  return (
    <section className="page win" aria-label="Win chance">
      <header><h2>Win chance</h2></header>
      <p className="sr">{data.match.teamA} {a}%, {data.match.teamB} {100 - a}%</p>
      <div className="win-names" aria-hidden="true"><span>{data.match.teamA}</span><span>{data.match.teamB}</span></div>
      <div className="split" aria-hidden="true"><i data-side="a" style={{ flexGrow: a }} /><i data-side="b" style={{ flexGrow: 100 - a }} /></div>
      <div className="split-names" aria-hidden="true"><b data-side="a">{a}%</b><b data-side="b">{100 - a}%</b></div>
    </section>
  );
}

const heat = (runs: number) => (runs > 10 ? 3 : runs > 5 ? 2 : 1);
function EachOver({ inn, calling }: { inn: Innings; calling?: number }) {
  const most = Math.max(12, ...inn.overs.map((o) => o.runs));
  return (
    <ol className="heat">
      {Array.from({ length: 20 }, (_, i) => {
        const o = inn.overs.find((x) => x.over === i + 1);
        return (
          <li key={i} data-heat={o && heat(o.runs)} data-now={(o && !o.complete) || undefined} data-calling={calling === i + 1 || undefined}>
            <span aria-hidden="true">{i + 1}</span><b aria-hidden="true" style={{ height: o ? 20 + (o.runs / most) * 92 : undefined }}>{o?.runs}</b>{!!o?.wickets && <em aria-hidden="true">{Array.from({ length: o.wickets }, (_, w) => <i key={w} />)}</em>}
            <span className="sr">Over {i + 1}: {o ? `${o.runs} runs${o.wickets ? `, ${o.wickets} out` : ''}` : 'not bowled yet'}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Graphs({ match }: { match: LiveMatch }) {
  const { data, card, open } = match;
  const inn = card.innings.at(-1);
  if (!data || !inn) return <Page title="Graphs"><p className="empty">The graphs start with the first ball.</p></Page>;
  const color = (team: string) => `var(--side-${team === data.match.teamA ? 'a' : 'b'})`;
  const played = card.innings.map((n) => ({ n, balls: data.balls.filter((b) => b.innings === n.number) }));
  const balls = played.at(-1)!.balls;

  // The first over swings too wildly to mean anything, so both rates start after it.
  const rated = balls.filter((b) => oversIn(b) >= 1);
  const current: Line = { name: 'Run rate', color: color(inn.battingTeam), fill: true, points: rated.map((b) => [oversIn(b), b.score.runRate]), outs: rated.filter((b) => b.wicket).map((b) => [oversIn(b), b.score.runRate]) };
  const needed: Line = { name: 'Needed', color: 'var(--needed)', dash: true, points: inn.target === null ? [] : rated.filter((b) => oversIn(b) < 20 && b.score.runs < inn.target!).map((b) => [oversIn(b), (inn.target! - b.score.runs) / (20 - oversIn(b))]) };
  const rates = needed.points.length ? [needed, current] : [current];
  const topRate = Math.min(24, Math.ceil(Math.max(9, ...rates.flatMap((l) => l.points.map((p) => p[1]))) / 3) * 3);

  const worm: Line[] = played.map(({ n, balls }) => ({ name: n.battingTeam, color: color(n.battingTeam), fill: n === inn, points: [[0, 0], ...balls.map((b): Point => [oversIn(b), b.score.runs])], outs: balls.filter((b) => b.wicket).map((b) => [oversIn(b), b.score.runs]) }));
  const topRuns = Math.ceil(Math.max(120, ...card.innings.map((n) => n.runs)) / 40) * 40;
  const say = (l: Line, digits: number) => l.points.at(-1)?.[1].toFixed(digits) ?? '–';
  return (
    <>
      <Page title="Run rate" extra={<Key lines={rates.toReversed().map((l) => ({ ...l, value: say(l, 2) }))} />}>
        <LineGraph lines={rates} max={topRate} step={topRate > 15 ? 6 : 3} digits={2} summary={`Run rate by over. ${rates.toReversed().map((l) => `${l.name} ${say(l, 2)}`).join(', ')}.`} />
      </Page>
      <Page title="Runs in each over" className="each">
        <EachOver inn={inn} calling={open?.cycle === card.cycle && open.innings === inn.number ? open.over : undefined} />
        <p className="heat-key hint"><i data-heat="1" />0–5<i data-heat="2" />6–10<i data-heat="3" />11+<em><i /></em>Wicket</p>
      </Page>
      <Page title="Worm" extra={<Key lines={played.map(({ n }) => ({ name: n.battingTeam, color: color(n.battingTeam), value: `${n.runs}/${n.wickets}` }))} />}>
        <LineGraph lines={worm} max={topRuns} step={40} summary={`Runs as the overs go by. ${played.map(({ n }) => `${n.battingTeam} ${n.runs} for ${n.wickets}`).join(', ')}.`} />
        <ShareButton label="Share this graph" name="gullycast-worm" draw={() => wormCard({ title: card.result ?? `${inn.battingTeam} ${inn.runs}/${inn.wickets}`, lines: worm.map((l, i) => ({ name: l.name.split(' ')[0], color: SIDE[l.name === data.match.teamA ? 'a' : 'b'].bright, points: l.points, outs: l.outs!, score: `${played[i].n.runs}/${played[i].n.wickets}` })) })} />
      </Page>
      <HowScored match={match} />
      <Phases match={match} />
    </>
  );
}
