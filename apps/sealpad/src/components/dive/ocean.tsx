'use client';
import { useEffect, useRef } from 'react';
import { FRAGMENT, VERTEX } from './ocean-shader';

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * The sea behind the home page. The page decides what is where: the waterline is
 * at [data-waterline], the seabed at [data-seabed], and the seal swims between
 * [data-seal] boxes, whose value is the side it looks towards.
 *
 * Visitors who prefer less motion get a picture that changes only as they scroll.
 * Slow devices get a lower resolution, then the same. Without WebGL a gradient stays.
 */
export function Ocean({ fake }: { fake: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ fake, wake: () => {} });

  useEffect(() => {
    state.current.fake = fake;
    state.current.wake();
  }, [fake]);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' });
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('The sea could not be drawn.', gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(
      ['size', 'time', 'scroll', 'waterline', 'seabed', 'angle', 'roll', 'scale', 'at', 'fake'].map((n) => [n, gl.getUniformLocation(program, n)]),
    );

    let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let density = Math.min(devicePixelRatio, 1.5);
    let frame = 0;
    let clock = 5.3;
    let last = 0;
    let slow = 0;
    let waterline = 0;
    let seabed = 0;
    let stops: { x: number; y: number; width: number; look: number }[] = [];
    let seal: { x: number; y: number; width: number; angle: number } | undefined;
    let fakeness = 0;

    const measure = () => {
      const top = (e: Element) => e.getBoundingClientRect().top + scrollY;
      waterline = top(document.querySelector('[data-waterline]')!);
      seabed = top(document.querySelector('[data-seabed]')!);
      stops = [...document.querySelectorAll<HTMLElement>('[data-seal]')].map((e) => {
        const r = e.getBoundingClientRect();
        return {
          x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, width: r.width,
          look: { left: Math.PI - 0.22, right: 0.22, down: 1.15 }[e.dataset.seal as 'left' | 'right' | 'down'],
        };
      });
    };

    const draw = (dt: number) => {
      if (!canvas.isConnected) return;
      const { clientWidth: w, clientHeight: h } = canvas;
      const [pw, ph] = [Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density))];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      // Where the seal wants to be: at the nearest stop, or between two.
      const middle = scrollY + h / 2;
      const next = stops.findIndex((s) => s.y > middle);
      const b = stops[next < 0 ? stops.length - 1 : next]!;
      const a = stops[next < 0 ? stops.length - 1 : Math.max(next - 1, 0)]!;
      const t = b.y > a.y ? ease(0.25, 0.75, (middle - a.y) / (b.y - a.y)) : 0;
      const to = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, width: a.width + (b.width - a.width) * t, angle: t < 0.5 ? a.look : b.look };
      if (still || !seal) seal = to;
      else {
        const [dx, dy] = [to.x - seal.x, to.y - seal.y];
        const far = ease(0.04 * h, 0.25 * h, Math.hypot(dx, dy));
        const pull = 1 - Math.exp(-dt * 2.6);
        seal.x += dx * pull;
        seal.y = Math.min(Math.max(seal.y + dy * pull, middle - h * 0.75), middle + h * 0.75);
        seal.width += (to.width - seal.width) * pull;
        // Nose along the way it swims; at rest, towards the words. Turn the short way round.
        const turn = (from: number, angle: number) => Math.atan2(Math.sin(angle - from), Math.cos(angle - from));
        const aim = to.angle + turn(to.angle, Math.atan2(dy, dx)) * far;
        seal.angle += turn(seal.angle, aim) * (1 - Math.exp(-dt * 4));
      }
      const wanted = state.current.fake ? 1 : 0;
      fakeness = still ? wanted : fakeness + (wanted - fakeness) * (1 - Math.exp(-dt * 7));

      // Nose to tail the seal and its coin are 5.4 units long, with the middle a little ahead of its belly.
      const scale = Math.min(0.135, seal.width / 5.4 / h);

      gl.viewport(0, 0, pw, ph);
      gl.uniform2f(u.size!, pw, ph);
      gl.uniform1f(u.time!, clock);
      gl.uniform1f(u.scroll!, scrollY / h);
      gl.uniform1f(u.waterline!, waterline / h);
      gl.uniform1f(u.seabed!, seabed / h);
      gl.uniform2f(u.at!, seal.x / h - 0.35 * scale * Math.cos(seal.angle), (seal.y - scrollY) / h + (still ? 0 : Math.sin(clock * 1.1) * 0.008));
      gl.uniform1f(u.angle!, seal.angle);
      // Belly down whichever way it faces.
      gl.uniform1f(u.roll!, (Math.PI * (1 - Math.cos(seal.angle))) / 2 + 0.2 * Math.cos(seal.angle));
      gl.uniform1f(u.scale!, scale);
      gl.uniform1f(u.fake!, fakeness);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      const gap = last ? now - last : 16;
      last = now;
      slow = gap > 45 ? slow + 1 : 0;
      if (slow > 8) {
        slow = 0;
        if (density > 0.6) density = Math.max(0.6, density * 0.7);
        else still = true;
      }
      const dt = Math.min(gap, 60) / 1000;
      if (!still) clock += dt;
      draw(dt);
      frame = still ? 0 : requestAnimationFrame(loop);
    };
    const wake = () => {
      if (!frame) {
        last = 0;
        frame = requestAnimationFrame(loop);
      }
    };
    const resize = new ResizeObserver(() => {
      // Leaving the page resizes the body before this effect is cleaned up.
      if (!canvas.isConnected) return;
      measure();
      wake();
    });
    measure();
    state.current.wake = wake;
    resize.observe(document.body);
    resize.observe(canvas);
    addEventListener('scroll', wake, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      removeEventListener('scroll', wake);
      state.current.wake = () => {};
    };
  }, []);

  return <canvas ref={ref} className="ocean" aria-hidden="true" />;
}
