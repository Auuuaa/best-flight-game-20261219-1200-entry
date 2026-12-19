'use strict';
/* SKYLANE renderer: a hand-rolled 3D projection on a 2D canvas. Golden-hour
   light over the Ember Coast — sea, cliffs, patchwork fields, a river, a city
   and snow-capped peaks — with the aircraft, rings and runway drawn in the
   same projected space. No libraries, no images, everything procedural. */

const FX = { bursts: [], puffs: [] };
let VIEW = { w: 1280, h: 720, f: 680, cx: 640, cy: 360 };
let CAM = { x: 0, y: 40, z: -370, fx: 0, fz: 1, rx: 1, rz: 0, lookPitch: 0 };

function updateCamera() {
  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  if (S.camera === 'cockpit' && S.screen !== 'title') {
    CAM.x = S.x + fx * 3; CAM.y = S.y + 2.4; CAM.z = S.z + fz * 3;
    CAM.lookPitch = S.pitch * 0.85;
  } else {
    const back = 38, up = 12.5;
    CAM.x = S.x - fx * back;
    CAM.y = Math.max(S.y + up, terrainHeight(CAM.x, S.z - fz * back) + 7);
    CAM.z = S.z - fz * back;
    CAM.lookPitch = S.pitch * 0.55 + 0.045;
  }
  CAM.fx = fx; CAM.fz = fz;
  CAM.rx = Math.cos(S.heading); CAM.rz = -Math.sin(S.heading);
}

/* Project a world point. Returns [screenX, screenY, depth] or null behind us.
   The whole world rolls a little against the bank, the way a horizon does. */
function project(wx, wy, wz, clampNear) {
  const dx = wx - CAM.x, dy = wy - CAM.y, dz = wz - CAM.z;
  const camX = dx * CAM.rx + dz * CAM.rz;
  let camZ = dx * CAM.fx + dz * CAM.fz;
  const lp = CAM.lookPitch;
  const camY = dy * Math.cos(lp) - camZ * Math.sin(lp);
  camZ = dy * Math.sin(lp) + camZ * Math.cos(lp);
  if (camZ < 3) {
    if (!clampNear) return null;
    camZ = 3;
  }
  let sx = VIEW.cx + VIEW.f * camX / camZ;
  let sy = VIEW.cy - VIEW.f * camY / camZ;
  const rollTilt = S.roll * 0.5;
  if (rollTilt) {
    const ox = sx - VIEW.cx, oy = sy - VIEW.cy;
    const c = Math.cos(rollTilt), s = Math.sin(rollTilt);
    sx = VIEW.cx + ox * c - oy * s;
    sy = VIEW.cy + ox * s + oy * c;
  }
  return [sx, sy, camZ];
}
function depthOf(wx, wz) {
  return (wx - CAM.x) * CAM.fx + (wz - CAM.z) * CAM.fz;
}
function mixColor(a, b, t) {
  return [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))];
}
function css(c, alpha) {
  return alpha === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}
const FOG = [196, 216, 232];
function fogged(color, depth) {
  const t = clamp((depth - 700) / 3400, 0, 0.82);
  return t <= 0 ? color : mixColor(color, FOG, t);
}

/* ---------------- sky, sun, clouds ---------------- */
function drawSky(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#1d4e89');
  g.addColorStop(0.42, '#4f93c9');
  g.addColorStop(0.68, '#a8d3ea');
  g.addColorStop(0.82, '#f6d9a8');
  g.addColorStop(1, '#f2c184');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  // The sun sits low in the west-northwest; its glow tracks the heading.
  const sunAz = -52 * DEG, sunEl = 0.30;
  const rel = Math.atan2(Math.sin(sunAz - S.heading), Math.cos(sunAz - S.heading));
  if (Math.abs(rel) < 1.25) {
    const sx = VIEW.cx + Math.tan(rel) * VIEW.f;
    const sy = VIEW.cy - Math.tan(sunEl - CAM.lookPitch) * VIEW.f;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, VIEW.h * 0.55);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.12, 'rgba(255,214,140,0.55)');
    glow.addColorStop(0.5, 'rgba(255,190,120,0.16)');
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.beginPath();
    ctx.arc(sx, sy, VIEW.h * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
  }
  // High cirrus streaks.
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 6; i++) {
    const y = VIEW.h * (0.05 + i * 0.05) + Math.sin(S.time * 0.02 + i * 2.1) * 4;
    const x = ((i * 397 - S.heading * 220) % (VIEW.w + 500) + VIEW.w + 500) % (VIEW.w + 500) - 250;
    ctx.beginPath();
    ctx.ellipse(x, y, 130 + i * 18, 4.5 + i * 1.1, -0.04, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawClouds(ctx) {
  const step = 620, range = 3300;
  const baseIx = Math.round(S.x / step), baseIz = Math.round(S.z / step);
  const clouds = [];
  for (let ix = baseIx - 6; ix <= baseIx + 6; ix++) {
    for (let iz = baseIz - 6; iz <= baseIz + 6; iz++) {
      const r = hash2(ix * 7 + 31, iz * 13 + 7);
      if (r < 0.42) continue;
      const cx = ix * step + (hash2(ix, iz + 99) - 0.5) * 380;
      const cz = iz * step + (hash2(ix + 55, iz) - 0.5) * 380;
      const cy = 700 + r * 340;
      const d = depthOf(cx, cz);
      if (d > 60 && d < range) clouds.push({ cx, cy, cz, d, r });
    }
  }
  clouds.sort((a, b) => b.d - a.d);
  for (const c of clouds) {
    const p = project(c.cx, c.cy, c.cz);
    if (!p) continue;
    const w = VIEW.f * (210 + c.r * 190) / c.d;
    if (w < 14 || p[0] < -w || p[0] > VIEW.w + w) continue;
    ctx.save();
    ctx.globalAlpha = clamp(0.95 - c.d / range, 0.10, 0.62);
    const puffs = 5;
    for (let i = 0; i < puffs; i++) {
      const ox = (i - (puffs - 1) / 2) * w * 0.30;
      const oy = Math.sin(i * 2.4 + c.r * 9) * w * 0.045;
      const rw = w * (0.34 - Math.abs(i - 2) * 0.055);
      const grad = ctx.createRadialGradient(p[0] + ox, p[1] + oy - rw * 0.35, rw * 0.1,
        p[0] + ox, p[1] + oy, rw);
      grad.addColorStop(0, 'rgba(255,252,246,0.95)');
      grad.addColorStop(0.7, 'rgba(244,238,232,0.55)');
      grad.addColorStop(1, 'rgba(240,234,230,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p[0] + ox, p[1] + oy, rw, rw * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ---------------- terrain ---------------- */
function biomeColor(x, z, h) {
  if (h < 1.5) {
    // Sea and river: teal deepening away from the shore, sun-glitter flecks.
    const depthShade = clamp(-h / 26, 0, 1);
    let c = mixColor([64, 168, 186], [18, 92, 140], depthShade);
    if (hash2(Math.floor(x / 90), Math.floor(z / 90)) > 0.86) c = mixColor(c, [190, 232, 238], 0.35);
    return c;
  }
  if (h < 7 && x < shorelineX(z) + 130) return [232, 205, 150];        // sand
  const cityD = Math.hypot(x - WORLD.city.x, z - WORLD.city.z);
  if (cityD < WORLD.city.radius) {
    const block = (Math.floor(x / 90) + Math.floor(z / 90)) % 2;
    return block ? [148, 146, 142] : [132, 131, 128];                  // city ground
  }
  if (h > 470) return [240, 244, 248];                                 // snow
  if (h > 360) return mixColor([140, 126, 108], [214, 220, 226], (h - 360) / 110);
  if (h > 300) return mixColor([92, 118, 80], [140, 126, 108], (h - 300) / 60);
  const forest = smoothNoise(x, z, 380);
  if (forest > 0.62 && h > 26) return mixColor([46, 96, 58], [66, 122, 66], forest);
  // Patchwork fields: each field its own crop colour.
  const fx = Math.floor(x / 300), fz = Math.floor(z / 300);
  const crops = [[122, 168, 74], [146, 184, 82], [196, 178, 92], [104, 152, 70],
    [168, 196, 96], [214, 196, 110], [88, 140, 76]];
  return crops[Math.floor(hash2(fx, fz) * crops.length) % crops.length];
}

function drawTerrain(ctx) {
  const step = 125, half = 25;                       // 6.25 km of coast around us
  const ox = Math.round(S.x / step) * step;
  const oz = Math.round(S.z / step) * step;
  const verts = [];
  for (let j = -half; j <= half; j++) {
    const row = [];
    for (let i = -half; i <= half; i++) {
      const wx = ox + i * step, wz = oz + j * step;
      const wy = Math.max(terrainHeight(wx, wz), 0);
      row.push({ wx, wy, wz, p: project(wx, wy, wz, true), d: depthOf(wx, wz) });
    }
    verts.push(row);
  }
  const cells = [];
  for (let j = 0; j < half * 2; j++) {
    for (let i = 0; i < half * 2; i++) {
      const a = verts[j][i], b = verts[j][i + 1], c = verts[j + 1][i + 1], d = verts[j + 1][i];
      const depth = (a.d + c.d) / 2;
      if (depth < -260) continue;
      cells.push({ a, b, c, d, depth });
    }
  }
  cells.sort((p, q) => q.depth - p.depth);
  for (const cell of cells) {
    const cx = (cell.a.wx + cell.c.wx) / 2, cz = (cell.a.wz + cell.c.wz) / 2;
    const ch = (cell.a.wy + cell.b.wy + cell.c.wy + cell.d.wy) / 4;
    const rawH = terrainHeight(cx, cz);
    let color = biomeColor(cx, cz, rawH < 1.5 ? rawH : ch);
    // Slope shading: faces tilted to the western sun catch the light.
    const slope = (cell.b.wy - cell.a.wy + cell.c.wy - cell.d.wy) / (2 * step);
    const shade = clamp(1 - slope * 0.9, 0.68, 1.22);
    color = [clamp(color[0] * shade, 0, 255), clamp(color[1] * shade, 0, 255), clamp(color[2] * shade, 0, 255)];
    ctx.beginPath();
    ctx.moveTo(cell.a.p[0], cell.a.p[1]);
    ctx.lineTo(cell.b.p[0], cell.b.p[1]);
    ctx.lineTo(cell.c.p[0], cell.c.p[1]);
    ctx.lineTo(cell.d.p[0], cell.d.p[1]);
    ctx.closePath();
    ctx.fillStyle = css(fogged(color, cell.depth));
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/* ---------------- ground objects ---------------- */
function drawTree(ctx, x, z, scale) {
  const y = terrainHeight(x, z);
  const base = project(x, y, z);
  const top = project(x, y + 17 * scale, z);
  if (!base || !top) return;
  const w = Math.max(1.2, VIEW.f * 7 * scale / base[2]);
  const col = fogged([38, 84, 48], base[2]);
  ctx.fillStyle = css(fogged([92, 66, 44], base[2]));
  ctx.fillRect(base[0] - w * 0.08, top[1] + (base[1] - top[1]) * 0.72, w * 0.16, (base[1] - top[1]) * 0.28);
  ctx.fillStyle = css(col);
  for (let tier = 0; tier < 3; tier++) {
    const ty = base[1] - (base[1] - top[1]) * (0.22 + tier * 0.27);
    const tw = w * (1 - tier * 0.26);
    ctx.beginPath();
    ctx.moveTo(base[0] - tw, ty);
    ctx.lineTo(base[0] + tw, ty);
    ctx.lineTo(base[0], ty - (base[1] - top[1]) * 0.34);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBuilding(ctx, x, z, wdt, dep, hgt, seed) {
  const y = terrainHeight(x, z);
  const hw = wdt / 2, hd = dep / 2;
  const corners = [
    [x - hw, z - hd], [x + hw, z - hd], [x + hw, z + hd], [x - hw, z + hd],
  ];
  const base = corners.map(([cx, cz]) => project(cx, y, cz, true));
  const top = corners.map(([cx, cz]) => project(cx, y + hgt, cz, true));
  const depth = depthOf(x, z);
  const palettes = [[196, 178, 158], [172, 160, 150], [150, 162, 178], [206, 188, 168], [160, 148, 140]];
  const body = palettes[Math.floor(seed * palettes.length) % palettes.length];
  // Draw the two faces turned toward the camera, then the roof.
  const faces = [[0, 1], [1, 2], [2, 3], [3, 0]];
  const order = faces.map(([i, j]) => {
    const mx = (corners[i][0] + corners[j][0]) / 2, mz = (corners[i][1] + corners[j][1]) / 2;
    return { i, j, d: depthOf(mx, mz) };
  }).sort((a, b) => b.d - a.d).slice(0, 2);
  for (const f of order) {
    ctx.beginPath();
    ctx.moveTo(base[f.i][0], base[f.i][1]);
    ctx.lineTo(base[f.j][0], base[f.j][1]);
    ctx.lineTo(top[f.j][0], top[f.j][1]);
    ctx.lineTo(top[f.i][0], top[f.i][1]);
    ctx.closePath();
    const lit = f.i === 3 || f.i === 0;
    ctx.fillStyle = css(fogged(lit ? mixColor(body, [255, 226, 170], 0.22) : mixColor(body, [40, 48, 70], 0.28), depth));
    ctx.fill();
    // Lit windows on near buildings.
    if (depth < 950) {
      const rows = Math.max(2, Math.floor(hgt / 14));
      const cols = 4;
      for (let r = 0; r < rows; r++) {
        for (let cix = 0; cix < cols; cix++) {
          if (hash2(Math.floor(x) + cix * 17 + r * 131, Math.floor(z) + f.i * 57) < 0.45) continue;
          const tx = (cix + 0.5) / cols, ty = (r + 0.55) / rows;
          const wxp = lerp(lerp(base[f.i][0], base[f.j][0], tx), lerp(top[f.i][0], top[f.j][0], tx), ty);
          const wyp = lerp(lerp(base[f.i][1], base[f.j][1], tx), lerp(top[f.i][1], top[f.j][1], tx), ty);
          const s = Math.max(1, VIEW.f * 2.4 / depth);
          ctx.fillStyle = 'rgba(255,214,130,0.9)';
          ctx.fillRect(wxp - s / 2, wyp - s / 2, s, s * 1.25);
        }
      }
    }
  }
  ctx.beginPath();
  top.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.closePath();
  ctx.fillStyle = css(fogged([104, 98, 96], depth));
  ctx.fill();
}

function drawGroundObjects(ctx) {
  const items = [];
  // Forest trees.
  const tStep = 170;
  const tix = Math.round(S.x / tStep), tiz = Math.round(S.z / tStep);
  for (let ix = tix - 13; ix <= tix + 13; ix++) {
    for (let iz = tiz - 13; iz <= tiz + 13; iz++) {
      const x = ix * tStep + (hash2(ix, iz) - 0.5) * 120;
      const z = iz * tStep + (hash2(ix + 9, iz + 3) - 0.5) * 120;
      const h = terrainHeight(x, z);
      if (h < 18 || h > 330) continue;
      if (smoothNoise(x, z, 380) < 0.60) continue;
      if (onRunway(x, z) || Math.hypot(x - WORLD.city.x, z - WORLD.city.z) < WORLD.city.radius) continue;
      const d = depthOf(x, z);
      if (d > 30 && d < 2300) items.push({ d, kind: 'tree', x, z, s: 0.8 + hash2(ix * 3, iz) * 0.9 });
    }
  }
  // Harbour City blocks, taller toward the centre.
  const bStep = 105;
  const cix = Math.round(WORLD.city.x / bStep), ciz = Math.round(WORLD.city.z / bStep);
  for (let ix = cix - 7; ix <= cix + 7; ix++) {
    for (let iz = ciz - 7; iz <= ciz + 7; iz++) {
      const x = ix * bStep + (hash2(ix, iz + 4) - 0.5) * 26;
      const z = iz * bStep + (hash2(ix + 6, iz) - 0.5) * 26;
      const cd = Math.hypot(x - WORLD.city.x, z - WORLD.city.z);
      if (cd > WORLD.city.radius * 0.94) continue;
      if (hash2(ix * 11, iz * 7) < 0.16) continue;               // a park or plaza
      const centreBoost = 1 - cd / WORLD.city.radius;
      const hgt = 26 + hash2(ix * 5, iz * 9) * 46 + centreBoost * centreBoost * 130;
      const d = depthOf(x, z);
      if (d > -80 && d < 3200) items.push({ d, kind: 'building', x, z, hgt, seed: hash2(ix, iz * 3) });
    }
  }
  // Sailboats on the bay.
  for (let i = 0; i < 14; i++) {
    const x = -1250 + hash2(i, 41) * 650;
    const z = 300 + i * 260 + hash2(i, 43) * 160;
    const d = depthOf(x, z);
    if (d > 40 && d < 2600) items.push({ d, kind: 'boat', x, z, seed: hash2(i, 47) });
  }
  items.sort((a, b) => b.d - a.d);
  for (const it of items) {
    if (it.kind === 'tree') drawTree(ctx, it.x, it.z, it.s);
    else if (it.kind === 'building') drawBuilding(ctx, it.x, it.z, 52, 52, it.hgt, it.seed);
    else drawBoat(ctx, it.x, it.z, it.seed);
  }
  drawLighthouse(ctx);
  drawAirfieldBuildings(ctx);
}

function drawBoat(ctx, x, z, seed) {
  const bob = Math.sin(S.time * 0.9 + seed * 20) * 0.5;
  const hull = project(x, bob, z);
  const mast = project(x, 17 + bob, z);
  if (!hull || !mast) return;
  const w = VIEW.f * 11 / hull[2];
  ctx.fillStyle = css(fogged([240, 242, 244], hull[2]));
  ctx.beginPath();
  ctx.moveTo(mast[0], mast[1]);
  ctx.lineTo(mast[0] + w * 0.75, hull[1] - w * 0.12);
  ctx.lineTo(mast[0] + w * 0.06, hull[1] - w * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = css(fogged([178, 62, 54], hull[2]));
  ctx.beginPath();
  ctx.moveTo(hull[0] - w, hull[1]);
  ctx.lineTo(hull[0] + w, hull[1]);
  ctx.lineTo(hull[0] + w * 0.7, hull[1] + w * 0.3);
  ctx.lineTo(hull[0] - w * 0.7, hull[1] + w * 0.3);
  ctx.closePath();
  ctx.fill();
}

function drawLighthouse(ctx) {
  const { x, z } = WORLD.lighthouse;
  const y = Math.max(terrainHeight(x, z), 2);
  const d = depthOf(x, z);
  if (d < 0 || d > 3400) return;
  const bands = 5, totalH = 58;
  for (let i = 0; i < bands; i++) {
    const y0 = y + totalH * i / bands, y1 = y + totalH * (i + 1) / bands;
    const r0 = 7.5 - i * 0.7, r1 = 7.5 - (i + 1) * 0.7;
    const pts = [project(x - r0, y0, z, true), project(x + r0, y0, z, true),
      project(x + r1, y1, z, true), project(x - r1, y1, z, true)];
    ctx.beginPath();
    pts.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.closePath();
    ctx.fillStyle = css(fogged(i % 2 ? [226, 74, 60] : [246, 244, 238], d));
    ctx.fill();
  }
  const lamp = project(x, y + totalH + 4, z);
  if (lamp) {
    const pulse = 0.55 + 0.45 * Math.sin(S.time * 2.2);
    const r = Math.max(2, VIEW.f * 5 / d) * (1 + pulse);
    const g = ctx.createRadialGradient(lamp[0], lamp[1], 0, lamp[0], lamp[1], r * 4);
    g.addColorStop(0, `rgba(255,240,180,${0.75 * pulse})`);
    g.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lamp[0], lamp[1], r * 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawAirfieldBuildings(ctx) {
  if (depthOf(120, -160) < -200 || depthOf(120, -160) > 3400) return;
  drawBuilding(ctx, 150, -240, 90, 60, 26, 0.31);      // hangar
  drawBuilding(ctx, 170, -90, 56, 56, 20, 0.72);       // clubhouse
  drawBuilding(ctx, -160, 60, 70, 48, 22, 0.53);       // west hangar
  // Control tower with a glass cab.
  const x = 132, z = 30, y = terrainHeight(x, z);
  const base = project(x, y, z, true), top = project(x, y + 42, z, true);
  const w = Math.max(2, VIEW.f * 7 / Math.max(depthOf(x, z), 40));
  ctx.fillStyle = css(fogged([232, 228, 218], depthOf(x, z)));
  ctx.fillRect(base[0] - w / 2, top[1], w, base[1] - top[1]);
  ctx.fillStyle = 'rgba(46,96,128,0.92)';
  ctx.fillRect(top[0] - w * 0.95, top[1] - w * 0.75, w * 1.9, w * 0.8);
  ctx.fillStyle = css(fogged([70, 74, 82], depthOf(x, z)));
  ctx.fillRect(top[0] - w * 1.1, top[1] - w * 0.95, w * 2.2, w * 0.22);
}

/* ---------------- runway and rings ---------------- */
function groundQuad(ctx, x0, z0, x1, z1, y, color) {
  const pts = [project(x0, y, z0, true), project(x1, y, z0, true),
    project(x1, y, z1, true), project(x0, y, z1, true)];
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  return pts;
}

function drawRunway(ctx) {
  const r = WORLD.runway;
  const d = depthOf(0, 0);
  if (d < -900 || d > 4200) return;
  const y = terrainHeight(0, 0) + 0.35;
  groundQuad(ctx, -r.halfWidth - 7, r.z0 - 26, r.halfWidth + 7, r.z1 + 26, y - 0.12,
    css(fogged([96, 128, 74], Math.max(d, 60))));                       // graded shoulder
  groundQuad(ctx, -r.halfWidth, r.z0, r.halfWidth, r.z1, y,
    css(fogged([58, 60, 66], Math.max(d, 60))));                        // asphalt
  // Threshold piano keys, centreline dashes, touchdown markers.
  for (let i = 0; i < 6; i++) {
    const x = -r.halfWidth + 4 + i * ((r.halfWidth * 2 - 8) / 5);
    groundQuad(ctx, x - 1.6, r.z0 + 8, x + 1.6, r.z0 + 42, y + 0.06, 'rgba(245,246,248,0.92)');
    groundQuad(ctx, x - 1.6, r.z1 - 42, x + 1.6, r.z1 - 8, y + 0.06, 'rgba(245,246,248,0.92)');
  }
  for (let z = r.z0 + 70; z < r.z1 - 60; z += 62) {
    groundQuad(ctx, -1.1, z, 1.1, z + 34, y + 0.06, 'rgba(245,246,248,0.88)');
  }
  for (const side of [-1, 1]) {
    groundQuad(ctx, side * 13 - 2.4, r.z0 + 120, side * 13 + 2.4, r.z0 + 168, y + 0.06,
      'rgba(245,246,248,0.85)');
  }
  // Edge lights and a row of approach lights reaching south.
  const blink = 0.6 + 0.4 * Math.sin(S.time * 3);
  for (let z = r.z0; z <= r.z1; z += 70) {
    for (const side of [-1, 1]) {
      const p = project(side * (r.halfWidth + 3), y + 1, z);
      if (!p) continue;
      const s = clamp(VIEW.f * 1.5 / p[2], 1, 6);
      ctx.fillStyle = `rgba(255,226,150,${blink})`;
      ctx.beginPath(); ctx.arc(p[0], p[1], s, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 1; i <= 7; i++) {
    const p = project(0, y + 1, r.z0 - i * 62);
    if (!p) continue;
    const s = clamp(VIEW.f * 1.7 / p[2], 1, 7);
    ctx.fillStyle = `rgba(190,235,255,${0.45 + 0.55 * ((Math.floor(S.time * 2.4) + i) % 7 === 0 ? 1 : 0.25)})`;
    ctx.beginPath(); ctx.arc(p[0], p[1], s, 0, Math.PI * 2); ctx.fill();
  }
}

function ringScreenPoints(i, radius) {
  const ring = RING_COURSE[i];
  const face = ringFacing(i);
  const px = -face.z, pz = face.x;
  const pts = [];
  for (let k = 0; k <= 44; k++) {
    const a = k / 44 * Math.PI * 2;
    const wx = ring.x + px * Math.cos(a) * radius;
    const wz = ring.z + pz * Math.cos(a) * radius;
    const wy = ring.y + Math.sin(a) * radius;
    pts.push(project(wx, wy, wz));
  }
  return pts;
}

function drawRings(ctx) {
  const radius = DIFFICULTY[S.difficulty].ringRadius;
  const order = [];
  for (let i = S.ringIndex; i < RING_COURSE.length; i++) {
    order.push({ i, d: depthOf(RING_COURSE[i].x, RING_COURSE[i].z) });
  }
  order.sort((a, b) => b.d - a.d);
  for (const { i, d } of order) {
    if (d < -80 || d > 5200) continue;
    const isNext = i === S.ringIndex;
    const pts = ringScreenPoints(i, radius);
    if (pts.some(p => !p)) continue;
    const pulse = isNext ? 1 + Math.sin(S.time * 3.4) * 0.035 : 1;
    ctx.save();
    if (isNext) {
      // A soft disc and a beacon pillar so the target reads from far away.
      ctx.beginPath();
      pts.forEach((p, k) => k ? ctx.lineTo(p[0] * pulse - VIEW.cx * (pulse - 1), p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,196,64,0.10)';
      ctx.fill();
      const ring = RING_COURSE[i];
      const top = project(ring.x, ring.y + radius + 260, ring.z);
      const bot = project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
      if (top && bot) {
        const grad = ctx.createLinearGradient(0, top[1], 0, bot[1]);
        grad.addColorStop(0, 'rgba(255,205,80,0)');
        grad.addColorStop(0.55, 'rgba(255,205,80,0.20)');
        grad.addColorStop(1, 'rgba(255,205,80,0.02)');
        ctx.fillStyle = grad;
        const wBeam = clamp(VIEW.f * radius * 0.5 / Math.max(d, 60), 3, 90);
        ctx.fillRect((top[0] + bot[0]) / 2 - wBeam / 2, top[1], wBeam, bot[1] - top[1]);
      }
    }
    ctx.beginPath();
    pts.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.closePath();
    ctx.lineWidth = clamp(VIEW.f * 4.6 / Math.max(d, 50), isNext ? 2.4 : 1.2, 26);
    ctx.strokeStyle = isNext ? '#ffc93e' : 'rgba(96,220,255,0.55)';
    ctx.shadowColor = isNext ? 'rgba(255,180,40,0.95)' : 'rgba(80,200,255,0.7)';
    ctx.shadowBlur = isNext ? 22 : 9;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, ctx.lineWidth * 0.38);
    ctx.strokeStyle = isNext ? '#fff3cf' : 'rgba(220,248,255,0.75)';
    ctx.stroke();
    // Chevron markers around the next ring, marching around its rim.
    if (isNext && d < 2600) {
      ctx.fillStyle = '#ffe9a8';
      for (let k = 0; k < 8; k++) {
        const idx = Math.floor(((k / 8 + S.time * 0.05) % 1) * 44) % pts.length;
        const p = pts[idx];
        if (!p) continue;
        const s = clamp(VIEW.f * 5 / Math.max(d, 60), 2, 13);
        ctx.beginPath();
        ctx.arc(p[0], p[1], s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

/* ---------------- the aircraft ---------------- */
function drawAircraftShadow(ctx) {
  const gy = Math.max(groundBelow(), 0) + 0.4;
  const p = project(S.x + 14, gy, S.z + 8);
  if (!p) return;
  const agl = Math.max(altitudeAgl(), 0);
  const w = clamp(VIEW.f * 17 / Math.max(p[2], 30), 4, 210) * clamp(1 - agl / 900, 0.25, 1);
  ctx.save();
  ctx.globalAlpha = clamp(0.4 - agl / 1600, 0.05, 0.4);
  ctx.fillStyle = '#10202e';
  ctx.beginPath();
  ctx.ellipse(p[0], p[1], w, w * 0.20, -S.roll * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p[0], p[1], w * 0.22, w * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* The Emberwing, drawn from behind and slightly above: cream-and-crimson
   low-wing tourer, bubble canopy, spinning prop, blinking nav lights. */
function drawAircraft(ctx) {
  if (S.camera === 'cockpit' && S.screen !== 'title') return drawCockpitNose(ctx);
  const u = Math.min(VIEW.w, VIEW.h) / 84;               // one design unit
  const cx = VIEW.cx + Math.sin(S.time * 1.7) * u * 0.12;
  const cy = VIEW.h * 0.60 - S.pitch * u * 7 + Math.sin(S.time * 2.3) * u * 0.10;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(S.roll * 0.92);
  const wing = 17.5 * u, chord = 2.5 * u;

  // Main wing with dihedral, crimson tips and aileron lines.
  for (const side of [-1, 1]) {
    const tipY = -1.55 * u;
    const grad = ctx.createLinearGradient(0, 0, side * wing, 0);
    grad.addColorStop(0, '#f4ead6');
    grad.addColorStop(0.72, '#ead9ba');
    grad.addColorStop(0.86, '#c63a32');
    grad.addColorStop(1, '#a02c28');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 0.8 * u, -0.4 * u);
    ctx.lineTo(side * wing, tipY - chord * 0.30);
    ctx.quadraticCurveTo(side * (wing + 0.7 * u), tipY, side * wing, tipY + chord * 0.42);
    ctx.lineTo(side * 1.1 * u, chord * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,40,0.35)';
    ctx.lineWidth = Math.max(1, u * 0.09);
    ctx.stroke();
    ctx.beginPath();                                       // aileron hinge
    ctx.moveTo(side * wing * 0.55, -0.15 * u);
    ctx.lineTo(side * wing * 0.94, tipY + chord * 0.30);
    ctx.stroke();
    // Registration roundel near each tip.
    ctx.beginPath();
    ctx.arc(side * wing * 0.80, tipY + chord * 0.02, u * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = '#f7f1de';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * wing * 0.80, tipY + chord * 0.02, u * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = '#2b5ea7';
    ctx.fill();
  }

  // Tailplane and fin.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#e8d7b4';
    ctx.beginPath();
    ctx.moveTo(side * 0.5 * u, 4.35 * u);
    ctx.lineTo(side * 6.4 * u, 3.55 * u);
    ctx.lineTo(side * 6.4 * u, 4.75 * u);
    ctx.lineTo(side * 0.6 * u, 5.35 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,40,0.35)';
    ctx.stroke();
  }
  ctx.fillStyle = '#c63a32';
  ctx.beginPath();
  ctx.moveTo(-0.55 * u, 5.3 * u);
  ctx.quadraticCurveTo(-0.4 * u, 1.4 * u, 0.15 * u, 0.6 * u);
  ctx.quadraticCurveTo(0.85 * u, 2.2 * u, 0.75 * u, 5.3 * u);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f7f1de';
  ctx.font = `700 ${Math.round(u * 1.05)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('E', 0.12 * u, 3.3 * u);

  // Fuselage: a tapered, shaded spine from tail to spinner.
  const body = ctx.createLinearGradient(-2.2 * u, 0, 2.2 * u, 0);
  body.addColorStop(0, '#c9b48c');
  body.addColorStop(0.38, '#f7efdb');
  body.addColorStop(0.62, '#f1e3c4');
  body.addColorStop(1, '#bfa87e');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -6.4 * u);
  ctx.quadraticCurveTo(2.15 * u, -5.2 * u, 2.05 * u, -1.6 * u);
  ctx.quadraticCurveTo(1.85 * u, 2.2 * u, 0.95 * u, 5.0 * u);
  ctx.quadraticCurveTo(0.5 * u, 5.9 * u, 0, 5.9 * u);
  ctx.quadraticCurveTo(-0.5 * u, 5.9 * u, -0.95 * u, 5.0 * u);
  ctx.quadraticCurveTo(-1.85 * u, 2.2 * u, -2.05 * u, -1.6 * u);
  ctx.quadraticCurveTo(-2.15 * u, -5.2 * u, 0, -6.4 * u);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,40,0.4)';
  ctx.stroke();
  // Crimson cheatline sweeping along the flank.
  ctx.strokeStyle = '#c63a32';
  ctx.lineWidth = u * 0.42;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 1.72 * u, -4.4 * u);
    ctx.quadraticCurveTo(side * 1.95 * u, 0.4 * u, side * 0.85 * u, 4.9 * u);
    ctx.stroke();
  }
  // Bubble canopy with sky reflection and a pilot silhouette.
  const glass = ctx.createLinearGradient(-1.3 * u, -3.4 * u, 1.3 * u, 0.4 * u);
  glass.addColorStop(0, '#bfe6f7');
  glass.addColorStop(0.45, '#4d84ad');
  glass.addColorStop(1, '#22455f');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -1.55 * u, 1.28 * u, 2.15 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,50,70,0.65)';
  ctx.lineWidth = Math.max(1, u * 0.12);
  ctx.stroke();
  ctx.fillStyle = 'rgba(24,32,44,0.85)';
  ctx.beginPath();
  ctx.arc(0, -0.85 * u, 0.52 * u, 0, Math.PI * 2);       // pilot's helmet
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-0.5 * u, -2.5 * u, 0.34 * u, 0.95 * u, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Engine cowl, spinner and the blurred prop disc.
  ctx.fillStyle = '#a02c28';
  ctx.beginPath();
  ctx.ellipse(0, -5.55 * u, 1.55 * u, 1.15 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  const propR = 4.6 * u;
  ctx.save();
  ctx.globalAlpha = S.engineOn ? 0.16 + S.throttle * 0.14 : 0.05;
  ctx.fillStyle = '#2c3440';
  ctx.beginPath();
  ctx.ellipse(0, -6.15 * u, propR, propR * 0.30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (S.engineOn) {
    const a = S.time * (14 + S.throttle * 46);
    ctx.strokeStyle = 'rgba(40,46,58,0.55)';
    ctx.lineWidth = u * 0.34;
    for (let k = 0; k < 3; k++) {
      const ang = a + k * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.moveTo(0, -6.15 * u);
      ctx.lineTo(Math.cos(ang) * propR, -6.15 * u + Math.sin(ang) * propR * 0.30);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath();
  ctx.ellipse(0, -6.25 * u, 0.52 * u, 0.40 * u, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fixed gear legs and wheel spats.
  ctx.strokeStyle = '#5a5148';
  ctx.lineWidth = u * 0.30;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 1.5 * u, 1.5 * u);
    ctx.lineTo(side * 2.9 * u, 3.6 * u);
    ctx.stroke();
    ctx.fillStyle = '#c63a32';
    ctx.beginPath();
    ctx.ellipse(side * 2.95 * u, 3.95 * u, 0.62 * u, 1.05 * u, side * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Navigation lights: red port, green starboard, white tail strobe.
  const blink = (S.time % 1.1) < 0.12;
  const lights = [[-wing, -1.55 * u, '#ff4a3d'], [wing, -1.55 * u, '#39e07a'], [0, 5.9 * u, '#ffffff']];
  for (const [lx, ly, col] of lights) {
    const r = u * (blink ? 0.62 : 0.34);
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r * 2.6);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lx, ly, r * 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/* Cockpit view: cowl and prop ahead, canopy frame around the edges. The
   instrument panel itself is drawn by the HUD layer. */
function drawCockpitNose(ctx) {
  const u = Math.min(VIEW.w, VIEW.h) / 100;
  const cx = VIEW.cx, baseY = VIEW.h * 0.86;
  ctx.save();
  ctx.translate(cx, 0);
  ctx.rotate(S.roll * 0.06);
  const cowl = ctx.createLinearGradient(-16 * u, 0, 16 * u, 0);
  cowl.addColorStop(0, '#8e2a26');
  cowl.addColorStop(0.5, '#c63a32');
  cowl.addColorStop(1, '#8e2a26');
  ctx.fillStyle = cowl;
  ctx.beginPath();
  ctx.moveTo(-17 * u, VIEW.h);
  ctx.quadraticCurveTo(-13 * u, baseY - 4 * u, -3.4 * u, baseY - 6.5 * u);
  ctx.lineTo(3.4 * u, baseY - 6.5 * u);
  ctx.quadraticCurveTo(13 * u, baseY - 4 * u, 17 * u, VIEW.h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(247,239,219,0.9)';
  ctx.fillRect(-0.55 * u, baseY - 6.5 * u, 1.1 * u, 7 * u);
  const propR = 15 * u, propY = baseY - 7.4 * u;
  ctx.save();
  ctx.globalAlpha = S.engineOn ? 0.13 + S.throttle * 0.12 : 0.04;
  ctx.fillStyle = '#232a34';
  ctx.beginPath();
  ctx.ellipse(0, propY, propR, propR * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (S.engineOn) {
    const a = S.time * (14 + S.throttle * 46);
    ctx.strokeStyle = 'rgba(35,42,52,0.5)';
    ctx.lineWidth = u * 0.9;
    for (let k = 0; k < 3; k++) {
      const ang = a + k * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.moveTo(0, propY);
      ctx.lineTo(Math.cos(ang) * propR, propY + Math.sin(ang) * propR * 0.92);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath();
  ctx.arc(0, propY, 1.15 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Canopy pillars.
  ctx.strokeStyle = 'rgba(28,34,44,0.88)';
  ctx.lineWidth = Math.max(6, u * 1.5);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(VIEW.cx + side * VIEW.w * 0.52, VIEW.h);
    ctx.quadraticCurveTo(VIEW.cx + side * VIEW.w * 0.40, VIEW.h * 0.42,
      VIEW.cx + side * VIEW.w * 0.30, -20);
    ctx.stroke();
  }
}

/* ---------------- effects ---------------- */
function spawnRingBurst() {
  const ring = RING_COURSE[Math.max(0, S.ringIndex - 1)];
  for (let i = 0; i < 46; i++) {
    FX.bursts.push({
      x: ring.x, y: ring.y, z: ring.z,
      vx: (Math.random() - 0.5) * 46, vy: (Math.random() - 0.5) * 46,
      vz: (Math.random() - 0.5) * 46, life: 0.9 + Math.random() * 0.5, age: 0,
    });
  }
}
function drawEffects(ctx, dt) {
  for (const b of FX.bursts) {
    b.age += dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.vy -= 12 * dt;
    if (b.age >= b.life) continue;
    const p = project(b.x, b.y, b.z);
    if (!p) continue;
    ctx.fillStyle = `rgba(255,${190 + Math.floor(50 * (1 - b.age / b.life))},70,${1 - b.age / b.life})`;
    ctx.beginPath();
    ctx.arc(p[0], p[1], clamp(VIEW.f * 1.6 / p[2], 1, 7), 0, Math.PI * 2);
    ctx.fill();
  }
  FX.bursts = FX.bursts.filter(b => b.age < b.life);

  // Speed lines when she is really moving.
  if (S.speed > 82 && S.screen === 'flying') {
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${clamp((S.speed - 82) / 90, 0, 0.4)})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const a = hash2(i, Math.floor(S.time * 9)) * Math.PI * 2;
      const r0 = VIEW.h * (0.34 + hash2(i * 3, Math.floor(S.time * 9)) * 0.3);
      const x0 = VIEW.cx + Math.cos(a) * r0 * 1.5, y0 = VIEW.cy + Math.sin(a) * r0;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(a) * 46, y0 + Math.sin(a) * 46);
      ctx.stroke();
    }
    ctx.restore();
  }
  // A little flock of gulls over the bay.
  ctx.strokeStyle = 'rgba(40,60,80,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const bx = -700 + Math.sin(S.time * 0.11 + i) * 260 + i * 55;
    const bz = 1750 + Math.cos(S.time * 0.09 + i * 1.3) * 300 + i * 40;
    const p = project(bx, 330 + Math.sin(S.time * 0.7 + i * 2) * 14, bz);
    if (!p || p[2] > 1600) continue;
    const w = clamp(VIEW.f * 4.5 / p[2], 2, 16);
    const flap = Math.sin(S.time * 7 + i * 1.7) * w * 0.45;
    ctx.beginPath();
    ctx.moveTo(p[0] - w, p[1] - flap);
    ctx.quadraticCurveTo(p[0] - w * 0.4, p[1] + w * 0.22, p[0], p[1]);
    ctx.quadraticCurveTo(p[0] + w * 0.4, p[1] + w * 0.22, p[0] + w, p[1] - flap);
    ctx.stroke();
  }
}

function drawScene(ctx, dt) {
  updateCamera();
  ctx.save();
  if (S.shake > 0.01) {
    ctx.translate((Math.random() - 0.5) * S.shake * 16, (Math.random() - 0.5) * S.shake * 12);
    S.shake *= Math.pow(0.02, dt);
  }
  drawSky(ctx);
  drawTerrain(ctx);
  drawRunway(ctx);
  drawGroundObjects(ctx);
  drawRings(ctx);
  drawClouds(ctx);
  drawAircraftShadow(ctx);
  drawEffects(ctx, dt);
  drawAircraft(ctx);
  ctx.restore();
}
