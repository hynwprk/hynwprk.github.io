// Balanced 1D quadratic transport between equally weighted pixel samples.
// Sorted ranks minimize squared differences of the projected intensities
// for each pair of frames. Ties leave freedom to shorten the paths in XY.
function pixelPlan(from, to, size, motif, assign) {
  const count = size * size;
  const field = new Uint16Array(count);
  const phase = motif.phase;
  for (let i = 0; i < count; i++) {
    const x = (2 * ((i % size) + 0.5)) / size - 1;
    const y = (2 * (Math.floor(i / size) + 0.5)) / size - 1;
    const r = Math.hypot(x, y);
    const theta = Math.atan2(y, x) * motif.hand;
    let turn, heat;
    if (motif.kind === 0) {
      turn = 3 * theta - 26 * Math.log(1 + r) + 1.3 * Math.sin(2 * theta + 4 * r + phase);
      heat = 2 * theta + 5 * r;
    } else if (motif.kind === 1) {
      const v = y + 0.23 * Math.sin(3 * x + 2 * y + phase);
      const u = x + 0.31 * Math.cos(3 * v + phase);
      turn = 14 * v + 5 * Math.sin(4 * u - 1.8 * v + phase);
      heat = 5 * u - 3 * v;
    } else {
      const a = Math.hypot(x - 0.39, y - 0.23);
      const b = Math.hypot(x + 0.39, y + 0.23);
      turn = 17 * (a + b) + 2 * Math.sin(6 * (a - b) + phase) + 2 * theta;
      heat = 6 * (a - b) + 6 * r;
    }
    turn += phase;
    const ink = 0.62 * Math.cos(turn) + 0.21 * Math.sin(2 * turn + 0.6) + 0.12 * Math.cos(5 * turn + heat) + 0.05 * Math.sin(9 * turn + heat * 2);
    const warmth = Math.sin(heat + phase + turn + 1.1 * Math.cos(2 * turn));
    field[i] = (Math.round((ink + 1) * 31.5) << 8) | Math.round((warmth + 1) * 127.5);
  }
  function ranks(keys) {
    const offsets = new Uint32Array(65536);
    const indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) offsets[keys[i]]++;
    let start = 0;
    for (let i = 0; i < offsets.length; i++) {
      const n = offsets[i];
      offsets[i] = start;
      start += n;
    }
    for (let i = 0; i < count; i++) indices[offsets[keys[i]]++] = i;
    return indices;
  }
  const via = ranks(field);
  // Positions and colors indexed by intermediate pixel.
  const data = new Uint32Array(4 * count);
  function couple(image, offset) {
    // Project brightness and warm/cool contrast onto a 6-bit color axis.
    // The low byte is a tie-breaker, so similar pigments travel together.
    const bias = motif.kind === 1 ? -0.93 : 0.75;
    const minimum = 255 * Math.min(54 / 256 + bias, 19 / 256 - bias);
    const keys = new Uint16Array(count);
    const rgba = new Uint32Array(image.buffer);
    for (let i = 0; i < count; i++) {
      const p = 4 * i;
      const r = image[p],
        g = image[p + 1],
        b = image[p + 2];
      const luma = (54 * r + 183 * g + 19 * b) >>> 8;
      const band = Math.round((63 * (luma + (r - b) * bias - minimum)) / (255 - 2 * minimum));
      keys[i] = (band << 8) | luma;
    }
    const order = ranks(keys);
    // The same minimum-cost assignment algorithm as the sphere, confined
    // to small runs of equal projected color. Distance wraps at the edges.
    const block = 16;
    const rows = Array.from({ length: block }, () => new Float64Array(block));
    for (let i = 0; i < count; ) {
      let n = 1;
      while (n < block && i + n < count && keys[order[i]] >>> 8 === keys[order[i + n]] >>> 8) n++;
      for (let a = 0; a < n; a++) {
        const id = order[i + a];
        const x = id % size,
          y = Math.floor(id / size);
        for (let b = 0; b < n; b++) {
          const dst = via[i + b];
          let dx = Math.abs(x - (dst % size)),
            dy = Math.abs(y - Math.floor(dst / size));
          dx = Math.min(dx, size - dx);
          dy = Math.min(dy, size - dy);
          rows[a][b] = dx * dx + dy * dy;
        }
      }
      const perm = assign(n === block ? rows : rows.slice(0, n));
      for (let a = 0; a < n; a++) {
        const id = order[i + a],
          at = 4 * via[i + perm[a]] + offset;
        data[at] = id;
        data[at + 1] = rgba[id];
      }
      i += n;
    }
  }
  couple(from, 0);
  couple(to, 2);
  return data;
}

function squareSamples(atlas, packing, order, size) {
  const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(size, size) : document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const cell = (atlas.naturalWidth || atlas.width) / 12;
  ctx.imageSmoothingQuality = "medium";
  const round = (v) => Math.round((v * size) / packing.side);
  order.forEach((id, i) => {
    const slot = packing.slots[i];
    const x = round(slot.x),
      y = round(slot.y),
      w = round(slot.x + slot.size) - x,
      h = round(slot.y + slot.size) - y;
    if (w && h) ctx.drawImage(atlas, (id % 12) * cell, Math.floor(id / 12) * cell, cell, cell, x, y, w, h);
  });
  return ctx.getImageData(0, 0, size, size).data;
}

// Stagger the displacement interpolation across the board. The trails
// follow the shortest paths on a periodic square. The final display warp
// tapers to zero at the border, so none of the square spills into the page.
function pixelFrames(canvas, data, size, motif) {
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { alpha: false });
  const image = ctx.createImageData(size, size),
    frame = new Uint32Array(image.data.buffer);
  const count = size * size;
  const trails = new Uint32Array(count);
  const horizontal = new Int32Array(size),
    vertical = new Int32Array(size);
  const { hand, phase } = motif;
  const wave = new Float32Array(count);
  const falloff = new Float32Array(size);
  for (let i = 0; i < size; i++) falloff[i] = 1 - ((2 * i + 1) / size - 1) ** 2;
  for (let i = 0; i < count; i++) {
    const x = (i % size) / size,
      y = Math.floor(i / size) / size;
    wave[i] = 0.54 * x + 0.32 * y + 0.07 * (1 + Math.sin(6 * x + 6 * y + phase));
  }
  const smooth = (x) => x * x * (3 - 2 * x);
  const clamp = (x) => Math.min(1, Math.max(0, x));
  return function render(t) {
    const out = t > 0.5,
      progress = out ? 2 - 2 * t : 2 * t;
    const mix = Math.round(256 * smooth(clamp((t - 0.23) / 0.54)));
    const mask = 0xff00ff;
    const envelope = 16 * t * t * (1 - t) * (1 - t);
    const twist = envelope * hand;
    for (let i = 0; i < size; i++) {
      const theta = (i / size) * 2 * Math.PI;
      horizontal[i] = Math.round(size * twist * (0.092 * Math.sin(theta + phase + t * 5) + 0.031 * Math.cos(2 * theta - t * 5)));
      vertical[i] = Math.round(size * twist * 0.088 * Math.cos(theta - phase - t * 6));
    }
    for (let i = 0; i < count; i++) {
      const prev = trails[i];
      trails[i] = (((prev >>> 1) & 0x7f7f7f) + ((prev >>> 2) & 0x3f3f3f)) | 0xff000000;
    }
    for (let i = 0; i < count; i++) {
      const k = 4 * i,
        id = data[k + (out ? 2 : 0)];
      const dx = (id % size) - (i % size),
        dy = Math.floor(id / size) - Math.floor(i / size);
      const w = 0.55 * wave[i] + 0.45 * wave[id];
      const delay = out ? 1 - w : w;
      const f = 1 - smooth(clamp((progress - 0.76 * delay) / 0.17));
      const x = ((i % size) + Math.round((dx - size * Math.round(dx / size)) * f) + size) % size;
      const y = (Math.floor(i / size) + Math.round((dy - size * Math.round(dy / size)) * f) + size) % size;
      const a = data[k + 1],
        b = data[k + 3];
      const rb = (((a & mask) * (256 - mix) + (b & mask) * mix) >>> 8) & mask;
      const g = (((a & 0xff00) * (256 - mix) + (b & 0xff00) * mix) >>> 8) & 0xff00;
      const addr = y * size + x;
      let color = rb | g;
      if (f > 0 && f < 1) {
        const last = trails[addr];
        color = ((last >>> 1) & 0x7f7f7f) + ((color >>> 1) & 0x7f7f7f);
      }
      trails[addr] = 0xff000000 | color;
    }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = x + Math.round(falloff[x] * horizontal[y]);
        const v = y + Math.round(falloff[y] * vertical[u]);
        frame[y * size + x] = trails[v * size + u];
      }
    ctx.putImageData(image, 0, 0);
  };
}

// Keep the same code available to the hosted gallery and the standalone
// HTML file. The worker only sees the already public thumbnail atlas.
function planWorker(sample, solve, assign) {
  self.onmessage = ({ data: { atlas, packing, from, to, size, motif } }) => {
    const a = sample(atlas, packing, from, size);
    const b = sample(atlas, packing, to, size);
    atlas.close();
    const plan = solve(a, b, size, motif, assign);
    self.postMessage(plan, [plan.buffer]);
  };
}

async function planShuffle(atlas, packing, from, to, size, motif) {
  if (typeof Worker === "function" && typeof OffscreenCanvas === "function" && typeof createImageBitmap === "function") {
    let worker, url, bitmap;
    try {
      const script = "(" + planWorker + ")(" + squareSamples + "," + pixelPlan + "," + matchSites + ");";
      url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
      bitmap = await createImageBitmap(atlas);
      worker = new Worker(url);
      const result = await new Promise((resolve, reject) => {
        worker.onmessage = (e) => resolve(e.data);
        worker.onerror = worker.onmessageerror = reject;
        worker.postMessage({ atlas: bitmap, packing, from, to, size, motif }, [bitmap]);
      });
      return result;
    } catch (error) {
      console.warn("Using a smaller transport grid.", error);
    } finally {
      bitmap?.close();
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
    }
  }
  size = 144;
  return pixelPlan(squareSamples(atlas, packing, from, size), squareSamples(atlas, packing, to, size), size, motif, matchSites);
}

function makeTransport(stage, atlas, packing, place) {
  const hold = 4800,
    duration = 2200;
  const canvas = document.createElement("canvas");
  canvas.id = "transport";
  canvas.hidden = true;
  canvas.setAttribute("aria-hidden", "true");
  stage.append(canvas);

  let order, pending, warmup, timer, frame;
  let active = false,
    automatic = false,
    reduced = false,
    blocked = false;
  let generation = 0,
    kind = 0,
    running = false;
  function prepare() {
    if (pending) return pending;
    const next = order.slice();
    // A single random cycle moves every print, including the largest tiles.
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * i);
      [next[i], next[j]] = [next[j], next[i]];
    }
    const motif = { kind, phase: Math.random() * Math.PI * 2, hand: Math.random() < 0.5 ? 1 : -1 };
    const size = stage.clientWidth < 560 ? 208 : 320;
    const plan =
      reduced || !atlas.naturalWidth
        ? null
        : planShuffle(atlas, packing, order, next, size, motif).catch((error) => {
            console.warn("Pixel animation unavailable.", error);
            return null;
          });
    pending = { next, plan, motif };
    return pending;
  }
  function schedule() {
    clearTimeout(warmup);
    clearTimeout(timer);
    if (!active || !automatic || blocked || running || !order) return;
    warmup = setTimeout(prepare, 350);
    timer = setTimeout(shuffle, hold);
  }
  function stop() {
    generation++;
    running = false;
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    schedule();
  }
  function paint(ids) {
    pending = null;
    order = ids.slice();
    place(order);
    stop();
  }
  async function shuffle() {
    if (!active || running || !order) return;
    running = true;
    schedule();
    const token = ++generation;
    const { next, plan, motif } = prepare();
    const data = await plan;
    if (token !== generation) return;
    if (!data || reduced) {
      paint(next);
      return;
    }
    const draw = pixelFrames(canvas, data, Math.sqrt(data.length / 4), motif);
    const start = performance.now();
    function tick(now) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 0.5 && pending) {
        // Switch the real links behind the opaque frame. Interruptions
        // reveal the closer of the two boards with the correct tap targets.
        order = next;
        pending = null;
        kind = (kind + 1) % 3;
        place(order);
      }
      if (t >= 1) {
        stop();
        return;
      }
      draw(t);
      canvas.style.opacity = Math.min(1, t * 15, (1 - t) * 15);
      canvas.hidden = false;
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function playback(visible, enabled, reduce) {
    if (active === visible && automatic === enabled && reduced === reduce) return;
    if (reduced !== reduce) pending = null;
    active = visible;
    automatic = enabled;
    reduced = reduce;
    stop();
  }
  function block(value) {
    if (blocked === value) return;
    blocked = value;
    stop();
  }
  return { paint, playback, block, shuffle };
}
