const P = {
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  stop: 'M7.5 7.5h9v9h-9z',
  up: 'M12 19V5.5M6 11l6-6 6 6',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2.2 2.2 0 0 0 4 0',
};
export const Icon = ({ name }: { name: keyof typeof P }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} /></svg>;
