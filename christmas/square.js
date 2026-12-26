// Bouwkamp codes for the size-192 and size-154 squares from
// https://djm.cc/22-simple-sqsq.bouwkamp.txt and Duijvestijn's size-112 square.
// Replacing six of the 22 squares gives 22 - 6 + 22 + 4*21 + 22 = 144.
// Work with integer coordinates until the last conversion to CSS percentages.
function dissection() {
  const outer = [86, 49, 57, 41, 8, 28, 37, 19, 9, 47, 35, 4, 31, 14, 10, 36, 17, 26, 12, 71, 62, 59];
  const corner = [61, 52, 41, 11, 30, 9, 35, 19, 46, 24, 16, 33, 22, 2, 36, 17, 50, 47, 21, 5, 31, 26];
  const inner = [50, 35, 27, 8, 19, 15, 17, 11, 6, 24, 29, 25, 9, 2, 7, 18, 16, 42, 4, 37, 33];
  const replacements = new Map([
    [86, corner],
    [71, inner],
    [62, inner],
    [59, inner],
    [57, inner],
    [49, outer],
  ]);
  const scale = 14784; // common multiple of 192, 154 and 112
  const slots = [];
  function pack(code, x, y, width, replace) {
    const side = Math.sqrt(code.reduce((sum, n) => sum + n * n, 0));
    const heights = new Array(side).fill(0);
    const unit = width / side;
    for (const s of code) {
      const top = Math.min(...heights);
      const left = heights.indexOf(top);
      heights.fill(top + s, left, left + s);
      const u = x + left * unit,
        v = y + top * unit,
        w = s * unit;
      if (replace && replacements.has(s)) pack(replacements.get(s), u, v, w, false);
      else slots.push({ x: u, y: v, size: w });
    }
  }
  pack(outer, 0, 0, 192 * scale, true);
  return { side: 192 * scale, slots: slots.sort((a, b) => b.size - a.size) };
}

function makeSquare(stage, board, cards, select, hint, atlas) {
  const packing = dissection();
  const { side, slots } = packing;
  const transport = makeTransport(stage, atlas, packing, place);
  const points = new Map();
  const minus = document.getElementById("minus"),
    plus = document.getElementById("plus");
  const percent = (n) => (100 * n) / side + "%";
  let zoom = 1,
    dx = 0,
    dy = 0,
    drag = false,
    first;
  cards.forEach((card, id) => {
    card.style.backgroundPosition = ((id % 12) * 100) / 11 + "% " + (Math.floor(id / 12) * 100) / 11 + "%";
    card.onpointerenter = (e) => {
      if (e.pointerType === "mouse" && !points.size) hint(id);
    };
    card.onpointerleave = () => hint();
    card.onfocus = () => {
      if (!card.matches(":focus-visible")) return;
      hint(id);
      const s = card.getBoundingClientRect(),
        r = stage.getBoundingClientRect();
      if (s.left < r.left - 1 || s.top < r.top - 1 || s.right > r.right + 1 || s.bottom > r.bottom + 1 || s.width < 22) {
        const cell = s.width / (zoom * r.width);
        zoom = Math.min(32, Math.max(1, 70 / (cell * r.width)));
        dx = (0.5 - parseFloat(card.style.left) / 100 - cell / 2) * zoom * r.width;
        dy = (0.5 - parseFloat(card.style.top) / 100 - cell / 2) * zoom * r.height;
        update();
      }
    };
    card.onblur = () => hint();
  });
  function place(order) {
    order.forEach((id, i) => {
      const slot = slots[i];
      const s = cards[id].style;
      s.left = percent(slot.x);
      s.top = percent(slot.y);
      s.width = s.height = percent(slot.size);
    });
    hint();
  }
  function syncPlayback() {
    transport.block(zoom > 1 || points.size > 0 || !!board.querySelector(".tile:focus-visible"));
  }
  function update() {
    const limit = ((zoom - 1) * stage.clientWidth) / 2;
    dx = Math.max(-limit, Math.min(limit, dx));
    dy = Math.max(-limit, Math.min(limit, dy));
    board.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + zoom + ")";
    board.style.setProperty("--zoom", zoom);
    stage.classList.toggle("zoomed", zoom > 1);
    minus.disabled = zoom <= 1;
    plus.disabled = zoom >= 32;
    syncPlayback();
  }
  function scale(factor, at = [0, 0], move = [0, 0]) {
    const target = Math.min(32, Math.max(1, zoom * factor));
    dx = at[0] + ((dx - at[0]) * target) / zoom + move[0];
    dy = at[1] + ((dy - at[1]) * target) / zoom + move[1];
    zoom = target;
    update();
  }
  const locationInStage = (e) => {
    const box = stage.getBoundingClientRect();
    return [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2];
  };
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      scale(Math.exp(-Math.sign(e.deltaY) * Math.min(0.35, Math.abs(e.deltaY) * 0.009)), locationInStage(e));
    },
    { passive: false }
  );
  stage.onpointerdown = (e) => {
    if (e.button !== 0 || points.size >= 2) return;
    if (!points.size) {
      drag = false;
      first = locationInStage(e);
    } else drag = true;
    points.set(e.pointerId, locationInStage(e));
    syncPlayback();
    e.target.setPointerCapture(e.pointerId);
  };
  stage.onpointermove = (e) => {
    const last = points.get(e.pointerId);
    if (!last) return;
    const p = locationInStage(e);
    if (!drag && Math.hypot(p[0] - first[0], p[1] - first[1]) < 5) return;
    drag = true;
    const vec = [p[0] - last[0], p[1] - last[1]];
    if (points.size === 2) {
      const other = Array.from(points.values()).find((x) => x !== last);
      const dist = (v) => Math.max(1, Math.hypot(v[0] - other[0], v[1] - other[1]));
      const midpoint = [(last[0] + other[0]) / 2, (last[1] + other[1]) / 2];
      scale(dist(p) / dist(last), midpoint, [vec[0] / 2, vec[1] / 2]);
    } else if (zoom > 1) scale(1, [0, 0], vec);
    points.set(e.pointerId, p);
  };
  stage.onlostpointercapture =
    stage.onpointercancel =
    stage.onpointerup =
      (e) => {
        points.delete(e.pointerId);
        syncPlayback();
      };
  board.addEventListener("focusin", syncPlayback);
  board.addEventListener("focusout", () => queueMicrotask(syncPlayback));
  board.onclick = (e) => {
    const card = e.target.closest(".tile");
    if (!card || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (e.detail === 0 || !drag) select(cards.indexOf(card));
  };
  function reset() {
    zoom = 1;
    dx = dy = 0;
    update();
  }
  minus.onclick = () => scale(0.5);
  plus.onclick = () => scale(2);
  window.addEventListener("resize", reset);
  update();
  function shuffle() {
    if (zoom > 1) reset();
    transport.shuffle();
  }
  return { paint: transport.paint, playback: transport.playback, shuffle, reset };
}
