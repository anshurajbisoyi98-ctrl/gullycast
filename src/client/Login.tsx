import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Session, setSession } from './api.ts';

export function Login({ then, onClose }: { then: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current!.showModal(); }, []);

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
    <dialog ref={dialog} aria-labelledby="login-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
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
    </dialog>
  );
}
