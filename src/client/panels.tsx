import { type FormEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BUCKETS, notation, oversText, runRate } from '../shared/scoring.ts';
import { dotPercent, fielding, milestones, overRuns, strikeRate } from '../shared/stats.ts';
import type { Ball, Bucket, ChatMessage, Innings } from '../shared/types.ts';
import { api, ApiError, signedIn, useSession } from './api.ts';
import { kindOf } from './Board.tsx';
import { RoomPicker } from './Rooms.tsx';
import { ShareButton } from './ShareButton.tsx';
import { momentCard, SIDE } from './share.ts';
import { roomName } from '../shared/rooms.ts';
import { Icon } from './icons.tsx';
import type { LiveMatch } from './useMatch.ts';
import { hush, readyVoice, type Say, say } from './voice.ts';

export function Page({ title, children, extra, className = '' }: { title: string; children: ReactNode; extra?: ReactNode; className?: string }) {
  return <section className={`page ${className}`} aria-label={title}><header><h2>{title}</h2>{extra}</header>{children}</section>;
}
type NeedLogin = (then: () => void) => void;
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

interface Mine { cycle: number; innings: number; over: number; bucket: Bucket; points: number | null; overRuns: number | null; status: 'scored' | 'void' | 'pending' }

export function Predict({ match, id, needLogin, onLeaders }: { match: LiveMatch; id: string; needLogin: NeedLogin; onLeaders: () => void }) {
  const session = useSession();
  const { open, card, data } = match;
  const [mine, setMine] = useState<Mine[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const board = data?.leaderboard;

  const refresh = useCallback(() => api<{ predictions: Mine[] }>('GET', `/api/matches/${id}/predictions/me`).then((r) => setMine(r.predictions), () => {}), [id]);
  useEffect(() => { if (session) void refresh(); else setMine([]); }, [session, board, refresh]);
  const overKey = open && `${open.cycle}.${open.innings}.${open.over}`;
  const latestOpen = useRef(open);
  latestOpen.current = open;
  useEffect(() => setError(''), [overKey]);
  if (!open) return null;

  const picked = mine.find((m) => m.cycle === open.cycle && m.innings === open.innings && m.over === open.over);
  const latest = mine.find((m) => m.status === 'scored');
  const waiting = mine.find((m) => m.status === 'pending' && m !== picked);
  const pick = async (bucket: Bucket) => {
    if (!signedIn()) return needLogin(() => void pick(bucket));
    setBusy(true);
    setError('');
    try { await api('POST', `/api/matches/${id}/predictions`, { innings: open.innings, over: open.over, bucket }); await refresh(); }
    catch (e) {
      // Signing up takes longer than an over, so say which one got away.
      const next = latestOpen.current;
      const late = e instanceof ApiError && e.status === 409 && next && (next.over !== open.over || next.innings !== open.innings);
      setError(late ? `Over ${open.over} already started, so that call didn’t count. Over ${next.over} is open now.` : errorText(e));
    }
    setBusy(false);
  };
  const now = card.innings.at(-1);
  const newInnings = open.innings !== now?.number || open.cycle !== card.cycle;

  return (
    <Page title={`Call over ${open.over}${newInnings ? (open.innings === 2 ? ' of the chase' : ' of the next match') : ''}`} className="predict" extra={<button className="plain" onClick={onLeaders}>Leaderboard</button>}>
      <div className="buckets" role="group" aria-label={`Runs in over ${open.over}`}>
        {BUCKETS.map((b) => (
          <button key={b} disabled={busy || !!picked || match.status !== 'live'} aria-pressed={picked?.bucket === b} onClick={() => void pick(b)}>
            <b>{b.replace('-', '–')}</b> runs
          </button>
        ))}
      </div>
      <p className="hint" role="status">
        {error ? <span className="error">{error}</span>
          : picked ? `You’re in. Locked at ${picked.bucket.replace('-', '–')} for over ${picked.over}.`
          : 'Locks when the over starts. 10 points if you’re right, 3 if you’re one box out.'}
      </p>
      {waiting && <p className="hint">Riding on this over: {waiting.bucket.replace('-', '–')} for over {waiting.over}.</p>}
      {latest && <p className="hint">Over {latest.over} went for {latest.overRuns}. You called {latest.bucket.replace('-', '–')}: <b>{latest.points} points</b>.</p>}
    </Page>
  );
}

export function Leaders({ match }: { match: LiveMatch }) {
  const session = useSession();
  const rows = match.data?.leaderboard ?? [];
  return (
    <Page title="Leaderboard">
      {rows.length === 0 ? <p className="empty">Nobody has called an over yet. Call the next one and you’ll lead.</p> : (
        <table>
          <thead><tr><th scope="col">Rank</th><th scope="col">Fan</th><th scope="col">Spot on</th><th scope="col">Points</th></tr></thead>
          <tbody>{rows.slice(0, 20).map((r) => (
            <tr key={r.userId} className={r.userId === session?.user.id ? 'me' : ''}><td>{r.rank}</td><td>{r.name}{r.userId === session?.user.id && ' (you)'}</td><td>{r.correct} of {r.predictions}</td><td><b>{r.points}</b></td></tr>
          ))}</tbody>
        </table>
      )}
      <p className="hint">Points are for pride. There are no prizes, and it never costs anything.</p>
    </Page>
  );
}

const FILTERS = ['All', 'Wickets', 'Boundaries', 'Milestones', 'Overs'] as const;

const FEW = 8;

export function Feed({ match }: { match: LiveMatch }) {
  const [show, setShow] = useState(FEW);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const every = match.data?.balls;
  const marks = useMemo(() => milestones(every ?? []), [every]);
  const balls = (every ?? []).filter((b) => filter === 'Wickets' ? b.wicket : filter === 'Boundaries' ? b.runsBat === 4 || b.runsBat === 6 : filter === 'Milestones' ? marks.has(b.seq) : true);
  const recent = balls.slice(-show).reverse();
  const summary = match.data?.summary;
  const list = useRef<HTMLOListElement>(null);
  const newest = recent[0]?.seq;
  const before = useRef(newest);
  // The rows below make room for the new ball instead of jumping.
  useLayoutEffect(() => {
    const first = list.current?.firstElementChild;
    if (first && filter === 'All' && newest === (before.current ?? 0) + 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      list.current!.animate([{ transform: `translateY(${-first.getBoundingClientRect().height}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1)' });
      first.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
    }
    before.current = newest;
  }, [newest]);
  const share = (b: Ball) => {
    const mark = marks.get(b.seq), side = SIDE[b.battingTeam === match.data!.match.teamA ? 'a' : 'b'];
    return momentCard({ headline: b.wicket ? `${b.wicket.player} is out` : mark!, detail: b.commentary, score: `${b.score.runs}/${b.score.wickets}`, team: `${b.battingTeam}, ${b.score.overs} overs`, ground: b.wicket ? '#a8121f' : side.deep });
  };
  return (
    <Page title="Ball by ball">
      <div className="pick" role="group" aria-label="Show">{FILTERS.map((f) => <button key={f} className="pill" aria-pressed={filter === f} onClick={() => { setFilter(f); setShow(f === 'All' ? FEW : 24); }}>{f}</button>)}</div>
      {recent.length === 0 && <p className="empty">{filter === 'All' || filter === 'Overs' ? 'The players are walking out. The first ball is seconds away.' : `No ${filter.toLowerCase()} yet in this match.`}</p>}
      {filter === 'Overs' ? match.card.innings.toReversed().map((inn) => <OverRows key={inn.number} inn={inn} />) : <div className="feed-window"><ol className="feed" ref={list}>
        {recent.map((b) => (
          <li key={b.seq} data-kind={kindOf(notation(b))}>
            <span className="where">{b.over - 1}.{b.ball}</span>
            <b className="mark">{notation(b)}</b>
            <p><span>{b.bowler} to {b.batter}{b.freeHit && ', free hit'}</span>{marks.has(b.seq) && <strong>{marks.get(b.seq)}.</strong>}{b.commentary}</p>
            {(b.wicket || marks.has(b.seq)) && <ShareButton label={`Share: ${b.wicket ? `${b.wicket.player} is out` : marks.get(b.seq)}`} name={`gullycast-${b.seq}`} draw={() => share(b)} small />}
          </li>
        ))}
      </ol></div>}
      {filter !== 'Overs' && balls.length > show && <button className="plain" onClick={() => setShow(show + 48)}>Show earlier balls</button>}
      {summary && filter === 'All' && (
        <div className="summary">
          <h3>{summary.innings === 1 ? 'First innings' : 'Last match'}: {summary.headline}</h3>
          <ul>{summary.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
        </div>
      )}
    </Page>
  );
}

function OverRows({ inn }: { inn: Innings }) {
  return (
    <div className="over-rows">
      <h3>{inn.battingTeam}</h3>
      <ol>{inn.overs.toReversed().map((o) => (
        <li key={o.over}><p><b>Over {o.over}</b><small>{o.bowler}</small></p><ul className="this-over" aria-label={`Balls in over ${o.over}`}>{o.balls.map((n, i) => <li key={i} data-kind={kindOf(n)}>{n}</li>)}</ul><p className="sum">{overRuns(o)}</p></li>
      ))}</ol>
    </div>
  );
}

/** One innings at a time, starting with the one being played. */
export function Card({ match }: { match: LiveMatch }) {
  const { card, data } = match;
  const [chosen, setChosen] = useState<number | null>(null);
  const inn = card.innings.find((n) => n.number === chosen) ?? card.innings.at(-1);
  if (!data || !inn) return <Page title="Scorecard"><p className="empty">The scorecard starts with the first ball.</p></Page>;
  return (
    <Page title="Scorecard">
      <div className="pick" role="group" aria-label="Innings">{card.innings.map((n) => <button key={n.number} className="pill" aria-pressed={n === inn} onClick={() => setChosen(n === card.innings.at(-1) ? null : n.number)}>{n.battingTeam}</button>)}</div>
      <InningsCard inn={inn} balls={data.balls.filter((b) => b.innings === inn.number)} side={inn.battingTeam === data.match.teamA ? 'a' : 'b'} />
    </Page>
  );
}

function InningsCard({ inn, balls, side }: { inn: Innings; balls: Ball[]; side: 'a' | 'b' }) {
  const caught = fielding(balls);
  const { wide, noball, bye, legbye } = inn.extras;
  const kinds = [[bye, 'b'], [legbye, 'lb'], [noball, 'nb'], [wide, 'w']].filter(([n]) => n).map(([n, k]) => `${k} ${n}`).join(', ');
  return (
    <div className="innings" data-side={side}>
      <h3>{inn.battingTeam} <small>{inn.number === 1 ? 'First innings' : 'Chasing ' + inn.target}</small></h3>
      <table className="batting">
        <thead><tr><th scope="col">Batting</th><th scope="col"><abbr title="Runs">R</abbr></th><th scope="col"><abbr title="Balls">B</abbr></th><th scope="col">4s</th><th scope="col">6s</th><th scope="col"><abbr title="Strike rate">SR</abbr></th></tr></thead>
        <tbody>{inn.batters.map((b) => <tr key={b.name} data-in={!b.out && !inn.complete || undefined}><th scope="row"><div><span>{b.name}</span><small>{b.out ?? 'not out'}</small></div></th><td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{strikeRate(b.runs, b.balls).toFixed(1)}</td></tr>)}</tbody>
        <tfoot>
          <tr><th scope="row"><div><span>Extras</span><small>{kinds && `(${kinds})`}</small></div></th><td><b>{wide + noball + bye + legbye}</b></td><td colSpan={4} /></tr>
          <tr className="sum-up"><th scope="row"><div><span>Total</span><small>{oversText(inn.legalBalls)} overs, {runRate(inn.runs, inn.legalBalls).toFixed(2)} an over</small></div></th><td colSpan={5}><b>{inn.runs}/{inn.wickets}</b></td></tr>
        </tfoot>
      </table>
      {inn.fallOfWickets.length > 0 && <><h4>Fall of wickets</h4><ol className="fall">{inn.fallOfWickets.map((f) => <li key={f.wickets}><b>{f.wickets}-{f.runs}</b> <small>{f.player}, {f.overs} ov</small></li>)}</ol></>}
      <table className="bowling">
        <thead><tr><th scope="col">Bowling</th><th scope="col"><abbr title="Overs">O</abbr></th><th scope="col"><abbr title="Maidens">M</abbr></th><th scope="col"><abbr title="Runs">R</abbr></th><th scope="col"><abbr title="Wickets">W</abbr></th><th scope="col"><abbr title="Economy">Econ</abbr></th><th scope="col"><abbr title="Dot balls">Dots</abbr></th></tr></thead>
        <tbody>{inn.bowlers.map((b) => <tr key={b.name}><th scope="row">{b.name}</th><td>{oversText(b.legalBalls)}</td><td>{b.maidens}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td><td>{runRate(b.runs, b.legalBalls).toFixed(1)}</td><td>{dotPercent(balls, b.name)}%</td></tr>)}</tbody>
      </table>
      {caught.length > 0 && <table>
        <thead><tr><th scope="col">Fielding</th><th scope="col">Catches</th><th scope="col">Run-outs</th><th scope="col">Stumpings</th></tr></thead>
        <tbody>{caught.map((f) => <tr key={f.name}><th scope="row">{f.name}</th><td>{f.catches}</td><td>{f.runOuts}</td><td>{f.stumpings}</td></tr>)}</tbody>
      </table>}
    </div>
  );
}

/** Wickets and sixes appear among the messages, so the talk makes sense later. */
const moments = (match: LiveMatch) => (match.data?.balls ?? []).filter((b) => b.wicket || b.runsBat === 6).slice(-6).map((b) => ({
  type: 'moment' as const, id: b.seq, ts: b.ts, kind: b.wicket ? 'wicket' : 'boundary',
  text: b.wicket ? `${b.wicket.player} is out.` : `${b.batter} hits a six.`, score: `${b.score.runs}/${b.score.wickets}`,
}));

export function Chat({ match, id, needLogin }: { match: LiveMatch; id: string; needLogin: NeedLogin }) {
  const session = useSession();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [behind, setBehind] = useState(false);
  const queue = useRef(Promise.resolve());
  const list = useRef<HTMLOListElement>(null);
  const pinned = useRef(true);
  const { side, data } = match;
  const chat = data?.chat ?? [];
  const rows = [...chat, ...moments(match)].sort((a, b) => a.ts - b.ts);
  const newest = rows.at(-1)?.ts;
  const teams = { a: data?.match.teamA.split(' ')[0], b: data?.match.teamB.split(' ')[0] };
  const toEnd = () => { list.current!.scrollTop = list.current!.scrollHeight; };
  useEffect(() => { if (pinned.current) toEnd(); else setBehind(true); }, [newest]);
  // Opening the tab, or the keyboard, changes the height: stay at the newest message.
  useEffect(() => { const o = new ResizeObserver(() => { if (pinned.current) toEnd(); }); o.observe(list.current!); return () => o.disconnect(); }, []);

  // The box empties at once and messages go out in turn, so nobody loses what they type while one is sending.
  const send = (message: string, typed = true) => {
    if (!message.trim()) return;
    if (!signedIn()) return needLogin(() => send(message, typed));
    if (typed) setText('');
    setError('');
    pinned.current = true;
    queue.current = queue.current.then(async () => {
      try { match.addChat((await api<{ message: ChatMessage }>('POST', `/api/matches/${id}/chat`, { text: message, side, room: match.seat?.room })).message); }
      catch (e) { setError(errorText(e)); if (typed) setText((now) => now || message); }
    });
  };
  const quick = ['What a shot!', side ? `Come on ${teams[side]}!` : 'Come on!', 'Big over coming', 'Need a wicket here'];
  return (
    <Page title={match.seat ? roomName(match.seat.room) : 'Fan room'} className="chat" extra={<RoomPicker match={match} id={id} />}>
      {match.seat && <p className="place" role="status">{match.seat.full ? `${roomName(match.seat.full)} is full right now. ` : ''}{match.seat.here.toLocaleString('en-IN')} {match.seat.here === 1 ? 'fan' : 'fans'} in this room</p>}
      <div className="chat-window">
        <ol ref={list} tabIndex={0} aria-label="Messages" onScroll={(e) => { const l = e.currentTarget; pinned.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40; if (pinned.current) setBehind(false); }}>
          {rows.map((m) => m.type === 'moment'
            ? <li key={`b${m.id}`} className="moment" data-kind={m.kind}><i className="dot" aria-hidden="true">{m.kind === 'wicket' ? 'W' : '6'}</i><p>{m.text} <span className="at">{m.score}</span></p></li>
            : <li key={m.id} className={`message${m.userId === session?.user.id ? ' me' : ''}`} data-side={m.side ?? undefined}><i className="dot" aria-hidden="true">{[...m.name][0]?.toUpperCase()}</i><div><p className="from"><b>{m.name}</b>{m.side && <span className="tag">{teams[m.side]}</span>}</p><p>{m.text}</p></div></li>)}
          {chat.length === 0 && <li className="empty">Nobody has said anything in this room yet. Tap a line below to start.</li>}
        </ol>
        {behind && <button className="newer" onClick={toEnd}>New messages</button>}
      </div>
      <ul className="quick" aria-label="Say it in one tap">{quick.map((q) => <li key={q}><button type="button" className="pill" onClick={() => send(q, false)}>{q}</button></li>)}</ul>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <label className="sr" htmlFor="chat">Message</label>
        <input id="chat" value={text} maxLength={280} autoComplete="off" placeholder="Say something" enterKeyHint="send" aria-invalid={!!error} aria-describedby="chat-error" onChange={(e) => setText(e.target.value)} />
        <button className="round" aria-label="Send"><Icon name="send" /></button>
      </form>
      <p id="chat-error" className="error" role="status">{error}</p>
    </Page>
  );
}

interface Recogniser { lang: string; start(): void; abort(): void; onresult: (e: { results: { transcript: string }[][] }) => void; onerror: (e: { error: string }) => void; onend: () => void }
const Speech = (globalThis as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser });
const Recognition = Speech.SpeechRecognition ?? Speech.webkitSpeechRecognition;
const SUGGESTIONS = ['Who is the top scorer?', 'What happened in the last over?', 'Who has the best bowling figures?'];

export function Ask({ id, needLogin }: { id: string; needLogin: NeedLogin }) {
  const [question, setQuestion] = useState('');
  const [log, setLog] = useState<{ q: string; a: string; ok: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => hush, []);
  const [error, setError] = useState('');

  const ask = async (q: string, aloud = false) => {
    if (!q.trim() || busy) return;
    if (!signedIn()) return needLogin(() => void ask(q, aloud));
    setBusy(true);
    setError('');
    try {
      const r = await api<{ answer: string; answered: boolean; say: Say }>('POST', `/api/matches/${id}/ask`, { question: q });
      setLog((l) => [{ q, a: r.answer, ok: r.answered }, ...l].slice(0, 10));
      setQuestion((now) => (now === q ? '' : now));
      if (aloud) { setSpeaking(true); void say(r.say).finally(() => setSpeaking(false)); }
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const listen = () => {
    readyVoice();
    const r = new Recognition!();
    r.lang = 'en-IN';
    let done = false;
    r.onresult = (e) => { done = true; const said = e.results[0][0].transcript; setQuestion(said); void ask(said, true); };
    r.onerror = (e) => { done = true; setError(e.error === 'not-allowed' ? 'Allow the microphone in your browser settings, or type your question.' : 'We didn’t catch that. Try again, or type it.'); };
    // Some browsers just stop when they hear nothing.
    r.onend = () => { setListening(false); if (!done) setError('We didn’t hear anything. Try again, or type it.'); };
    setError('');
    setListening(true);
    r.start();
  };
  return (
    <Page title="Ask the match" className="ask">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(question); }}>
        <label className="sr" htmlFor="ask">Your question</label>
        <input id="ask" value={question} maxLength={300} autoComplete="off" placeholder={listening ? 'Listening…' : 'Who is the top scorer?'} enterKeyHint="go" onChange={(e) => setQuestion(e.target.value)} />
        {Recognition && <button type="button" className="round quiet" data-on={listening || speaking || undefined} disabled={listening || busy} aria-label={listening ? 'Listening' : speaking ? 'Stop' : 'Speak'} onClick={speaking ? hush : listen}><Icon name={speaking ? 'stop' : 'mic'} /></button>}
        <button className="round" disabled={busy} aria-label={busy ? 'Checking' : 'Ask'}><Icon name="up" /></button>
      </form>
      <p className="error" role="status">{error}</p>
      <div aria-live="polite">
        {log.map((x, i) => <div key={log.length - i} className={`answer ${x.ok ? '' : 'refused'}`}><p className="q">{x.q}</p><p>{x.a}</p></div>)}
      </div>
      {log.length === 0 && <ul className="suggest">{SUGGESTIONS.map((s) => <li key={s}><button type="button" className="plain" onClick={() => void ask(s)}>{s}</button></li>)}</ul>}
      {log.length > 0 && <p className="hint">Every number is counted from the balls bowled. If the match data can’t answer, it says so.</p>}
    </Page>
  );
}
