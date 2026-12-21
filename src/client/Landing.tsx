import { type FormEvent, useState } from 'react';
import { BUCKETS, notation } from '../shared/scoring.ts';
import { api, ApiError } from './api.ts';
import { Board, kindOf } from './Board.tsx';
import { type LiveMatch, useMatch } from './useMatch.ts';

/** Drops the visitor's real socket and lets them watch the replay fill the gap. */
function CutTheLine({ match }: { match: LiveMatch }) {
  const [cutAt, setCutAt] = useState(0);
  const [healed, setHealed] = useState<number | null>(null);
  const balls = match.data?.balls ?? [];
  const seq = match.lastBall?.seq ?? 0;
  const off = match.status === 'paused';
  const caught = healed !== null && match.status === 'live' ? seq - healed : 0;

  const toggle = () => {
    if (off) { setHealed(cutAt); match.resume(); }
    else { setCutAt(seq); setHealed(null); match.pause(); }
  };
  return (
    <section className="cut">
      <div>
        <h2>Lose the network. Keep the match.</h2>
        <p>Every ball has a number. When you come back, your phone says the last one it saw and gets the rest, in order, before anything new. Try it on this page. It is the real connection.</p>
        <button onClick={toggle} disabled={!off && match.status !== 'live'}>{off ? 'Reconnect' : 'Cut my connection'}</button>
        <p className="hint" role="status">{off ? 'You’re cut off. The match is carrying on without you. Wait a few seconds, then reconnect.' : caught ? `Caught up from ball ${healed}. ${caught} ${caught === 1 ? 'ball' : 'balls'} since then, none missing.` : ''}</p>
      </div>
      <ol className="seqs" aria-label="Latest balls by number">
        {balls.slice(-12).map((b) => <li key={b.seq} data-kind={kindOf(notation(b))} className={healed !== null && b.seq > healed ? 'healed' : ''}><small>{b.seq}</small><b>{notation(b)}</b></li>)}
        {off && <li className="gone"><small>?</small><b>?</b></li>}
      </ol>
    </section>
  );
}

function Leagues() {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setState('busy');
    setError('');
    try { await api('POST', '/api/enquiries', body); setState('sent'); }
    catch (x) { setError((x as ApiError).message); setState('idle'); }
  };
  return (
    <section className="leagues" id="leagues">
      <div>
        <h2>Run a league? Give your fans this page.</h2>
        <p>Your teams and your name on the board, with predictions, chat and answers built in. We haven’t opened it to leagues yet. Tell us about yours and we’ll write when we’re ready for the first ones.</p>
      </div>
      {state === 'sent' ? <p className="sent" role="status">Got it. We’ll write to you when we’re ready for your league.</p> : (
        <form onSubmit={(e) => void submit(e)}>
          <label>League or tournament<input name="league" required minLength={2} maxLength={120} autoComplete="organization" /></label>
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <p className="error" role="alert">{error}</p>
          <button disabled={state === 'busy'}>Ask about my league</button>
          <small>We use this only to reply to you.</small>
        </form>
      )}
    </section>
  );
}

export function Landing() {
  const match = useMatch('demo');
  const top = match.card.innings.flatMap((i) => i.batters).sort((a, b) => b.runs - a.runs)[0];
  return (
    <div className="landing">
      <header className="bar"><a href="/" className="brand">Gullycast</a><a href="#leagues">For leagues</a></header>
      <main>
        <section className="hero">
          <div className="pitch">
            <h1>What’s the score?</h1>
            <p>Every ball the moment it’s bowled, the ones you missed when your network dropped, and straight answers that are counted, never guessed.</p>
            <a className="button" href="/match/demo">Open the live match</a>
          </div>
          <Board match={match} heading="h2" />
        </section>

        <CutTheLine match={match} />

        <section className="answers">
          <h2>Ask it like you’d ask a friend. It checks the book first.</h2>
          <div className="book">
            <div className="answer"><p className="q">Who’s the top scorer?</p><p>{top?.runs ? `${top.name}, with ${top.runs} off ${top.balls}.` : 'Nobody is off the mark yet.'}</p><small>Counted from this match, right now</small></div>
            <div className="answer refused"><p className="q">Who’s going to win?</p><p>I can only answer from this match’s ball-by-ball data, and it does not cover that.</p><small>It won’t make something up</small></div>
          </div>
        </section>

        <section className="call">
          <div>
            <h2>Call the next over.</h2>
            <p>Pick a box before the first ball. Get it right for 10 points, or 3 if you’re one box out. It’s for pride: no money in, no prizes out.</p>
          </div>
          <ul className="boxes" aria-label="Boxes you can pick">{BUCKETS.map((b) => <li key={b}><b>{b.replace('-', '–')}</b> runs</li>)}</ul>
        </section>

        <Leagues />

        <section className="close"><h2>There’s a match on right now.</h2><a className="button" href="/match/demo">Open the live match</a></section>
      </main>
      <footer><p>The demo match is simulated. Its teams and players are invented.</p><p>No ads. Predictions are free and have no prizes.</p></footer>
    </div>
  );
}
