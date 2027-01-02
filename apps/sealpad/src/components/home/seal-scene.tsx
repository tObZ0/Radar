'use client';
import { useEffect, useRef } from 'react';
import { FRAGMENT, VERTEX } from './seal-shader';

/**
 * Decoration behind the hero. Draws one still frame for visitors who prefer less
 * motion, stops while off screen, and drops resolution and then motion on slow devices.
 * Without WebGL the hero keeps its plain background.
 */
export function SealScene() {
  const ref = useRef<HTMLCanvasElement>(null);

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
      console.warn('The 3D seal could not be drawn.', gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const u = { size: at('size'), time: at('time'), look: at('look'), centre: at('centre'), zoom: at('zoom') };

    let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let scale = Math.min(devicePixelRatio, 1.5);
    let visible = true;
    let frame = 0;
    let clock = 6.6;
    let last = 0;
    let slow = 0;
    const target = [0, 0];
    const look = [0, 0];

    const draw = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      const [pw, ph] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, pw, ph);
      gl.uniform2f(u.size, pw, ph);
      gl.uniform1f(u.time, clock);
      gl.uniform2f(u.look, look[0]!, look[1]!);
      // Beside the words on a wide screen, under them on a narrow one.
      const wide = w > 860;
      gl.uniform2f(u.centre, wide ? 0.71 : 0.5, wide ? 0.42 : 0.185);
      gl.uniform1f(u.zoom, wide ? Math.max(1.75, (2.9 * h) / w) : (1.75 * h) / w);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      const dt = last ? now - last : 16;
      last = now;
      slow = dt > 45 ? slow + 1 : 0;
      if (slow > 8) {
        slow = 0;
        if (scale > 0.6) scale = Math.max(0.6, scale * 0.7);
        else still = true;
      }
      clock += Math.min(dt, 60) / 1000;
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
      if (!visible) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else play();
    });
    const resize = new ResizeObserver(play);
    watch.observe(canvas);
    resize.observe(canvas);
    addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      resize.disconnect();
      removeEventListener('pointermove', move);
    };
  }, []);

  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
