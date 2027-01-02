'use client';
import Link from 'next/link';
import { useRef, useState, type PointerEvent } from 'react';

export interface Card {
  title: string;
  note: string;
  corner: string;
  href: string;
}

/** Resting places, as percent of the free space, and tilts in degrees. */
const SPOTS = [[2, 12, -9], [43, 0, 5], [95, 14, -6], [20, 92, 6], [72, 88, 8], [66, 30, -3], [98, 97, 4]] as const;

/** Cards that can be dragged and thrown. A press without a drag opens the link. */
export function CardPile({ cards }: { cards: Card[] }) {
  const [moved, setMoved] = useState<Record<number, [number, number]>>({});
  const [order, setOrder] = useState(() => cards.map((_, i) => i));
  const drag = useRef<{ i: number; x: number; y: number; from: [number, number]; far: boolean; vx: number; vy: number; at: number }>(undefined);
  const dragged = useRef(false);
  const table = useRef<HTMLDivElement>(null);

  function down(e: PointerEvent, i: number) {
    if (e.button) return;
    dragged.current = false;
    const from = moved[i] ?? [0, 0];
    drag.current = { i, x: e.clientX, y: e.clientY, from, far: false, vx: 0, vy: 0, at: e.timeStamp };
    setOrder((o) => [...o.filter((x) => x !== i), i]);
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.far && Math.hypot(dx, dy) < 6) return;
    if (!d.far) {
      d.far = true;
      dragged.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    d.vx = e.movementX;
    d.vy = e.movementY;
    d.at = e.timeStamp;
    setMoved((m) => ({ ...m, [d.i]: [d.from[0] + dx, d.from[1] + dy] }));
  }
  function up(e: PointerEvent) {
    const d = drag.current;
    drag.current = undefined;
    if (!d?.far) return;
    // Keep going in the direction of the throw, but stay on the table.
    const fling = e.timeStamp - d.at < 60 ? 9 : 0;
    const card = e.currentTarget as HTMLElement;
    const box = table.current!;
    const keep = (v: number, start: number, room: number) => Math.min(Math.max(v, -start), room - start);
    setMoved((m) => {
      const [x, y] = m[d.i] ?? [0, 0];
      return {
        ...m,
        [d.i]: [
          keep(x + d.vx * fling, card.offsetLeft, box.clientWidth - card.offsetWidth),
          keep(y + d.vy * fling, card.offsetTop, box.clientHeight - card.offsetHeight),
        ],
      };
    });
  }

  return (
    <div className="pile" ref={table} style={{ '--n': cards.length } as React.CSSProperties}>
      {cards.map((c, i) => {
        const [left, top, tilt] = SPOTS[i % SPOTS.length]!;
        const [x, y] = moved[i] ?? [0, 0];
        return (
          <Link
            key={i} href={c.href} className="card" data-look={i % 5} draggable={false}
            style={{
              '--left': left / 100, '--top': top / 100, '--i': i, zIndex: order.indexOf(i),
              transform: `translate(${x}px, ${y}px) rotate(${tilt + x / 40}deg)`,
            } as React.CSSProperties}
            onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            // The click that ends a drag is not a visit.
            onClick={(e) => { if (dragged.current) e.preventDefault(); }}
          >
            <strong>{c.title}</strong>
            <span>{c.note}</span>
            <em>{c.corner}</em>
          </Link>
        );
      })}
    </div>
  );
}
