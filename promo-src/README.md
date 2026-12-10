# Promo video source

- `mg.html`: canvas motion graphics; `window.render(t)` draws frame at time t (0-45s). Needs Geist woff2 files in `fonts/` next to it (from the `geist` npm package).
- `mgrender.cjs`: renders 60fps PNG frames with Playwright: `node mgrender.cjs <dir>`
- `music.py`: original soundtrack (numpy synthesis): `python3 music.py music.wav`
- Encode: `ffmpeg -framerate 60 -i mgf/f%05d.png -i music.wav -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest aetherpad-promo.mp4`
