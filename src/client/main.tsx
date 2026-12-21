import './styles.css';
import { createRoot } from 'react-dom/client';
import { Landing } from './Landing.tsx';
import { Match } from './Match.tsx';

const id = location.pathname.match(/^\/match\/([\w-]+)/)?.[1];
if (id) { // the match is always played at night
  document.documentElement.classList.add('night');
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', '#0b0d0e'));
}
createRoot(document.getElementById('root')!).render(id ? <Match id={id} /> : <Landing />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
