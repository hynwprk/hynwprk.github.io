// Invert the projection for each visible point on the globe. The same mapping
// is used below for hit-testing, so a tap always finds the painted square.
function makeSphere(canvas, tiles, controls) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) throw Error("WebGL unavailable");
  const vertex = `
 attribute vec2 point;
 varying vec2 coord;
 void main() {
   coord=vec2(point.x,-point.y);
   gl_Position=vec4(point,0.,1.);
 }`;
  const fragment = `
 precision highp float;
 varying vec2 coord;
 uniform sampler2D art;
 uniform vec4 rotation;
 uniform vec2 tilt;
 uniform float pixel;
 // Invert the elliptical square-to-disc map. Swapping x and y
 // gives the second component, with no division at a corner.
 vec2 unsquare(vec2 d) {
   vec2 a=2.+d*d-d.yx*d.yx;
   vec2 b=2.82842712*d;
   return .5*(sqrt(max(a+b,0.))-sqrt(max(a-b,0.)));
 }
 void main(){
   float r2=dot(coord,coord);
   if (r2>=1.) discard;
   vec3 n=vec3(coord,sqrt(1.-r2));
   float x=dot(n.xy,tilt);
   float y=dot(n.xy,vec2(-tilt.y,tilt.x));
   float z=n.z*rotation.y-y*rotation.z;
   float v=n.z*rotation.z+y*rotation.y;
   float across=x*rotation.x+z*rotation.w;
   float depth=z*rotation.x-x*rotation.w;
   vec2 disk=vec2(depth<0.?-across:across,v)/(1.+0.70710678*abs(depth));
   vec2 uv=.5+.5*unsquare(disk);
   vec3 color=texture2D(art,uv).rgb;
   // Soft overhead illumination and a fine reflected edge.
   float key=max(dot(n,normalize(vec3(-.32,-.55,1.))),0.);
   float rim=pow(1.-n.z,3.);
   color*=.48+.43*key+.16*n.z;
   color+=vec3(.12,.145,.17)*rim+.025*pow(key,18.);
   float alpha=smoothstep(0.,pixel*2.,1.-r2);
   gl_FragColor=vec4(color*alpha,alpha);
 }`;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const sh = gl.createShader(kind);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program, sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const rotation = uniform("rotation");
  const position = gl.getAttribLocation(program, "point");
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const atlas = document.createElement("canvas");
  const side = (atlas.width = atlas.height = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)));
  const ink = atlas.getContext("2d", { alpha: false });
  const pi = Math.PI;
  const roll = -0.11;
  const c = Math.cos(roll),
    s = Math.sin(roll);
  gl.uniform2f(uniform("tilt"), c, s);

  let yaw = -0.22,
    pitch = -0.055;
  let dx = 0,
    dy = 0,
    drag = null,
    hover = false;
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0,
    last = 0,
    regions = [];
  function draw() {
    gl.uniform4f(rotation, Math.cos(yaw), Math.cos(pitch), Math.sin(pitch), Math.sin(yaw));
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function resize() {
    if (canvas.hidden) return;
    const res = Math.min(2048, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
    if (res < 1) return;
    if (canvas.width !== res || canvas.height !== res) {
      canvas.width = canvas.height = res;
      gl.viewport(0, 0, res, res);
      gl.uniform1f(uniform("pixel"), 2 / res);
    }
    draw();
  }
  function paint() {
    ink.fillStyle = "#0d0d0d";
    ink.fillRect(0, 0, side, side);
    const unit = side / 120;
    ink.imageSmoothingQuality = "high";
    regions = tiles.map((link) => {
      const [x, y, w] = ["--x", "--y", "--size"].map((key) => Number(link.style.getPropertyValue(key)));
      const x0 = Math.round(x * unit),
        x1 = Math.round((x + w) * unit);
      const y0 = Math.round(y * unit),
        y1 = Math.round((y + w) * unit);
      const pad = 1;
      ink.drawImage(link.querySelector("img"), x0 + pad, y0 + pad, x1 - x0 - 2 * pad, y1 - y0 - 2 * pad);
      return { x, y, w, link };
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (!canvas.hidden) draw();
  }
  function pick(event) {
    const b = canvas.getBoundingClientRect();
    const px = event ? (2 * (event.clientX - b.left)) / b.width - 1 : 0;
    const py = event ? (2 * (event.clientY - b.top)) / b.height - 1 : 0;
    const r2 = px * px + py * py;
    if (r2 >= 1) return;
    const x = px * c + py * s,
      y = -px * s + py * c,
      z = Math.sqrt(1 - r2);
    const f = z * Math.cos(pitch) - y * Math.sin(pitch);
    const v = z * Math.sin(pitch) + y * Math.cos(pitch);
    const across = x * Math.cos(yaw) + f * Math.sin(yaw);
    const depth = f * Math.cos(yaw) - x * Math.sin(yaw);
    const scale = 1 / (1 + Math.SQRT1_2 * Math.abs(depth));
    const u = (depth < 0 ? -across : across) * scale,
      w = v * scale;
    function unpack(t, o) {
      const a = 2 + t * t - o * o,
        b = 2 * Math.SQRT2 * t;
      return (1 + 0.5 * (Math.sqrt(Math.max(0, a + b)) - Math.sqrt(Math.max(0, a - b)))) * 60;
    }
    const a = unpack(u, w),
      b2 = unpack(w, u);
    return regions.find((r) => a >= r.x && a < r.x + r.w && b2 >= r.y && b2 < r.y + r.w)?.link;
  }
  function turn(x, y) {
    yaw = (yaw + x) % (2 * pi);
    pitch = Math.min(1.45, Math.max(-1.45, pitch + y));
  }
  function tick(time) {
    frame = 0;
    if (canvas.hidden || document.hidden || controls.blocked() || drag) return;
    const elapsed = Math.min(40, time - (last || time));
    last = time;
    const spin = playing && !hover;
    if (!spin && Math.abs(dx) + Math.abs(dy) < 0.001) {
      dx = dy = 0;
      last = 0;
      return;
    }
    if (elapsed >= 1000 / 32 || !elapsed || Math.abs(dx) + Math.abs(dy) > 0.01) {
      turn(((dx + (spin ? 0.062 : 0)) * elapsed) / 1000, (dy * elapsed) / 1000);
      dx *= Math.exp(-elapsed / 295);
      dy *= Math.exp(-elapsed / 295);
      draw();
    } else {
      last = time - elapsed;
    }
    wake();
  }
  function wake() {
    if (!frame && !canvas.hidden && !document.hidden && !controls.blocked()) frame = requestAnimationFrame(tick);
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, prev: e.timeStamp, moved: false };
    dx = dy = 0;
    controls.hint();
  };
  canvas.onpointermove = (e) => {
    if (!drag) {
      if (e.pointerType === "mouse") {
        hover = true;
        dx = dy = 0;
        controls.hint(pick(e));
      }
      return;
    }
    if (drag.id !== e.pointerId) return;
    const u = e.clientX - drag.x,
      v = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(u, v) < 5) return;
    drag.moved = true;
    const scale = -2.65 / canvas.clientWidth;
    const dt = Math.max(12, e.timeStamp - drag.prev);
    turn(u * scale, v * scale);
    dx = Math.min(3, Math.max(-3, (u * scale * 1000) / dt));
    dy = Math.min(2, Math.max(-2, (v * scale * 1000) / dt));
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.prev = e.timeStamp;
    draw();
  };
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved) {
      const link = pick(e);
      if (link) controls.open(link);
    }
    if (e.timeStamp - drag.prev > 75 || !playing) dx = dy = 0;
    drag = null;
    wake();
  };
  canvas.onpointercancel = () => {
    drag = null;
    dx = dy = 0;
    wake();
  };
  canvas.onpointerleave = () => {
    hover = false;
    controls.hint();
    wake();
  };
  canvas.onkeydown = (e) => {
    const delta = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, -0.16], ArrowDown: [0, 0.16] }[e.key];
    if (delta) {
      e.preventDefault();
      turn(...delta);
      draw();
      controls.hint(pick());
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      controls.open(pick());
    }
  };
  function play(on) {
    playing = on;
    if (!playing) dx = dy = 0;
    controls.play.classList.toggle("still", !playing);
    controls.play.setAttribute("aria-label", playing ? "Pause rotation" : "Start rotation");
    wake();
  }
  controls.play.onclick = () => play(!playing);
  canvas.addEventListener("webglcontextlost", controls.fallback);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", wake);
  paint();
  play(playing);
  return { paint, wake, resize };
}
