// Geographic anchors are city and regional centroids. Never embed the camera GPS.
const places = {
  Alameda: [37.8, -122.3],
  Amsterdam: [52.4, 4.9],
  "Bay Area": [37.5, -122.2],
  Beijing: [39.9, 116.4],
  Berkeley: [37.9, -122.3],
  Boston: [42.36, -71.06],
  California: [37.6, -122.4],
  "Cambridge, MA": [42.37, -71.11],
  Hillsborough: [37.6, -122.36],
  "Hong Kong": [22.3, 114.2],
  "In flight": [39, -106],
  London: [51.5, -0.1],
  Mallorca: [39.55, 2.65],
  "New Haven": [41.3, -72.9],
  "New York City": [40.75, -74],
  "New York area": [40.7, -74],
  Oxford: [51.75, -1.26],
  "Palo Alto": [37.44, -122.14],
  Paris: [48.9, 2.4],
  Philadelphia: [40, -75.2],
  Pittsburgh: [40.45, -80],
  Princeton: [40.35, -74.66],
  "San Francisco": [37.78, -122.42],
  Shenzhen: [22.55, 114.05],
  "South San Francisco": [37.65, -122.41],
  Stanford: [37.43, -122.17],
  Sussex: [50.8, 0.1],
  "The Hague": [52.1, 4.3],
  Woodside: [37.43, -122.25],
  Zaandam: [52.46, 4.8],
};

// Seed a balanced assignment using a Fibonacci sphere. Minimize total squared
// great-circle travel with a shortest augmenting path matching. This prevents
// the dense clusters in the north from stranding empty cells in the south.
function matchSites(cost) {
  const n = cost.length;
  const row = new Float64Array(n + 1),
    col = new Float64Array(n + 1);
  const match = new Int32Array(n + 1),
    from = new Int32Array(n + 1);
  const seen = new Uint8Array(n + 1),
    slack = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    match[0] = i;
    let j = 0;
    slack.fill(Infinity);
    seen.fill(0);
    do {
      seen[j] = 1;
      const r = match[j];
      let next = 0,
        step = Infinity;
      for (let k = 1; k <= n; k++)
        if (!seen[k]) {
          const value = cost[r - 1][k - 1] - row[r] - col[k];
          if (value < slack[k]) {
            slack[k] = value;
            from[k] = j;
          }
          if (slack[k] < step) {
            step = slack[k];
            next = k;
          }
        }
      for (let k = 0; k <= n; k++) {
        if (seen[k]) {
          row[match[k]] += step;
          col[k] -= step;
        } else slack[k] -= step;
      }
      j = next;
    } while (match[j] !== 0);
    do {
      const prev = from[j];
      match[j] = match[prev];
      j = prev;
    } while (j !== 0);
  }
  const indices = new Int32Array(n);
  for (let j = 1; j <= n; j++) indices[match[j] - 1] = j - 1;
  return indices;
}

function globeLayout(names) {
  const n = names.length,
    rad = Math.PI / 180;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (p) => {
    const len = Math.sqrt(dot(p, p));
    return p.map((v) => v / len);
  };
  const distance = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
  const start = names.map((name) => {
    const [lat, lon] = places[name].map((x) => x * rad);
    return [Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)];
  });
  const seeds = names.map((_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - y * y),
      phi = 2 + i * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(phi), y, r * Math.sin(phi)];
  });
  const assignment = matchSites(start.map((p) => seeds.map((q) => distance(p, q) ** 2)));
  const positions = start.map((_, i) => seeds[assignment[i]]);
  // Geographic neighbours are linked by weak springs. Equal city anchors
  // share stronger links. Coulomb repulsion acts on every pair. Only the
  // tangent component of each force moves the points, which stay on S².
  const strength = names.map((key) => Math.max(0.28, 6 / names.filter((n) => n === key).length));
  const links = start.map((p, i) => start.map((q, j) => (names[i] === names[j] ? strength[i] : 0.15 * Math.exp(-12 * distance(p, q)))));
  const force = start.map(() => [0, 0, 0]);
  for (let iter = 0; iter < 110; iter++) {
    for (let i = 0; i < n; i++) {
      const a = positions[i],
        f = force[i];
      for (let k = 0; k < 3; k++) f[k] = 7 * start[i][k];
      for (let j = 0; j < i; j++) {
        const b = positions[j],
          g = force[j];
        const d2 = Math.max(0.0001, 2 - 2 * dot(a, b));
        const factor = 1 / (d2 * Math.sqrt(d2)) - links[i][j];
        for (let k = 0; k < 3; k++) {
          const v = (a[k] - b[k]) * factor;
          f[k] += v;
          g[k] -= v;
        }
      }
    }
    const step = 0.0022 * (1 - (0.85 * iter) / 110);
    for (let i = 0; i < n; i++) {
      const p = positions[i],
        f = force[i],
        normal = dot(p, f);
      positions[i] = unit(p.map((x, j) => x + step * (f[j] - x * normal)));
    }
  }
  const angles = positions.map((p, i) => distance(p, start[i]));
  // Each site follows its own shortest arc to the relaxed position.
  function interpolate(i, t) {
    const a = angles[i];
    if (a < 1e-7) return start[i];
    const k = Math.sin((1 - t) * a) / Math.sin(a),
      l = Math.sin(t * a) / Math.sin(a);
    return start[i].map((x, j) => x * k + l * positions[i][j]);
  }
  const nearby = positions.map((p, i) =>
    positions
      .map((_, j) => j)
      .filter((j) => i !== j)
      .sort((a, b) => dot(p, positions[b]) - dot(p, positions[a]))
      .slice(0, 8)
  );
  // Intersect pairs of bisector planes with S². Keep a vertex only if it
  // belongs to the cell. These corners determine a tight crop for each print.
  const corners = positions.map((p, i) => {
    const result = [];
    const planes = nearby[i].map((j) => p.map((x, k) => x - positions[j][k]));
    for (let j = 1; j < planes.length; j++)
      for (let k = 0; k < j; k++) {
        const a = planes[j],
          b = planes[k];
        const n = unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
        const q = dot(n, p) > 0 ? n : n.map((x) => -x);
        if (planes.every((v) => dot(v, q) > -1e-9)) result.push(q);
      }
    return result;
  });
  return { start, positions, interpolate, nearby, corners, dot, unit };
}

// Rasterize the public-domain Natural Earth polygons once. No map API or tile requests.
function landTexture(gl) {
  const map = document.createElement("canvas");
  map.width = 2048;
  map.height = 1024;
  const ctx = map.getContext("2d");
  ctx.fillStyle = "#132e78";
  ctx.fillRect(0, 0, map.width, map.height);
  ctx.beginPath();
  for (const ring of landRings) {
    for (let i = 0; i < ring.length; i += 2) {
      const x = ((ring[i] + 18000) * map.width) / 36000,
        y = ((9000 - ring[i + 1]) * map.height) / 18000;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fillStyle = "#f5d888";
  ctx.fill("evenodd");
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0);
}

function makeGlobe(surface, cards, hint) {
  const { gl, draw } = surface;
  const names = cards.map((card) => card.dataset.place);
  const layout = globeLayout(names);
  const { dot, unit, corners, interpolate } = layout;
  const picker = document.getElementById("place");
  const range = document.getElementById("spread");
  const counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  for (const name of [...counts.keys()].sort()) picker.add(new Option(name + " · " + counts.get(name), name));

  // Orthographic ray/sphere intersection for both layers. At full spread each
  // cap exceeds the largest Voronoi circumradius of the relaxed point set.
  // The nearest site maximizes dot(p, site). A depth test performs that
  // comparison exactly, without looping over 144 scenes in every fragment.
  const world = surface.program(
    `#version 300 es
    out vec2 xy;
    void main(){
      xy=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(xy,0.,1.);
    }`,
    `#version 300 es
    precision highp float;
    in vec2 xy;
    out vec4 color;
    uniform mat3 camera;
    uniform sampler2D land;
    uniform float pixel;
    void main(){
      float r2=dot(xy,xy);
      if(r2>=1.)discard;
      vec3 p=vec3(xy,sqrt(1.-r2));
      vec3 n=camera*p;
      vec2 uv=vec2(.5+atan(n.x,n.z)/6.28318531,.5-asin(clamp(n.y,-1.,1.))/3.14159265);
      vec3 rgb=texture(land,uv).rgb;
      vec2 lines=abs(fract(uv*vec2(24,12)+.5)-.5);
      vec2 grid=1.-smoothstep(vec2(.002),.007+fwidth(lines),lines);
      rgb=mix(rgb,vec3(.98,.99,1.),.23*max(grid.x,grid.y));
      rgb*=.68+.32*max(0.,dot(p,normalize(vec3(-.28,.45,1.))));
      float alpha=smoothstep(0.,pixel,1.-sqrt(r2));
      color=vec4(rgb*alpha,alpha);
      gl_FragDepth=.999;
    }`
  );
  const prints = surface.program(
    `#version 300 es
    uniform vec4 sites[144];
    layout(location=1) in vec4 closeA;
    layout(location=2) in vec4 closeB;
    layout(location=3) in vec2 framing;
    flat out vec2 offsetUV;
    flat out vec3 bisector[8];
    uniform float radius;
    uniform float amount;
    flat out vec4 site;
    flat out int id;
    out vec2 xy;
    void main(){
      id=gl_InstanceID;
      site=sites[id];
      offsetUV=framing;
      for(int i=0;i<8;i++){
        int neighbor=int(i<4?closeA[i]:closeB[i-4]);
        vec3 delta=site.xyz-sites[neighbor].xyz;
        bisector[i]=delta/max(.0001,length(delta));
      }
      vec2 offset=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
      xy=site.xy+radius*offset;
      if(site.z<-(amount<.055?0.:radius))xy=vec2(2.);
      gl_Position=vec4(xy,0.,1.);
    }`,
    `#version 300 es
    precision highp float;
    precision highp int;
    flat in vec4 site;
    flat in vec2 offsetUV;
    flat in int id;
    flat in vec3 bisector[8];
    in vec2 xy;
    out vec4 color;
    uniform float radius,pixel,amount;
    uniform sampler2D atlas;
    void main(){
      float r2=dot(xy,xy);
      if(r2>=1.)discard;
      vec3 p=vec3(xy,sqrt(1.-r2));
      vec3 n=site.xyz;
      float z=dot(p,n);
      float chord=sqrt(max(0.,2.-2.*z));
      bool pin=amount<.055;
      float d=pin?length(xy-n.xy):chord;
      if(d>=radius)discard;
      gl_FragDepth=.15+d;
      vec3 rgb;
      if(pin){
        rgb=mix(vec3(1.,.19,.035),vec3(1.),smoothstep(.64,.83,d/radius));
      }else{
        // Parallel transport the screen axes to the site. The print remains
        // upright when spinning through a pole, without a longitude seam.
        vec2 basis=p.xy-n.xy*((p.z+z)/max(.001,1.+n.z));
        float size=abs(site.w);
        vec2 uv=.5+vec2(1.,-1.)*(basis-offsetUV)/size;
        float lod=clamp(log2(pixel*224./(size*max(.16,p.z))),0.,5.);
        float pad=max(.012,exp2(ceil(lod))*.5/256.);
        vec2 cell=vec2(id%12,id/12);
        rgb=textureLod(atlas,(cell+clamp(uv,pad,1.-pad))/12.,lod).rgb;
        float light=dot(p,normalize(vec3(-.36,.52,1.)));
        rgb*=.5+.39*max(0.,light)+.18*p.z;
        rgb+=pow(1.-p.z,3.)*vec3(.12,.15,.19);
        rgb*=1.-.09*smoothstep(.5,.95,d/radius);
        if(amount>.8){
          float boundary=1.;
          for(int i=0;i<8;i++)boundary=min(boundary,dot(bisector[i],p));
          float stroke=1.-smoothstep(.0004,.0012+pixel*.73,boundary);
          rgb=mix(rgb,vec3(.045),stroke*smoothstep(.8,1.,amount)*.93);
        }
      }
      if(site.w<0.)rgb=mix(rgb,vec3(dot(rgb,vec3(.3,.6,.1))),.82)*.36;
      float alpha=smoothstep(0.,pixel,1.-sqrt(r2));
      color=vec4(rgb*alpha,alpha);
    }`
  );
  landTexture(gl);
  // Eight nearest neighbours contain every Delaunay edge of this layout.
  // The bisectors only draw the fine ink lines, never decide cell ownership.
  const adjacency = gl.createVertexArray();
  gl.bindVertexArray(adjacency);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(layout.nearby.flat()), gl.STATIC_DRAW);
  for (let slot = 1; slot <= 2; slot++) {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, 32, 16 * (slot - 1));
    gl.vertexAttribDivisor(slot, 1);
  }
  const framing = new Float32Array(names.length * 2);
  const frameBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, frameBuffer);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);
  function uniforms(program, names) {
    return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  }
  const earth = uniforms(world, ["camera", "pixel", "land"]);
  const tiles = uniforms(prints, ["sites[0]", "amount", "radius", "pixel"]);
  const sites = new Float32Array(names.length * 4);
  const pi = Math.PI;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (x) => Math.min(1, Math.max(-1, x));
  let yaw,
    pitch,
    amount = 1,
    radius,
    animation,
    focus = "";
  function current(i) {
    return interpolate(i, amount);
  }
  function groupCenter() {
    const sum = [0, 0, 0];
    names.forEach((name, i) => {
      if (name === focus) current(i).forEach((x, j) => (sum[j] += x));
    });
    return unit(sum);
  }
  function aim(p) {
    yaw = Math.atan2(p[0], p[2]);
    pitch = Math.asin(clamp(p[1]));
  }
  function render(pixel) {
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    const front = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    radius = amount < 0.055 ? Math.max(0.016, 11 / gl.canvas.clientWidth) : 0.018 + 0.261 * Math.pow(amount, 1.38);
    names.forEach((name, i) => {
      const p = current(i);
      const x = dot(p, right),
        y = dot(p, up),
        z = dot(p, front);
      let width = 2.06 * radius,
        ox = 0,
        oy = 0;
      if (z > -radius && amount > 0.82) {
        let left = 1,
          rightEdge = -1,
          low = 1,
          high = -1;
        for (const q of corners[i]) {
          const k = (dot(q, front) + dot(q, p)) / (1 + z);
          const u = dot(q, right) - x * k,
            v = dot(q, up) - y * k;
          left = Math.min(left, u);
          rightEdge = Math.max(rightEdge, u);
          low = Math.min(low, v);
          high = Math.max(high, v);
        }
        const blend = (amount - 0.82) / 0.18;
        width += blend * (1.04 * Math.max(rightEdge - left, high - low) - width);
        ox = (blend * (rightEdge + left)) / 2;
        oy = (blend * (high + low)) / 2;
      }
      framing[2 * i] = ox;
      framing[2 * i + 1] = oy;
      sites.set([x, y, z, width * (focus && name !== focus ? -1 : 1)], i * 4);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, frameBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, framing, gl.DYNAMIC_DRAW);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (amount < 1) {
      gl.useProgram(world);
      gl.uniformMatrix3fv(earth.camera, false, [...right, ...up, ...front]);
      gl.uniform1f(earth.pixel, pixel);
      gl.uniform1i(earth.land, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.useProgram(prints);
    gl.uniform1f(tiles.radius, radius);
    gl.uniform1f(tiles.amount, amount);
    gl.uniform1f(tiles.pixel, pixel);
    gl.uniform4fv(tiles["sites[0]"], sites);
    gl.bindVertexArray(adjacency);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, names.length);
    gl.bindVertexArray(null);
  }
  function pick([x, y]) {
    if (x * x + y * y > 1) return;
    const pin = amount < 0.055,
      z = Math.sqrt(1 - x * x - y * y);
    let best = pin ? Math.max(radius * 1.35, 28 / gl.canvas.clientWidth) : radius,
      id;
    for (let i = 0; i < names.length; i++) {
      const k = 4 * i;
      if (pin && sites[k + 2] < 0) continue;
      const d = Math.hypot(x - sites[k], y + sites[k + 1], pin ? 0 : z - sites[k + 2]);
      if (d < best) {
        best = d;
        id = i;
      }
    }
    return id;
  }
  function move(a, b) {
    cancelAnimationFrame(animation);
    yaw = (yaw + (a[0] - b[0]) * 1.4) % (2 * pi);
    pitch = (clamp(((pitch + (b[1] - a[1]) * 1.4) * 2) / pi) * pi) / 2;
    draw();
  }
  function spread(value) {
    amount = value;
    range.value = Math.round(100 * amount);
    range.setAttribute(
      "aria-valuetext",
      amount === 0 ? "Geographic locations" : amount === 1 ? "Full tessellation" : range.value + " percent spread"
    );
    if (focus) aim(groupCenter());
    draw();
  }
  function animateTo(value) {
    cancelAnimationFrame(animation);
    const from = amount,
      begin = performance.now();
    function frame(time) {
      const f = reduce.matches ? 1 : Math.min(1, (time - begin) / 680);
      spread(from + (value - from) * f * f * (3 - 2 * f));
      if (f < 1) animation = requestAnimationFrame(frame);
      else {
        spread(value);
        hint();
      }
    }
    animation = requestAnimationFrame(frame);
  }
  function locate(name) {
    cancelAnimationFrame(animation);
    focus = picker.value = name;
    if (name) aim(groupCenter());
    draw();
    hint();
  }
  picker.onchange = () => locate(picker.value);
  range.oninput = () => {
    cancelAnimationFrame(animation);
    spread(+range.value / 100);
    hint();
  };
  document.getElementById("map").onclick = () => animateTo(0);
  document.getElementById("full").onclick = () => animateTo(1);
  function focusPin(id) {
    if (amount >= 0.055) return false;
    locate(names[id]);
    animateTo(1);
    return true;
  }
  function reset() {
    cancelAnimationFrame(animation);
    focus = picker.value = "";
    yaw = -1.34;
    pitch = 0.36;
    spread(1);
  }
  reset();
  const label = "Globe of 144 prints. Drag or use the arrow keys to spin. Press Enter to open the center print.";
  return { label, render, reset, move, pick, focusPin, place: () => focus, isMap: () => amount < 0.055, count: (name) => counts.get(name) };
}
