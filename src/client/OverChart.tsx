import { useState } from 'react';
import type { Innings } from '../shared/types.ts';

const TOP = 20;
/** Runs in each over so far, with the over you are calling left open. The two lines are the edges of the three boxes. */
export function OverChart({ inn, calling, picked }: { inn: Innings; calling?: number; picked?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const over = at !== null ? inn.overs.find((o) => o.over === at) : undefined;
  const say = (o: Innings['overs'][number]) => `Over ${o.over}: ${o.runs} ${o.runs === 1 ? 'run' : 'runs'}${o.wickets ? `, ${o.wickets} ${o.wickets === 1 ? 'wicket' : 'wickets'}` : ''}${o.complete ? '' : ' so far'}`;
  return (
    <figure className="overs">
      <figcaption>{over ? say(over) : 'Runs in each over'}</figcaption>
      <div className="plot" aria-hidden="true" data-picked={picked}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(20, Math.max(1, Math.ceil(((e.clientX - r.left) / r.width) * 20)))); }}
        onPointerLeave={() => setAt(null)}>
        <span className="edge" style={{ bottom: `${(5.5 / TOP) * 100}%` }}><b>5</b></span>
        <span className="edge" style={{ bottom: `${(10.5 / TOP) * 100}%` }}><b>10</b></span>
        {Array.from({ length: 20 }, (_, i) => {
          const o = inn.overs.find((x) => x.over === i + 1);
          return <span key={i} className={`col${calling === i + 1 ? ' calling' : ''}${at === i + 1 && o ? ' on' : ''}`}>
            {o && <i style={{ height: `${Math.max(1.5, (Math.min(TOP, o.runs) / TOP) * 100)}%` }} data-open={o.complete ? undefined : ''}>{o.wickets > 0 && <b />}</i>}
          </span>;
        })}
      </div>
      <div className="axis" aria-hidden="true"><span>1</span><span>5</span><span>10</span><span>15</span><span>20</span></div>
      <ul className="sr">{inn.overs.map((o) => <li key={o.over}>{say(o)}</li>)}</ul>
    </figure>
  );
}
