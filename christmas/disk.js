// Regular {8,8} tiling in the Poincare disk. Each side pairs to the opposite one
// by a hyperbolic translation. The quotient of one octagon is a genus-two surface.
// Cyclic offsets on each side-pair select a 16-sheet cover, 9 scenes per sheet.
// See A. Felikson, Geometry, "Hyperbolic surfaces" (Durham University).
function makeDisk(surface) {
  const { gl, draw } = surface;
  const side = Math.PI / 4,
    t = Math.sqrt(1 - Math.tan(side / 2) ** 2);
  const inner = 0.248,
    curve = 0.35,
    shifts = [1, 3, 5, 7, -1, -3, -5, -7];
  // Invert q = p / (1 + curve * |p|²) at the midpoint of a sector's
  // centerline. This is the point where the middle of the photo lands.
  const reach = t / (1 + Math.sqrt(1 - t * t));
  const mid = (inner + reach / (1 + curve * reach * reach)) / 2;
  const anchor = (2 * mid) / (1 + Math.sqrt(1 - 4 * curve * mid * mid));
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
    uniform vec2 origin, halfTurn;
    uniform float pixel;
    uniform int sheet;
    uniform ivec4 cards[36];
    out vec4 color;
    const float t=${t}, inner=${inner}, curve=${curve}, anchor=${anchor};
    const float k=0.7071067811865476, tangent=0.414213562373095;
    const vec2 axes[8]=vec2[8](vec2(1,0),vec2(k,k),vec2(0,1),vec2(-k,k),
      vec2(-1,0),vec2(-k,-k),vec2(0,-1),vec2(k,-k));
    const int stepIndex[8]=int[8](${shifts.join(",")});
    vec2 multiply(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
    vec2 conjugate(vec2 p){return vec2(p.x,-p.y);}
    vec2 heading(vec2 d){return multiply(d,d)/dot(d,d);}
    // Inverse of the elliptical square-to-disk map. Rotating in the
    // intermediate disk keeps all four corners inside the original print.
    vec2 toSquare(vec2 p){
      vec2 a=2.+p*p-p.yx*p.yx;
      vec2 b=2.82842712474619*p;
      return .5*(sqrt(max(a+b,vec2(0.)))-sqrt(max(a-b,vec2(0.))));
    }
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
      vec2 p=translate(origin,multiply(multiply(halfTurn,halfTurn),disk));
      // Carry the inverse Möbius transform through every fold. It takes
      // local points z back to the screen as (A*z+B)/conj(A+B*conj(z)).
      vec2 A=conjugate(halfTurn), B=-multiply(A,origin);
      int page=sheet;
      for(int i=0;i<18;i++){
        int s=sector(p);
        vec2 n=axes[s];
        if (dot(p,n)<=0.5*t*(1.+dot(p,p))) break;
        vec2 offset=t*n;
        p=translate(-offset,p);
        vec2 nextB=B+multiply(A,offset);
        A+=multiply(B,conjugate(offset));
        B=nextB;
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
        // The central octagon has a single print, even across sector seams.
        vec2 axis=heading(A);
        vec2 u=abs(axis);
        float span=max(u.x,u.y)+tangent*min(u.x,u.y);
        uv=.5+multiply(axis,q)/(2.*inner*span);
        gap=inner-h;
      }else{
        // One square print per sector. Straighten a circular boundary
        // exactly at both vertices, retaining all four corners of the print.
        float slope=dot(q,vec2(-n.y,n.x))/h;
        float a=1.+slope*slope;
        float reach=t/(1.+sqrt(max(0.,1.-t*t*a)));
        float edge=reach/(1.+curve*reach*reach*a);
        vec2 local=clamp(vec2(2.*(h-inner)/(edge-inner)-1.,slope/tangent),-1.,1.);
        vec2 roundTile=local*sqrt(1.-.5*local.yx*local.yx);
        // The derivative at the photo center gives its orientation on
        // screen, including the camera turn and every octagon crossing.
        vec2 c=anchor*n;
        vec2 dc=A+multiply(B,conjugate(c));
        vec2 rim=multiply(heading(dc),multiply(n,roundTile));
        // Use screen axes around faces and horizons. Evaluate the projected
        // difference directly to retain precision in tiny peripheral cells.
        vec2 dp=A+multiply(B,conjugate(p));
        vec2 delta=multiply(p-c,multiply(dc,dp))/(dot(dp,dp)*anchor*tangent);
        vec2 center=delta*inversesqrt(1.+dot(delta,delta));
        uv=.5+.5*toSquare(mix(center,rim,dot(roundTile,roundTile)));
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
  const program = surface.program(vertex, fragment);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const uOrigin = uniform("origin"),
    uHalfTurn = uniform("halfTurn"),
    uSheet = uniform("sheet"),
    uPixel = uniform("pixel");
  const uCards = uniform("cards[0]");
  function render(pixel) {
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.uniform2fv(uOrigin, origin);
    gl.uniform2fv(uHalfTurn, unit(turn / 2));
    gl.uniform1i(uSheet, sheet);
    gl.uniform1f(uPixel, pixel);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function paint(ids) {
    map = ids;
    gl.useProgram(program);
    gl.uniform4iv(uCards, Int32Array.from(ids));
    draw();
  }
  function reset() {
    origin = [0, 0];
    turn = sheet = 0;
    draw();
  }
  const label = "Hyperbolic disk. Drag or use the arrow keys to move. Press Enter to view the center print.";
  return { label, paint, render, pick, move, reset };
}
