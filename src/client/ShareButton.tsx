import { useState } from 'react';
import { Icon } from './icons.tsx';
import { send } from './share.ts';

export function ShareButton({ label, name, draw, small = false }: { label: string; name: string; draw: () => Promise<Blob>; small?: boolean }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try { setNote((await send(await draw(), name)) === 'saved' ? 'Picture saved' : ''); }
    catch { setNote('The picture could not be made. Try again.'); }
    setBusy(false);
  };
  return <>
    <button type="button" className={`share${small ? '' : ' wide'}`} disabled={busy} aria-label={small ? label : undefined} onClick={() => void share()}><Icon name="share" />{!small && label}</button>
    {small ? <span className="sr" role="status">{note}</span> : <p className="share-note hint" role="status">{note}</p>}
  </>;
}
