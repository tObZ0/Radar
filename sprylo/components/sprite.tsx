import { spriteRuns } from "@/lib/sprite-gen";
import { TEMPLATES } from "@/lib/sprites";
import type { Sprite } from "@/lib/types";

export function PixelSprite({ sprite, className, label }: { sprite: Sprite; className?: string; label?: string }) {
  const n = sprite.rows.length;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {spriteRuns(sprite).map((r) => <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />)}
    </svg>
  );
}

/** A sprite on its tinted, rounded tile. Size and radius come from className. */
export function Avatar({ sprite, className = "", label }: { sprite: Sprite; className?: string; label?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden ${className}`} style={{ background: sprite.bg }}>
      <PixelSprite sprite={sprite} label={label} className="size-[78%]" />
    </span>
  );
}

export const HostAvatar = ({ className = "" }: { className?: string }) => <Avatar sprite={TEMPLATES.host} className={className} />;
