/** A number whose digits roll to their new value. Each reel is a CSS transition, so a second change mid-roll carries on from where it is. */
export function Roll({ value }: { value: string | number }) {
  const digits = String(value).split('');
  return (
    <span className="roll" aria-hidden="true">
      {digits.map((d, i) => /\d/.test(d)
        ? <span className="digit" key={digits.length - i}><span className="reel" style={{ translate: `0 ${-10 * Number(d)}%` }}>{'0123456789'.split('').map((n) => <i key={n}>{n}</i>)}</span></span>
        : <span className="mark" key={digits.length - i}>{d}</span>)}
    </span>
  );
}
