// Make It Wave — the picture. One drawing for the live preview and for the video, so what you see is what you get.
// No words on screen: a warm-to-cool lava-lamp field, slow rays, twinkling sparks, and dancing waves in red, yellow and blue.
(function (root) {
  const TAU = Math.PI * 2;
  // palette: amber glow on the left, navy going to almost-black on the right (Ovi's "two hands meeting at a spark")
  const WAVES = [[255, 45, 61], [255, 210, 63], [58, 123, 255]];
  const rnd = s => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };
  const SPARKS = Array.from({ length: 70 }, (_, i) => ({ x: rnd(i + 1), y: rnd(i + 99), p: rnd(i + 7) * TAU, s: .6 + rnd(i + 3) * 1.6, v: .3 + rnd(i + 11) * 1.4 }));

  // smoothed audio state lives here so preview and render move the same way
  function makeState() { return { host: .5, hv: .5, lo: 125, hi: 205, hostsOn: true, bass: 0, mid: 0, high: 0, level: 0, kick: 0, wave: new Float32Array(160), bands: new Float32Array(40), peaks: new Float32Array(40), pv: new Float32Array(40) }; }

  // feed one frame of audio: mono samples (any length ≥ 512) and a magnitude spectrum (bins 0..n)
  function feed(st, samples, spec, rate) {
    let b = 0, m = 0, h = 0; const n = spec.length;
    const e1 = Math.max(2, n * .02 | 0), e2 = Math.max(e1 + 1, n * .18 | 0);
    for (let i = 1; i < n; i++) { const v = spec[i]; if (i < e1) b += v; else if (i < e2) m += v; else h += v; }
    b /= e1; m /= (e2 - e1); h /= (n - e2);
    let rms = 0; for (let i = 0; i < samples.length; i++) rms += samples[i] * samples[i]; rms = Math.sqrt(rms / samples.length);
    const ease = (a, v, up, dn) => a + (v - a) * (v > a ? up : dn);
    const nb = Math.min(1, b * 6), nm = Math.min(1, m * 14), nh = Math.min(1, h * 40), nl = Math.min(1, rms * 4.5);
    st.kick = Math.max(st.kick * .86, nb - st.bass > .08 ? 1 : 0);
    st.bass = ease(st.bass, nb, .5, .08); st.mid = ease(st.mid, nm, .45, .1); st.high = ease(st.high, nh, .5, .12); st.level = ease(st.level, nl, .5, .08);
    // 40 log-spaced bands for the bars and the ring; peaks rise instantly and fall with gravity (the bounce)
    const B = st.bands, NB = B.length, lo = 2, hi = Math.min(n - 1, n * .7 | 0);
    for (let k = 0; k < NB; k++) {
      const a = Math.floor(lo * Math.pow(hi / lo, k / NB)), z = Math.max(a + 1, Math.floor(lo * Math.pow(hi / lo, (k + 1) / NB)));
      let v = 0; for (let i = a; i < z; i++) v = Math.max(v, spec[i]);
      v = Math.min(1, Math.pow(v * (1.1 + k * .22), .6) * .9);
      B[k] = v > B[k] ? B[k] + (v - B[k]) * .6 : B[k] * .86;
      if (B[k] >= st.peaks[k]) { st.peaks[k] = B[k]; st.pv[k] = 0; } else { st.pv[k] += .0022; st.peaks[k] = Math.max(0, st.peaks[k] - st.pv[k]); }
    }
    if (st.hostsOn && rate) hosts(st, samples, rate, rms);
    // waveform: 160 points across, smoothed so the line dances instead of buzzing
    const W = st.wave, step = samples.length / W.length;
    const raw = st.raw || (st.raw = new Float32Array(W.length));
    for (let i = 0; i < W.length; i++) { let a = 0; const s0 = i * step | 0; for (let k = 0; k < step; k++) a += samples[s0 + k] || 0; raw[i] = a / step; }
    for (let i = 0; i < W.length; i++) { const v = (raw[Math.max(0, i - 2)] + 2 * raw[Math.max(0, i - 1)] + 3 * raw[i] + 2 * raw[Math.min(W.length - 1, i + 1)] + raw[Math.min(W.length - 1, i + 2)]) / 9; W[i] = W[i] * .5 + v * 1.4 * .5; }
    // auto-gain for the simple waves: quiet passages are lifted so the ribbons keep dancing, loud ones are held back
    // so they never slam into the top and bottom. Drops at once on a loud hit, climbs back over about a second.
    let pk = 0; for (let i = 0; i < W.length; i++) pk = Math.max(pk, Math.abs(W[i]));
    const want = rms < .004 ? 1 : Math.min(7, .85 / Math.max(.02, pk));
    st.wg = st.wg == null ? want : want < st.wg ? st.wg + (want - st.wg) * .5 : st.wg + (want - st.wg) * .035;
  }

  // TWO HOSTS: a NotebookLM podcast has two voices, usually one lower and one higher. Track the voice pitch,
  // learn the two voices as it goes, and lean the picture amber for one and blue for the other.
  // It works from pitch only, so it's approximate: close voices, music or overlap just make it drift gently.
  const dec = new Float32Array(256);
  function hosts(st, x, rate, rms) {
    if (rms < .012) return;                                   // silence: hold the last colour
    const D = 4, n = Math.min(dec.length, x.length / D | 0), r = rate / D;
    for (let i = 0; i < n; i++) dec[i] = (x[i * D] + x[i * D + 1] + x[i * D + 2] + x[i * D + 3]) * .25;
    const lmin = Math.max(2, r / 330 | 0), lmax = Math.min(n - 40, r / 70 | 0);
    let best = 0, bl = 0, e0 = 0;
    for (let i = 0; i < n; i++) e0 += dec[i] * dec[i];
    for (let l = lmin; l <= lmax; l++) {
      let c = 0, e1 = 0; for (let i = 0; i + l < n; i++) { c += dec[i] * dec[i + l]; e1 += dec[i + l] * dec[i + l]; }
      c /= Math.sqrt(e0 * e1) + 1e-9; if (c > best) { best = c; bl = l; }
    }
    if (best < .55 || !bl) return;                            // not a clear voice
    const f = r / bl, nearLo = Math.abs(f - st.lo) < Math.abs(f - st.hi);
    if (nearLo) st.lo += (f - st.lo) * .02; else st.hi += (f - st.hi) * .02;
    if (st.hi - st.lo < 35) { const m = (st.hi + st.lo) / 2; st.lo = m - 17.5; st.hi = m + 17.5; }
    st.hv += ((nearLo ? 0 : 1) - st.hv) * .12;              // vote, then glide
  }
  const AMBER = [255, 150, 30], BLUE = [70, 130, 255];
  function tint(c, h, k) {                                    // lean a colour toward the speaking host
    const tgt = h < .5 ? AMBER : BLUE, a = Math.abs(h - .5) * 2 * k;
    return [c[0] + (tgt[0] - c[0]) * a | 0, c[1] + (tgt[1] - c[1]) * a | 0, c[2] + (tgt[2] - c[2]) * a | 0];
  }

  // MADE BY OVI, small, in a corner of the video (optional)
  function mark(cx, w, h, solid) {
    const u = Math.min(w, h), fs = Math.max(10, u * .019);
    cx.save(); cx.font = "800 " + fs + "px Montserrat, 'Helvetica Neue', Arial, sans-serif"; cx.textAlign = "right"; cx.textBaseline = "alphabetic";
    if ("letterSpacing" in cx) cx.letterSpacing = (fs * .28) + "px";
    if (!solid) { cx.fillStyle = "rgba(0,0,0,.35)"; cx.fillText("MADE BY OVI", w - u * .035 + 1, h - u * .035 + 1); }
    cx.fillStyle = solid ? "#fff" : "rgba(255,255,255,.62)"; cx.fillText("MADE BY OVI", w - u * .035, h - u * .035);
    cx.restore();
  }

  function draw(cx, w, h, t, st, style) {
    st.host += (st.hv - st.host) * .05;                        // the colour change takes about a second
    const H = st.hostsOn ? st.host : .5;
    const u = Math.min(w, h), drift = t * .05;
    const bg = st.bg || "field", ox = w / 2, oy = h / 2;
    // WAVE PLACE: the line the waves dance on: the middle, or the top or bottom third, so a picture behind stays visible
    // (a number is a spot dragged by hand: a share of the height, kept between 20% and 80%)
    const pf = typeof st.place === "number" ? Math.min(.8, Math.max(.2, st.place)) : st.place === "top" ? 1 / 3 : st.place === "low" ? 2 / 3 : .5;
    const wy = h * pf;
    if (bg === "grid") {
      // NEON GRID (from the OVI STYLE kit): the Director's Desk space, its glowing horizon on the waves' line
      neonGrid(cx, w, h, t, wy, st.grid === "haze", st);
    } else if (bg === "green") {
      // GREEN SCREEN: flat broadcast chroma green, nothing else behind the dancers, so it keys out cleanly
      cx.globalCompositeOperation = "source-over"; cx.fillStyle = "#00b140"; cx.fillRect(0, 0, w, h);
    } else if (bg === "flowers") {
      if (st.flw === "kaleido") kaleido(cx, w, h, t, st); else flowers(cx, w, h, t, st);
    } else if (bg === "picture" && st.pic) {
      // PICTURE: the person's own photo, filling the frame (cropped to fit, never stretched), dimmed a little so the waves stand out
      const p = st.pic, f = Math.max(w / p.width, h / p.height), dw = p.width * f, dh = p.height * f;
      cx.globalCompositeOperation = "source-over"; cx.drawImage(p, (w - dw) / 2, (h - dh) / 2, dw, dh);
      cx.fillStyle = `rgba(0,0,0,${.28 - st.bass * .08})`; cx.fillRect(0, 0, w, h);
    } else if (bg === "tricolor") {
      // TRICOLOR: Romania's red, yellow and blue as a lava lamp, melting into each other at random;
      // tap TRICOLOR again for FLAG (the stripes waving slowly like a flag), and again for MELT (the three colours melting into each other)
      if (st.tri === "flag" || st.tri === "melt") flag(cx, w, h, t, st, st.tri === "melt"); else lava(cx, w, h, t, st);
      cx.globalCompositeOperation = "lighter";
      // 4. twinkling sparks
      for (const s of SPARKS) {
        const tw = .5 + .5 * Math.sin(t * s.v * 2 + s.p);
        const al = tw * tw * (.35 + st.high * .6);
        if (al < .03) continue;
        const x = ((s.x + t * .004 * s.v) % 1) * w, y = s.y * h, r = s.s * u / 540 * (1 + st.kick * .8);
        cx.fillStyle = `rgba(255,255,240,${al})`; cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.fill();
      }
      cx.globalCompositeOperation = "source-over";
    } else {
      // 1. the field: amber left → navy right, breathing with the bass
      const g = cx.createLinearGradient(0, 0, w, h * .3);
      const warm = 1 + st.bass * .25;
      g.addColorStop(0, `rgb(${Math.min(255, 235 * warm) | 0},${(120 + 30 * Math.sin(drift)) * warm | 0},${30 * warm | 0})`);
      g.addColorStop(.42, `rgb(${120 + 40 * Math.sin(drift * 1.3) | 0},${60 + 20 * st.mid | 0},${90 + 40 * Math.cos(drift) | 0})`);
      g.addColorStop(.72, "rgb(18,40,120)"); g.addColorStop(1, "rgb(3,7,22)");
      cx.globalCompositeOperation = "source-over"; cx.fillStyle = g; cx.fillRect(0, 0, w, h);
      // 2. lava-lamp blobs drifting slowly, colours ever-changing
      cx.globalCompositeOperation = "lighter";
      const blobs = [[255, 120, 20], [230, 40, 60], [40, 90, 255], [255, 200, 60]];
      for (let i = 0; i < 4; i++) {
        const a = drift * (.7 + i * .23) + i * 1.7;
        const x = w * (.5 + .38 * Math.sin(a) * (i % 2 ? 1 : -1)), y = h * (.5 + .32 * Math.cos(a * 1.31 + i));
        const r = u * (.38 + .1 * Math.sin(a * 2.1) + st.bass * .14);
        const c = blobs[((i + Math.floor(t / 47)) % 4 + 4) % 4], al = .16 + st.level * .14;
        const rg = cx.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${al})`); rg.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
        cx.fillStyle = rg; cx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // the speaking host lights their side: amber from the left, blue from the right
      if (st.hostsOn) {
        const L = Math.max(0, 1 - H * 2) * (.5 + st.level), R = Math.max(0, H * 2 - 1) * (.5 + st.level);
        for (const [gx, c, a] of [[w * .12, AMBER, L], [w * .88, BLUE, R]]) {
          if (a < .02) continue; const rr = Math.max(w, h) * .62, rg = cx.createRadialGradient(gx, h / 2, 0, gx, h / 2, rr);
          rg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${.45 * a})`); rg.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
          cx.fillStyle = rg; cx.fillRect(0, 0, w, h);
        }
      }
      // 3. slow rotating rays from the centre
      const R = Math.hypot(w, h) * .6, rot = t * .04;
      cx.fillStyle = `rgba(255,236,200,${.035 + st.high * .05})`;
      for (let i = 0; i < 14; i++) {
        const a = rot + i * TAU / 14, sp = .045;
        cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(a - sp) * R, oy + Math.sin(a - sp) * R); cx.lineTo(ox + Math.cos(a + sp) * R, oy + Math.sin(a + sp) * R); cx.closePath(); cx.fill();
      }
      // 4. twinkling sparks
      for (const s of SPARKS) {
        const tw = .5 + .5 * Math.sin(t * s.v * 2 + s.p);
        const al = tw * tw * (.35 + st.high * .6);
        if (al < .03) continue;
        const x = ((s.x + t * .004 * s.v) % 1) * w, y = s.y * h, r = s.s * u / 540 * (1 + st.kick * .8);
        cx.fillStyle = `rgba(255,255,240,${al})`; cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.fill();
      }
    }
    st.tintH = bg === "green" ? .5 : H;      // green screen keeps the pure red, yellow and blue
    if (st.rip && bg !== "green") ripples(cx, w, h, t, st, u);
    if (st.dance === false) { /* WAVES off: the background alone, still moving with the music */ }
    else if (style === "bars") bars(cx, w, h, t, st, u, wy);
    else if (style === "ring") ring(cx, w, h, t, st, u, ox, oy);
    else if (style === "rainbow") rainbowWaves(cx, w, h, t, st, u, wy);
    else waves(cx, w, h, t, st, u, wy);
    cx.globalCompositeOperation = "source-over";
    if (bg === "green") return;
    // soft vignette so the edges sit back
    const vg = cx.createRadialGradient(ox, oy, u * .35, ox, oy, Math.hypot(w, h) * .62);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, bg === "flowers" ? "rgba(0,0,0,.2)" : "rgba(0,0,0,.45)");
    cx.fillStyle = vg; cx.fillRect(0, 0, w, h);
  }

  // The Romanian lava lamp: nine soft blobs (three red, three yellow, three blue) drifting on their own slow paths.
  // Where one colour's blobs crowd together it glows full; at the edges it sinks to dark, so red runs from deep
  // wine to bright flag red. Worked out on a small grid, then smoothed up to full size: soft, melting edges.
  const TRI = [[206, 17, 38], [252, 209, 22], [18, 64, 190]], DEEP = [[60, 0, 12], [90, 60, 0], [0, 12, 60]];
  const LB = Array.from({ length: 9 }, (_, i) => ({ c: i % 3, a: .07 + rnd(i + 31) * .09, b: .06 + rnd(i + 57) * .1, p: rnd(i + 5) * TAU, q: rnd(i + 77) * TAU, r: .2 + rnd(i + 13) * .12 }));
  function lava(cx, w, h, t, st) {
    const lw = Math.round(w >= h ? 192 : 192 * w / h), lh = Math.round(w >= h ? 192 * h / w : 192);
    let L = st.lava; if (!L || L.w !== lw || L.h !== lh) {
      const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(lw, lh) : Object.assign(document.createElement("canvas"), { width: lw, height: lh });
      L = st.lava = { w: lw, h: lh, c, x: c.getContext("2d"), img: null }; L.img = L.x.createImageData(lw, lh);
    }
    const d = L.img.data, asp = lw / lh, pulse = 1 + st.bass * .25, B = LB.map(o => ({ c: o.c,
      x: (.5 + .45 * Math.sin(t * o.a + o.p) * Math.cos(t * o.a * .37 + o.q)) * asp, y: .5 + .45 * Math.sin(t * o.b + o.q), rr: (o.r * pulse) ** 2 }));
    const F = [0, 0, 0];
    for (let y = 0, k = 0; y < lh; y++) for (let x = 0; x < lw; x++, k += 4) {
      const px = x / lh, py = y / lh; F[0] = F[1] = F[2] = 0;
      for (const o of B) { const dx = px - o.x, dy = py - o.y; F[o.c] += o.rr / (dx * dx + dy * dy + .002); }
      const p0 = F[0] ** 4, p1 = F[1] ** 4, p2 = F[2] ** 4, ps = p0 + p1 + p2 + 1e-9, m = Math.max(F[0], F[1], F[2]);
      const I = Math.min(1, Math.max(0, (m - .5) / 1.6)), e = I * I * (3 - 2 * I);
      let r = 0, g = 0, b = 0;
      for (let c = 0; c < 3; c++) { const wgt = (c === 0 ? p0 : c === 1 ? p1 : p2) / ps, T = TRI[c], D = DEEP[c];
        r += wgt * (D[0] + (T[0] - D[0]) * e); g += wgt * (D[1] + (T[1] - D[1]) * e); b += wgt * (D[2] + (T[2] - D[2]) * e); }
      const dark = .15 + .85 * Math.min(1, m / .9);
      d[k] = r * dark; d[k + 1] = g * dark; d[k + 2] = b * dark; d[k + 3] = 255;
    }
    L.x.putImageData(L.img, 0, 0);
    cx.globalCompositeOperation = "source-over"; cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high";
    cx.drawImage(L.c, 0, 0, w, h);
  }

  // FLAG: Romania's flag (blue at the pole, yellow, red at the fly) waving very slowly in a soft, steady wind. The cloth
  // ripples more toward the free end and the folds catch the light; it doesn't follow the music, it's decoration.
  // Worked out on a small grid like the lava lamp, then smoothed up to full size.
  const FLAG = [[0, 43, 127], [252, 209, 22], [206, 17, 38]], B1 = .31, B2 = .69;   // the yellow a little wider than a third
  // one long, very smooth blend like the colour-key button, balanced on the centre: the yellow exactly in the middle,
  // the blue and the red the same width, each side the mirror of the other
  const MELT = [[0, 10, 26, 86], [.1, 30, 62, 150], [.36, 226, 186, 24], [.5, 236, 194, 6], [.64, 232, 170, 4], [.77, 218, 104, 12], [.9, 196, 26, 14], [1, 140, 10, 16]];
  function melted(x) { x = Math.max(0, Math.min(1, x));
    for (let i = 1; i < MELT.length; i++) if (x <= MELT[i][0]) { const a = MELT[i - 1], b = MELT[i], e = (x - a[0]) / (b[0] - a[0]);   // straight blend: no bands, very smooth
      return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, a[3] + (b[3] - a[3]) * e]; }
    return MELT[MELT.length - 1].slice(1); }
  const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function flag(cx, w, h, t, st, melt) {
    const lw = Math.round(w >= h ? 320 : 320 * w / h), lh = Math.round(w >= h ? 320 * h / w : 320);
    let L = st.flagC; if (!L || L.w !== lw || L.h !== lh) {
      const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(lw, lh) : Object.assign(document.createElement("canvas"), { width: lw, height: lh });
      L = st.flagC = { w: lw, h: lh, c, x: c.getContext("2d"), img: null }; L.img = L.x.createImageData(lw, lh);
    }
    const d = L.img.data, sp = .45, edge = 1.5 / lw;   // a slow, calm wave: decoration, not following the beat
    for (let y = 0, k = 0; y < lh; y++) for (let x = 0; x < lw; x++, k += 4) {
      const nx = x / lw, ny = y / lh, reach = .25 + .75 * nx;   // calm at the pole, freer at the fly
      const ph = nx * 9 - t * sp + ny * 2.2, ph2 = nx * 5.3 - t * sp * .63 - ny * 1.4;
      if (melt) {
        // MELT: one very wide, clean gradient, blue → sky → pale gold → yellow → orange → red (never through muddy olive),
        // in near-straight lanes that sway very slowly, so the colours keep flowing into each other. No shadows.
        const sx = nx + .012 * Math.sin(t * .09 + ny * 1.3) + .006 * Math.sin(t * .05 - ny * 2.1);   // only a whisper of sway, so the yellow stays centred
        const c = melted(sx), br = 1 + .04 * Math.sin(nx * 2 + t * .07);
        d[k] = Math.min(255, c[0] * br); d[k + 1] = Math.min(255, c[1] * br); d[k + 2] = Math.min(255, c[2] * br); d[k + 3] = 255; continue;
      }
      const sx = nx + .018 * reach * (Math.sin(ph) + .6 * Math.sin(ph2));   // where on the cloth this point really is (the first edition: nearly straight seams)
      // blue, a slightly wider yellow, red, with a softened seam so the edges don't stair-step when smoothed up
      const tw = edge * 3, k1 = sm((sx - B1) / tw + .5), k2 = sm((sx - B2) / tw + .5), A = FLAG[0], Y = FLAG[1], Rd = FLAG[2];
      const c = [0, 1, 2].map(q => { const v = A[q] + (Y[q] - A[q]) * k1; return v + (Rd[q] - v) * k2; });
      // light and shade from the folds, as in the first edition
      const slope = Math.cos(ph) + .48 * Math.cos(ph2);
      const lit = (.78 + .3 * slope * reach) * (.92 + .08 * Math.sin(ny * 3.1 + t * .3));
      const hi = Math.max(0, slope - .9) * 60 * reach;   // a soft shine along the crest of each fold
      d[k] = Math.min(255, c[0] * lit + hi); d[k + 1] = Math.min(255, c[1] * lit + hi); d[k + 2] = Math.min(255, c[2] * lit + hi); d[k + 3] = 255;
    }
    L.x.putImageData(L.img, 0, 0);
    cx.globalCompositeOperation = "source-over"; cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high";
    cx.drawImage(L.c, 0, 0, w, h);
  }

  // FLOWERS: a garden of kaleidoscope flowers in red, yellow and blue with ink-black outlines, packed edge to edge, and endless:
  // the view wanders over it while every flower strays, turns both ways, jumps on the beat and blooms into a new colouring at random.
  // Every flower is drawn from curves once, kept, and then only turned and copied, so it stays quick and sharp in 4K.
  // 0-5, HOME, Ovi's colours: dark blue, blue and cool blue lead, then cherry red and red, yellow and light yellow. No orange, green, purple or pink.
  const FP = [   // colourings: outer petal, its light, inner petal, its light, accent, second accent, heart
    ["#0d2a9a", "#4fb4ff", "#8f0f24", "#e8202f", "#ffe75c", "#1f9bff", "#ffdb2e"],
    ["#8c0c22", "#ee2236", "#10257f", "#2f8bff", "#fff2a8", "#ffdb2e", "#d8182e"],
    ["#1673e6", "#b8e6ff", "#0a1c66", "#2a62e8", "#ffe75c", "#d3152f", "#fff2a8"],
    ["#ffdc33", "#fff5b8", "#0f2f9e", "#3fa9ff", "#e3122e", "#1550d8", "#b30f28"],
    ["#0a1a5c", "#2f7dff", "#ffdb2e", "#fff3b0", "#ee2236", "#7fd0ff", "#c2142c"],
    ["#cf122b", "#f5303f", "#1a56d6", "#8fd6ff", "#ffe75c", "#0d2a8a", "#ffdb2e"],
    // 6-11, the GUESTS: jewel colours that come to visit
    ["#0f8f86", "#7ff0cf", "#123f63", "#2c7fa6", "#c6f22e", "#ff7a3c", "#3df06a"],
    ["#6a1fb8", "#c58bff", "#d8432f", "#ffb469", "#ffd98a", "#3b4be0", "#ff9d3a"],
    ["#4f8f1e", "#d9f27a", "#12591f", "#3fae3a", "#ff3f5e", "#a04be0", "#ffb53a"],
    ["#c0147a", "#ff8fd0", "#7a0f2c", "#d92a4a", "#6f7bff", "#35e0c8", "#e07bff"],
    ["#0b8fb0", "#9ff3ff", "#5a1fb0", "#a57bff", "#ffe75c", "#ff5fa8", "#7dffb0"],
    ["#e0601a", "#ffc583", "#7a1f6a", "#d04fb0", "#fff2a8", "#29c7d8", "#ff5a4a"],
    // 12-13 WHITE, 14-15 BLACK (drawn with white ink)
    ["#dfe7f4", "#ffffff", "#0d2a9a", "#4fb4ff", "#d8182e", "#ffffff", "#ffdb2e"],
    ["#e6ebf4", "#ffffff", "#8c0c22", "#ee2236", "#ffdb2e", "#dfe7f4", "#1550d8"],
    ["#07080d", "#2b3040", "#e6ebf4", "#ffffff", "#ffdb2e", "#d8182e", "#2f8bff"],
    ["#07080d", "#1d3f9a", "#0a0c13", "#c2142c", "#ffffff", "#1a1e2a", "#ffffff"] ];
  const hue = c => { const v = parseInt(c.slice(1), 16), R = v >> 16, g = v >> 8 & 255, b = v & 255, hi = Math.max(R, g, b), lo = Math.min(R, g, b); return hi < 70 ? 4 : lo > 215 ? 3 : b > R ? 0 : g > R * .6 ? 1 : 2; };   // blue, yellow, red, white or black
  const blends = (a, b) => { a = hue(a); b = hue(b); return a === b || ["03", "13", "04", "24", "34"].includes(Math.min(a, b) + "" + Math.max(a, b)); };   // white fades into blue or yellow, black into blue, red or white; other pairs meet at a clean line
  const mkC = (w, h) => typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  function flowerPart(kind, pal, part, S) {   // one flower layer on its own small canvas: part 0 the petals, part 1 the heart
    const c = mkC(S, S), x = c.getContext("2d"), R = S / 2 * .985, [A, A2, B, B2, C, D, E] = FP[pal], dark = pal > 13, INK = dark ? "#eef2fa" : "#07060d", SH = a => dark ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    x.translate(S / 2, S / 2); x.scale(R, R); x.lineJoin = "round"; x.lineCap = "round";
    const ink = (f, lw) => { if (f) { x.fillStyle = f; x.fill(); } if (lw) { x.strokeStyle = INK; x.lineWidth = lw; x.stroke(); } };
    const shade = (r0, r1, a, b) => { const g = x.createLinearGradient(0, -r0, 0, -r1); g.addColorStop(0, a); if ((pal < 6 || pal > 11) && !blends(a, b)) { g.addColorStop(.52, a); g.addColorStop(.56, b); } g.addColorStop(1, b); return g; };   // two different colours meet at a clean line, so they never blend into orange, green or purple
    const around = (n, off, fn) => { for (let i = 0; i < n; i++) { x.save(); x.rotate((i + off) * TAU / n); fn(i); x.restore(); } };
    const leaf = (r0, r1, wd, belly) => { const m = r0 + (r1 - r0) * belly; x.beginPath(); x.moveTo(0, -r0); x.bezierCurveTo(-wd, -(r0 + m) / 2, -wd * 1.1, -(m + (r1 - m) * .35), 0, -r1); x.bezierCurveTo(wd * 1.1, -(m + (r1 - m) * .35), wd, -(r0 + m) / 2, 0, -r0); x.closePath(); };
    const drop = (r0, r1, wd) => { x.beginPath(); x.moveTo(0, -r0); x.bezierCurveTo(-wd * .5, -(r0 + (r1 - r0) * .35), -wd * 1.25, -r1, 0, -r1); x.bezierCurveTo(wd * 1.25, -r1, wd * .5, -(r0 + (r1 - r0) * .35), 0, -r0); x.closePath(); };
    const dot = (r, q, f, lw) => { x.beginPath(); x.arc(0, -r, q, 0, TAU); ink(f, lw); };
    const veins = (r0, r1, wd, col) => { x.strokeStyle = col; x.lineWidth = .006; for (const s of [-1, -.5, 0, .5, 1]) { x.beginPath(); x.moveTo(0, -r0); x.quadraticCurveTo(s * wd, -(r0 + r1) / 2, s * wd * .25, -r1); x.stroke(); } };
    if (kind === 0) {            // LOTUS: ten veined petals with an eye, striped drops in between
      if (part === 0) {
        around(10, .5, () => { drop(.5, .97, .15); ink(D, .018); x.save(); x.clip();
          [C, A2, B2].forEach((k, i) => { x.strokeStyle = k; x.lineWidth = .034; x.beginPath(); x.moveTo(-.09 + i * .075, -.56); x.bezierCurveTo(.05 + i * .06, -.68, -.13 + i * .06, -.8, .01 + i * .06, -1); x.stroke(); }); x.restore(); drop(.5, .97, .15); ink(0, .018); });
        around(10, 0, () => { leaf(.2, .95, .21, .5); ink(shade(.3, .95, A, A2), .026); veins(.42, .9, .13, SH(.5)); drop(.36, .63, .085); ink(INK); dot(.56, .058, D, .008); dot(.565, .032, C, .006); });
        around(20, .5, () => dot(.975, .016, C, .006));
      } else {
        around(10, .5, () => { leaf(.1, .52, .13, .55); ink(shade(.15, .52, B, B2), .02); x.strokeStyle = SH(.45); x.lineWidth = .007; x.beginPath(); x.moveTo(0, -.14); x.lineTo(0, -.49); for (const q of [.25, .33, .41]) { x.moveTo(-.05, -q - .05); x.lineTo(0, -q); x.lineTo(.05, -q - .05); } x.stroke(); });
        around(10, 0, () => { leaf(.03, .3, .062, .6); ink(shade(.05, .3, E, C), .014); drop(.12, .24, .022); ink(A2, .006); });
        x.beginPath(); x.arc(0, 0, .05, 0, TAU); ink(D, .012);
      }
    } else if (kind === 1) {     // ROSETTE: rings of round scallops, a heart of long stamens
      const scal = (n, off, r, q, cols) => around(n, off, () => cols.forEach((k, i) => { const z = q * (1 - i / cols.length * .85); x.beginPath(); x.arc(0, -r + i * q * .1, z, 0, TAU); ink(k, i ? .006 : .014); }));
      if (part === 0) {
        x.beginPath(); x.arc(0, 0, .8, 0, TAU); ink(A);
        scal(12, 0, .77, .215, [A2, A, B2, A, C]);
        scal(12, .5, .62, .185, [C, B, B2, B, D]);
        around(12, .5, () => { x.strokeStyle = SH(.4); x.lineWidth = .006; for (const s of [-.07, -.035, 0, .035, .07]) { x.beginPath(); x.moveTo(0, -.5); x.lineTo(s, -.68); x.stroke(); } });
      } else {
        around(12, 0, () => { leaf(.2, .58, .12, .62); ink(shade(.25, .58, D, A2), .014); veins(.3, .55, .06, SH(.4)); });
        x.beginPath(); x.arc(0, 0, .36, 0, TAU); ink(B, .014);
        around(24, 0, () => { drop(.16, .335, .026); ink(C, .008); });
        x.beginPath(); x.arc(0, 0, .17, 0, TAU); ink(D, .012); around(12, 0, () => dot(.125, .026, A2, .006)); x.beginPath(); x.arc(0, 0, .075, 0, TAU); ink(E, .01);
      }
    } else {                     // STAR: pointed double petals, domes and beads, a wheel for a heart
      if (part === 0) {
        around(8, .5, () => { leaf(.25, .93, .3, .45); ink(D, .02); leaf(.25, .82, .22, .45); ink(shade(.3, .82, A, D), .01); dot(.8, .022, C, .008); });
        around(8, 0, () => { leaf(.25, .98, .23, .45); ink(A2, .02); leaf(.28, .9, .165, .45); ink(shade(.35, .9, B, A), .01); leaf(.45, .82, .07, .5); ink(C, .008); dot(.9, .02, E, .008); });
      } else {
        around(8, .5, () => { x.beginPath(); x.arc(0, -.44, .165, 0, TAU); ink(B2, .016); x.beginPath(); x.arc(0, -.4, .115, 0, TAU); ink(A, .008); });
        around(8, 0, () => dot(.47, .045, C, .012));
        x.beginPath(); x.arc(0, 0, .36, 0, TAU); ink(B, .016); x.beginPath(); x.arc(0, 0, .3, 0, TAU); ink("#fff3d6", .012);
        around(6, 0, () => { leaf(.07, .29, .075, .4); ink(E, .012); }); around(6, .5, () => dot(.225, .028, D, .008));
        x.beginPath(); x.arc(0, 0, .095, 0, TAU); ink(D, .014); x.beginPath(); x.arc(0, 0, .05, 0, TAU); ink(A2, .008);
      }
    }
    return c;
  }
  // one steady random number per flower: row, column, and which question is being asked
  const pick = (r, c, n) => rnd(r * 15.73 + c * 4.37 + n * 1.193 + 3.1);
  // 30 seconds at HOME (red, yellow and blue), then 30 seconds with the GUESTS visiting, a different mix of them each time.
  // White and black drop in now and then in both. "at" is when the colour begins, a and b are two random numbers.
  const visiting = at => (Math.floor(at / 30) & 1) === 1;
  function choose(at, a, b, odd) {
    const v = visiting(at), white = v ? .15 : .13, black = v ? .13 : .1, guest = v ? .44 : 0;
    if (a < white) return 12 + odd;
    if (a < white + black) return 14 + odd;
    if (a < white + black + guest) return 6 + ((b * 2 | 0) * 2 + odd + (rnd(Math.floor(at / 30) + 77) * 6 | 0)) % 6;
    return (b * 3 | 0) * 2 + odd;
  }
  function flowers(out, w, h, t, st) {
    const u = Math.min(w, h), S = Math.min(1100, Math.max(64, Math.round(u * .66))), key = w + "x" + h;
    let G = st.garden;
    if (!G || G.key !== key) G = st.garden = { key, S, art: {}, C: G ? G.C : Math.random() * 900, r0: G ? G.r0 : Math.random() * 400 | 0, c0: G ? G.c0 : Math.random() * 400 | 0, tw: G ? G.tw : 0, T0: G ? G.T0 : null, beat: G ? G.beat : 0, pk: 0, bt: -1, t: -9, T: G ? G.T : 60 * (Math.random() * 90 | 0), n: 0 };
    // each drawing is kept while it's in use and let go a few seconds after, so sixteen colourings don't fill the phone's memory
    const art = (k, p, q, z) => { const i = z * 10000 + k * 1000 + p * 10 + q; let e = G.art[i]; if (!e) { e = G.art[i] = { c: flowerPart(k, p, q, z ? Math.ceil(G.S * .46) : G.S) }; G.n++; } e.t = G.T; return e.c; };
    out.globalCompositeOperation = "source-over";
    if (G.c && t >= G.t && t - G.t < .028) { out.drawImage(G.c, 0, 0); return; }   // painted 30 times a second, like the video
    if (!G.c) { G.c = mkC(w, h); G.x = G.c.getContext("2d", { alpha: false }); }
    const dt = Math.max(0, Math.min(.1, t - G.t)); G.t = t;
    // the garden's own clock: it strolls when it's quiet and hurries when the music is up
    if (G.T0 == null) G.T0 = G.T;   // every video opens at home
    G.T += dt; G.C += dt * (.75 + st.level * .8); const C = G.C, sin = Math.sin;
    if (st.kick > G.pk + .1 && (t - G.bt > .22 || t < G.bt)) { G.beat++; G.bt = t; } G.pk = st.kick;   // count the beats
    G.tw += dt * st.kick * 1.1;                                                                       // each beat gives the wheels a push
    // the view wanders over an endless garden: left, right, up, down, leaning and breathing, never on the same path twice
    const X0 = u * (.95 * sin(C * .137) + .5 * sin(C * .083 + 2) + .16 * sin(C * .41 + 1)), Y0 = u * (.8 * sin(C * .113 + 4) + .5 * sin(C * .067 + 1) + .16 * sin(C * .37));
    const lean = .3 * sin(C * .071) + .16 * sin(C * .127 + 3), zoom = 1.04 + .12 * sin(C * .093 + 1) + st.bass * .035, cl = Math.cos(lean) * zoom, sl = sin(lean) * zoom;
    const step = u * .5, rowH = step * .82, reach = Math.hypot(w, h) / 2 / zoom + u * .42, L = [];
    for (let r = Math.floor((Y0 - reach) / rowH); r <= (Y0 + reach) / rowH; r++) for (let c = Math.floor((X0 - reach) / step) - 1; c <= (X0 + reach) / step; c++) for (let z = 0; z < 2; z++) {
      const R = r + G.r0, K = c + G.c0, n = z * 20, f = pick(R, K, n) * TAU, g = pick(R, K, n + 1) * TAU;
      // every flower strays round its own place; the small ones roam much further, between the big ones
      const roam = u * (z ? .15 : .032), mx = sin(C * (.31 + pick(R, K, n + 2) * .3) + f) + .6 * sin(C * .53 + g), my = sin(C * (.29 + pick(R, K, n + 3) * .3) + g) + .6 * sin(C * .47 + f);
      const x = (c + (R % 2 ? .5 : 0) + (z ? .5 : 0)) * step + roam * mx - X0, y = (r + (z ? .34 : 0)) * rowH + roam * my - Y0;
      // a third of them, different ones each time, jump on the beat; the rest swell and settle at their own moment
      const pop = pick(R + G.beat * 3, K + G.beat, n + 4) < .34 ? st.kick * (z ? .3 : .11) : 0;
      const rad = zoom * u * (z ? .1 + pick(R, K, n + 5) * .05 : .345 + pick(R, K, n + 5) * .035) * (1 + (z ? .2 : .045) * sin(C * .6 + g) + st.bass * (z ? .14 : .05) + pop);
      const px = w / 2 + x * cl - y * sl, py = h / 2 + x * sl + y * cl;
      if (px + rad < 0 || px - rad > w || py + rad < 0 || py - rad > h) continue;
      L.push({ z, R, K, n, f, g, px, py, rad });
    }
    L.sort((a, b) => a.z - b.z || a.f - b.f);
    let ahead = 1;
    const cx = G.x; cx.fillStyle = "#050a22"; cx.fillRect(0, 0, w, h);
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "low";
    for (const o of L) {
      const { R, K, n, f, g, z } = o, k = pick(R, K, n + 6) * 3 | 0, d = pick(R, K, n + 7) < .5 ? -1 : 1;
      // colours: each one holds for 5 to 11 seconds, then blooms into another picked at random (see choose)
      const per = 5 + pick(R, K, n + 8) * 6, a = G.T / per + f, i = Math.floor(a), mix = sm((a - i - .8) / .2);
      const pal = j => choose(Math.max(G.T0, (j - f) * per), pick(R + j * 5, K + j, n + 9), pick(R + j * 3, K - j, n + 10), j & 1);
      if (ahead && a - i > .4) { const p = pal(i + 1), b = G.n; art(k, p, 0, z); if (G.n === b) art(k, p, 1, z); if (G.n > b) ahead = 0; }   // the next colouring is drawn early, one at a time, so the picture never hiccups
      for (let q = 0; q < 2; q++) {
        // petals and heart each have their own mind: they speed up, slow down, stop and turn back the other way
        const turn = q ? -d * (C * .06 + 1.5 * sin(C * .23 + g) + .5 * sin(C * .61 + f) + G.tw * .9) : d * (C * .04 + 1.3 * sin(C * .19 + f) + .4 * sin(C * .47 + g) + G.tw * .45);
        const rr = o.rad * (q ? 1 + st.kick * .05 : 1);
        cx.save(); cx.translate(o.px, o.py); cx.rotate(f + lean + turn);
        cx.drawImage(art(k, pal(i), q, z), -rr, -rr, rr * 2, rr * 2);
        if (mix > 0) { cx.beginPath(); cx.arc(0, 0, rr * mix, 0, TAU); cx.clip(); cx.drawImage(art(k, pal(i + 1), q, z), -rr, -rr, rr * 2, rr * 2); }   // the new colour opens from the heart outwards
        cx.restore();
      }
    }
    cx.fillStyle = `rgba(4,2,14,${.1 - st.bass * .06})`; cx.fillRect(0, 0, w, h);   // dimmed only a little, so the colours stay vivid
    out.drawImage(G.c, 0, 0);
    if (G.n > 64) for (const i in G.art) if (G.T - G.art[i].t > 4) { G.art[i].c.width = 0; delete G.art[i]; G.n--; }
  }

  // KALEIDOSCOPE: the cardboard tube Ovi built as a kid. Three strips of mirror make a triangle, with broken coloured glass
  // at the end. Only one triangle of glass is really drawn; the mirrors do the rest, reflecting it again and again out to
  // the edges, a little darker at each bounce. The tube turns slowly, the pieces tumble, and a kick gives it a nudge.
  const GLASS = [[12, 40, 165], [222, 14, 34], [24, 128, 255], [255, 218, 26], [22, 84, 236], [150, 8, 32], [64, 176, 255], [255, 238, 130]];   // the same colours: four blues, two reds, two yellows
  const BIG = [0, 2, 1, 4, 6, 3, 0, 5, 2, 4];   // the big pieces are mostly blue, so the cool colours lead
  const GUESTS = [[10, 168, 96], [255, 118, 18], [140, 40, 214], [0, 186, 206], [240, 44, 146], [150, 214, 36]], WHITE = [240, 245, 252], BLACK = [9, 10, 16];
  const SHARDS = Array.from({ length: 54 }, (_, i) => { const n = 3 + (rnd(i + 201) * 4 | 0), big = i < 20;
    return { big, i, c: GLASS[big ? BIG[i % 10] : i % 8], r: Math.sqrt(rnd(i + 211)) * .74, a: rnd(i + 223) * TAU, v: .55 + rnd(i + 227) * .9, s: (rnd(i + 229) - .5) * 2.6, p: rnd(i + 233) * TAU, bead: i > 43,
      z: i > 43 ? .03 + rnd(i + 239) * .035 : big ? .26 + rnd(i + 239) * .16 : .07 + rnd(i + 239) * .11,
      pts: Array.from({ length: n }, (_, k) => { const q = (k + (rnd(i * 9 + k + 251) - .5) * .7) / n * TAU, d = .6 + rnd(i * 9 + k + 307) * .4; return [Math.cos(q) * d, Math.sin(q) * d]; }) }; });
  function kaleido(cx, w, h, t, st) {
    const u = Math.min(w, h), s = Math.round(u * .37), th = Math.ceil(s * .8661), pad = 3, key = w + "x" + h;
    let K = st.kal;
    if (!K || K.key !== key) { const cell = mkC(s + pad * 2, th + pad * 2), hex = mkC(s * 2 + 4, th * 2 + 4);
      K = st.kal = { key, cell, x: cell.getContext("2d", { alpha: false }), hex, hx: hex.getContext("2d"), ang: K ? K.ang : 0, T0: K ? K.T0 : null, T: K ? K.T : 60 * (Math.random() * 90 | 0), t }; }
    const dt = Math.max(0, Math.min(.1, t - K.t)); K.t = t; if (K.T0 == null) K.T0 = K.T; K.T += dt; K.push = (K.push || 0) * Math.pow(.04, dt) + st.kick * dt * 5;
    K.ang += dt * (.13 + st.level * .12 + Math.min(1.1, K.push));
    // 1. the glass, lit from behind, seen through the one real triangle
    const x = K.x, mx = pad + s / 2, my = pad + th / 3, A = K.ang;
    x.setTransform(1, 0, 0, 1, 0, 0); const lg = x.createRadialGradient(mx, my, 0, mx, my, s * .7); lg.addColorStop(0, "#38a0ff"); lg.addColorStop(.5, "#1546d0"); lg.addColorStop(1, "#0a1f7a"); x.fillStyle = lg; x.fillRect(0, 0, K.cell.width, K.cell.height);
    x.lineJoin = "round";
    for (const g of SHARDS) {
      // each piece tumbles at its own pace, so the same picture never comes back
      const a = g.a + A * g.v, r = (g.r + .1 * Math.sin(A * 1.3 * g.v + g.p)) * s, q = g.p + A * g.s;
      // the same visits as the flowers: every 8 to 14 seconds a piece slips away and comes back as another colour
      const per = 8 + rnd(g.i + 401) * 6, sl = K.T / per + rnd(g.i + 419), n = Math.floor(sl), at = Math.max(K.T0, (n - rnd(g.i + 419)) * per), e = Math.min(sl - n, n + 1 - sl) * per / .7, z = g.z * s * Math.max(.002, sm(e));
      const c1 = rnd(g.i * 3.7 + n * 1.31 + 7), c2 = rnd(g.i * 1.9 + n * 2.17 + 3), v = visiting(at), c = c1 < (v ? .14 : .11) ? WHITE : c1 < (v ? .25 : .19) ? BLACK : v && c1 < .7 ? GUESTS[((c2 * 4 | 0) + (rnd(Math.floor(at / 30) + 77) * 6 | 0)) % 6] : g.c;
      x.setTransform(Math.cos(q) * z, Math.sin(q) * z, -Math.sin(q) * z, Math.cos(q) * z, mx + Math.cos(a) * r, my + Math.sin(a) * r);
      x.beginPath(); if (g.bead) x.arc(0, 0, 1, 0, TAU); else { g.pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); }
      const f = x.createLinearGradient(-1, -1, 1, 1), L = k => c.map(v => Math.min(255, v + (255 - v) * k * (c === BLACK ? .3 : 1)) | 0), D = k => c.map((v, j) => v * (c === WHITE || c[1] > 200 && j < 2 ? .55 + k * .45 : k) | 0);   // yellow keeps its light in the shade, so it never goes mustard
      // real glass: a little light comes through, but not enough to turn red over blue into purple
      f.addColorStop(0, `rgb(${L(.72)})`); f.addColorStop(.45, `rgb(${L(.22)})`); f.addColorStop(1, `rgb(${D(.8)})`);
      x.globalAlpha = .84; x.fillStyle = f; x.fill(); x.globalAlpha = 1;
      const G2 = x.createRadialGradient(-.25, -.3, 0, 0, 0, 1); G2.addColorStop(0, `rgba(${L(.5)},.95)`); G2.addColorStop(.3, `rgba(${L(.1)},.9)`); G2.addColorStop(.65, `rgba(${c},.85)`); G2.addColorStop(1, `rgba(${D(.45)},.85)`);
      x.fillStyle = G2; x.fill(); x.lineWidth = s * .008 / z; x.strokeStyle = c === BLACK ? "rgba(225,235,255,.8)" : "rgba(8,3,22,.9)"; x.stroke();
      x.lineWidth = s * .0028 / z; x.strokeStyle = "rgba(255,255,255,.75)"; x.beginPath();   // the light catching one broken edge
      if (g.bead) x.arc(0, 0, .6, 3.4, 4.8); else { x.moveTo(g.pts[0][0] * .86, g.pts[0][1] * .86); x.lineTo(g.pts[1][0] * .86, g.pts[1][1] * .86); } x.stroke();
    }
    // 2. the mirrors: six triangles round a corner, every second one flipped
    const H = K.hx, cxh = K.hex.width / 2, cyh = K.hex.height / 2; H.setTransform(1, 0, 0, 1, 0, 0); H.clearRect(0, 0, K.hex.width, K.hex.height);
    for (let i = 0; i < 6; i++) { H.save(); H.translate(cxh, cyh); H.rotate((i % 2 ? i + 1 : i) * TAU / 6); if (i % 2) H.scale(1, -1);
      H.beginPath(); H.moveTo(-1.2, -.8); H.lineTo(s + 1.2, -.8); H.lineTo(s / 2, th + 1.4); H.closePath(); H.clip(); H.drawImage(K.cell, -pad, -pad);
      if (i % 2) { H.fillStyle = "rgba(6,2,20,.1)"; H.fillRect(-2, -2, s + 4, th + 4); } H.restore(); }   // a reflection is never quite as bright as the glass
    // 3. that hexagon repeats out to the edges, as the mirrors see it
    cx.globalCompositeOperation = "source-over"; cx.fillStyle = "#07030f"; cx.fillRect(0, 0, w, h); cx.imageSmoothingEnabled = true;
    cx.save(); cx.translate(w / 2, h / 2); cx.rotate(A * .16);
    const R = Math.hypot(w, h) / 2 + s, d = s * 1.7320508, N = Math.ceil(R / d) + 1;
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) { const X = i * d * .8660254, Y = (j + i / 2) * d; if (X * X + Y * Y > R * R) continue; cx.drawImage(K.hex, X - cxh, Y - cyh); }
    cx.restore();
    const e = cx.createRadialGradient(w / 2, h / 2, u * .3, w / 2, h / 2, Math.hypot(w, h) / 2); e.addColorStop(0, "rgba(5,2,16,0)"); e.addColorStop(1, "rgba(5,2,16,.3)"); cx.fillStyle = e; cx.fillRect(0, 0, w, h);
  }

  // FRAME: a white border set inside a thin black edge, so phones that don't centre the picture never cut the white line.
  // In HD: 4 pixels of black, then the white line, THIN 4 pixels, THICK 7 (all doubled in 4K).
  // ROUND: the same with rounded corners like a phone screen, the picture's corners outside the curve in black
  function frame(cx, w, h, thick, round) {
    const k = Math.min(w, h) / 1080, m = Math.max(1, Math.round(4 * k)), p = Math.max(1, Math.round((thick ? 7 : 4) * k)), W = w - 2 * m, H = h - 2 * m;
    const r = round ? Math.round(Math.min(w, h) * .055) : 0;
    const box = (d, rr) => { const q = new Path2D(); if (rr > 0) q.roundRect(m + d, m + d, W - 2 * d, H - 2 * d, rr); else q.rect(m + d, m + d, W - 2 * d, H - 2 * d); return q; };
    cx.globalCompositeOperation = "source-over";
    const edge = new Path2D(); edge.rect(0, 0, w, h); edge.addPath(box(round ? p / 2 : 0, r)); cx.fillStyle = "#000"; cx.fill(edge, "evenodd");   // the black edge
    const line = box(0, r ? r + p / 2 : 0); line.addPath(box(p, r ? r - p / 2 : 0)); cx.fillStyle = "#fff"; cx.fill(line, "evenodd");             // the white line inside it
  }

  // NEON GRID, from the OVI STYLE kit (backgrounds/neon-grid.js), drawn into the picture so the video has it too:
  // an endless floor of icy tiles rolling toward you, mirrored as a ceiling, meeting at one clean, glowing horizon line.
  // Two ways, a tap apart: GRID, the kit's own look (the lanes crowding into a glowing haze at the horizon),
  // and HAZE: the lanes melt away into that same soft haze before they reach the horizon, nothing dark in between.
  function neonGrid(cx, w, h, t, hz, haze, st) {
    const s = Math.min(w, h) / 760, lw = Math.min(w, h) / 345;   // tile size from the kit; lines drawn as heavy as the kit's on a phone screen
    const g0 = cx.createLinearGradient(0, 0, 0, h); g0.addColorStop(0, "#000"); g0.addColorStop(.58, "#02040c"); g0.addColorStop(1, "#000");
    cx.globalCompositeOperation = "source-over"; cx.fillStyle = g0; cx.fillRect(0, 0, w, h);
    const ox = w / 2, deep = Math.max(h - hz, hz); if (deep < 8) return;
    const f = deep, sq = 91 * s / deep, ph = (t * 1000 / 2600) % 1;
    const F = deep * .42, cut = deep * .06, fz = dy => { if (!haze) return 1; const x = Math.max(0, Math.min(1, (Math.abs(dy) - cut) / (F - cut))); return x * x * (3 - 2 * x); };
    const col = a => `rgba(150,195,215,${Math.min(1, a * .62).toFixed(3)})`;   // the lines' colour and strength, matched to Ovi's reference picture
    // the lanes toward the vanishing point: in HAZE they fade out along their length as they near the horizon
    const lane = (a, dir) => { if (!haze) return col(a); const g = cx.createLinearGradient(0, hz, 0, hz + dir * F);
      for (let k = 0; k <= 6; k++) { const p = k / 6; g.addColorStop(p, col(a * fz(p * F))); } return g; };
    cx.lineWidth = lw;
    const dn = lane(.34 * 1.7, 1), up = lane(.34 * 1.7 * .6, -1);
    // enough lanes to reach right down to the horizon across the whole width, so the floor and sky meet everywhere,
    // with no empty wedges at the sides; drawn as one path per side, so it stays quick
    // the lanes never move, so they are drawn once and kept, and each frame only copies them (drawing thousands of lines
    // every frame froze the phone)
    const key = w + "x" + h + "@" + Math.round(hz / 6) + (haze ? "h" : "f");   // rebuilt only when the horizon moves a few pixels, so dragging stays smooth
    let LC = st.laneCache;
    if (!LC || LC.key !== key) {
      const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
      const lx = c.getContext("2d"); lx.lineWidth = lw;
      const ldn = haze ? (() => { const g = lx.createLinearGradient(0, hz, 0, hz + F); for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, col(.34 * 1.7 * fz(k / 6 * F))); return g; })() : dn;
      const lup = haze ? (() => { const g = lx.createLinearGradient(0, hz, 0, hz - F); for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, col(.34 * 1.7 * .6 * fz(k / 6 * F))); return g; })() : up;
      const K = Math.min(4000, Math.ceil(w / 2 / sq));
      const pd = new Path2D(), pu = new Path2D();
      for (let k = -K; k <= K; k++) { const X = k * sq, ex = ox + f * X / .5, ey = hz + f / .5;
        pd.moveTo(ox, hz); pd.lineTo(ex, ey); pu.moveTo(ox, hz); pu.lineTo(ex, 2 * hz - ey); }
      lx.strokeStyle = ldn; lx.stroke(pd); lx.strokeStyle = lup; lx.stroke(pu);
      LC = st.laneCache = { key, c };
    }
    cx.drawImage(LC.c, 0, 0);
    // the cross lines rolling toward you
    for (let n = 0; n < 400; n++) {
      const Z = 1 + (n - ph) * sq; if (Z <= .05) continue; const y = hz + f / Z; if (y > h + 2 && 2 * hz - y < -2) continue; if (y - hz < .7 * s) break;
      const q = Math.min(1, (y - hz) / (55 * s)), a = Math.min(.5, (y - hz) / deep * 1.2) * 1.7 * fz(y - hz) * q * q; if (a < .004) continue;   // the cross lines thin out into the haze, so no stripes stack up at the horizon
      cx.strokeStyle = col(a); cx.beginPath(); cx.moveTo(0, y); cx.lineTo(w, y); cx.stroke();
      cx.strokeStyle = col(a * .6); cx.beginPath(); cx.moveTo(0, 2 * hz - y); cx.lineTo(w, 2 * hz - y); cx.stroke();
    }
    // the horizon glows: pale light where floor and sky meet (wider and softer in HAZE), and the bright line itself
    const d = Math.min(deep, (haze ? 190 : 70) * s), gd = cx.createLinearGradient(0, hz, 0, hz + d), gu = cx.createLinearGradient(0, hz, 0, hz - d);
    const hk = haze ? 1.45 : 1;   // HAZE: a fuller glow fills the space the lanes leave
    [gd, gu].forEach(g => { g.addColorStop(0, `rgba(225,244,255,${.42 * hk})`); g.addColorStop(.22, `rgba(160,220,255,${.16 * hk})`); g.addColorStop(.6, `rgba(90,170,255,${.05 * hk})`); g.addColorStop(1, "rgba(0,0,0,0)"); });
    cx.fillStyle = gd; cx.fillRect(0, hz, w, d); cx.fillStyle = gu; cx.fillRect(0, hz - d, w, d);
    // where the two hazes meet: one soft, bright glow, so floor and sky melt together far away, with no line or dark band between
    const m = 70 * s, gm = cx.createLinearGradient(0, hz - m, 0, hz + m);
    for (let k = 0; k <= 20; k++) { const p = k / 20, z = (p - .5) * 6; gm.addColorStop(p, `rgba(165,222,250,${(.95 * Math.exp(-z * z / 2)).toFixed(3)})`); }   // a smooth bell, no flat edges
    cx.fillStyle = gm; cx.fillRect(0, hz - m, w, 2 * m);
  }

  // colour along red → yellow → blue, t in 0..1
  function tri(t) { const A = WAVES; t = Math.max(0, Math.min(1, t)) * 2; const i = Math.min(1, t | 0), f = t - i, a = A[i], b = A[i + 1]; return [a[0] + (b[0] - a[0]) * f | 0, a[1] + (b[1] - a[1]) * f | 0, a[2] + (b[2] - a[2]) * f | 0]; }

  // COMPLEX WAVES: six ribbons edge to edge through the middle, a full rainbow led by red · yellow · blue;
  // each ribbon's colour flows into its neighbour's along its length, and the flow drifts with time
  const RAINBOW = [[255, 45, 61], [255, 130, 30], [255, 210, 63], [60, 220, 120], [58, 123, 255], [170, 80, 255]];
  // RIPPLES: thin rings spreading from the dead centre, like a drop in still water. Each kick drops one;
  // in a quiet stretch a slow sonar ping keeps it breathing. White, with a faint red, yellow or blue echo ring behind.
  function ripples(cx, w, h, t, st, u) {
    const R = st.rips || (st.rips = []), DUR = 2.6, cxp = w / 2, cyp = h / 2, max = Math.hypot(w, h) * .55;
    const last = R.length ? R[R.length - 1].t0 : -9;
    if (t < last) R.length = 0;                                     // time jumped back (a new song): start clean
    if ((st.kick > .99 && t - last > .3) || t - last > 2.4) R.push({ t0: t, k: (st.rc = ((st.rc || 0) + 1) % 3), s: .6 + Math.min(1, st.level * 2) * .4 });
    while (R.length && t - R[0].t0 > DUR) R.shift();
    if (R.length > 12) R.splice(0, R.length - 12);
    const lw = Math.max(1.5, u / 600), op = cx.globalCompositeOperation;
    cx.globalCompositeOperation = "source-over";
    for (const p of R) {
      const a = (t - p.t0) / DUR, e = 1 - (1 - a) * (1 - a), fade = Math.pow(1 - a, 1.4) * p.s;   // fast out, slowing down, fading, like water
      const r = max * e, c = WAVES[p.k];
      const ring = (rr, col, al) => { cx.strokeStyle = `rgba(${col},${al * .25})`; cx.lineWidth = lw * 4; cx.beginPath(); cx.arc(cxp, cyp, rr, 0, TAU); cx.stroke();   // soft halo
        cx.strokeStyle = `rgba(${col},${al})`; cx.lineWidth = lw; cx.stroke(); };                                                                          // the thin line
      const c2 = WAVES[(p.k + 1) % 3];   // each ring in one of the three colours, its echo in the next
      if (r > u * .03) ring(r * .88, `${c2[0]},${c2[1]},${c2[2]}`, fade * .8);
      ring(r, `${Math.min(255, c[0] + 30)},${Math.min(255, c[1] + 30)},${Math.min(255, c[2] + 30)}`, Math.min(1, fade * 1.2));
      if (a < .12) { cx.fillStyle = `rgba(255,255,255,${(1 - a / .12) * .7 * p.s})`; cx.beginPath(); cx.arc(cxp, cyp, u * .006, 0, TAU); cx.fill(); }   // the drop itself
    }
    cx.globalCompositeOperation = op;
  }
  function rainbowWaves(cx, w, h, t, st, u, oy) {
    const ps = Math.min(oy, h - oy) / (h / 2), L = h * .42 * ps, soft = ps < 1 ? v => L * Math.tanh(v / L) : v => v;   // on a third: a soft limit keeps it on screen
    const W = st.wave, n = W.length, amp = h * (.24 + st.level * .5) * (.5 + .5 * ps), green = st.bg === "green";
    const set = green ? [0, 2, 4] : [0, 1, 2, 3, 4, 5];   // green screen: no green ribbon, or the key would cut it out
    const m = set.length, rib = [];
    for (let r = 0; r < m; r++) {
      const k = set[r], c = tint(RAINBOW[k], st.tintH, .35), c2 = tint(RAINBOW[(k + 1) % 6], st.tintH, .35);
      const ph = t * (1.2 + r * .35) + r * 1.4, sh = (r - (m - 1) / 2) * u * .014, path = new Path2D();
      for (let i = 0; i <= n; i++) {
        const x = i / n * w, j = Math.min(n - 1, i);
        const env = Math.pow(Math.sin(Math.PI * i / n), .6);        // full in the middle, every ribbon meeting at one point on each edge
        const y = oy + (sh + soft((at(W, j, r * 7) * (1.6 - r * .18) * amp + Math.sin(i * .09 + ph) * u * .02 * (1 + st.mid * 2)))) * env;
        i ? path.lineTo(x, y) : path.moveTo(x, y);
      }
      rib.push({ path, c, c2, r });
    }
    cx.lineJoin = "round"; cx.lineCap = "round";
    if (green) {   // green screen: solid colour only, no see-through glow, so the key stays clean
      for (const q of rib) { cx.strokeStyle = `rgb(${q.c[0]},${q.c[1]},${q.c[2]})`; cx.lineWidth = u * (.016 + st.bass * .01); cx.stroke(q.path); }
      return;
    }
    const g = (q, a, lift) => { const gr = cx.createLinearGradient(0, 0, w, 0), d = (t * .07 + q.r * .17) % 1, c = q.c, c2 = q.c2;
      for (let s = 0; s <= 4; s++) { const f = (s / 4 + d) % 1, b = f < .5 ? f * 2 : 2 - f * 2,
        col = [c[0] + (c2[0] - c[0]) * b, c[1] + (c2[1] - c[1]) * b, c[2] + (c2[2] - c[2]) * b].map(v => Math.min(255, v + lift) | 0);
        gr.addColorStop(s / 4, `rgba(${col[0]},${col[1]},${col[2]},${a})`); }
      return gr; };
    const mode = cx.globalCompositeOperation, edge = st.accent !== "none", white = st.accent === "white";
    // 0. CLASSIC: a soft dark shadow under every ribbon keeps it readable (EDGE: CLASSIC, WHITE or NONE, on any background)
    if (edge && !white) { cx.globalCompositeOperation = "source-over"; cx.strokeStyle = "rgba(10,0,20,.38)"; for (const q of rib) { cx.lineWidth = u * (.045 + st.bass * .03); cx.stroke(q.path); } }
    // 1. the wide soft glow of every ribbon (added light)
    cx.globalCompositeOperation = "lighter";
    for (const q of rib) { cx.strokeStyle = g(q, (.3 + st.level * .2) * (white ? .6 : 1), 0); cx.lineWidth = u * (.036 + st.bass * .03); cx.stroke(q.path); }
    // 2. WHITE ACCENT: a thin bright white edge; 3. the core, painted so its colour stays true
    cx.globalCompositeOperation = "source-over";
    for (const q of rib) {
      if (white) { cx.strokeStyle = "rgba(255,255,250,.8)"; cx.lineWidth = u * (.013 + st.bass * .005); cx.stroke(q.path); }
      cx.strokeStyle = g(q, 1, 12); cx.lineWidth = u * (.008 + st.bass * .004); cx.stroke(q.path);
    }
    cx.globalCompositeOperation = mode;
  }

  // each ribbon reads the sound's shape from its own offset, stretched to fit instead of wrapping round the end,
  // so no ribbon ever jumps or kinks (the old step near the right edge)
  function at(W, j, off) { const n = W.length, x = off + j * (n - 1 - off) / (n - 1), a = x | 0, f = x - a; return W[a] * (1 - f) + W[Math.min(n - 1, a + 1)] * f; }

  // SIMPLE WAVES (the first one): three ribbons edge to edge through the middle, red · yellow · blue
  function waves(cx, w, h, t, st, u, oy) {
    const ps = Math.min(oy, h - oy) / (h / 2);                     // 1 in the middle, 2/3 on a third: less room to the edge
    const W = st.wave, n = W.length, g = st.wg || 1, L = h * .4 * ps;   // L: the ribbons never pass 40% of the room to the edge
    const amp = h * (.2 + st.level * .06) * (1 + st.kick * .35 + st.bass * .2) * (.5 + .5 * ps);
    const soft = v => L * Math.tanh(v / L), rib = [], edge = st.accent !== "none", white = st.accent === "white";
    for (let k = 0; k < 3; k++) {
      const c = white || st.bg === "picture" || st.bg === "flowers" ? WAVES[k] : tint(WAVES[k], st.tintH, .22),   // clearly red, yellow and blue; the speaking host only leans them a little
         ph = t * (1.2 + k * .5) + k * 2.1, sh = (k - 1) * u * .018, path = new Path2D();
      for (let i = 0; i <= n; i++) {
        const x = i / n * w, j = Math.min(n - 1, i);
        const env = Math.pow(Math.sin(Math.PI * i / n), .6);        // full in the middle, the three ribbons meeting at one point on each edge
        const y = oy + (sh + soft(at(W, j, k * 9) * g * (1.6 - k * .35) * amp + Math.sin(i * .09 + ph) * u * .014 * (1 + st.mid * 2))) * env;
        i ? path.lineTo(x, y) : path.moveTo(x, y);
      }
      rib.push([path, c]);
    }
    cx.lineJoin = "round"; cx.lineCap = "round";
    if (st.bg === "green") {   // green screen: solid colour only, no see-through glow, so the key stays clean
      for (const [p, c] of rib) { cx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`; cx.lineWidth = u * (.009 + st.bass * .006); cx.stroke(p); }
      return;
    }
    // 0. CLASSIC: a soft dark shadow under each ribbon (EDGE: CLASSIC, WHITE or NONE, on any background)
    if (edge && !white) { cx.strokeStyle = "rgba(10,0,20,.38)"; cx.lineWidth = u * (.03 + st.bass * .02); for (const [p] of rib) cx.stroke(p); }
    // 1. the soft coloured glow of all three, added as light, so on a bright background (the grid's haze) it never greys it
    cx.globalCompositeOperation = "lighter";
    for (const [p, c] of rib) { cx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${.18 + st.level * .15})`; cx.lineWidth = u * (.022 + st.bass * .02); cx.stroke(p); }
    if (!white) {   // 2. the true red, yellow and blue painted on, on every background (added light would wash them out to white)
      const op = cx.globalCompositeOperation; cx.globalCompositeOperation = "source-over";
      for (const [p, c] of rib) { cx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`; cx.lineWidth = u * (.0065 + st.bass * .002); cx.stroke(p); }
      cx.globalCompositeOperation = op; return;
    }
    // 2. WHITE ACCENT: a bright white edge, then the true red, yellow and blue painted on it
    const op = cx.globalCompositeOperation; cx.globalCompositeOperation = "source-over";
    for (const [p, c] of rib) {
      cx.strokeStyle = "rgba(255,255,250,.85)"; cx.lineWidth = u * (.011 + st.bass * .004); cx.stroke(p);
      cx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`; cx.lineWidth = u * (.0055 + st.bass * .002); cx.stroke(p);
    }
    cx.globalCompositeOperation = op;
  }

  // BARS: a bouncing equalizer, mirrored up and down from the centre line, with falling peak caps
  function bars(cx, w, h, t, st, u, oy) {
    const B = st.bands, P = st.peaks, n = B.length * 2, gap = w / n, bw = gap * .62, x0 = 0, H = Math.min(h * .36, u * .42) * Math.min(oy, h - oy) / (h / 2);
    for (let i = 0; i < n; i++) {
      const k = i < n / 2 ? n / 2 - 1 - i : i - n / 2;          // bass in the middle, highs to the edges
      const v = B[k], c = tint(tri(i / (n - 1)), st.tintH, .5), x = x0 + i * gap + (gap - bw) / 2, bh = Math.max(u * .006, v * H);
      if (st.bg !== "green" && st.accent !== "none") { if (st.accent === "white") { cx.fillStyle = "rgba(255,255,250,.5)"; cx.fillRect(x - bw * .15, oy - bh - u * .005, bw * 1.3, bh * 2 + u * .01); }
        else { cx.fillStyle = "rgba(10,0,20,.4)"; cx.fillRect(x - bw * .3, oy - bh - u * .008, bw * 1.6, bh * 2 + u * .016); } }
      const gs = st.bg === "green";
      if (gs) { cx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; cx.fillRect(x, oy - bh, bw, bh * 2); const py = P[k] * H + u * .014;
        cx.fillStyle = "#fff"; cx.fillRect(x, oy - py - u * .006, bw, u * .006); cx.fillRect(x, oy + py, bw, u * .006); continue; }
      cx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},.22)`; cx.fillRect(x - bw * .35, oy - bh - u * .01, bw * 1.7, bh * 2 + u * .02);   // glow
      const g = cx.createLinearGradient(0, oy - bh, 0, oy + bh);
      g.addColorStop(0, `rgba(${Math.min(255, c[0] + 70)},${Math.min(255, c[1] + 70)},${Math.min(255, c[2] + 70)},.95)`); g.addColorStop(.5, `rgba(${c[0]},${c[1]},${c[2]},.9)`); g.addColorStop(1, `rgba(${Math.min(255, c[0] + 70)},${Math.min(255, c[1] + 70)},${Math.min(255, c[2] + 70)},.95)`);
      cx.fillStyle = g; cx.fillRect(x, oy - bh, bw, bh * 2);
      const py = P[k] * H + u * .014;                              // the bouncing caps
      cx.fillStyle = "rgba(255,255,245,.92)"; cx.fillRect(x, oy - py - u * .006, bw, u * .006); cx.fillRect(x, oy + py, bw, u * .006);
    }
  }

  // RING: a circle of bars that pulses with the bass and slowly turns
  function ring(cx, w, h, t, st, u, ox, oy) {
    const B = st.bands, P = st.peaks, NB = B.length, n = NB * 2, r0 = u * (.17 + st.bass * .05), L = u * .2, rot = t * .12;
    const gl = cx.createRadialGradient(ox, oy, 0, ox, oy, r0 * 1.25);
    gl.addColorStop(0, `rgba(255,220,150,${.18 + st.kick * .25})`); gl.addColorStop(1, "rgba(255,220,150,0)");
    if (st.bg !== "green") { cx.fillStyle = gl; cx.beginPath(); cx.arc(ox, oy, r0 * 1.25, 0, TAU); cx.fill(); }
    cx.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const k = i < NB ? i : n - 1 - i, a = rot + i / n * TAU - Math.PI / 2, v = B[k], c = tint(tri((Math.sin(a - rot + t * .3) + 1) / 2), st.tintH, .5);
      const ca = Math.cos(a), sa = Math.sin(a), r1 = r0 + u * .012, r2 = r1 + u * .01 + v * L;
      if (st.bg !== "green" && st.accent !== "none") { const wa = st.accent === "white"; cx.strokeStyle = wa ? "rgba(255,255,250,.5)" : "rgba(10,0,20,.4)"; cx.lineWidth = u * (wa ? .016 : .022); cx.beginPath(); cx.moveTo(ox + ca * r1, oy + sa * r1); cx.lineTo(ox + ca * r2, oy + sa * r2); cx.stroke(); }
      if (st.bg === "green") { cx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`; cx.lineWidth = u * .011; cx.beginPath(); cx.moveTo(ox + ca * r1, oy + sa * r1); cx.lineTo(ox + ca * r2, oy + sa * r2); cx.stroke(); }
      else {
      cx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},.28)`; cx.lineWidth = u * .02; cx.beginPath(); cx.moveTo(ox + ca * r1, oy + sa * r1); cx.lineTo(ox + ca * r2, oy + sa * r2); cx.stroke();
      cx.strokeStyle = `rgba(${Math.min(255, c[0] + 60)},${Math.min(255, c[1] + 60)},${Math.min(255, c[2] + 60)},.95)`; cx.lineWidth = u * .008; cx.stroke(); }
      const pr = r1 + u * .02 + P[k] * L;
      cx.fillStyle = "rgba(255,255,245,.9)"; cx.beginPath(); cx.arc(ox + ca * pr, oy + sa * pr, u * .004, 0, TAU); cx.fill();
    }
    cx.lineCap = "butt";
    cx.strokeStyle = st.bg === "green" ? "#fff" : `rgba(255,255,255,${.35 + st.level * .4})`; cx.lineWidth = u * .004; cx.beginPath(); cx.arc(ox, oy, r0, 0, TAU); cx.stroke();
  }

  // small radix-2 FFT → magnitude spectrum (used by the offline render; the live preview uses the browser's analyser)
  function spectrum(x, out) {
    const N = x.length, re = new Float32Array(N), im = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++) {
      re[j] = x[i] * (.5 - .5 * Math.cos(TAU * i / (N - 1)));
      let bit = N >> 1; while (j & bit) { j ^= bit; bit >>= 1; } j |= bit;
    }
    for (let len = 2; len <= N; len <<= 1) {
      const ang = -TAU / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < N; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i], im[i]) / (N / 4);
    return out;
  }

  root.Scene = { makeState, feed, draw, spectrum, mark, frame };
})(typeof self !== "undefined" ? self : window);
