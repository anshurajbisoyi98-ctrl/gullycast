import { useEffect, useRef, useState } from 'react';
import { roomName } from '../shared/rooms.ts';
import type { FanRoom, RoomList } from '../shared/types.ts';
import { api } from './api.ts';
import type { LiveMatch } from './useMatch.ts';

const n = new Intl.NumberFormat('en-IN');

/** Which fan room you are in, a link to bring friends into it, and the way to another one. */
export function RoomPicker({ match, id }: { match: LiveMatch; id: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<RoomList | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState('');
  const { seat, move, status } = match;

  useEffect(() => {
    if (!open) return;
    let gone = false;
    const load = () => api<RoomList>('GET', `/api/matches/${id}/rooms`).then((r) => { if (!gone) { setList(r); setFailed(false); } }, () => { if (!gone) setFailed(true); });
    void load();
    const timer = setInterval(load, 4000);
    return () => { gone = true; clearInterval(timer); };
  }, [open, id]);

  if (!seat) return null;
  const go = (room: number) => { move(room); dialog.current!.close(); };
  const invite = async () => {
    const url = `${location.origin}/match/${id}?room=${seat.room}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `Watch with me in ${roomName(seat.room)}`, url });
      else { await navigator.clipboard.writeText(url); setCopied('Link copied. Send it to your friends.'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') setCopied(url); } // no clipboard: show the link so it can be copied by hand
  };
  const row = (r: FanRoom, detail: string, action: boolean) => (
    <li key={r.room}>
      <p><b>{roomName(r.room)}</b><small>{detail}</small></p>
      {r.room === seat.room ? <small>You’re here</small> : action && <button type="button" className="pill" aria-label={`Join ${roomName(r.room)}`} onClick={() => go(r.room)}>Join</button>}
    </li>
  );
  return (
    <div className="seat">
      <button type="button" className="pill" disabled={status !== 'live'} onClick={() => { setCopied(''); setOpen(true); dialog.current!.showModal(); }}>Rooms</button>
      <dialog ref={dialog} className="rooms" aria-labelledby="rooms-title" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <h2 id="rooms-title">Fan rooms</h2>
        <p><small>Up to {n.format(seat.size)} fans in each, so you can follow the talk.</small></p>
        {failed && !list && <p className="error" role="alert">The rooms could not be loaded. Trying again.</p>}
        {list && list.loudest.length > 1 && <><h3>Loudest today</h3><ol>{list.loudest.map((r) => row(r, `${n.format(r.cheers)} ${r.cheers === 1 ? 'cheer' : 'cheers'}`, false))}</ol></>}
        {list && <><h3>Rooms with space</h3><ol tabIndex={0} aria-label="Rooms with space">{list.rooms.map((r) => row(r, `${n.format(r.here)} ${r.here === 1 ? 'fan' : 'fans'}`, true))}</ol></>}
        <div className="ends">
          <button type="button" onClick={() => void invite()}>Invite friends to {roomName(seat.room)}</button>
          <p className="copied" role="status">{copied}</p>
          {list && <button type="button" className="plain" onClick={() => go(list.empty)}>Start an empty room</button>}
          <button type="button" className="plain" onClick={() => dialog.current!.close()}>Close</button>
        </div>
      </dialog>
    </div>
  );
}
