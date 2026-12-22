/**
 * A number whose digits roll to their new value. Each reel is a CSS transition, so a second change mid-roll carries on from where it is.
 * The digits on the reels are drawn by CSS, not written in the page, so copying, reader mode or translation never meet ten digits per digit.
 * Screen readers skip it: each place that uses it says the number once in words.
 */
export function Roll({ value }: { value: string | number }) {
  const digits = String(value).split('');
  return (
    <span className="roll" aria-hidden="true">
      {digits.map((d, i) => /\d/.test(d)
        ? <span className="digit" key={digits.length - i}><span className="reel" style={{ translate: `0 ${-10 * Number(d)}%` }} /></span>
        : <span className="mark" key={digits.length - i} data-c={d} />)}
    </span>
  );
}
