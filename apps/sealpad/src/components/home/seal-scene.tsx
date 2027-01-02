'use client';
import { useEffect, useRef } from 'react';
import { FRAGMENT, VERTEX } from './seal-shader';

/** What is pressed into the wax, and its colour in linear light. */
export const LOOKS = {
  both: { emblem: 0, wax: [0.72, 0.035, 0.018] },
  lattice: { emblem: 1, wax: [0.03, 0.13, 0.78] },
  tree: { emblem: 2, wax: [0.015, 0.4, 0.24] },
} as const;
export type Look = keyof typeof LOOKS;

/**
 * The sealed rocket behind a section, in the middle of that section's [data-seal] box: lifting off
 * with smoke below it, or already in space. It turns towards the pointer, and spins once when its look changes.
 * Visitors who prefer less motion get a still picture, slow devices a lower resolution
 * and then the same. Without WebGL the section keeps its gradient.
 */
export function SealScene({ look: wanted = 'both', launch = false }: { look?: Look; launch?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const change = useRef({ look: wanted, wake: () => {} });

  useEffect(() => {
    change.current.look = wanted;
    change.current.wake();
  }, [wanted]);

  useEffect(() => {
    const canvas = ref.current!;
    const box = canvas.parentElement!.querySelector('[data-seal]')!;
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
      console.warn('The 3D seal could not be drawn.', gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const set = (name: string, ...v: number[]) => {
      const at = gl.getUniformLocation(program, name);
      if (v.length === 3) gl.uniform3f(at, v[0]!, v[1]!, v[2]!);
      else if (v.length === 2) gl.uniform2f(at, v[0]!, v[1]!);
      else gl.uniform1f(at, v[0]!);
    };

    let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let density = Math.min(devicePixelRatio, 1.5);
    let visible = false;
    let frame = 0;
    let clock = 5.3;
    let last = 0;
    let slow = 0;
    let shown = change.current.look;
    // A turn in progress, from 0 to 1. The look changes a quarter of the way, when the seal is out of sight.
    let spin = 1;
    const target = [0, 0];
    const look = [0, 0];

    const draw = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      const [pw, ph] = [Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density))];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, pw, ph);
      const own = canvas.getBoundingClientRect();
      const r = box.getBoundingClientRect();
      const ease = spin * spin * (3 - 2 * spin);
      set('size', pw, ph);
      set('time', clock);
      set('ground', launch ? 1 : 0);
      set('lift', 0.55 * Math.sin(Math.PI * ease));
      set('emblem', LOOKS[shown].emblem);
      set('wax', ...LOOKS[shown].wax);
      // Screen heights to units: the rocket and the coins around it fill the box.
      set('view', h / Math.min(r.width / 3.7, r.height / 2.9));
      set('turn', (launch ? 0.16 : -0.1) + 0.14 * Math.sin(clock * 0.5) - look[0]! * 0.35 + ease * Math.PI * 2, -0.04 - look[1]! * 0.15);
      set('at', (r.left - own.left + r.width / 2) / w, (r.top - own.top + r.height / 2) / h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      const gap = last ? now - last : 16;
      last = now;
      slow = gap > 250 ? slow + 5 : gap > 45 ? slow + 1 : 0;
      if (slow > 8) {
        slow = 0;
        if (density > 0.5) density = gap > 250 ? 0.5 : Math.max(0.5, density * 0.7);
        else {
          still = true;
          spin = 1;
          shown = change.current.look;
        }
      }
      const dt = Math.min(gap, 60) / 1000;
      clock += dt;
      if (shown !== change.current.look && spin === 1) spin = 0;
      spin = Math.min(1, spin + dt / 0.9);
      if (spin >= 0.25) shown = change.current.look;
      for (const i of [0, 1]) look[i]! += (target[i]! - look[i]!) * 0.05;
      draw();
      frame = visible && !still ? requestAnimationFrame(loop) : 0;
    };
    const play = () => {
      if (still) {
        shown = change.current.look;
        draw();
      }
      else if (visible && !frame) {
        last = 0;
        frame = requestAnimationFrame(loop);
      }
    };
    const move = (e: PointerEvent) => {
      target[0] = (e.clientX / innerWidth) * 2 - 1;
      target[1] = (e.clientY / innerHeight) * 2 - 1;
    };
    const watch = new IntersectionObserver(([e]) => {
      visible = e!.isIntersecting;
      if (visible) play();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    change.current.wake = play;
    const resize = new ResizeObserver(play);
    watch.observe(canvas);
    resize.observe(canvas);
    resize.observe(box);
    addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      change.current.wake = () => {};
      watch.disconnect();
      resize.disconnect();
      removeEventListener('pointermove', move);
    };
  }, [launch]);

  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
