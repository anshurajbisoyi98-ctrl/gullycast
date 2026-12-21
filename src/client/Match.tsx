import { LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';
import { oversText } from '../shared/scoring.ts';
import { setSession, useSession } from './api.ts';
import { Board } from './Board.tsx';
import { Celebrate, SoundSwitch } from './Celebrate.tsx';
import { Cheers, Sides, Watching } from './Crowd.tsx';
import { Graphs, WinChance } from './Graphs.tsx';
import { Login } from './Login.tsx';
import { Ask, Card, Chat, Feed, Leaders, Predict } from './panels.tsx';
import { Roll } from './Score.tsx';
import { Form, Middle, useHistory } from './Stats.tsx';
import { type LiveMatch, useMatch } from './useMatch.ts';
import { WicketAlerts } from './WicketAlerts.tsx';

const features = () => import('./motion.ts').then((x) => x.default);
const TABS = ['Balls', 'Chat', 'Graphs', 'Ask', 'Scorecard', 'Form', 'Leaders'] as const;

/** Speaks wickets and the end of each over. Every ball would be noise. */
function Announcer({ match }: { match: LiveMatch }) {
  const [text, setText] = useState('');
  const seen = useRef(0);
  const { lastBall: b, card } = match;
  useEffect(() => {
    if (!b || b.seq === seen.current) return;
    const first = seen.current === 0;
    seen.current = b.seq;
    if (first) return;
    const inn = card.innings.at(-1)!;
    const score = `${inn.battingTeam} ${inn.runs} for ${inn.wickets}`;
    if (card.result) setText(`${card.result}.`);
    else if (b.wicket) setText(`Wicket. ${b.wicket.player}, ${inn.batters.find((x) => x.name === b.wicket!.player)?.out}. ${score}.`);
    else if (inn.overs.at(-1)!.complete) setText(`End of over ${b.over}. ${score} after ${oversText(inn.legalBalls)}.`);
  }, [b, card]);
  return <p className="sr" aria-live="polite">{text}</p>;
}

export function Match({ id }: { id: string }) {
  const match = useMatch(id);
  const record = useHistory(id, match.lastBall?.cycle);
  const session = useSession();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Balls');
  const [login, setLogin] = useState<{ then: () => void; key: number } | null>(null);
  const needLogin = (then: () => void) => setLogin({ then, key: Date.now() });
  const board = useRef<HTMLSpanElement>(null);
  const [past, setPast] = useState(false);
  // Once the big score has scrolled away, a small one takes its place in the bar.
  useEffect(() => { const o = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-56px 0px 0px' }); o.observe(board.current!); return () => o.disconnect(); }, []);
  const tabs = useRef<HTMLElement>(null);
  // On a phone the sections sit under the score, so choosing one also brings it up the screen.
  const top = useRef<HTMLDivElement>(null);
  const show = (t: (typeof TABS)[number]) => {
    setTab(t);
    if (matchMedia('(max-width: 1179px)').matches) requestAnimationFrame(() => top.current!.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  };
  // Six tabs do not fit a small phone, so the chosen one is brought into view.
  useEffect(() => { const b = tabs.current!.querySelector<HTMLElement>('[aria-current]')!; tabs.current!.scrollTo({ left: b.offsetLeft - (tabs.current!.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }, [tab]);
  const inn = match.card.innings.at(-1);
  useEffect(() => { document.title = inn ? `${inn.runs}/${inn.wickets} (${oversText(inn.legalBalls)}) ${inn.battingTeam} | Gullycast` : 'Live match | Gullycast'; }, [inn]);

  return (
    <LazyMotion features={features} strict><MotionConfig reducedMotion="user">
      <a className="skip" href="#panels">Skip to the match</a>
      <header className="bar">
        <a href="/" className="brand">Gullycast</a>
        <Watching match={match} />
        {inn && <p className="mini" data-shown={past || undefined} aria-hidden="true"><b><Roll value={`${inn.runs}/${inn.wickets}`} /></b> {oversText(inn.legalBalls)}</p>}
        {session ? <button className="plain" onClick={() => setSession(null)}>Log out {session.user.name}</button> : <button className="plain" onClick={() => needLogin(() => {})}>Log in</button>}
      </header>
      <main className="match" data-tab={tab}>
        <div className="score"><Board match={match} /><span ref={board} className="gone-past" /></div>
        <WinChance match={match} />
        <Sides match={match} />
        <div className="call-over">
          <Predict match={match} id={id} needLogin={needLogin} />
          <WicketAlerts id={id} needLogin={needLogin} />
          <SoundSwitch />
        </div>
        <div className="middle">
          <Middle match={match} past={record} />
          <div ref={top} className="top" />
          <m.nav layoutRoot layoutScroll className="tabs" aria-label="Match sections" ref={tabs}>
            {TABS.map((t) => <button key={t} aria-current={tab === t ? 'true' : undefined} data-tab={t} onClick={() => show(t)}>{tab === t && <m.span layoutId="tab" layoutDependency={tab} className="thumb" transition={{ type: 'spring', bounce: 0, visualDuration: 0.28 }} />}<span>{t}</span></button>)}
          </m.nav>
          <div id="panels" tabIndex={-1} />
          <div data-panel="Graphs"><Graphs match={match} /></div>
          <div data-panel="Balls"><Feed match={match} /></div>
          <div data-panel="Scorecard"><Card match={match} /></div>
          <div data-panel="Form"><Form match={match} past={record} /></div>
          <div data-panel="Leaders"><Leaders match={match} /></div>
        </div>
        <div data-panel="Ask"><Ask id={id} needLogin={needLogin} /></div>
        <div className="room">
          <div data-panel="Chat"><Chat match={match} id={id} needLogin={needLogin} /></div>
          <Cheers match={match} onTalk={() => show('Chat')} />
        </div>
      </main>
      <Announcer match={match} />
      <Celebrate match={match} />
      {login && <Login key={login.key} then={login.then} onClose={() => setLogin(null)} />}
    </MotionConfig></LazyMotion>
  );
}
