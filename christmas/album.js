(() => {
  const $ = (id) => document.getElementById(id);
  const board = $("tiles"),
    stage = $("stage"),
    canvas = $("field"),
    atlas = $("atlas");
  const cards = Array.from(board.children),
    dialog = document.querySelector("dialog"),
    picture = $("picture");
  const nav = document.querySelector("nav"),
    footer = document.querySelector("footer");
  let disk,
    globe,
    surface,
    layout = "square",
    current = 0,
    order = [];
  const number = (n) => String(n).padStart(3, "0");
  const square = makeSquare(stage, board, cards, open, hint);
  // The order of the links and the full-screen viewer stays chronological.
  // Pick the central group on the disk and the largest panels in the square.
  function curate() {
    const leads = [
      "pacific-sunset",
      "east-river",
      "the-fan",
      "formation",
      "the-last-light",
      "canal-boat",
      "firelight",
      "the-sails",
      "after-dark",
      "palace",
      "cat",
      "claret",
      "times-square",
      "new-york",
      "the-nave",
      "redwoods",
      "mallorca-cathedral",
      "beach-quartet",
      "in-the-crowd",
      "the-charles",
      "six-at-the-table",
      "north-sea",
      "downstream",
      "totality",
      "rosso",
      "loop",
      "by-the-cathedral",
      "central-park",
    ];
    const front = leads.map((key) => cards.findIndex((card) => card.dataset.key === key)).filter((id) => id >= 0);
    // Relatively prime stride spreads the year's colours and cities through each octagon.
    const rest = cards.map((_, i) => (i * 47) % cards.length).filter((id) => !front.includes(id));
    order = front.concat(rest);
    paint();
    disk?.reset();
    globe?.reset();
    hint();
    square.reset();
  }
  function paint() {
    square.paint(order);
    disk?.paint(order);
    hint();
  }
  function hint(id) {
    const card = cards[id],
      isGlobe = layout === "globe";
    const focus = isGlobe && globe.place();
    const pins = isGlobe && globe.isMap();
    const location = card?.dataset.place || focus;
    const count = location && isGlobe ? globe.count(location) : cards.length;
    $("total").textContent = location || cards.length + " prints";
    $("hint").textContent =
      card && !pins
        ? card.dataset.month
        : location && isGlobe
          ? count + (count === 1 ? " print" : " prints")
          : pins
            ? "Select a pin"
            : isGlobe
              ? "Drag to spin"
              : layout === "disk"
                ? "Drag to explore"
                : matchMedia("(pointer: coarse)").matches
                  ? "Pinch to zoom"
                  : "Scroll to zoom";
  }
  function mode(next) {
    layout = next;
    canvas.hidden = next === "square";
    stage.hidden = next !== "square";
    $("magnification").hidden = stage.hidden;
    $("geo").hidden = next !== "globe";
    $("shuffle").hidden = next === "globe";
    for (const name of ["globe", "disk", "square"]) $(name).setAttribute("aria-pressed", String(name === next));
    surface?.display(next === "globe" ? globe : next === "disk" ? disk : null);
    hint();
  }
  function fallback() {
    disk = globe = null;
    nav.hidden = true;
    mode("square");
  }
  async function start() {
    try {
      // Local file images cannot be uploaded into a WebGL texture by all browsers.
      // Only the unpacked Finder version needs a data URL copy of the atlas.
      if (location.protocol === "file:" && !atlas.src.startsWith("data:")) {
        await new Promise((resolve, reject) => {
          const local = document.createElement("script");
          local.src = "preview.min.js";
          local.onload = resolve;
          local.onerror = reject;
          document.head.append(local);
        });
      }
      await atlas.decode();
      if (atlas.src.startsWith("data:")) {
        const css = document.createElement("style");
        css.textContent = ".tile{background-image:url(" + JSON.stringify(atlas.src) + ")}";
        document.head.append(css);
      }
      surface = makeSurface(canvas, atlas, open, hint, fallback);
      disk = makeDisk(surface);
      try {
        globe = makeGlobe(surface, cards, hint);
      } catch (error) {
        $("globe").hidden = true;
        console.warn("Globe unavailable.", error);
      }
    } catch (error) {
      console.warn("Using the square layout.", error);
      if (!atlas.naturalWidth)
        cards.forEach((card) => {
          card.style.backgroundImage = "url(" + JSON.stringify(card.href) + ")";
          card.style.backgroundSize = "cover";
        });
    }
    curate();
    nav.hidden = !disk;
    $("loading").hidden = true;
    footer.hidden = false;
    mode(globe ? "globe" : disk ? "disk" : "square");
  }
  $("globe").onclick = () => mode("globe");
  $("disk").onclick = () => mode("disk");
  $("square").onclick = () => mode("square");
  $("reset").onclick = curate;
  $("shuffle").onclick = () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    paint();
  };
  const hash = (id) => "#postcard-" + cards[id].dataset.key;
  function open(id) {
    if (!cards[id] || dialog.open) return;
    history.pushState({ gallery: true }, "", hash(id));
    show(id);
  }
  function activeGroup(id) {
    const focus = layout === "globe" && globe.place();
    if (focus && cards[id].dataset.place === focus) return cards.filter((card) => card.dataset.place === focus);
    return cards;
  }
  function show(id) {
    const card = cards[id],
      info = card.dataset;
    current = id;
    $("name").textContent = info.title;
    $("details").textContent = info.place + (info.estimated ? " (estimated)" : "") + " · " + info.month + " 2026";
    $("style").textContent = info.style;
    const group = activeGroup(id);
    $("count").textContent = number(group.indexOf(card) + 1) + " / " + group.length;
    $("prev").disabled = $("next").disabled = group.length < 2;
    picture.alt = card.getAttribute("aria-label");
    picture.src = card.href;
    if (!dialog.open) dialog.showModal();
  }
  function route() {
    const key = location.hash === "#postcard-palma" ? "#postcard-mallorca-cathedral" : location.hash;
    const id = cards.findIndex((_, i) => hash(i) === key);
    if (id >= 0) show(id);
    else if (dialog.open) dialog.close();
  }
  function close() {
    if (history.state?.gallery) history.back();
    else {
      history.replaceState(null, "", location.href.split("#")[0]);
      dialog.close();
    }
  }
  function step(direction) {
    const group = activeGroup(current);
    const index = (group.indexOf(cards[current]) + direction + group.length) % group.length;
    const id = cards.indexOf(group[index]);
    history.replaceState(history.state, "", hash(id));
    show(id);
  }
  $("prev").onclick = () => step(-1);
  $("next").onclick = () => step(1);
  $("close").onclick = close;
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  dialog.onclick = (e) => {
    if (e.target === dialog) close();
  };
  dialog.onkeydown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft") step(-1);
  };
  let touch;
  picture.onpointerdown = (e) => {
    touch = e.isPrimary && e.pointerType === "touch" ? [e.clientX, e.clientY] : null;
  };
  picture.onpointercancel = () => {
    touch = null;
  };
  picture.onpointerup = (e) => {
    if (!touch) return;
    const dx = e.clientX - touch[0],
      dy = e.clientY - touch[1];
    touch = null;
    if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.5)) step(dx < 0 ? 1 : -1);
  };
  window.addEventListener("hashchange", route);
  route();
  start();
})();
