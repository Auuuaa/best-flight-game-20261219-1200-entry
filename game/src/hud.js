'use strict';
/* SKYLANE cockpit and screens: lit analogue instruments, HUD tapes, heading
   ribbon, target marker, minimap, and the title / pause / result cards. */

const INK = '#eaf4fb';
const AMBER = '#ffc93e';
const PANEL = 'rgba(13,22,34,0.78)';
const PANEL_EDGE = 'rgba(140,190,225,0.35)';

function panel(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r || 12);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function hudText(ctx, text, x, y, size, color, align, weight) {
  ctx.font = `${weight || 600} ${Math.round(size)}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color || INK;
  ctx.fillText(text, x, y);
}

/* One round analogue gauge with a lit face, tick ring and needle. */
function gauge(ctx, cx, cy, r, frac, label, valueText, dangerFrom) {
  const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  face.addColorStop(0, '#2b3d52');
  face.addColorStop(1, '#101b29');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,220,245,0.55)';
  ctx.lineWidth = Math.max(1.4, r * 0.045);
  ctx.stroke();
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + sweep * i / 10;
    const inner = r * (i % 5 === 0 ? 0.76 : 0.83);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = dangerFrom !== undefined && i / 10 >= dangerFrom ? '#ff6a5e' : 'rgba(220,238,250,0.85)';
    ctx.lineWidth = Math.max(1, r * (i % 5 === 0 ? 0.05 : 0.028));
    ctx.stroke();
  }
  const a = a0 + sweep * clamp(frac, 0, 1);
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.16, cy - Math.sin(a) * r * 0.16);
  ctx.lineTo(cx + Math.cos(a) * r * 0.80, cy + Math.sin(a) * r * 0.80);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#d9e7f2';
  ctx.fill();
  hudText(ctx, label, cx, cy + r * 0.52, r * 0.30, 'rgba(190,216,238,0.9)', 'center', 700);
  if (valueText) hudText(ctx, valueText, cx, cy - r * 0.42, r * 0.36, '#ffffff', 'center', 800);
}

/* Artificial horizon: sky, ground and pitch ladder inside a round window. */
function attitudeGauge(ctx, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-S.roll);
  const pitchPx = S.pitch * r * 1.5;
  ctx.fillStyle = '#3f83bd';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.6, pitchPx - 1, r * 3.2, 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = Math.max(1, r * 0.03);
  for (const p of [-0.5, -0.25, 0.25, 0.5]) {
    const y = pitchPx - p * r * 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, y);
    ctx.lineTo(r * 0.34, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(190,220,245,0.55)';
  ctx.lineWidth = Math.max(1.4, r * 0.045);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx - r * 0.18, cy + r * 0.16);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.18, cy + r * 0.16);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = AMBER;
  ctx.fill();
}

/* The instrument panel along the bottom of the screen. */
function drawDashboard(ctx) {
  const w = VIEW.w, h = VIEW.h;
  const dashH = Math.min(h * 0.185, 148);
  const y0 = h - dashH;
  const grad = ctx.createLinearGradient(0, y0, 0, h);
  grad.addColorStop(0, 'rgba(22,32,46,0.92)');
  grad.addColorStop(0.14, 'rgba(15,24,38,0.96)');
  grad.addColorStop(1, 'rgba(8,14,24,0.98)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, y0 + dashH * 0.34);
  ctx.quadraticCurveTo(w * 0.5, y0 - dashH * 0.16, w, y0 + dashH * 0.34);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,235,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const cy = y0 + dashH * 0.56;
  const r = dashH * 0.40;
  const knots = S.speed * 1.6;
  const feet = S.y * 3.281;
  const cxm = w / 2;
  const gap = r * 2.28;
  gauge(ctx, cxm - gap * 2, cy, r, knots / 200, 'KNOTS', String(Math.round(knots)), 0.82);
  gauge(ctx, cxm - gap, cy, r, (feet % 10000) / 10000, 'ALT FT', String(Math.round(feet)));
  attitudeGauge(ctx, cxm, cy, r * 1.04);
  gauge(ctx, cxm + gap, cy, r, 0.5 + clamp(S.vy * 3.281 * 60, -2000, 2000) / 4000,
    'VS FPM', (S.vy >= 0 ? '+' : '') + Math.round(S.vy * 197));
  gauge(ctx, cxm + gap * 2, cy, r, S.fuel / 100, 'FUEL', Math.round(S.fuel) + '%', undefined);

  // Throttle quadrant and warning lamps on the left cheek of the panel.
  const tx = Math.max(26, w * 0.035), tw = Math.min(190, w * 0.16);
  hudText(ctx, 'THROTTLE', tx, cy - r * 0.92, 12, 'rgba(190,216,238,0.9)', 'left', 700);
  panel(ctx, tx, cy - r * 0.66, tw, 16, 8);
  const tg = ctx.createLinearGradient(tx, 0, tx + tw, 0);
  tg.addColorStop(0, '#39c2d7');
  tg.addColorStop(0.75, '#ffc93e');
  tg.addColorStop(1, '#ff6a5e');
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.roundRect(tx + 2, cy - r * 0.66 + 2, Math.max(4, (tw - 4) * S.throttle), 12, 6);
  ctx.fill();
  hudText(ctx, Math.round(S.throttle * 100) + '%', tx + tw + 10, cy - r * 0.66 + 8, 14, '#ffffff', 'left', 800);
  const lamps = [
    ['STALL', S.stall, '#ff5147'],
    ['FUEL', S.fuel < 18, '#ffb03a'],
    ['GEAR', altitudeAgl() < 120, '#39e07a'],
  ];
  lamps.forEach(([label, lit, col], i) => {
    const lx = tx + i * 62;
    ctx.beginPath();
    ctx.arc(lx + 8, cy + r * 0.34, 7, 0, Math.PI * 2);
    ctx.fillStyle = lit ? col : 'rgba(90,110,130,0.5)';
    if (lit) { ctx.shadowColor = col; ctx.shadowBlur = 12; }
    ctx.fill();
    ctx.shadowBlur = 0;
    hudText(ctx, label, lx + 20, cy + r * 0.34, 11.5, lit ? '#ffffff' : 'rgba(170,195,218,0.75)', 'left', 700);
  });

  // Course progress pips on the right cheek.
  const rx = w - Math.max(26, w * 0.035);
  hudText(ctx, 'RINGS ' + Math.min(S.ringIndex, 8) + ' / 8', rx, cy - r * 0.92, 12,
    'rgba(190,216,238,0.9)', 'right', 700);
  for (let i = 0; i < 8; i++) {
    const px = rx - (7 - i) * 24;
    ctx.beginPath();
    ctx.arc(px, cy - r * 0.42, 8, 0, Math.PI * 2);
    if (i < S.ringIndex) { ctx.fillStyle = '#39e07a'; ctx.fill(); }
    else if (i === S.ringIndex) {
      ctx.strokeStyle = AMBER; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = 'rgba(255,201,62,0.35)'; ctx.fill();
    } else { ctx.strokeStyle = 'rgba(160,190,218,0.55)'; ctx.lineWidth = 2; ctx.stroke(); }
  }
  const mins = Math.floor(S.flightTime / 60), secs = Math.floor(S.flightTime % 60);
  hudText(ctx, 'TIME ' + mins + ':' + String(secs).padStart(2, '0'), rx, cy + r * 0.34, 14,
    '#ffffff', 'right', 800);
  hudText(ctx, 'SCORE ' + S.ringScore, rx, cy + r * 0.78, 14, AMBER, 'right', 800);
}

/* Heading ribbon across the top, with a marker for the next ring. */
function drawHeadingRibbon(ctx) {
  const w = Math.min(460, VIEW.w * 0.44), x = VIEW.cx - w / 2, y = 14, h = 40;
  panel(ctx, x, y, w, h, 10);
  const deg = headingDeg();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8);
  ctx.clip();
  for (let d = -60 - (deg % 5); d <= 60; d += 5) {
    const bearing = ((deg + d) % 360 + 360) % 360;
    const px = VIEW.cx + d * (w / 110);
    const major = bearing % 45 === 0;
    ctx.fillStyle = major ? '#ffffff' : 'rgba(190,216,238,0.6)';
    ctx.fillRect(px - 0.75, y + (major ? 6 : 10), 1.5, major ? 9 : 6);
    if (major) hudText(ctx, compassPoint(bearing), px, y + 27, 14, '#ffffff', 'center', 800);
    else if (bearing % 30 === 0) {
      hudText(ctx, String(bearing / 10).padStart(2, '0'), px, y + 27, 11,
        'rgba(190,216,238,0.85)', 'center', 600);
    }
  }
  // Diamond marking the bearing of the next ring (or the runway).
  const target = S.ringIndex < RING_COURSE.length ? RING_COURSE[S.ringIndex] : { x: 0, z: 0 };
  let tDeg = Math.atan2(target.x - S.x, target.z - S.z) / DEG;
  if (tDeg < 0) tDeg += 360;
  let rel = ((tDeg - deg + 540) % 360) - 180;
  if (Math.abs(rel) <= 58) {
    const px = VIEW.cx + rel * (w / 110);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(px, y + 4);
    ctx.lineTo(px + 6, y + 11);
    ctx.lineTo(px, y + 18);
    ctx.lineTo(px - 6, y + 11);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(VIEW.cx - 7, y);
  ctx.lineTo(VIEW.cx + 7, y);
  ctx.lineTo(VIEW.cx, y + 9);
  ctx.closePath();
  ctx.fill();
  hudText(ctx, String(deg).padStart(3, '0') + '° ' + compassPoint(deg), VIEW.cx, y + h + 15, 15,
    '#ffffff', 'center', 800);
}

/* Speed and altitude tapes flanking the view. */
function drawTape(ctx, x, cy, value, step, format, label) {
  const h = Math.min(300, VIEW.h * 0.42), w = 76;
  panel(ctx, x, cy - h / 2, w, h, 10);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, cy - h / 2 + 3, w - 6, h - 6, 8);
  ctx.clip();
  const pxPerUnit = h / (step * 7);
  const first = Math.floor((value - step * 4) / step) * step;
  for (let v = first; v < value + step * 4.5; v += step) {
    if (v < 0) continue;
    const py = cy + (value - v) * pxPerUnit;
    ctx.fillStyle = 'rgba(190,216,238,0.7)';
    ctx.fillRect(x + w - 16, py - 0.75, 11, 1.5);
    hudText(ctx, format(v), x + w - 22, py, 13, 'rgba(226,240,250,0.92)', 'right', 600);
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.roundRect(x + 5, cy - 16, w - 10, 32, 7);
  ctx.fill();
  hudText(ctx, format(Math.round(value)), x + w / 2, cy, 19, '#14202f', 'center', 900);
  hudText(ctx, label, x + w / 2, cy - h / 2 - 14, 12, 'rgba(226,240,250,0.95)', 'center', 800);
}

/* Marker + label over the next ring, clamped to the screen edge. */
function drawTargetMarker(ctx) {
  if (S.screen !== 'flying' && S.screen !== 'paused') return;
  const toRunway = S.ringIndex >= RING_COURSE.length;
  const t = toRunway ? { x: 0, y: terrainHeight(0, -200) + 30, z: -200, label: 'Runway 36' }
    : RING_COURSE[S.ringIndex];
  const dist = Math.hypot(t.x - S.x, t.z - S.z, (t.y || 0) - S.y);
  let p = project(t.x, t.y, t.z);
  const margin = 74;
  let offscreen = false;
  if (!p) {
    // Behind us: point the marker at the nearer screen edge.
    const rel = Math.atan2(Math.sin(Math.atan2(t.x - S.x, t.z - S.z) - S.heading),
      Math.cos(Math.atan2(t.x - S.x, t.z - S.z) - S.heading));
    p = [VIEW.cx + Math.sign(rel || 1) * (VIEW.w / 2 - margin), VIEW.cy - 40, dist];
    offscreen = true;
  }
  const px = clamp(p[0], margin, VIEW.w - margin);
  const py = clamp(p[1], 96, VIEW.h * 0.72);
  offscreen = offscreen || px !== p[0] || py !== p[1];
  ctx.save();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.4;
  ctx.shadowColor = 'rgba(255,180,40,0.8)';
  ctx.shadowBlur = 8;
  const s = 17;
  ctx.beginPath();
  ctx.moveTo(px, py - s); ctx.lineTo(px + s, py); ctx.lineTo(px, py + s); ctx.lineTo(px - s, py);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, py, 3, 0, Math.PI * 2);
  ctx.fillStyle = AMBER;
  ctx.fill();
  ctx.restore();
  const distText = dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m';
  const label = (toRunway ? 'LAND · ' : 'RING ' + (S.ringIndex + 1) + ' · ') + t.label + ' · ' + distText;
  ctx.font = "700 14px system-ui, sans-serif";
  const tw = ctx.measureText(label).width + 22;
  panel(ctx, px - tw / 2, py - s - 38, tw, 27, 8);
  hudText(ctx, label, px, py - s - 24, 14, '#ffffff', 'center', 700);
  if (offscreen) hudText(ctx, '◀ turn ▶', px, py + s + 16, 12, AMBER, 'center', 700);
}

/* Chart-style minimap: coast, course line, rings, city, runway, us. */
function drawMinimap(ctx) {
  const size = Math.min(196, VIEW.w * 0.17);
  const x = VIEW.w - size - 112, y = 16;
  panel(ctx, x, y, size, size, 12);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10);
  ctx.clip();
  const scale = size / 5600;
  const mx = wx => x + size / 2 + (wx - 350) * scale;
  const mz = wz => y + size / 2 - (wz - 1650) * scale;
  ctx.fillStyle = '#1c5d84';
  ctx.fillRect(x, y, size, size);
  // Landmass silhouette from the shoreline.
  ctx.beginPath();
  ctx.moveTo(x + size, y);
  for (let wz = 4600; wz >= -1400; wz -= 160) ctx.lineTo(mx(shorelineX(wz)), mz(wz));
  ctx.lineTo(x + size, y + size);
  ctx.closePath();
  ctx.fillStyle = '#5d8a52';
  ctx.fill();
  ctx.fillStyle = 'rgba(240,244,248,0.85)';
  for (const p of PEAKS) {
    ctx.beginPath();
    ctx.moveTo(mx(p.x) - 9, mz(p.z) + 7);
    ctx.lineTo(mx(p.x), mz(p.z) - 10);
    ctx.lineTo(mx(p.x) + 9, mz(p.z) + 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(205,200,192,0.95)';
  ctx.beginPath();
  ctx.arc(mx(WORLD.city.x), mz(WORLD.city.z), WORLD.city.radius * scale * 0.8, 0, Math.PI * 2);
  ctx.fill();
  // Course line and rings.
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(-330));
  for (const ring of RING_COURSE) ctx.lineTo(mx(ring.x), mz(ring.z));
  ctx.lineTo(mx(0), mz(-200));
  ctx.stroke();
  ctx.setLineDash([]);
  RING_COURSE.forEach((ring, i) => {
    ctx.beginPath();
    ctx.arc(mx(ring.x), mz(ring.z), i === S.ringIndex ? 6.5 : 4.5, 0, Math.PI * 2);
    if (i < S.ringIndex) { ctx.fillStyle = '#39e07a'; ctx.fill(); }
    else if (i === S.ringIndex) { ctx.fillStyle = AMBER; ctx.fill(); }
    else { ctx.strokeStyle = '#8fdcff'; ctx.lineWidth = 2; ctx.stroke(); }
  });
  // Runway strip.
  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(mx(0) - 2.4, mz(420), 4.8, mz(-420) - mz(420));
  // Us: a little aircraft arrow with a heading tick.
  ctx.save();
  ctx.translate(mx(S.x), mz(S.z));
  ctx.rotate(S.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#14202f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(6.5, 7);
  ctx.lineTo(0, 3.6);
  ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  hudText(ctx, 'EMBER COAST', x + size / 2, y + size + 13, 11.5, 'rgba(226,240,250,0.95)', 'center', 800);
  hudText(ctx, 'N ↑', x + 22, y + 16, 12, '#ffffff', 'center', 800);
}

function drawFlightHud(ctx) {
  drawHeadingRibbon(ctx);
  const tapeY = VIEW.h * 0.40;
  drawTape(ctx, 18, tapeY, S.speed * 1.6, 20, v => String(v), 'KNOTS');
  drawTape(ctx, VIEW.w - 94, tapeY, S.y * 3.281, 200, v => String(v), 'ALTITUDE FT');
  drawMinimap(ctx);
  drawTargetMarker(ctx);
  drawDashboard(ctx);
  // Centre reticle and flight-path marker.
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.8;
  const rx = VIEW.cx, ry = VIEW.h * 0.44;
  ctx.beginPath();
  ctx.moveTo(rx - 26, ry); ctx.lineTo(rx - 9, ry);
  ctx.moveTo(rx + 9, ry); ctx.lineTo(rx + 26, ry);
  ctx.moveTo(rx, ry - 16); ctx.lineTo(rx, ry - 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fill();
  if (S.message && S.time < S.messageUntil) {
    ctx.font = "800 21px system-ui, sans-serif";
    const tw = ctx.measureText(S.message).width + 40;
    panel(ctx, VIEW.cx - tw / 2, VIEW.h * 0.665, tw, 42, 12);
    hudText(ctx, S.message, VIEW.cx, VIEW.h * 0.665 + 21, 21, '#ffffff', 'center', 800);
  }
  if (S.warning) {
    const flash = (S.time % 0.9) < 0.62;
    if (flash) {
      ctx.font = "900 24px system-ui, sans-serif";
      const tw = ctx.measureText(S.warning).width + 44;
      ctx.fillStyle = 'rgba(150,26,20,0.88)';
      ctx.beginPath();
      ctx.roundRect(VIEW.cx - tw / 2, 104, tw, 46, 12);
      ctx.fill();
      hudText(ctx, '⚠ ' + S.warning, VIEW.cx, 127, 24, '#ffffff', 'center', 900);
    }
  }
  hudText(ctx, 'P pause · C camera · M sound ' + (S.muted ? 'off' : 'on'),
    18, VIEW.h - Math.min(VIEW.h * 0.185, 148) - 16, 12.5, 'rgba(226,240,250,0.85)', 'left', 600);
}

/* ---------------- screens ---------------- */
function titleCard(ctx) {
  const w = VIEW.w, h = VIEW.h;
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(8,18,34,0.42)');
  shade.addColorStop(0.5, 'rgba(8,18,34,0.05)');
  shade.addColorStop(1, 'rgba(8,18,34,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  hudText(ctx, 'S K Y L A N E', w / 2, h * 0.145, Math.min(96, w * 0.085), '#ffffff', 'center', 900);
  hudText(ctx, '— EMBER COAST RUN —', w / 2, h * 0.145 + Math.min(58, w * 0.05),
    Math.min(30, w * 0.028), AMBER, 'center', 800);
  hudText(ctx, 'Take off from runway 36 · thread 8 golden rings around the coast · land her home',
    w / 2, h * 0.145 + Math.min(98, w * 0.085), Math.min(19, w * 0.017), INK, 'center', 600);

  const cardW = Math.min(760, w * 0.86), cardH = Math.min(252, h * 0.37);
  const cardX = w / 2 - cardW / 2, cardY = h - cardH - h * 0.045;
  panel(ctx, cardX, cardY, cardW, cardH, 18);
  const colX = [cardX + cardW * 0.06, cardX + cardW * 0.38, cardX + cardW * 0.70];
  const rows = [
    ['STEER', '← → roll · ↑ ↓ pitch', 'or WASD, or hold + drag mouse'],
    ['THROTTLE', 'SHIFT up · CTRL down', 'SPACE air-brake'],
    ['FLIGHT', 'C cockpit view · P pause', 'M sound on/off'],
  ];
  rows.forEach(([head, line1, line2], i) => {
    hudText(ctx, head, colX[i], cardY + 36, 13, AMBER, 'left', 900);
    hudText(ctx, line1, colX[i], cardY + 64, 15.5, '#ffffff', 'left', 700);
    hudText(ctx, line2, colX[i], cardY + 88, 13.5, 'rgba(200,222,240,0.9)', 'left', 500);
  });
  // Difficulty picker.
  hudText(ctx, 'DIFFICULTY', cardX + cardW * 0.06, cardY + 128, 13, AMBER, 'left', 900);
  [1, 2, 3].forEach(n => {
    const bx = cardX + cardW * 0.06 + (n - 1) * (cardW * 0.295);
    const bw = cardW * 0.27, by = cardY + 144, bh = 46;
    const active = S.difficulty === n;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 11);
    ctx.fillStyle = active ? AMBER : 'rgba(40,62,88,0.85)';
    ctx.fill();
    ctx.strokeStyle = active ? '#ffe9a8' : PANEL_EDGE;
    ctx.stroke();
    hudText(ctx, n + ' · ' + DIFFICULTY[n].name, bx + bw / 2, by + bh / 2, 17,
      active ? '#14202f' : '#ffffff', 'center', 900);
  });
  const pulse = 0.72 + 0.28 * Math.sin(S.time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  hudText(ctx, 'Press ENTER or click to fly', w / 2, cardY + cardH - 28, 21, '#ffffff', 'center', 900);
  ctx.restore();
  if (S.best > 0) hudText(ctx, 'Best score ' + S.best, w / 2, cardY - 20, 15, AMBER, 'center', 800);
}

function pauseCard(ctx) {
  ctx.fillStyle = 'rgba(8,16,28,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const cw = Math.min(520, VIEW.w * 0.84), ch = 300;
  const x = VIEW.cx - cw / 2, y = VIEW.cy - ch / 2;
  panel(ctx, x, y, cw, ch, 18);
  hudText(ctx, 'PAUSED', VIEW.cx, y + 52, 40, '#ffffff', 'center', 900);
  hudText(ctx, 'The Ember Coast waits for no pilot… except you.', VIEW.cx, y + 92, 15.5, INK, 'center', 500);
  const lines = [
    '← → / A D   roll        ↑ ↓ / W S   pitch',
    'SHIFT / CTRL   throttle        SPACE   brake',
    'Mouse steers too — hold to look around the turn',
    'C camera · M sound · R restart flight',
  ];
  lines.forEach((line, i) => hudText(ctx, line, VIEW.cx, y + 138 + i * 30, 15.5,
    'rgba(214,232,246,0.95)', 'center', 600));
  hudText(ctx, 'P or ENTER to resume', VIEW.cx, y + ch - 34, 18, AMBER, 'center', 900);
}

function resultCard(ctx) {
  const r = S.result;
  if (!r) return;
  ctx.fillStyle = 'rgba(8,16,28,0.45)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const cw = Math.min(620, VIEW.w * 0.88), ch = Math.min(520, VIEW.h * 0.82);
  const x = VIEW.cx - cw / 2, y = VIEW.cy - ch / 2;
  panel(ctx, x, y, cw, ch, 20);
  if (r.kind === 'landed') {
    hudText(ctx, '✈  LANDED — RUNWAY 36', VIEW.cx, y + 54, 34, '#ffffff', 'center', 900);
    hudText(ctx, r.grade, VIEW.cx, y + 96, 22, AMBER, 'center', 900);
    const rows = [
      ['Eight rings, threaded', S.ringScore],
      ['Landing — soft, centred, slow', r.landingPoints],
      ['Fuel remaining ' + Math.round(r.fuelLeft) + '%', r.fuelPoints],
      ['Time bonus ' + Math.floor(r.time / 60) + ':' + String(Math.floor(r.time % 60)).padStart(2, '0'), r.timePoints],
    ];
    rows.forEach(([label, pts], i) => {
      const ry = y + 152 + i * 44;
      hudText(ctx, label, x + 48, ry, 17, INK, 'left', 600);
      hudText(ctx, '+' + pts, x + cw - 48, ry, 18, '#ffffff', 'right', 800);
      ctx.strokeStyle = 'rgba(150,200,235,0.18)';
      ctx.beginPath();
      ctx.moveTo(x + 48, ry + 21);
      ctx.lineTo(x + cw - 48, ry + 21);
      ctx.stroke();
    });
    hudText(ctx, 'TOTAL', x + 48, y + ch - 108, 20, AMBER, 'left', 900);
    hudText(ctx, String(r.total), x + cw - 48, y + ch - 108, 34, '#ffffff', 'right', 900);
    if (S.best === r.total) hudText(ctx, '★ new personal best ★', VIEW.cx, y + ch - 70, 15, AMBER, 'center', 800);
  } else {
    hudText(ctx, '💥  DOWN IN THE DIRT', VIEW.cx, y + 58, 34, '#ffffff', 'center', 900);
    hudText(ctx, r.reason + '.', VIEW.cx, y + 104, 18, '#ffb3a8', 'center', 700);
    const rows = [
      ['Rings cleared', r.rings + ' of 8'],
      ['Ring score banked', String(r.score)],
      ['Airborne for', Math.floor(r.time / 60) + ':' + String(Math.floor(r.time % 60)).padStart(2, '0')],
      ['Pilot', 'Shaken, unhurt, already asking for another go'],
    ];
    rows.forEach(([label, val], i) => {
      const ry = y + 168 + i * 48;
      hudText(ctx, label, x + 48, ry, 17, INK, 'left', 600);
      hudText(ctx, val, x + cw - 48, ry, 17, '#ffffff', 'right', 800);
    });
  }
  const pulse = 0.72 + 0.28 * Math.sin(S.time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  hudText(ctx, 'ENTER / click — fly the circuit again', VIEW.cx, y + ch - 32, 18, '#ffffff', 'center', 900);
  ctx.restore();
}

function drawHud(ctx) {
  if (S.screen === 'title') {
    drawMinimap(ctx);
    titleCard(ctx);
    return;
  }
  drawFlightHud(ctx);
  if (S.screen === 'paused') pauseCard(ctx);
  if (S.screen === 'landed' || S.screen === 'crashed') resultCard(ctx);
}
