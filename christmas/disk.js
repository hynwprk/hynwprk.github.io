// Regular {8,8} tiling in the Poincare disk. Each side pairs to the opposite one
// by a hyperbolic translation. The quotient of one octagon is a genus-two surface.
// Cyclic offsets on each side-pair select a 16-sheet cover, 9 scenes per sheet.
// See A. Felikson, Geometry, "Hyperbolic surfaces" (Durham University).
function makeDisk(canvas, atlas, select, hint, unavailable) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: false });
  if (!gl) throw Error("WebGL 2 unavailable");
  const side = Math.PI / 4,
    t = Math.sqrt(1 - Math.tan(side / 2) ** 2);
  const inner = 0.248,
    curve = 0.35,
    shifts = [1, 3, 5, 7, -1, -3, -5, -7];
  const sector = ([x, y]) => (Math.floor(Math.atan2(y, x) / side + 0.5) + 8) % 8;
  const unit = (angle) => [Math.cos(angle), Math.sin(angle)];
  const normals = shifts.map((_, k) => unit(k * side));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const mul = ([x, y], [u, v]) => [x * u - y * v, x * v + y * u];
  const neg = (p) => [-p[0], -p[1]];
  let origin = [0, 0],
    turn = 0,
    sheet = 0,
    map = [];
  // T_a(z) = (z + a)/(1 + conjugate(a) z). Keep its derivative's
  // argument as well, so a grabbed point stays under the pointer.
  function translate(a, z) {
    const x = 1 + dot(a, z),
      y = a[0] * z[1] - a[1] * z[0];
    const d = x * x + y * y;
    const point = mul([z[0] + a[0], z[1] + a[1]], [x / d, -y / d]);
    return { point, angle: -2 * Math.atan2(y, x) };
  }
  function fold(p, index, angle) {
    for (let i = 0; i < 18; i++) {
      const k = sector(p),
        n = normals[k];
      if (dot(p, n) <= 0.5 * t * (1 + dot(p, p))) break;
      const step = translate([-t * n[0], -t * n[1]], p);
      p = step.point;
      angle += step.angle;
      index = (index + shifts[k] + 16) % 16;
    }
    return { p, index, angle };
  }
  function move(start, end) {
    const delta = translate(start, neg(end));
    const next = translate(origin, mul(unit(turn), delta.point));
    const reduced = fold(next.point, sheet, turn + delta.angle + next.angle);
    origin = reduced.p;
    turn = reduced.angle % (2 * Math.PI);
    sheet = reduced.index;
    draw();
  }
  function pick(z) {
    if (dot(z, z) >= 0.998) return;
    const { p, index } = fold(translate(origin, mul(unit(turn), z)).point, sheet, turn);
    const k = sector(p);
    const panel = dot(p, normals[k]) < inner * (1 + curve * dot(p, p)) ? 0 : k + 1;
    return map[9 * index + panel];
  }
  const vertex = `#version 300 es
    out vec2 disk;
    void main(){
      vec2 xy=vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.);
      gl_Position=vec4(xy,0.,1.);
      disk=vec2(xy.x,-xy.y);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    precision highp int;
    in vec2 disk;
    uniform sampler2D prints;
    uniform vec2 origin, spin;
    uniform float pixel;
    uniform int sheet;
    uniform ivec4 cards[36];
    out vec4 color;
    const float t=${t}, inner=${inner}, curve=${curve};
    const float k=0.7071067811865476, tangent=0.414213562373095;
    const vec2 axes[8]=vec2[8](vec2(1,0),vec2(k,k),vec2(0,1),vec2(-k,k),
      vec2(-1,0),vec2(-k,-k),vec2(0,-1),vec2(k,-k));
    const int stepIndex[8]=int[8](${shifts.join(",")});
    vec2 multiply(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
    vec2 translate(vec2 a,vec2 z){
      vec2 v=vec2(1.+dot(a,z),a.y*z.x-a.x*z.y);
      return multiply(z+a,v)/dot(v,v);
    }
    int sector(vec2 p) {
      vec2 a=abs(p);
      if(a.y<=tangent*a.x) return p.x>=0.?0:4;
      if(a.x<=tangent*a.y) return p.y>=0.?2:6;
      return p.x>=0.?(p.y>=0.?1:7):(p.y>=0.?3:5);
    }
    void main(){
      float r2=dot(disk,disk);
      if (r2>=1.) {color=vec4(0.);return;}
      vec2 p=translate(origin,multiply(spin,disk));
      int page=sheet;
      for(int i=0;i<18;i++){
        int s=sector(p);
        vec2 n=axes[s];
        if (dot(p,n)<=0.5*t*(1.+dot(p,p))) break;
        p=translate(-t*n,p);
        page=(page+16+stepIndex[s])%16;
      }
      int s=sector(p), slot=page*9;
      vec2 n=axes[s];
      float rr=dot(p,p);
      vec2 q=p/(1.+curve*rr);
      float h=dot(q,n);
      vec2 uv;
      float gap;
      if(h<inner){
        uv=0.5+q/(2.*inner);
        gap=inner-h;
      }else{
        // One square print per sector. Straighten a circular boundary
        // exactly at both vertices, retaining all four corners of the print.
        float slope=dot(q,vec2(-n.y,n.x))/h;
        float a=1.+slope*slope;
        float reach=t/(1.+sqrt(max(0.,1.-t*t*a)));
        float edge=reach/(1.+curve*reach*reach*a);
        vec2 local=vec2((h-inner)/(edge-inner)-0.5,0.5*slope/tangent);
        uv=0.5+multiply(axes[s-s%2],local);
        gap=min(min(h-inner,edge-h),h*(tangent-abs(slope)));
        slot+=s+1;
      }
      int id=cards[slot/4][slot%4];
      vec2 cell=vec2(id%12,id/12);
      // Hyperbolic isometries are conformal. Use their exact magnification
      // to pick the mip level, including along wrap boundaries.
      float footprint=pixel*max(0.01,1.-rr)/max(0.0001,1.-r2);
      float lod=clamp(log2(footprint*(h<inner?390.:540.)),0.,5.);
      float pad=max(0.012,exp2(ceil(lod))*0.5/256.);
      vec2 st=(cell+clamp(uv,pad,1.-pad))/12.;
      vec3 rgb=textureLod(prints,st,lod).rgb;
      float ink=smoothstep(0.00045,0.00095+min(0.002,0.42*footprint),gap);
      rgb=mix(vec3(0.055),rgb,ink);
      float alpha=smoothstep(0.,pixel,1.-sqrt(r2));
      color=vec4(rgb*alpha,alpha);
    }`;
  function shader(type, code) {
    const result = gl.createShader(type);
    gl.shaderSource(result, code);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(result));
    return result;
  }
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const uOrigin = uniform("origin"),
    uSpin = uniform("spin"),
    uSheet = uniform("sheet"),
    uPixel = uniform("pixel");
  const uCards = uniform("cards[0]");
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  if (gl.getError() !== gl.NO_ERROR) throw Error("Texture unavailable");
  let pending = false;
  function draw() {
    if (pending || canvas.hidden) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (canvas.hidden) return;
      gl.uniform2fv(uOrigin, origin);
      gl.uniform2fv(uSpin, unit(turn));
      gl.uniform1i(uSheet, sheet);
      gl.uniform1f(uPixel, 2 / canvas.width);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  }
  function resize() {
    if (canvas.hidden) return;
    const d = Math.min(2100, Math.round(canvas.clientWidth * Math.min(2.5, devicePixelRatio || 1)));
    if (d !== canvas.width || d !== canvas.height) {
      canvas.width = canvas.height = d;
      gl.viewport(0, 0, d, d);
    }
    draw();
  }
  function paint(ids) {
    map = ids;
    gl.uniform4iv(uCards, Int32Array.from(ids));
    draw();
  }
  function point(e, clamp = false) {
    const r = canvas.getBoundingClientRect();
    const p = [((e.clientX - r.left) * 2) / r.width - 1, ((e.clientY - r.top) * 2) / r.height - 1];
    const dist = Math.hypot(...p);
    return clamp && dist > 0.94 ? p.map((x) => (0.94 * x) / dist) : p;
  }
  let grab = null;
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const p = point(e);
    if (dot(p, p) > 1) return;
    canvas.setPointerCapture(e.pointerId);
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, p: point(e, true), moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!grab) {
      if (e.pointerType === "mouse") hint(pick(point(e)));
      return;
    }
    if (e.pointerId !== grab.id) return;
    if (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 4) return;
    grab.moved = true;
    const p = point(e, true);
    move(grab.p, p);
    grab.p = p;
    hint();
  };
  canvas.onpointerup = (e) => {
    if (grab?.id !== e.pointerId) return;
    const tap = !grab.moved;
    grab = null;
    if (tap) select(pick(point(e)));
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (grab?.id === e.pointerId) grab = null;
  };
  canvas.onpointerleave = () => hint();
  canvas.onkeydown = (e) => {
    const shift = { ArrowRight: [0.28, 0], ArrowLeft: [-0.28, 0], ArrowUp: [0, -0.28], ArrowDown: [0, 0.28] }[e.key];
    if (shift) move(shift, [0, 0]);
    else if (e.key === "Home") reset();
    else if (e.key === "Enter" || e.key === " ") select(pick([0, 0]));
    else return;
    e.preventDefault();
    hint(pick([0, 0]));
  };
  canvas.addEventListener("webglcontextlost", unavailable);
  new ResizeObserver(resize).observe(canvas);
  function reset() {
    origin = [0, 0];
    turn = sheet = 0;
    draw();
  }
  return { paint, resize, reset };
}
