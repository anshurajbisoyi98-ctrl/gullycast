import '@fontsource/khand/latin-600.css';
import '@fontsource/khand/latin-700.css';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/devanagari-400.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { Landing } from './Landing.tsx';
import { Match } from './Match.tsx';

const id = location.pathname.match(/^\/match\/([\w-]+)/)?.[1];
createRoot(document.getElementById('root')!).render(id ? <Match id={id} /> : <Landing />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
