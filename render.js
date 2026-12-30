// Make It Wave — the render engine (runs in a worker, away from the screen).
// It builds the video frame by frame from the audio file: faster than real time, no sound needed, and if the phone
// is busy (a call, another app) the work simply freezes and carries on when the phone comes back. Nothing is lost.
// The video is written straight to the phone's private app storage, so an hour never has to fit in memory.
importScripts("mp4-muxer.js?v=42", "scene.js?v=42", "edit.js?v=42");

// MILKDROP (the Winamp classic, via Butterchurn): load it only when that look is chosen
let MD = null;
function milkdrop() {
  if (MD) return MD;
  self.window = self; self.devicePixelRatio = 1;
  self.document = self.document || { createElement: t => (t === "canvas" ? new OffscreenCanvas(1, 1) : {}) };
  // MilkDrop loads its built-in textures as Images; a worker has no Image, so stand in with ImageBitmaps
  self.mdPending = 0;
  self.Image = class { set src(u) { this._s = u; self.mdPending++;
      fetch(u).then(r => r.blob()).then(b => createImageBitmap(b)).then(b => { this._b = b; this.width = b.width; this.height = b.height; self.mdPending--; this.onload && this.onload(); }, () => self.mdPending--); }
    get src() { return this._s; } };
  const tex = WebGL2RenderingContext.prototype.texImage2D;
  WebGL2RenderingContext.prototype.texImage2D = function (...a) { for (let i = 0; i < a.length; i++) if (a[i] instanceof self.Image) a[i] = a[i]._b; return tex.apply(this, a); };
  importScripts("butterchurn.min.js?v=42", "butterchurnPresets.min.js?v=42");
  const bc = self.butterchurn.default || self.butterchurn, pk = self.butterchurnPresets.default || self.butterchurnPresets;
  const presets = pk.getPresets();
  return (MD = { bc, presets, names: Object.keys(presets) });
}

const FPS = 30, WIN = 1024;
let stop = false;

onmessage = async e => {
  const m = e.data;
  if (m.type === "stop") { stop = true; return; }
  if (m.type === "song") { stop = false; try { await song(m); } catch (err) { postMessage({ type: "error", message: String(err && err.message || err) }); } return; }
  if (m.type !== "render") return;
  stop = false;
  try { await render(m); }
  catch (err) { postMessage({ type: "error", message: String(err && err.message || err) }); }
};

// ── audio sources (openWav, openDecoded) and the song edit (trim, fades) live in edit.js, shared with the page ──

// simple linear resampler, only used when the phone's encoder needs a different sample rate
function resample(chs, from, to) {
  if (from === to) return chs;
  const n = Math.round(chs[0].length * to / from);
  return chs.map(c => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * from / to, a = x | 0, f = x - a; o[i] = (c[a] || 0) * (1 - f) + (c[a + 1] ?? c[a] ?? 0) * f; } return o; });
}

async function pick(list, test) { for (const c of list) { try { const r = await test(c); if (r && r.supported) return c; } catch {} } return null; }

// SAVE SONG: the edited song alone, as a WAV, no picture
async function song(m) {
  const src = editedSource(m.wav ? await openWav(m.file) : openDecoded(m.channels, m.rate), m.edit);
  if (!src) throw new Error("This WAV type isn't supported. Try another file.");
  const t0 = Date.now(), dur = src.frames / src.rate; let last = 0;
  postMessage({ type: "start", duration: dur });
  const size = await writeWav(src, m.out, d => { const now = Date.now(); if (now - last < 300) return; last = now; const el = (now - t0) / 1000;
    postMessage({ type: "progress", done: d, speed: d * dur / Math.max(el, .001), eta: el / Math.max(d, 1e-6) - el }); }, () => stop);
  postMessage({ type: stop ? "stopped" : "done", size, seconds: (Date.now() - t0) / 1000 });
}

async function render(m) {
  const src = editedSource(m.wav ? await openWav(m.file) : openDecoded(m.channels, m.rate), m.edit);   // trimmed and faded, if the song was edited
  if (!src) throw new Error("This WAV type isn't supported. Try another file.");
  // the shape: horizontal (YouTube, TV), vertical (Shorts, Reels) or square (Instagram); HD or 4K
  const dur = src.frames / src.rate, total = Math.ceil(dur * FPS);
  const base = m.shape === "v" ? [1080, 1920] : m.shape === "s" ? [1080, 1080] : [1920, 1080];
  const garden = m.bg === "flowers" && m.flw !== "kaleido" && m.style !== "milkdrop";   // the moving garden is all fine detail: it gets twice the data, so the petals stay sharp
  let k4 = !!m.k4, W, H, vbps, vcodec = null;
  const vcfg = c => ({ codec: c, width: W, height: H, bitrate: vbps, framerate: FPS, latencyMode: "quality", avc: c.startsWith("avc") ? { format: "avc" } : undefined });
  for (const tryK4 of k4 ? [true, false] : [false]) {
    const z = tryK4 ? 2 : 1; W = base[0] * z; H = base[1] * z;
    // size the picture quality to the length: up to 6 Mbps in HD (16 in 4K), less for long files (an HD hour ≈ 1.2 GB)
    const px = W * H / (1920 * 1080);
    vbps = Math.round(Math.max(2.5e6 * px * (tryK4 ? .7 : 1), Math.min((garden ? 12e6 : 6e6) * px * (tryK4 ? .7 : 1), 9.6e9 * (tryK4 ? 3 : 1) / Math.max(dur, 1))));
    vcodec = await pick(tryK4 ? ["avc1.640033", "avc1.4d0033", "vp09.00.51.08", "av01.0.12M.08"] : ["avc1.640028", "avc1.4d0028", "avc1.42e028", "vp09.00.40.08", "av01.0.08M.08"], c => VideoEncoder.isConfigSupported(vcfg(c)));
    if (vcodec) { k4 = tryK4; break; }
  }
  if (!vcodec) throw new Error("This phone can't make video here. Try Chrome on Android, or a computer.");
  let arate = src.rate, ach = src.channels;
  const acfg = (c, r) => ({ codec: c, sampleRate: r, numberOfChannels: ach, bitrate: 128000 });
  let acodec = await pick(["mp4a.40.2"], c => AudioEncoder.isConfigSupported(acfg(c, arate)));
  if (!acodec) { arate = 48000; acodec = await pick(["mp4a.40.2", "opus"], c => AudioEncoder.isConfigSupported(acfg(c, arate))); }
  if (!acodec) throw new Error("This phone can't encode the sound here. Try Chrome on Android, or a computer.");

  // ── output file in private app storage, written as it goes ──
  const dir = await navigator.storage.getDirectory();
  const fh = await dir.getFileHandle(m.out || "render.mp4", { create: true });
  const io = await fh.createSyncAccessHandle(); io.truncate(0);
  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.StreamTarget({ onData: (d, pos) => io.write(d, { at: pos }), chunked: true, chunkSize: 8 << 20 }),
    video: { codec: vcodec.startsWith("avc") ? "avc" : vcodec.startsWith("vp09") ? "vp9" : "av1", width: W, height: H, frameRate: FPS },
    audio: { codec: acodec === "opus" ? "opus" : "aac", sampleRate: arate, numberOfChannels: ach },
    fastStart: false, firstTimestampBehavior: "offset"
  });
  let failed = null;
  const venc = new VideoEncoder({ output: (c, md) => muxer.addVideoChunk(c, md), error: e => failed = e });
  venc.configure(vcfg(vcodec));
  const aenc = new AudioEncoder({ output: (c, md) => muxer.addAudioChunk(c, md), error: e => failed = e });
  aenc.configure(acfg(acodec, arate));

  const cv = new OffscreenCanvas(W, H), cx = cv.getContext("2d", { alpha: false });
  // MILKDROP draws on the graphics chip at 2/3 size, then fills the frame; a random preset every 25 s, blended
  let viz = null, mdc = null, lastPreset = -1;
  const tb = new Uint8Array(WIN), tl = new Uint8Array(WIN), tr = new Uint8Array(WIN); let env = .1;
  if (m.style === "milkdrop") {
    const md = milkdrop(), sc = Math.min(1, 1280 / Math.max(W, H)), mw = Math.round(W * sc), mh = Math.round(H * sc);
    mdc = new OffscreenCanvas(mw, mh);
    viz = md.bc.createVisualizer(null, mdc, { width: mw, height: mh, pixelRatio: 1, textureRatio: 1 });
    for (let i = 0; i < 100 && self.mdPending > 0; i++) await new Promise(r => setTimeout(r, 30));   // wait for its textures
  }
  const nextPreset = blend => { const md = MD; for (let tries = 0; tries < 5; tries++) { let i = Math.floor(Math.random() * md.names.length); if (i === lastPreset) i = (i + 1) % md.names.length;
    try { viz.loadPreset(md.presets[md.names[i]], blend); lastPreset = i; return; } catch {} } };
  const st = Scene.makeState(); st.hostsOn = m.hosts !== false; st.bg = m.bg || "field"; st.pic = m.pic || null; st.place = m.place || "mid"; st.rip = m.rip !== false; st.accent = m.accent || "none"; st.tri = m.tri || "lava"; st.grid = m.grid || "full"; st.flw = m.flw || "garden"; st.dance = m.dance !== false; const spec = new Float32Array(WIN / 2), mono = new Float32Array(WIN);
  const spf = src.rate / FPS;                       // audio samples per video frame
  const BLOCK = Math.round(src.rate * 2);           // read audio 2 s at a time
  let blockStart = -1, block = null, audioSent = 0;
  const t0 = Date.now(); let lastMsg = 0;
  postMessage({ type: "start", duration: dur, width: W, height: H, k4, wanted4k: !!m.k4, codec: vcodec, acodec, mbps: vbps / 1e6 });

  for (let f = 0; f < total; f++) {
    if (stop) break;
    if (failed) throw failed;
    const centre = Math.round(f * spf), s0 = centre - WIN / 2;
    // keep the 2-second audio block that covers this frame's window (plus the window either side)
    if (block === null || Math.max(0, s0) < blockStart || s0 + WIN > blockStart + block[0].length) {
      blockStart = Math.max(0, s0); block = await src.read(blockStart, BLOCK + WIN);
    }
    for (let i = 0; i < WIN; i++) {
      const k = s0 + i - blockStart; let v = 0;
      for (let c = 0; c < block.length; c++) v += block[c][k] || 0;
      mono[i] = v / block.length;
    }
    if (viz) {
      if (f % (FPS * 25) === 0) nextPreset(f ? 2.7 : 0);
      // auto-gain: quiet audio (a podcast) is lifted to the level MilkDrop expects, so it shakes as hard as music
      let pk = 0; for (let i = 0; i < WIN; i++) { const k = s0 + i - blockStart, v = Math.abs(block[0][k] || 0); if (v > pk) pk = v; }
      env = Math.max(pk, env * .995); const g = Math.min(8, .75 / Math.max(env, .03));
      for (let i = 0; i < WIN; i++) {
        const k = s0 + i - blockStart, L = (block[0][k] || 0) * g, R = ((block[1] || block[0])[k] || 0) * g;
        tb[i] = Math.max(0, Math.min(255, (L + R) * 64 + 128)); tl[i] = Math.max(0, Math.min(255, L * 128 + 128)); tr[i] = Math.max(0, Math.min(255, R * 128 + 128));
      }
      viz.render({ audioLevels: { timeByteArray: tb, timeByteArrayL: tl, timeByteArrayR: tr }, elapsedTime: 1 / FPS });
      cx.drawImage(mdc, 0, 0, W, H);
    } else {
      Scene.feed(st, mono, Scene.spectrum(mono, spec), src.rate);
      Scene.draw(cx, W, H, f / FPS, st, m.style);
    }
    if (m.frame) Scene.frame(cx, W, H, m.frame % 2 === 0, m.frame > 2);
    if (m.mark && Scene.mark) Scene.mark(cx, W, H, st.bg === "green" && !viz);
    const vf = new VideoFrame(cv, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
    venc.encode(vf, { keyFrame: f % (FPS * 2) === 0 }); vf.close();

    // audio rides along in 1-second pieces, kept just ahead of the picture
    while (audioSent < Math.min(src.frames, (f + 1) * spf + src.rate)) {
      const n = Math.min(src.rate, src.frames - audioSent);
      let pcm = await src.read(audioSent, n);
      pcm = resample(pcm, src.rate, arate);
      const len = pcm[0].length, planar = new Float32Array(len * ach);
      pcm.forEach((c, i) => planar.set(c, i * len));
      const ad = new AudioData({ format: "f32-planar", sampleRate: arate, numberOfFrames: len, numberOfChannels: ach, timestamp: Math.round(audioSent / src.rate * 1e6), data: planar });
      aenc.encode(ad); ad.close();
      audioSent += n;
    }
    // don't run ahead of the encoder (keeps memory flat on long files)
    while (venc.encodeQueueSize > 6 || aenc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 2));
    const now = Date.now();
    if (now - lastMsg > 400) {
      lastMsg = now; const done = (f + 1) / total, el = (now - t0) / 1000;
      postMessage({ type: "progress", done, speed: (f + 1) / FPS / el, eta: el / done - el });
    }
  }
  await venc.flush(); await aenc.flush();
  if (failed) throw failed;
  muxer.finalize(); io.flush(); const size = io.getSize(); io.close();
  postMessage({ type: stop ? "stopped" : "done", size, seconds: (Date.now() - t0) / 1000, length: stop ? null : dur, width: W, height: H });
}
