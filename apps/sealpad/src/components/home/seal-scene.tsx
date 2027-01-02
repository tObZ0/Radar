'use client';
import { useEffect, useRef } from 'react';
import { FRAGMENT, VERTEX } from './seal-shader';

/** What the camera sees, in screen heights below the surface. */
const PLACES = {
  sea: { scroll: 1.25, seabed: 9, angle: 0.9, width: 3.9 },
  seabed: { scroll: 3.1, seabed: 3.93, angle: Math.PI - 0.2, width: 5 },
};

/**
 * A swimming seal behind a section, in the middle of that section's [data-seal] box.
 * It looks towards the pointer. Visitors who prefer less motion get a still picture,
 * slow devices a lower resolution and then the same. Without WebGL the section keeps its gradient.
 */
export function SealScene({ place }: { place: keyof typeof PLACES }) {
  const ref = useRef<HTMLCanvasElement>(null);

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
      if (v.length === 2) gl.uniform2f(at, v[0]!, v[1]!);
      else gl.uniform1f(at, v[0]!);
    };

    const { scroll, seabed, angle, width } = PLACES[place];
    const side = Math.sign(Math.cos(angle));
    let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let density = Math.min(devicePixelRatio, 1.5);
    let visible = false;
    let frame = 0;
    let clock = 5.3;
    let last = 0;
    let slow = 0;
    // 0 just outside the picture, 1 in place: it swims in when first seen.
    let arrived = still ? 1 : 0;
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
      // The picture's width in the seal's own units; its middle is a little ahead of its belly.
      const scale = Math.min(0.17, r.width / width / h);
      const a = angle + look[1]! * 0.22 * side;
      const away = (1 - arrived) ** 3 * (w / h);
      set('size', pw, ph);
      set('time', clock);
      set('scroll', scroll);
      set('waterline', 0);
      set('seabed', seabed);
      set('fake', 0);
      set('scale', scale);
      set('angle', a);
      // Belly down whichever way it faces.
      set('roll', side > 0 ? 0.2 - look[0]! * 0.25 : Math.PI - 0.2 - look[0]! * 0.25);
      set(
        'at',
        (r.left - own.left + r.width / 2) / h - 0.35 * scale * Math.cos(a) - away * Math.cos(angle),
        (r.top - own.top + r.height / 2) / h - 0.35 * scale * Math.sin(a) - away * Math.sin(angle) + Math.sin(clock * 1.1) * 0.01,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      const gap = last ? now - last : 16;
      last = now;
      slow = gap > 45 ? slow + 1 : 0;
      if (slow > 8) {
        slow = 0;
        if (density > 0.6) density = Math.max(0.6, density * 0.7);
        else {
          still = true;
          arrived = 1;
        }
      }
      const dt = Math.min(gap, 60) / 1000;
      clock += dt;
      arrived = Math.min(1, arrived + dt / 1.8);
      for (const i of [0, 1]) look[i]! += (target[i]! - look[i]!) * 0.05;
      draw();
      frame = visible && !still ? requestAnimationFrame(loop) : 0;
    };
    const play = () => {
      if (still) draw();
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
    const resize = new ResizeObserver(play);
    watch.observe(canvas);
    resize.observe(canvas);
    resize.observe(box);
    addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      resize.disconnect();
      removeEventListener('pointermove', move);
    };
  }, [place]);

  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
