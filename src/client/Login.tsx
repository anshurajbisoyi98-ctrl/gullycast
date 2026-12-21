import { useDragControls } from 'motion/react';
import * as m from 'motion/react-m';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Session, setSession } from './api.ts';

export function Login({ then, onClose }: { then: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const drag = useDragControls();
  const leaving = useRef(0);
  useEffect(() => { dialog.current!.showModal(); return () => clearTimeout(leaving.current); }, []);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      setSession(await api<Session>('POST', `/api/auth/${mode}`, f));
      dialog.current!.close();
      then();
    } catch (x) { setError(x instanceof ApiError ? x.message : 'Something went wrong. Try again.'); setBusy(false); }
  };
  const joining = mode === 'signup';
  return (
    <m.dialog ref={dialog} aria-labelledby="login-title" onClose={() => { leaving.current = window.setTimeout(onClose, 260); /* the sheet is still sliding away */ }}
      drag="y" dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.04, bottom: 1 }} dragTransition={{ bounceStiffness: 420, bounceDamping: 40 }}
      onDragEnd={(_, i) => { if (i.offset.y + i.velocity.y * 0.2 > 140) dialog.current!.close(); }} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="grab" aria-hidden="true" onPointerDown={(e) => drag.start(e)} />
      <form onSubmit={(e) => void submit(e)}>
        <h2 id="login-title">{joining ? 'Pick a name for the scorebook' : 'Welcome back'}</h2>
        {joining && <label>Name<input name="name" required maxLength={40} autoComplete="nickname" autoFocus /><small>Other fans see this on the leaderboard and in chat.</small></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" key={mode} autoFocus={!joining} /></label>
        <label>Password<input name="password" type="password" required minLength={joining ? 8 : 1} autoComplete={joining ? 'new-password' : 'current-password'} />{joining && <small>At least 8 characters.</small>}</label>
        <p className="error" role="alert">{error}</p>
        <button disabled={busy}>{joining ? 'Sign up' : 'Log in'}</button>
        <button type="button" className="plain" onClick={() => { setMode(joining ? 'login' : 'signup'); setError(''); }}>{joining ? 'I already have an account' : 'I’m new here'}</button>
        <button type="button" className="plain" onClick={() => dialog.current!.close()}>Not now</button>
      </form>
    </m.dialog>
  );
}
