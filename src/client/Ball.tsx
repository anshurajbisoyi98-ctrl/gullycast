import { useEffect, useRef } from 'react';
import { FRAGMENT, VERTEX } from './ball.glsl.ts';

type V3 = [number, number, number];
/** Matrices are column by column, as WebGL wants them. */
const mul = (a: number[], b: number[]) => { const o: number[] = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o.push(a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]); return o; };
function rotation([x, y, z]: V3, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
}
/** Rounding errors would slowly skew the ball. */
function square(m: number[]) {
  const l = Math.hypot(m[0], m[1], m[2]);
  const a = [m[0] / l, m[1] / l, m[2] / l], d = a[0] * m[3] + a[1] * m[4] + a[2] * m[5];
  const b = [m[3] - d * a[0], m[4] - d * a[1], m[5] - d * a[2]], k = Math.hypot(b[0], b[1], b[2]);
  b[0] /= k; b[1] /= k; b[2] /= k;
  return [...a, ...b, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
const START = mul(rotation([0, 1, 0], -0.42), mul(rotation([1, 0, 0], -0.35), rotation([0, 0, 1], -0.55)));

/**
 * The match ball. It spins when a ball is bowled, and a fan can catch it and flick it.
 * Nothing is drawn while it is still or off the screen. Until it is drawn, or without WebGL, a picture stands in.
 */
export function Ball({ delivery, power = 0, className = '' }: { delivery: number; power?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kick = useRef((_: number) => {});

  useEffect(() => {
    const el = canvas.current!;
    const gl = el.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const size = gl.getUniformLocation(program, 'size'), turn = gl.getUniformLocation(program, 'turn');

    let at = START, spin: V3 = [0, 0, 0], frame = 0, last = 0, seen = false, held = false;
    const draw = () => { gl.uniformMatrix3fv(turn, false, at); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const roll = (x: number, y: number, z: number) => { const a = Math.hypot(x, y, z); if (a) at = square(mul(at, rotation([x / a, y / a, z / a], -a))); };
    const tick = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      if (!held) { roll(spin[0] * dt, spin[1] * dt, spin[2] * dt); const slow = Math.exp(-dt * 1.15); spin = [spin[0] * slow, spin[1] * slow, spin[2] * slow]; }
      draw();
      frame = seen && (held || Math.hypot(...spin) > 0.03) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => { if (!frame && seen) { last = performance.now(); frame = requestAnimationFrame(tick); } };

    const resize = new ResizeObserver(() => {
      const side = Math.min(1500, Math.round(el.clientWidth * Math.min(2, devicePixelRatio)));
      el.width = el.height = side;
      gl.viewport(0, 0, side, side);
      gl.uniform2f(size, side, side);
      draw();
      el.dataset.drawn = '';
    });
    resize.observe(el);
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); });
    watch.observe(el);

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    kick.current = (force) => { if (calm.matches || held) return; spin = [spin[0] - force, spin[1] + force * 0.22, spin[2] - force * 0.12]; wake(); };

    // Catch it, turn it, flick it. The last tenth of a second decides how fast it leaves the finger.
    let trail: { x: number; y: number; t: number }[] = [];
    const down = (e: PointerEvent) => { held = true; spin = [0, 0, 0]; trail = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }]; el.setPointerCapture(e.pointerId); wake(); };
    const move = (e: PointerEvent) => {
      if (!held) return;
      const p = trail.at(-1)!, r = el.clientWidth / 2;
      roll((e.clientY - p.y) / r, (e.clientX - p.x) / r, 0);
      trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      while (trail.length > 2 && e.timeStamp - trail[0].t > 100) trail.shift();
    };
    const up = (e: PointerEvent) => {
      if (!held) return;
      held = false;
      const a = trail[0], dt = (e.timeStamp - a.t) / 1000, r = el.clientWidth / 2;
      if (dt > 0.01 && dt < 0.2) spin = [(e.clientY - a.y) / r / dt, (e.clientX - a.x) / r / dt, 0];
      const fast = Math.hypot(...spin);
      if (fast > 24) spin = [spin[0] * 24 / fast, spin[1] * 24 / fast, 0];
    };
    // Up and down scrolls the page. Sideways is ours: left to itself, Chrome on Android takes a flick for a scroll and swallows the next tap to stop it.
    let from: Touch | null = null, sideways: boolean | null = null;
    const touch = (e: TouchEvent) => { from = e.touches[0]; sideways = null; };
    const drag = (e: TouchEvent) => {
      const t = e.touches[0];
      sideways ??= Math.abs(t.clientX - from!.clientX) > Math.abs(t.clientY - from!.clientY);
      if (sideways && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchstart', touch, { passive: true });
    el.addEventListener('touchmove', drag, { passive: false });
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); watch.disconnect(); kick.current = () => {}; for (const [n, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['touchstart', touch], ['touchmove', drag]] as const) el.removeEventListener(n, f as EventListener); };
  }, []);

  useEffect(() => { if (delivery) kick.current(power); }, [delivery, power]);
  return <canvas ref={canvas} className={`ball ${className}`} aria-hidden="true" />;
}
