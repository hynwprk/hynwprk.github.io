(() => {
  const find = (selector) => document.querySelector(selector);
  const album = find("#tiles"),
    canvas = find("#ball"),
    square = find("#square"),
    sphere = find("#sphere"),
    play = find("#play");
  const dialog = find("dialog"),
    picture = find("#picture");
  const ordered = Array.from(album.children);
  const slots = ordered.map((card) => card.style.cssText);
  const twoDigits = (n) => String(n).padStart(2, "0");
  let globe, current;
  const images = ordered.map((card) => card.querySelector("img"));
  // The texture must be readable by WebGL. When opened from Finder, load
  // the local previews from the companion bundle instead of reading file URLs.
  if (location.protocol === "file:" && !images[0].src.startsWith("data:")) {
    const local = document.createElement("script");
    local.src = "preview.min.js";
    local.onload = init;
    local.onerror = fallback;
    document.head.append(local);
  } else {
    init();
  }
  function init() {
    Promise.all(images.map((image) => image.decode()))
      .then(() => {
        globe = makeSphere(canvas, ordered, { hint, open: openCard, play, blocked: () => dialog.open, fallback });
        find("nav").hidden = false;
        view(true);
      })
      .catch(fallback);
  }
  function hint(card) {
    const text = find("#hint");
    text.classList.toggle("active", !!card);
    text.textContent = card ? card.dataset.place + "  /  " + card.dataset.month : canvas.hidden ? "Select an image" : "Drag to rotate";
  }
  function openCard(card) {
    if (!card || dialog.open) return;
    history.pushState({ fromAlbum: true }, "", "#postcard-" + card.dataset.key);
    show(card);
  }
  function view(ball) {
    album.hidden = ball;
    canvas.hidden = !ball;
    sphere.setAttribute("aria-pressed", String(ball));
    square.setAttribute("aria-pressed", String(!ball));
    play.hidden = !ball;
    if (ball) {
      globe.resize();
      globe.wake();
    }
    find("footer").hidden = false;
    hint();
  }
  function fallback() {
    globe = null;
    view(false);
    find("nav").hidden = true;
  }
  square.onclick = () => view(false);
  sphere.onclick = () => view(true);
  find("#shuffle").onclick = () => {
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
    ordered.forEach((card, i) => (card.style.cssText = slots[i]));
    album.replaceChildren(...ordered);
    globe?.paint();
    hint();
  };
  for (const card of ordered) {
    card.onpointerenter = (e) => {
      if (e.pointerType === "mouse") hint(card);
    };
    card.onpointerleave = () => hint();
    card.onfocus = () => hint(card);
    card.onblur = () => hint();
  }
  if (!dialog.showModal) return;
  function show(card) {
    current = card;
    const thumbnail = card.querySelector("img");
    const position = Array.prototype.indexOf.call(album.children, card);
    picture.alt = thumbnail.alt;
    picture.src = card.href;
    find("#details").textContent = card.dataset.place + " · " + card.dataset.month + " 2026";
    find("#name").textContent = card.dataset.title;
    find("#style").textContent = card.dataset.style;
    find("#count").textContent = twoDigits(position + 1) + " / " + album.children.length;
    if (!dialog.open) dialog.showModal();
  }

  // One history entry per visit to the viewer, even after paging through the entire album.
  function readLink() {
    const card = ordered.find((item) => "#postcard-" + item.dataset.key === location.hash);
    if (card) show(card);
    else if (dialog.open) dialog.close();
  }
  function close() {
    if (history.state?.fromAlbum) history.back();
    else {
      history.replaceState(null, "", location.href.split("#")[0]);
      dialog.close();
    }
  }
  function step(direction) {
    const card = direction > 0 ? current.nextElementSibling || album.firstElementChild : current.previousElementSibling || album.lastElementChild;
    history.replaceState(history.state, "", "#postcard-" + card.dataset.key);
    show(card);
  }
  album.addEventListener("click", (event) => {
    const card = event.target.closest(".tile");
    if (!card || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    openCard(card);
  });
  window.addEventListener("hashchange", readLink);
  find("#prev").onclick = () => step(-1);
  find("#next").onclick = () => step(1);
  find("#close").onclick = close;
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight") step(1);
    if (event.key === "ArrowLeft") step(-1);
  });
  let start;
  picture.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || !event.isPrimary) {
      start = null;
      return;
    }
    start = [event.clientX, event.clientY];
  });
  picture.addEventListener("pointercancel", () => {
    start = null;
  });
  picture.addEventListener("pointerup", (event) => {
    if (!start) return;
    const dx = event.clientX - start[0],
      dy = event.clientY - start[1];
    start = null;
    if (Math.abs(dx) > Math.max(42, 1.5 * Math.abs(dy))) step(dx < 0 ? 1 : -1);
  });
  dialog.addEventListener("close", () => globe?.wake());
  readLink();
})();
