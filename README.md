# Make It Wave

**Audio in, dancing waves out.** Load any audio (a song, a NotebookLM podcast) and get a video of red, yellow and blue waves dancing over an ever-changing amber-to-navy colour field, with slow rays and twinkling sparks. No words on screen, so the video is ready for your own editing.

Live: https://ovidemetrian.github.io/MAKE---IT---WAVE/ · installable from the phone's home screen (PWA).

## How it works
- **Edit the song first (scissors key):** drag the red START and blue END lines on the song's outline, nudge them with ◀ ▶, or AUTO TRIM the silence at both ends; pick a FADE IN and FADE OUT; HEAR START / HEAR END to check. The preview and every video follow the edit, and **SAVE SONG** gives you the fixed song alone as a WAV. The original file is never changed.
- **Looks:** Simple Waves (three ribbons), Complex Waves (six rainbow ribbons, bigger), Bars (bouncing equalizer), Ring, and **MilkDrop**, the Winamp classic, with a random preset every 25 seconds.
- **Red key:** load one audio file or many (they play in order) · **Amber key:** play / pause · **Blue key:** make the videos.
- **Every screen in one tap:** horizontal (YouTube, TV), vertical (Shorts, Reels), square (Instagram), any or all, each laid out for its own shape. **HD or 4K** for the big screen.
- **PREVIEW:** on the MAKE page, see the finished picture before making it: the real shape, background, frame and signature, moving with the song. NEXT SHAPE steps through the shapes you picked, tap the picture to play or pause, then MAKE it or go BACK to the choices.
- **Batch:** load several files, tap MAKE once, get one video per file per shape. Save each, or SAVE ALL.
- **Two hosts:** for NotebookLM podcasts, the picture leans amber when one voice speaks and blue when the other does (from voice pitch, so approximate).
- **Backgrounds:** the warm-to-cool colour field, **TRICOLOR** (Romania's red, yellow and blue as a lava lamp, melting at random; tap it again for **FLAG**, the Romanian flag waving slowly, and again for **MELT**, the three colours melting into each other), **PICTURE** (any photo from your phone, filled to the frame, waves on top in true red, yellow and blue; the app remembers it), or **GRID** (the NEON GRID from the OVI STYLE kit: icy tiles rolling toward you, its glowing horizon on the waves' line), **FLOWERS** (a garden of kaleidoscope flowers in red, yellow and blue, wandering in every direction, turning both ways, jumping on the beat and changing colours at random, with other colours, white and black visiting every 30 seconds; tap it again for **KALEIDO**, a real three-mirror kaleidoscope of tumbling red, yellow and blue glass), **GREEN SCREEN** (flat chroma green, solid colours only, to key out and lay over your own video).
- **MADE BY OVI:** a small corner signature in the video (switchable), and the app's badge sits in the top-right corner: drag it anywhere, tap it for About, or switch it off.
- **Waves on or off:** under EXTRAS, switch the dancers off to leave the background alone, still moving with the music.
- **Edge:** on any background, **NONE** keeps the waves clean (the start), **CLASSIC** puts a soft dark shadow under them, **WHITE** gives them a bright white rim, like neon tubes. The waves run edge to edge and meet at one point on each side.
- **Frame:** a white border round the whole picture, set inside a thin black edge (4 px in HD) so no phone cuts the line. Under EXTRAS: tap for THIN (4 px in HD, 8 in 4K), again for THICK (7 in HD, 14 in 4K), then ROUND THIN and ROUND THICK (rounded corners like a phone screen), then none.
- **Ripples:** thin red, yellow and blue rings, each with an echo in the next colour, spread from the centre like a drop in water, one on each kick drum, plus a slow sonar ping in quiet stretches. On by default, switch off under EXTRAS (never on green screen).
- **Move the wave by hand:** drag up or down on the picture to put the waves anywhere between 20% and 80% of the height; the video uses the same spot.
- **Wave place:** UP, MIDDLE or DOWN puts the waves' centre line on the top third, the middle or the bottom third, so the picture behind stays visible. On a third the swing is smaller, so it never leaves the frame.
- The video is **built frame by frame from the sound file**, in a background worker. It is not filmed off the screen, so the sound doesn't need to play, and a phone call or another app only pauses it.
- It is written straight into the phone's private app storage (OPFS), so a one-hour podcast never has to fit in memory. NotebookLM's WAV download is read piece by piece.
- H.264 + AAC MP4 where the phone supports it (VP9 / Opus as fallback). About 1.2 GB for an hour.

## Files
`index.html` (player and controls) · `scene.js` (the picture) · `render.js` (the video engine) · `edit.js` (song tools: trim, fades, auto trim, WAV writer) · `mp4-muxer.js` (MP4 writer, MIT, by Vanilagy) · `butterchurn.min.js` + `butterchurnPresets.min.js` (the MilkDrop look: Butterchurn by Jordan Berg, MIT, a web version of Ryan Geiss's MilkDrop; presets by their original authors) · `sw.js` · `manifest.webmanifest` · icons.

---
**MADE BY OVI** · Design by Ovi Demetrian · built with Claude

## License
© 2026 Ovidiu Demetrian (Ovi) / Media Content Delivery LLC. All rights reserved. See [LICENSE](LICENSE). No reuse, redistribution or AI training without written permission. Third-party files listed in LICENSE keep their own licenses.
