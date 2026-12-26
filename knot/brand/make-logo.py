"""Writes the KNOT reef knot logo files. Run from the knot folder: python3 brand/make-logo.py"""
A, B, INK = "#f0643c", "#12788a", "#17333a"

def strand(s, end, h, H):
    return (f"M{-end*s} {-h}H{-80*s}C{-30*s} {-h} {-30*s} {-H} {40*s} {-H}C{150*s} {-H} {150*s} {H} {40*s} {H}"
            f"C{-30*s} {H} {-30*s} {h} {-80*s} {h}H{-end*s}")

def mark(box, end, width, gap, h=46, H=114, a=A, b=B, split=62):
    """Masks cut the gaps, so the background stays transparent. A is on top at both sides, B in the middle."""
    x, y, w, t = box
    pa, pb = strand(1, end, h, H), strand(-1, end, h, H)
    line = 'fill="none" stroke-linecap="round" stroke-linejoin="round"'
    area = f'x="{x}" y="{y}" width="{w}" height="{t}"'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {t}">
<title>KNOT</title>
<defs>
<clipPath id="mid"><rect x="{-split}" y="{y}" width="{2*split}" height="{t}"/></clipPath>
<clipPath id="sides"><rect x="{x}" y="{y}" width="{-x-split}" height="{t}"/><rect x="{split}" y="{y}" width="{x+w-split}" height="{t}"/></clipPath>
<mask id="a" maskUnits="userSpaceOnUse" {area}><rect {area} fill="#fff"/><path d="{pb}" {line} stroke="#000" stroke-width="{width+2*gap}" clip-path="url(#mid)"/></mask>
<mask id="b" maskUnits="userSpaceOnUse" {area}><rect {area} fill="#fff"/><path d="{pa}" {line} stroke="#000" stroke-width="{width+2*gap}" clip-path="url(#sides)"/></mask>
</defs>
<g mask="url(#a)"><path d="{pa}" {line} stroke="{a}" stroke-width="{width}"/></g>
<g mask="url(#b)"><path d="{pb}" {line} stroke="{b}" stroke-width="{width}"/></g>
</svg>
'''

if __name__ == "__main__":
    full = mark((-205, -140, 410, 280), 180, 38, 8)
    small = mark((-172, -172, 344, 344), 151, 40, 9, h=46, H=118)
    files = {
        "brand/knot-mark.svg": full,
        "brand/knot-mark-one-color.svg": mark((-205, -140, 410, 280), 180, 38, 8, a=INK, b=INK),
        "web/src/assets/knot-mark.svg": full,
        "web/public/favicon.svg": small,
    }
    for path, svg in files.items():
        open(path, "w").write(svg)
