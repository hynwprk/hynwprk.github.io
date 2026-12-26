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

function sphereLayout(names) {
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
  return { positions, nearby, corners, dot, unit };
}

function makeSphere(surface, cards) {
  const { draw } = surface;
  const layout = sphereLayout(cards.map((card) => card.dataset.place));
  const { dot, positions } = layout;
  const original = cards.map((_, i) => i);
  const sites = new Float32Array(positions.length * 4);
  const radius = 0.279;
  const project = surface.gl ? makeSphereShader(surface, layout, radius) : makeCanvasSphere(surface, layout, radius);
  let yaw,
    pitch,
    ids = original;

  function render(pixel) {
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    const front = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    positions.forEach((p, i) => {
      sites[4 * i] = dot(p, right);
      sites[4 * i + 1] = dot(p, up);
      sites[4 * i + 2] = dot(p, front);
    });
    project(pixel, sites, ids, right, up, front);
  }
  function pick([x, y]) {
    const r2 = x * x + y * y;
    if (r2 > 1) return;
    const z = Math.sqrt(1 - r2);
    let best = -Infinity,
      id;
    for (let i = 0; i < ids.length; i++) {
      const k = 4 * i;
      const cosine = x * sites[k] - y * sites[k + 1] + z * sites[k + 2];
      if (cosine > best) {
        best = cosine;
        id = ids[i];
      }
    }
    return id;
  }
  function spin(angle) {
    yaw = (yaw + angle) % (2 * Math.PI);
    draw();
  }
  function move(a, b) {
    pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + (b[1] - a[1]) * 1.4));
    spin((a[0] - b[0]) * 1.4);
  }
  function paint(order) {
    ids = order ? order.slice() : original;
    draw();
  }
  function reset() {
    yaw = -1.34;
    pitch = 0.36;
    draw();
  }
  reset();
  const label = "Sphere of 144 prints. Drag or use the arrow keys to spin. Press Enter to open the center print.";
  return { label, render, pick, move, spin, paint, reset };
}

function makeSphereShader(surface, layout, radius) {
  const { gl } = surface;
  const { positions, corners, dot } = layout;
  // The nearest site maximizes dot(p, site). The depth test assigns one
  // print per pixel. Each cap covers the furthest corner of its Voronoi cell.
  const prints = surface.program(
    `#version 300 es
    uniform vec4 sites[144];
    layout(location=1) in vec4 closeA;
    layout(location=2) in vec4 closeB;
    layout(location=3) in vec3 framing;
    flat out vec2 offsetUV;
    flat out vec3 bisector[8];
    uniform float radius;
    flat out vec4 site;
    flat out int id;
    out vec2 xy;
    void main(){
      id=int(framing.z);
      site=sites[gl_InstanceID];
      offsetUV=framing.xy;
      for(int i=0;i<8;i++){
        int neighbor=int(i<4?closeA[i]:closeB[i-4]);
        vec3 delta=site.xyz-sites[neighbor].xyz;
        bisector[i]=delta/max(.0001,length(delta));
      }
      vec2 offset=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
      xy=site.xy+radius*offset;
      if(site.z < -radius)xy=vec2(2.);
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
    uniform float radius,pixel;
    uniform sampler2D atlas;
    void main(){
      float r2=dot(xy,xy);
      if(r2>=1.)discard;
      vec3 p=vec3(xy,sqrt(1.-r2));
      vec3 n=site.xyz;
      float z=dot(p,n);
      float d=sqrt(max(0.,2.-2.*z));
      if(d>=radius)discard;
      gl_FragDepth=.15+d;
      // Parallel transport the screen axes to the site. The print remains
      // upright when spinning through a pole, without a longitude seam.
      vec2 basis=p.xy-n.xy*((p.z+z)/max(.001,1.+n.z));
      float size=site.w;
      vec2 uv=.5+vec2(1.,-1.)*(basis-offsetUV)/size;
      float lod=clamp(log2(pixel*224./(size*max(.16,p.z))),0.,5.);
      float pad=max(.012,exp2(ceil(lod))*.5/256.);
      vec2 cell=vec2(id%12,id/12);
      vec3 rgb=textureLod(atlas,(cell+clamp(uv,pad,1.-pad))/12.,lod).rgb;
      float light=dot(p,normalize(vec3(-.36,.52,1.)));
      rgb*=.5+.39*max(0.,light)+.18*p.z;
      rgb+=pow(1.-p.z,3.)*vec3(.12,.15,.19);
      rgb*=1.-.09*smoothstep(.5,.95,d/radius);
      float boundary=1.;
      for(int i=0;i<8;i++)boundary=min(boundary,dot(bisector[i],p));
      float stroke=1.-smoothstep(.0004,.0012+pixel*.73,boundary);
      rgb=mix(rgb,vec3(.045),stroke*.93);
      float alpha=smoothstep(0.,pixel,1.-sqrt(r2));
      color=vec4(rgb*alpha,alpha);
    }`
  );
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
  const framing = new Float32Array(positions.length * 3);
  const frameBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, frameBuffer);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);
  const siteUniform = gl.getUniformLocation(prints, "sites[0]");
  const pixelUniform = gl.getUniformLocation(prints, "pixel");
  gl.useProgram(prints);
  gl.uniform1f(gl.getUniformLocation(prints, "radius"), radius);
  return function project(pixel, sites, ids, right, up, front) {
    positions.forEach((p, i) => {
      const x = sites[4 * i],
        y = sites[4 * i + 1],
        z = sites[4 * i + 2];
      let width = 2.06 * radius,
        ox = 0,
        oy = 0;
      if (z > -radius) {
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
        width = 1.04 * Math.max(rightEdge - left, high - low);
        ox = (rightEdge + left) / 2;
        oy = (high + low) / 2;
      }
      framing[3 * i] = ox;
      framing[3 * i + 1] = oy;
      framing[3 * i + 2] = ids[i];
      sites[4 * i + 3] = width;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, frameBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, framing, gl.DYNAMIC_DRAW);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prints);
    gl.uniform1f(pixelUniform, pixel);
    gl.uniform4fv(siteUniform, sites);
    gl.bindVertexArray(adjacency);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, positions.length);
    gl.bindVertexArray(null);
  };
}

// Use the same spherical cells, camera and hit test when WebGL is unavailable.
// Subdivide great-circle edges once, so their projection curves around the rim.
function makeCanvasSphere({ canvas, atlas }, { positions, corners, unit, dot }, radius) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  const rings = positions.map((p, i) => {
    const east = unit([p[2], 0, -p[0]]);
    const north = [p[1] * east[2], p[2] * east[0] - p[0] * east[2], -p[1] * east[0]];
    const angle = (q) => Math.atan2(dot(q, north), dot(q, east));
    const vertices = corners[i].slice().sort((a, b) => angle(a) - angle(b));
    return vertices.flatMap((a, j) => {
      const b = vertices[(j + 1) % vertices.length];
      return [0, 0.25, 0.5, 0.75].map((t) => unit(a.map((v, k) => v * (1 - t) + b[k] * t)));
    });
  });
  const tile = atlas.naturalWidth / 12;
  return function project(pixel, sites, ids, right, up, front) {
    const r = 1 / pixel;
    ctx.setTransform(r, 0, 0, -r, r, r);
    ctx.clearRect(-1, -1, 2, 2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, 2 * Math.PI);
    ctx.clip();
    ctx.fillStyle = ctx.strokeStyle = "#101010";
    ctx.fillRect(-1, -1, 2, 2);
    ctx.imageSmoothingQuality = "medium";
    ctx.lineWidth = pixel * 1.25;
    ctx.lineJoin = "round";
    rings.forEach((ring, i) => {
      const x = sites[4 * i],
        y = sites[4 * i + 1],
        z = sites[4 * i + 2];
      if (z < -radius) return;
      // Compress the print along the radius as its tangent plane turns away.
      const depth = Math.max(z, 0.16);
      const k = (1 - depth) / Math.max(1e-8, x * x + y * y);
      const a = 1 - k * x * x,
        b = -k * x * y,
        c = 1 - k * y * y;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity,
        visible = false;
      ctx.beginPath();
      for (const q of ring) {
        const qz = dot(q, front);
        if (qz >= 0) visible = true;
        // Continue the back of a straddling cell outside the circular clip.
        const scale = qz >= 0 ? 1 : (1 - 0.16 * qz) / Math.sqrt(1 - qz * qz);
        const u = dot(q, right) * scale,
          v = dot(q, up) * scale;
        ctx.lineTo(u, v);
        const dx = (c * (u - x) - b * (v - y)) / depth,
          dy = (a * (v - y) - b * (u - x)) / depth;
        minX = Math.min(minX, dx);
        maxX = Math.max(maxX, dx);
        minY = Math.min(minY, dy);
        maxY = Math.max(maxY, dy);
      }
      if (!visible) return;
      ctx.closePath();
      ctx.save();
      ctx.clip();
      ctx.transform(a, b, -b, -c, x, y);
      const id = ids[i],
        size = Math.max(maxX - minX, maxY - minY) * 1.04;
      ctx.drawImage(atlas, (id % 12) * tile, Math.floor(id / 12) * tile, tile, tile, (minX + maxX - size) / 2, (-minY - maxY - size) / 2, size, size);
      ctx.restore();
      ctx.stroke();
    });
    const shade = ctx.createRadialGradient(-0.22, 0.32, 0, 0, 0, 1);
    shade.addColorStop(0, "rgba(255,240,207,0.05)");
    shade.addColorStop(0.46, "rgba(19,15,17,0)");
    shade.addColorStop(0.8, "rgba(16,14,23,0.18)");
    shade.addColorStop(1, "rgba(9,14,21,0.48)");
    ctx.fillStyle = shade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
}
