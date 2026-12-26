(() => {
  const $ = (id) => document.getElementById(id);
  const board = $("tiles"),
    stage = $("stage"),
    play = $("play"),
    atlas = $("atlas");
  const cards = Array.from(board.children),
    dialog = document.querySelector("dialog"),
    picture = $("picture");
  const nav = document.querySelector("nav"),
    footer = document.querySelector("footer");
  let canvas = $("field"),
    disk,
    sphere,
    surface,
    layout = "square",
    current = 0,
    shuffled = false,
    order = [];
  const number = (n) => String(n).padStart(3, "0");
  const square = makeSquare(stage, board, cards, open, hint, atlas);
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
    shuffled = false;
    order = front.concat(rest);
    paint();
    disk?.reset();
    sphere?.reset();
    square.reset();
  }
  function paint() {
    square.paint(order);
    disk?.paint(order);
    sphere?.paint(shuffled ? order : null);
    hint();
  }
  function hint(id) {
    const card = cards[id];
    $("total").textContent = card?.dataset.place || cards.length + " prints";
    if (card) $("hint").textContent = card.dataset.month;
    else if (layout === "sphere") $("hint").textContent = "Drag to spin";
    else if (layout === "disk") $("hint").textContent = "Drag to explore";
    else $("hint").textContent = matchMedia("(pointer: coarse)").matches ? "Pinch to zoom" : "Scroll to zoom";
  }
  function mode(next) {
    layout = next;
    canvas.hidden = next === "square";
    stage.hidden = next !== "square";
    $("magnification").hidden = stage.hidden;
    play.hidden = next === "disk";
    for (const name of ["sphere", "disk", "square"]) $(name).setAttribute("aria-pressed", String(name === next));
    surface?.display(next === "sphere" ? sphere : next === "disk" ? disk : null);
    hint();
    updatePlayback();
  }

  // Stop drawing when the artwork is obscured or someone is aiming at a print.
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let spinning = !reducedMotion.matches,
    shuffling = !reducedMotion.matches,
    hover = false,
    timer;
  function updatePlayback() {
    clearInterval(timer);
    const playing = layout === "square" ? shuffling : spinning;
    const visible = !document.hidden && !dialog.open;
    play.classList.toggle("paused", !playing);
    play.title = (playing ? "Pause " : "Start ") + (layout === "square" ? "automatic shuffle" : "rotation");
    play.setAttribute("aria-label", play.title);
    square.playback(layout === "square" && visible, shuffling, reducedMotion.matches);
    if (!spinning || layout !== "sphere" || hover || !visible) return;
    let previous = performance.now();
    timer = setInterval(
      () => {
        const now = performance.now();
        sphere.spin(Math.min(80, now - previous) * 0.000062);
        previous = now;
      },
      1000 / (surface.gl ? 30 : 20)
    );
  }
  play.onclick = () => {
    if (layout === "square") shuffling = !shuffling;
    else spinning = !spinning;
    updatePlayback();
  };
  reducedMotion.addEventListener("change", () => {
    spinning = shuffling = !reducedMotion.matches;
    updatePlayback();
  });
  document.addEventListener("visibilitychange", updatePlayback);
  dialog.addEventListener("close", updatePlayback);
  function bindMotion() {
    hover = false;
    canvas.onpointerenter = (event) => {
      if (event.pointerType === "mouse") {
        hover = true;
        updatePlayback();
      }
    };
    canvas.addEventListener("pointerleave", () => {
      hover = false;
      updatePlayback();
    });
    const pause = () => {
      if (layout === "sphere" && spinning) {
        spinning = false;
        updatePlayback();
      }
    };
    canvas.addEventListener("pointerdown", pause);
    canvas.addEventListener("keydown", pause);
  }

  function softwareSphere() {
    // A canvas that has acquired WebGL cannot switch to a 2D context in place.
    surface?.dispose();
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    surface = makeSurface(canvas, atlas, open, hint);
    sphere = makeSphere(surface, cards);
    disk = null;
    $("disk").hidden = true;
    bindMotion();
  }
  function onContextLost() {
    softwareSphere();
    if (shuffled) sphere.paint(order);
    mode(layout === "square" ? "square" : "sphere");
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
      try {
        surface = makeSurface(canvas, atlas, open, hint, onContextLost);
        sphere = makeSphere(surface, cards);
        bindMotion();
      } catch (error) {
        console.warn("Using the 2D canvas for the sphere.", error);
        softwareSphere();
      }
      if (surface.gl) {
        try {
          disk = makeDisk(surface);
        } catch (error) {
          $("disk").hidden = true;
          console.warn("Disk unavailable.", error);
        }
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
    nav.hidden = !sphere;
    $("loading").hidden = true;
    footer.hidden = false;
    const startInSquare = new URLSearchParams(location.search).get("view") === "square";
    mode(sphere && !startInSquare ? "sphere" : "square");
  }
  $("sphere").onclick = () => mode("sphere");
  $("disk").onclick = () => mode("disk");
  $("square").onclick = () => mode("square");
  $("reset").onclick = curate;
  $("shuffle").onclick = () => {
    if (layout === "square") return square.shuffle();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    shuffled = true;
    paint();
  };
  const hash = (id) => "#postcard-" + cards[id].dataset.key;
  function open(id) {
    if (!cards[id] || dialog.open) return;
    history.pushState({ gallery: true }, "", hash(id));
    show(id);
  }
  function show(id) {
    const card = cards[id],
      info = card.dataset;
    current = id;
    $("name").textContent = info.title;
    $("details").textContent = info.place + " · " + info.month + " 2026";
    $("style").textContent = info.style;
    $("count").textContent = number(id + 1) + " / " + cards.length;
    picture.alt = card.getAttribute("aria-label");
    picture.src = card.href;
    if (!dialog.open) {
      dialog.showModal();
      updatePlayback();
    }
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
    const id = (current + direction + cards.length) % cards.length;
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
