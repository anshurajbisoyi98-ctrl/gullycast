import { useEffect, useState } from 'react';
import { Icon } from './icons.tsx';
import { api, ApiError, signedIn } from './api.ts';

const supported = 'serviceWorker' in navigator && 'PushManager' in window;
const onIphone = /iPhone|iPad/.test(navigator.userAgent);

export function WicketAlerts({ id, needLogin }: { id: string; needLogin: (then: () => void) => void }) {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (supported) void navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(!!s)); }, []);
  if (!supported) return onIphone ? <p className="hint">For wicket alerts on iPhone, add Gullycast to your Home Screen and open it from there.</p> : null;

  const toggle = async () => {
    setNote('');
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await api('DELETE', `/api/matches/${id}/push`, { endpoint: existing.endpoint });
        await existing.unsubscribe();
        return setOn(false);
      }
      // Some browsers ask with only a small bell in the address bar, which is easy to miss.
      const hint = setTimeout(() => setNote('Waiting for your OK. If nothing popped up, tap the bell in the address bar and choose Allow.'), 2500);
      const answer = await Notification.requestPermission().finally(() => clearTimeout(hint));
      if (answer === 'denied') return setNote('Notifications are blocked. Allow them in your browser settings, then try again.');
      if (answer !== 'granted') return setNote('Alerts are still off. Tap the button to be asked again.');
      setNote('');
      const { key } = await api<{ key: string }>('GET', '/api/push/key');
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await api('POST', `/api/matches/${id}/push`, sub.toJSON());
      setOn(true);
    } catch (e) { setNote(e instanceof ApiError ? e.message : 'This browser would not turn alerts on. Try again in a minute.'); }
    finally { setBusy(false); }
  };
  return <div className="alerts"><button className="pill" aria-pressed={on} disabled={busy} onClick={() => (signedIn() ? void toggle() : needLogin(() => void toggle()))}><Icon name="bell" />{busy ? 'One moment…' : on ? 'Wicket alerts are on' : 'Alert me on wickets'}</button>{note && <p className={busy ? 'hint' : 'error'} role="status">{note}</p>}</div>;
}
