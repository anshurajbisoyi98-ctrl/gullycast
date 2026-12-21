/** A square picture for WhatsApp or Instagram, drawn on the fan's own device. */
const SIZE = 1080, INK = '#f5f6fb', SOFT = '#aeb0c6', NIGHT = '#15141f';
export const SIDE = { a: { bright: '#ff5f66', deep: '#a8121f' }, b: { bright: '#6fe3b1', deep: '#0b6f3d' } };

async function card(ground: string, draw: (c: CanvasRenderingContext2D) => void): Promise<Blob> {
  await Promise.all([document.fonts.load('700 100px Anek'), document.fonts.load('400 40px Anek')]);
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  const c = canvas.getContext('2d')!;
  c.fillStyle = NIGHT;
  c.fillRect(0, 0, SIZE, SIZE);
  const glow = c.createLinearGradient(0, 0, 0, SIZE);
  glow.addColorStop(0, ground);
  glow.addColorStop(1, NIGHT);
  c.fillStyle = glow;
  c.fillRect(0, 0, SIZE, SIZE);
  draw(c);
  text(c, 'Gullycast', 80, 1000, 44, INK, 700);
  text(c, 'Demo match', SIZE - 80, 1000, 34, SOFT, 400, 'right');
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/png'));
}
function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, weight = 700, align: CanvasTextAlign = 'left') {
  c.font = `${weight} ${size}px Anek, system-ui, sans-serif`;
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(s, x, y);
}
/** Breaks into lines and shrinks until it fits. Returns the y below the last line. */
function block(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, width: number, most: number, color = INK): number {
  for (let px = size; ; px -= 6) {
    c.font = `700 ${px}px Anek, system-ui, sans-serif`;
    const lines = s.split(' ').reduce<string[]>((all, word) => { const now = all.at(-1); if (now !== undefined && c.measureText(`${now} ${word}`).width <= width) all[all.length - 1] = `${now} ${word}`; else all.push(word); return all; }, []);
    if ((lines.length > most || lines.some((l) => c.measureText(l).width > width)) && px > 40) continue;
    lines.forEach((l, i) => text(c, l, x, y + i * px * 1.05, px, color));
    return y + lines.length * px * 1.05;
  }
}

export const momentCard = (m: { headline: string; detail: string; score: string; team: string; ground: string }) => card(m.ground, (c) => {
  const y = block(c, m.headline, 80, 220, 128, SIZE - 160, 4);
  block(c, m.detail, 80, y + 10, 46, SIZE - 160, 3, INK);
  text(c, m.team, 80, 800, 48, INK, 400);
  text(c, m.score, 74, 910, 120, INK);
});

export const wormCard = (m: { title: string; lines: { name: string; color: string; points: [number, number][]; outs: [number, number][]; score: string }[] }) => card('#211f30', (c) => {
  block(c, m.title, 80, 160, 68, SIZE - 160, 2);
  const left = 130, right = 1000, top = 330, foot = 830;
  const max = Math.ceil(Math.max(120, ...m.lines.flatMap((l) => l.points.map((p) => p[1]))) / 40) * 40;
  const x = (o: number) => left + (o / 20) * (right - left), y = (r: number) => foot - (r / max) * (foot - top);
  c.strokeStyle = '#38364d'; c.lineWidth = 2;
  for (let r = 0; r <= max; r += 40) { c.beginPath(); c.moveTo(left, y(r)); c.lineTo(right, y(r)); c.stroke(); text(c, String(r), left - 18, y(r) + 10, 30, SOFT, 400, 'right'); }
  for (const o of [0, 5, 10, 15, 20]) text(c, String(o), x(o), foot + 44, 30, SOFT, 400, 'center');
  for (const l of m.lines) {
    c.strokeStyle = l.color; c.lineWidth = 8; c.lineJoin = c.lineCap = 'round';
    c.beginPath(); l.points.forEach(([o, r], i) => (i ? c.lineTo(x(o), y(r)) : c.moveTo(x(o), y(r)))); c.stroke();
    for (const [o, r] of l.outs) { c.fillStyle = '#a8121f'; c.strokeStyle = '#211f30'; c.lineWidth = 4; c.beginPath(); c.arc(x(o), y(r), 13, 0, 7); c.fill(); c.stroke(); }
  }
  m.lines.forEach((l, i) => { c.fillStyle = l.color; c.fillRect(80 + i * 470, 262, 34, 8); text(c, `${l.name} ${l.score}`, 126 + i * 470, 277, 34, INK, 400); });
});

/** The phone's share sheet where there is one, else a saved picture. */
export async function send(picture: Blob, name: string): Promise<'shared' | 'saved'> {
  const file = new File([picture], `${name}.png`, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `${location.origin}${location.pathname}` }); } catch (e) { if ((e as Error).name !== 'AbortError') throw e; }
    return 'shared';
  }
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
