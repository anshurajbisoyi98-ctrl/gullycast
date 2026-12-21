import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openAfter, scorecard } from '../shared/scoring.ts';
import { API } from './api.ts';
import type { Ball, ChatMessage, Crowd, InningsSummary, LeaderRow, MatchInfo, Side } from '../shared/types.ts';

interface Snapshot { match: MatchInfo & { previousResult: string | null }; balls: Ball[]; summary: InningsSummary | null; leaderboard: LeaderRow[]; chat: ChatMessage[] }
export type Status = 'loading' | 'live' | 'reconnecting' | 'offline' | 'paused' | 'failed' | 'missing';

const AWAKE = 240_000; // some hosts put a server to sleep when nothing is sent to it, even with fans connected
const SILENCE = 9000; // a ball is due every 2.4 s, so this much quiet means a dead socket

const savedSide = (id: string): Side | null => { try { const s = localStorage.getItem(`gullycast.side.${id}`); return s === 'a' || s === 'b' ? s : null; } catch { return null; } };

export interface Seat { room: number; size: number; here: number; full?: number }
/** The room in an invite link, or the one this tab was in before a reload. */
const wantedRoom = (id: string) => {
  let kept: string | null = null;
  try { kept = sessionStorage.getItem(`gullycast.room.${id}`); } catch { /* private mode */ }
  return Number(new URLSearchParams(location.search).get('room') ?? kept) || null;
};

/** `seated` is false on the front page, which shows the score but takes no place in a fan room. */
export function useMatch(id: string, seated = true) {
  const [seat, setSeat] = useState<Seat | null>(null);
  const room = useRef<number | null>(seated ? wantedRoom(id) : 0);
  const [crowd, setCrowd] = useState<Crowd | null>(null);
  const [side, setSide] = useState(() => savedSide(id));
  const sideNow = useRef(side);
  const current = useRef<WebSocket | null>(null);
  const cheerers = useRef(new Set<(counts: number[]) => void>());
  const [data, setData] = useState<Snapshot | null>(null);
  const [justBowled, setJustBowled] = useState<Ball | null>(null);
  const replayedTo = useRef(Infinity);
  const [status, setStatus] = useState<Status>('loading');
  const [lastAt, setLastAt] = useState(0);
  const last = useRef(0);
  const control = useRef({ pause: () => {}, resume: () => {} });

  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer = 0;
    let quiet = 0;
    const awake = window.setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send('still here'); }, AWAKE);
    let attempt = 0;
    let stopped = false;
    let paused = false;
    let loaded = false;

    const retry = () => {
      if (stopped || paused) return;
      clearTimeout(timer);
      setStatus(navigator.onLine ? (loaded ? 'reconnecting' : attempt > 2 ? 'failed' : 'loading') : loaded ? 'offline' : 'failed');
      // Backoff with full jitter, so a restart does not bring every fan back in the same instant.
      const wait = Math.random() * Math.min(15_000, 500 * 2 ** attempt++);
      timer = window.setTimeout(loaded ? connect : load, 100 + wait);
    };

    const load = async () => {
      try {
        const res = await fetch(`${API}/api/matches/${id}`);
        if (res.status === 404) return setStatus('missing');
        if (!res.ok) throw new Error(String(res.status));
        const snap: Snapshot = await res.json();
        if (stopped) return;
        last.current = snap.balls.at(-1)?.seq ?? snap.match.lastSeq;
        loaded = true;
        setData({ ...snap, chat: snap.chat.filter((m) => m.room === (room.current || 1)) });
        setLastAt(snap.balls.at(-1)?.ts ?? 0);
        connect();
      } catch { retry(); }
    };

    const sitDown = (s: Seat) => {
      setSeat(s);
      room.current = s.room;
      try { sessionStorage.setItem(`gullycast.room.${id}`, String(s.room)); } catch { /* private mode: a reload may seat us elsewhere */ }
      if (new URLSearchParams(location.search).has('room')) history.replaceState(null, '', location.pathname + location.hash);
      setData((d) => d && { ...d, chat: d.chat.filter((m) => m.room === s.room) });
      // Also after a dropped connection: chat is not replayed over the socket.
      fetch(`${API}/api/matches/${id}/chat?room=${s.room}`).then((r) => r.json()).then(({ messages }: { messages: ChatMessage[] }) => {
        if (stopped || room.current !== s.room) return;
        setData((d) => d && { ...d, chat: [...messages, ...d.chat.filter((m) => m.id > (messages.at(-1)?.id ?? 0))] });
      }).catch(() => {});
    };

    const listenForSilence = () => {
      clearTimeout(quiet);
      quiet = window.setTimeout(() => ws?.close(), SILENCE);
    };

    function connect() {
      if (stopped || paused) return;
      const socket = new WebSocket(`${(API || location.origin).replace(/^http/, 'ws')}/ws?matchId=${id}&since=${last.current}${sideNow.current ? `&side=${sideNow.current}` : ''}${room.current === null ? '' : `&room=${room.current}`}`);
      ws = current.current = socket;
      listenForSilence();
      socket.onmessage = (m) => {
        if (ws !== socket) return;
        listenForSilence();
        const e = JSON.parse(m.data);
        if (e.type === 'hello') {
          if (e.lastSeq < last.current) { loaded = false; socket.close(); return; } // the server started afresh
          attempt = 0;
          replayedTo.current = e.lastSeq; // anything up to here is old news
          setStatus('live');
        } else if (e.type === 'crowd') setCrowd(e);
        else if (e.type === 'seat') sitDown(e);
        else if (e.type === 'room') setSeat((s) => s && s.room === e.room ? { ...s, here: e.here } : s);
        else if (e.type === 'cheer') cheerers.current.forEach((f) => f(e.counts));
        else if (e.type === 'ball') {
          const ball = e as Ball;
          if (ball.seq <= last.current) return;
          if (ball.seq !== last.current + 1) return socket.close(); // a gap: come back and ask for it
          last.current = ball.seq;
          if (ball.seq > replayedTo.current) setJustBowled(ball);
          setLastAt(Date.now());
          setData((d) => d && { ...d, balls: d.balls.length && d.balls.at(-1)!.cycle === ball.cycle ? [...d.balls, ball] : [ball] });
        } else setData((d) => d && merge(d, e));
      };
      socket.onclose = () => { if (ws === socket) { ws = null; clearTimeout(quiet); retry(); } };
    }

    const wake = () => { if (!ws && !paused && !stopped) { attempt = 0; clearTimeout(timer); void (loaded ? connect() : load()); } };
    const offline = () => ws?.close();
    const visible = () => { if (document.visibilityState === 'visible') wake(); };
    control.current = {
      pause: () => { paused = true; clearTimeout(timer); const s = ws; ws = null; s?.close(); setStatus('paused'); },
      resume: () => { paused = false; setStatus('reconnecting'); wake(); },
    };
    addEventListener('online', wake);
    addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(quiet);
      clearInterval(awake);
      removeEventListener('online', wake);
      removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
      ws?.close();
    };
  }, [id]);

  // Keep a copy for when there is no network. It is written from what we already hold, so it costs the server nothing.
  const savedAt = useRef(0);
  useEffect(() => {
    if (!data?.balls.length || !('caches' in window) || Date.now() - savedAt.current < 5000) return;
    savedAt.current = Date.now();
    void caches.open('scorecards').then((c) => c.put(`${API}/api/matches/${id}`, Response.json(data))).catch(() => {});
  }, [data, id]);

  const balls = data?.balls;
  const card = useMemo(() => scorecard(balls ?? []), [balls]);
  const lastBall = balls?.at(-1);
  const open = lastBall ? openAfter(card, lastBall.over) : data ? { cycle: 1, ...data.match.openOver } : null;
  const addChat = useCallback((m: ChatMessage) => { if (m.room === room.current) setData((d) => d && merge(d, m)); }, []);
  const tell = (message: string) => { const s = current.current; if (s?.readyState !== WebSocket.OPEN) return false; s.send(message); return true; };
  /** No login needed: the choice stays on this phone, and the server only counts it while we are connected. */
  const support = (s: Side | null) => {
    setSide(s);
    sideNow.current = s;
    try { s ? localStorage.setItem(`gullycast.side.${id}`, s) : localStorage.removeItem(`gullycast.side.${id}`); } catch { /* private mode: keep it for this visit */ }
    tell(`side ${s ?? 'none'}`);
  };
  const move = (to: number) => tell(`room ${to}`);
  const cheer = (i: number) => tell(`cheer ${i}`);
  const onCheer = useCallback((f: (counts: number[]) => void) => { cheerers.current.add(f); return () => { cheerers.current.delete(f); }; }, []);
  return { justBowled, seat, move, crowd, side, support, cheer, onCheer, data, card, open, lastBall, lastAt, status, addChat, pause: () => control.current.pause(), resume: () => control.current.resume() };
}
export type LiveMatch = ReturnType<typeof useMatch>;

type Event = ChatMessage | InningsSummary | { type: 'chat_removed'; id: number } | { type: 'leaderboard'; leaderboard: LeaderRow[] } | { type: 'commentary'; seq: number; text: string; by: 'ai' };

function merge(d: Snapshot, e: Event): Snapshot {
  switch (e.type) {
    case 'chat': return d.chat.some((c) => c.id === e.id) ? d : { ...d, chat: [...d.chat, e].slice(-200) };
    case 'chat_removed': return { ...d, chat: d.chat.filter((c) => c.id !== e.id) };
    case 'leaderboard': return { ...d, leaderboard: e.leaderboard };
    case 'summary': return { ...d, summary: e };
    case 'commentary': return { ...d, balls: d.balls.map((b) => (b.seq === e.seq ? { ...b, commentary: e.text, commentaryBy: e.by } : b)) };
    default: return d;
  }
}
