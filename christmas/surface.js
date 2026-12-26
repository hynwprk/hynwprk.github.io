// The sphere and the hyperbolic disk share a context and a single print texture.
// Draw only on input, camera motion or resize.
function makeSurface(canvas, atlas, select, hint, unavailable) {
  // Omit the loss handler for a software-only surface.
  const gl = unavailable && canvas.getContext("webgl2", { alpha: true, depth: true, antialias: false, powerPreference: "low-power" });
  if (unavailable && !gl) throw Error("WebGL 2 unavailable");
  if (gl) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() !== gl.NO_ERROR) throw Error("Texture unavailable");
  }
  function program(vertex, fragment) {
    const p = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  let view,
    pending = false,
    grab;
  function draw() {
    if (pending || canvas.hidden || !view) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!canvas.hidden && view) view.render(2 / canvas.width);
    });
  }
  function resize() {
    if (canvas.hidden) return;
    const d = Math.min(2100, Math.round(canvas.clientWidth * Math.min(2.5, devicePixelRatio || 1)));
    if (d !== canvas.width || d !== canvas.height) {
      canvas.width = canvas.height = d;
      gl?.viewport(0, 0, d, d);
    }
    draw();
  }
  function display(next) {
    grab = null;
    view = next;
    if (!view) return;
    canvas.setAttribute("aria-label", view.label);
    resize();
  }
  function point(e, clamp = false) {
    const r = canvas.getBoundingClientRect();
    const p = [((e.clientX - r.left) * 2) / r.width - 1, ((e.clientY - r.top) * 2) / r.height - 1];
    const dist = Math.hypot(...p);
    return clamp && dist > 0.94 ? p.map((x) => (0.94 * x) / dist) : p;
  }
  const tap = (p) => {
    const id = view.pick(p);
    if (id !== undefined) select(id);
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const p = point(e);
    if (Math.hypot(...p) > 1) return;
    canvas.setPointerCapture(e.pointerId);
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, p: point(e, true), moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!grab) {
      if (e.pointerType === "mouse") hint(view.pick(point(e)));
      return;
    }
    if (e.pointerId !== grab.id) return;
    if (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 4) return;
    grab.moved = true;
    const p = point(e, true);
    view.move(grab.p, p);
    grab.p = p;
    hint();
  };
  canvas.onpointerup = (e) => {
    if (grab?.id !== e.pointerId) return;
    const click = !grab.moved;
    grab = null;
    if (click) tap(point(e));
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (grab?.id === e.pointerId) grab = null;
  };
  canvas.onpointerleave = () => hint();
  canvas.onkeydown = (e) => {
    const shift = { ArrowRight: [0.28, 0], ArrowLeft: [-0.28, 0], ArrowUp: [0, -0.28], ArrowDown: [0, 0.28] }[e.key];
    if (shift) view.move(shift, [0, 0]);
    else if (e.key === "Home") view.reset();
    else if (e.key === "Enter" || e.key === " ") tap([0, 0]);
    else return;
    e.preventDefault();
    hint(view.pick([0, 0]));
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  function dispose() {
    observer.disconnect();
    display(null);
    if (gl) canvas.removeEventListener("webglcontextlost", unavailable);
  }
  if (gl) canvas.addEventListener("webglcontextlost", unavailable);
  return { gl, canvas, atlas, program, display, draw, dispose };
}
