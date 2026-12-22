const P = {
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  stop: 'M7.5 7.5h9v9h-9z',
  talk: 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7L7.5 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5ZM8 11h.01M12 11h.01M16 11h.01',
  home: 'M4 11 12 4l8 7M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  card: 'M6 3.5h12a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1ZM8.5 8.5h7M8.5 12h7M8.5 15.5h4',
  bars: 'M4.5 13h3.5v7H4.5zM10.25 4h3.5v16h-3.5zM16 9h3.5v11H16z',
  send: 'M4.5 11.5 19.5 4.5 13.5 19.5l-2.2-6.3Z M11.3 13.2 19.5 4.5',
  user: 'M12 12a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5',
  up: 'M12 19V5.5M6 11l6-6 6 6',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11',
  mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4ZM16 9.5l5 5M21 9.5l-5 5',
  share: 'M12 15V4M8 7.5 12 3.5l4 4M6 11.5H5v8.5h14v-8.5h-1',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2.2 2.2 0 0 0 4 0',
};
export const Icon = ({ name }: { name: keyof typeof P }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} /></svg>;

/** The mark: a ball on a green square. */
export const Logo = () => <svg className="logo" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3ddc84" /><stop offset="1" stopColor="#0b8a4b" /></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#lg)" /><circle cx="16" cy="16" r="8.5" fill="#fff6e8" /><path d="M10.2 21.8 21.8 10.2" stroke="#c8202c" strokeWidth="1.6" strokeDasharray="1.6 1.4" /></svg>;
