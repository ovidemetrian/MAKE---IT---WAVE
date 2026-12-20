// Make It Wave — the song tools, shared by the page and the video engine.
// Open a sound (a WAV read piece by piece, or audio already decoded), trim its start and end, fade it in and out,
// draw its outline, find where the music really starts and stops, and write the edited song back out as a WAV.

// ── a WAV is read piece by piece from the file, so an hour never has to fit in memory ──
async function openWav(file) {
  const head = new DataView(await file.slice(0, Math.min(file.size, 1 << 16)).arrayBuffer());
  const tag = o => String.fromCharCode(head.getUint8(o), head.getUint8(o + 1), head.getUint8(o + 2), head.getUint8(o + 3));
  if (head.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let o = 12, fmt = null, data = null;
  while (o + 8 <= head.byteLength) {
    const id = tag(o), size = head.getUint32(o + 4, true);
    if (id === "fmt ") {
      let f = head.getUint16(o + 8, true); const ch = head.getUint16(o + 10, true), rate = head.getUint32(o + 12, true), bits = head.getUint16(o + 22, true);
      if (f === 0xFFFE && size >= 40) f = head.getUint16(o + 32, true);   // WAVE_FORMAT_EXTENSIBLE
      fmt = { f, ch, rate, bits };
    } else if (id === "data") { data = { off: o + 8, size: Math.min(size || file.size, file.size - o - 8) }; break; }
    o += 8 + size + (size & 1);
  }
  if (!fmt || !data || !(fmt.f === 1 || fmt.f === 3) || ![16, 24, 32].includes(fmt.bits)) return null;
  const bpf = fmt.ch * fmt.bits / 8, frames = Math.floor(data.size / bpf);
  return {
    rate: fmt.rate, channels: Math.min(2, fmt.ch), frames,
    async read(start, count) {   // → array of Float32Array per channel (max 2)
      start = Math.max(0, start); count = Math.max(0, Math.min(count, frames - start));
      const out = Array.from({ length: Math.min(2, fmt.ch) }, () => new Float32Array(count));
      if (!count) return out;
      const buf = new DataView(await file.slice(data.off + start * bpf, data.off + (start + count) * bpf).arrayBuffer());
      const bps = fmt.bits / 8;
      for (let i = 0; i < count; i++) for (let c = 0; c < out.length; c++) {
        const p = i * bpf + c * bps; let v;
        if (fmt.f === 3) v = buf.getFloat32(p, true);
        else if (fmt.bits === 16) v = buf.getInt16(p, true) / 32768;
        else if (fmt.bits === 24) { const x = buf.getUint8(p) | buf.getUint8(p + 1) << 8 | buf.getInt8(p + 2) << 16; v = x / 8388608; }
        else v = buf.getInt32(p, true) / 2147483648;
        out[c][i] = v;
      }
      return out;
    }
  };
}
function openDecoded(chs, rate) {
  const frames = chs[0].length;
  return { rate, channels: chs.length, frames, async read(start, count) {
    start = Math.max(0, start); count = Math.max(0, Math.min(count, frames - start));
    return chs.map(c => c.subarray(start, start + count));
  } };
}

// ── the edit: { start, end, fin, fout } in seconds. Fades follow a gentle curve (gain squared), like a hand on a fader ──
function fadeGain(p, frames, fi, fo) {
  let g = 1;
  if (fi && p < fi) g = p / fi;
  if (fo && p > frames - fo) g = Math.min(g, (frames - p) / fo);
  g = Math.max(0, Math.min(1, g));
  return g * g;
}
function editedSource(src, ed) {
  if (!src || !ed) return src;
  const r = src.rate, s = Math.max(0, Math.min(src.frames, Math.round((ed.start || 0) * r)));
  const e = ed.end == null ? src.frames : Math.max(s, Math.min(src.frames, Math.round(ed.end * r)));
  const frames = e - s, fi = Math.round((ed.fin || 0) * r), fo = Math.round((ed.fout || 0) * r);
  if (!s && e === src.frames && !fi && !fo) return src;
  return { rate: r, channels: src.channels, frames, async read(start, count) {
    start = Math.max(0, start); count = Math.max(0, Math.min(count, frames - start));
    const got = await src.read(s + start, count);
    const fading = (fi && start < fi) || (fo && start + count > frames - fo);
    return got.map(c => {
      const o = new Float32Array(count); o.set(c.subarray(0, count));   // a copy: the original sound stays untouched
      if (fading) for (let i = 0; i < count; i++) { const g = fadeGain(start + i, frames, fi, fo); if (g < 1) o[i] *= g; }
      return o;
    });
  } };
}

// ── the song's outline for the editor: the loudest point in each column ──
async function songPeaks(src, cols, tick) {
  const out = new Float32Array(cols), per = src.frames / cols;
  const col = i => Math.min(cols - 1, Math.floor(i / per));
  if (src.frames <= src.rate * 1200) {   // up to 20 minutes: read it all, 10 seconds at a time
    const STEP = src.rate * 10;
    for (let p = 0; p < src.frames; p += STEP) {
      const ch = await src.read(p, Math.min(STEP, src.frames - p));
      for (const c of ch) for (let k = 0; k < c.length; k += 2) { const v = Math.abs(c[k]), j = col(p + k); if (v > out[j]) out[j] = v; }
      tick && tick(Math.min(1, (p + STEP) / src.frames));
    }
    return out;
  }
  const take = Math.round(src.rate * .5);   // long podcasts: a half-second look per column
  for (let i = 0; i < cols; i++) {
    const ch = await src.read(Math.floor(i * per), take); let m = 0;
    for (const c of ch) for (let k = 0; k < c.length; k += 2) { const v = Math.abs(c[k]); if (v > m) m = v; }
    out[i] = m; if (tick && i % 12 === 0) tick(i / cols);
  }
  return out;
}

// ── AUTO TRIM: where the music really starts and stops (first and last sound above about −40 dB) ──
async function songEdges(src, thr = .01) {
  const r = src.rate, CH = r * 4, lim = Math.min(src.frames, r * 90);
  const loudAt = (c, last) => { let best = -1;
    for (const ch of c) { if (last) { for (let k = ch.length - 1; k > best; k--) if (Math.abs(ch[k]) > thr) { best = k; break; } }
      else { for (let k = 0; k < (best < 0 ? ch.length : best); k++) if (Math.abs(ch[k]) > thr) { best = k; break; } } }
    return best; };
  let a = -1, b = -1;
  for (let p = 0; p < lim && a < 0; p += CH) { const k = loudAt(await src.read(p, Math.min(CH, lim - p)), false); if (k >= 0) a = p + k; }
  if (a < 0) return null;   // silence (or nearly) all through the first minute and a half
  for (let e = src.frames; e > a && b < 0 && src.frames - e < r * 90; e -= CH) { const p = Math.max(a, e - CH), k = loudAt(await src.read(p, e - p), true); if (k >= 0) b = p + k; }
  if (b < 0) b = src.frames;
  return { start: Math.max(0, a / r - .05), end: Math.min(src.frames / r, b / r + .3) };
}

// ── SAVE SONG: write the edited song as a 16-bit WAV into the phone's private storage (workers only) ──
async function writeWav(src, name, tick, halted) {
  const dir = await navigator.storage.getDirectory(), fh = await dir.getFileHandle(name, { create: true });
  const io = await fh.createSyncAccessHandle(); io.truncate(0);
  const ch = src.channels, h = new DataView(new ArrayBuffer(44));
  const put = (o, t) => { for (let i = 0; i < 4; i++) h.setUint8(o + i, t.charCodeAt(i)); };
  const header = bytes => { put(0, "RIFF"); h.setUint32(4, 36 + bytes, true); put(8, "WAVE"); put(12, "fmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true);
    h.setUint16(22, ch, true); h.setUint32(24, src.rate, true); h.setUint32(28, src.rate * ch * 2, true); h.setUint16(32, ch * 2, true); h.setUint16(34, 16, true);
    put(36, "data"); h.setUint32(40, bytes, true); io.write(h, { at: 0 }); };
  header(src.frames * ch * 2);
  let at = 44; const STEP = src.rate * 4;
  for (let p = 0; p < src.frames; p += STEP) {
    if (halted()) break;
    const c = await src.read(p, Math.min(STEP, src.frames - p)), n = c[0].length, b = new Int16Array(n * ch);
    for (let i = 0; i < n; i++) for (let k = 0; k < ch; k++) { const v = Math.max(-1, Math.min(1, c[k][i] || 0)); b[i * ch + k] = Math.round(v < 0 ? v * 32768 : v * 32767); }
    io.write(b, { at }); at += b.byteLength; tick((p + n) / src.frames);
  }
  header(at - 44);   // stopped early: the file still opens, just shorter
  io.flush(); const size = io.getSize(); io.close(); return size;
}
