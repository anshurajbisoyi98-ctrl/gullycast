import { LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { oversText } from '../shared/scoring.ts';
import { setSession, useSession } from './api.ts';
import { Board, Freshness } from './Board.tsx';
import { Celebrate, SoundSwitch } from './Celebrate.tsx';
import { Cheers, Sides, Watching } from './Crowd.tsx';
import { Graphs, WinChance } from './Graphs.tsx';
import { Icon, Logo } from './icons.tsx';
import { Login } from './Login.tsx';
import { Ask, Card, Chat, Feed, Leaders, Predict } from './panels.tsx';
import { Roll } from './Score.tsx';
import { Matches, Middle, NextMatch, Players, useHistory } from './Stats.tsx';
import { type LiveMatch, useMatch } from './useMatch.ts';
import { WicketAlerts } from './WicketAlerts.tsx';

const features = () => import('./motion.ts').then((x) => x.default);
const TABS = [['Home', 'home'], ['Chat', 'talk'], ['Scorecard', 'card'], ['Analysis', 'bars']] as const;
type Tab = (typeof TABS)[number][0];
const PARTS = ['Graphs', 'Players', 'Matches', 'Leaders'] as const;

const small = matchMedia('(max-width: 1179px)');
const useSmall = () => useSyncExternalStore((f) => { small.addEventListener('change', f); return () => small.removeEventListener('change', f); }, () => small.matches);

/** Messages from other fans since this one last had the chat open. */
function useUnread(match: LiveMatch, open: boolean, me?: number) {
  const chat = match.data?.chat ?? [], room = match.seat?.room;
  const newest = chat.reduce((t, m) => Math.max(t, m.ts), 0);
  const [read, setRead] = useState({ room, upTo: Infinity });
  useEffect(() => { if (open || read.room !== room || read.upTo === Infinity && newest) setRead({ room, upTo: newest }); }, [open, newest, room]);
  return chat.filter((m) => m.ts > read.upTo && m.userId !== me).length;
}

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

/** On a phone, Call the over and Ask sit below the score: these take a fan straight there. */
const jump = (section: string, field?: string) => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector(section)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  const to = document.querySelector<HTMLElement>(field ?? `${section} h2`);
  if (to && !field) to.tabIndex = -1;
  to?.focus({ preventScroll: true });
};

export function Match({ id }: { id: string }) {
  const match = useMatch(id);
  const record = useHistory(id, match.lastBall?.cycle);
  const session = useSession();
  const [tab, setTab] = useState<Tab>('Home');
  const [login, setLogin] = useState<{ then: () => void; key: number } | null>(null);
  const needLogin = (then: () => void) => setLogin({ then, key: Date.now() });
  const board = useRef<HTMLSpanElement>(null);
  const [past, setPast] = useState(false);
  // Once the big score has scrolled away, a small one takes its place in the bar.
  useEffect(() => { const o = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-56px 0px 0px' }); o.observe(board.current!); return () => o.disconnect(); }, []);
  const [part, setPart] = useState<(typeof PARTS)[number]>('Graphs');
  const phone = useSmall();
  // On a computer the chat is always open beside the match, so it needs no tab.
  const on: Tab = !phone && tab === 'Chat' ? 'Home' : tab;
  const unread = useUnread(match, on === 'Chat', session?.user.id);
  const show = (t: Tab) => { setTab(t); if (phone) scrollTo({ top: 0, behavior: 'instant' }); };
  const inn = match.card.innings.at(-1);
  useEffect(() => { document.title = inn ? `${inn.runs}/${inn.wickets} (${oversText(inn.legalBalls)}) ${inn.battingTeam} | Gullycast` : 'Live match | Gullycast'; }, [inn]);

  return (
    <LazyMotion features={features} strict><MotionConfig reducedMotion="user">
      <a className="skip" href="#panels">Skip to the match</a>
      <header className="bar">
        <a href="/" className="brand"><Logo /><span>Gullycast</span></a>
        <Watching match={match} />
        {inn && <p className="mini" data-shown={past || (phone && on !== 'Home') || undefined} aria-hidden="true"><b><Roll value={`${inn.runs}/${inn.wickets}`} /></b> {oversText(inn.legalBalls)}</p>}
        {session ? <button className="ghost" onClick={() => setSession(null)}><Icon name="user" /><span>Log out {session.user.name}</span></button> : <button className="ghost" onClick={() => needLogin(() => {})}><Icon name="user" /><span>Log in</span></button>}
      </header>
      <main className="match" data-tab={on}>
        <h1 className="sr">{match.data ? `${match.data.match.teamA} v ${match.data.match.teamB}, live` : 'Live match'}</h1>
        <nav className="jump" aria-label="Jump to">
          <button className="pill" onClick={() => jump('.call-over')}>Call the over</button>
          <button className="pill" onClick={() => jump('.ask-match', '#ask')}>Ask the match</button>
        </nav>
        <div className="score"><Board match={match} fresh={false} heading="h2" past={record} /><span ref={board} className="gone-past" /></div>
        <WinChance match={match} />
        {/* The score comes first on a phone; backing a team is the next thing down */}
        <Sides match={match}><Freshness match={match} /></Sides>
        <div className="call-over"><Predict match={match} id={id} needLogin={needLogin} onLeaders={() => { setPart('Leaders'); show('Analysis'); }} /></div>
        <div className="ask-match"><Ask id={id} needLogin={needLogin} /></div>
        <div className="middle">
          <m.nav layoutRoot layoutScroll className="tabs" aria-label="Match sections">
            {TABS.map(([t, icon]) => <button key={t} aria-current={on === t ? 'true' : undefined} data-tab={t} onClick={() => show(t)}>
              {on === t && <m.span layoutId="tab" layoutDependency={on} className="thumb" transition={{ type: 'spring', bounce: 0, visualDuration: 0.28 }} />}
              <span className="symbol"><Icon name={icon} />{t === 'Chat' && unread > 0 && <b>{unread > 99 ? '99+' : unread}<span className="sr"> new</span></b>}</span>
              <span>{t === 'Home' && !phone ? 'Ball by ball' : t}</span>
            </button>)}
          </m.nav>
          <div id="panels" tabIndex={-1} />
          <div data-panel="Home"><Feed match={match} /></div>
          <div data-panel="Scorecard"><Card match={match} /></div>
          <div data-panel="Analysis">
            <div className="pick" role="group" aria-label="Analysis">{PARTS.map((p) => <button key={p} className="pill" aria-pressed={part === p} onClick={() => setPart(p)}>{p}</button>)}</div>
            {part === 'Graphs' ? <><Graphs match={match} /><Middle match={match} past={record} /></> : part === 'Players' ? <Players match={match} past={record} /> : part === 'Matches' ? <Matches match={match} past={record} /> : <Leaders match={match} />}
          </div>
        </div>
        <div className="extras"><NextMatch match={match} past={record} onMore={() => { setPart('Matches'); show('Analysis'); }} /><WicketAlerts id={id} needLogin={needLogin} /><SoundSwitch /></div>
        <div className="room"><Chat match={match} id={id} needLogin={needLogin} /><Cheers match={match} /></div>
      </main>
      <Announcer match={match} />
      <Celebrate match={match} />
      {login && <Login key={login.key} then={login.then} onClose={() => setLogin(null)} />}
    </MotionConfig></LazyMotion>
  );
}
