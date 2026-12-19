'use strict';
/* SKYLANE — Ember Coast Run: world model, course, terrain height and flight physics.
   A complete little flight: take off from runway 36, thread eight glowing rings
   around the Ember Coast (sea cliffs, a river valley, a city, high peaks), then
   come back and land. Everything is deterministic: the same coast every flight. */

const WORLD = {
  name: 'Ember Coast',
  runway: { x: 0, z0: -420, z1: 420, halfWidth: 26, headingDeg: 360 },
  city: { x: 1350, z: 1500, radius: 620 },
  lighthouse: { x: -880, z: 2350 },
  ceiling: 1500,
};

/* The eight rings of the Ember Coast circuit, in order. Each ring faces the
   direction of travel from the previous point, so a clean line threads them all. */
const RING_COURSE = [
  { x: 0,     y: 210, z: 1150, label: 'Departure Gate' },
  { x: -760,  y: 300, z: 2050, label: 'Cliffside Ring' },
  { x: -320,  y: 390, z: 3150, label: 'River Mouth Ring' },
  { x: 720,   y: 540, z: 3850, label: 'High Pass Ring' },
  { x: 1580,  y: 620, z: 2900, label: 'Summit Ring' },
  { x: 1350,  y: 470, z: 1500, label: 'Harbour City Ring' },
  { x: 520,   y: 330, z: 250,  label: 'Downwind Ring' },
  { x: 0,     y: 190, z: -1250, label: 'Final Approach Gate' },
];

const DIFFICULTY = {
  1: { name: 'Cadet',   ringRadius: 74, fuel: 100, wind: 0,  scoreMul: 1 },
  2: { name: 'Pilot',   ringRadius: 58, fuel: 88,  wind: 3,  scoreMul: 1.5 },
  3: { name: 'Captain', ringRadius: 44, fuel: 76,  wind: 6,  scoreMul: 2.2 },
};

/* Deterministic hash noise: the coast, forests and city are the same every run. */
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function smoothNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

/* The shoreline curves: sea to the west, land rising to eastern peaks. */
function shorelineX(z) {
  return -620 + 260 * Math.sin(z * 0.00085) + 120 * Math.sin(z * 0.0021 + 1.7);
}
function riverCenterX(z) {
  return -80 + 420 * Math.sin(z * 0.00062 + 0.4);
}

const PEAKS = [
  { x: 1900, z: 3500, h: 400, r: 1050 },
  { x: 2250, z: 2200, h: 330, r: 920 },
  { x: 1650, z: 4450, h: 350, r: 980 },
  { x: 2500, z: 750,  h: 270, r: 860 },
  { x: 1000, z: 4750, h: 240, r: 780 },
];

/* Terrain height in metres. Sea floor is below zero; the airfield plateau and
   the city terrace are flattened so the runway and streets sit level. */
function terrainHeight(x, z) {
  const shore = shorelineX(z);
  const inland = x - shore;
  let h;
  if (inland < 0) {
    h = -14 + inland * 0.02 + smoothNoise(x, z, 300) * 3;      // sea floor
  } else {
    h = 6 + Math.min(inland * 0.035, 60);                       // coastal shelf
    const relief = clamp(inland / 650, 0.12, 1);
    h += (smoothNoise(x, z, 620) * 55 + smoothNoise(x, z, 210) * 16) * relief;
    const east = clamp((x - 1050) / 1600, 0, 1);
    h += east * east * 120;                                     // eastern rise
    for (const p of PEAKS) {
      const dx = x - p.x, dz = z - p.z;
      const d2 = (dx * dx + dz * dz) / (p.r * p.r);
      if (d2 < 4) h += p.h * Math.exp(-d2 * 1.6);
    }
    // River valley carving its way to the sea.
    const rd = Math.abs(x - riverCenterX(z));
    if (z > 600 && rd < 190) h = lerp(3, h, clamp((rd - 55) / 135, 0, 1));
  }
  // Airfield plateau around runway 36.
  const adx = Math.max(0, Math.abs(x) - 150), adz = Math.max(0, Math.abs(z) - 560);
  const ad = Math.hypot(adx, adz);
  if (ad < 420) h = lerp(24, h, clamp(ad / 420, 0, 1));
  // City terrace.
  const cd = Math.hypot(x - WORLD.city.x, z - WORLD.city.z);
  if (cd < WORLD.city.radius + 260) h = lerp(46, h, clamp((cd - WORLD.city.radius * 0.72) / 380, 0, 1));
  return h;
}

function isWater(x, z) {
  if (x < shorelineX(z) - 8) return true;
  const rd = Math.abs(x - riverCenterX(z));
  return z > 700 && rd < 52 && terrainHeight(x, z) < 9;
}
function onRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.halfWidth + 6 && z >= r.z0 - 10 && z <= r.z1 + 10;
}

/* ---------------- flight state ---------------- */
const S = {
  screen: 'title',          // title | flying | paused | landed | crashed
  difficulty: 2,
  time: 0, flightTime: 0,
  x: 0, y: 26, z: -330,     // position, metres (y = altitude above sea level)
  heading: 0,               // radians, 0 = north, clockwise
  pitch: 0, roll: 0,        // radians
  speed: 0,                 // m/s
  throttle: 0,              // 0..1
  vy: 0,
  fuel: 88, engineOn: true,
  ringIndex: 0, ringScore: 0, ringHits: [],
  message: '', messageUntil: 0,
  warning: '',
  camera: 'chase',          // chase | cockpit
  muted: false,
  result: null,             // landing / crash report
  shake: 0, stall: false, onGround: true, airborneLatch: false,
  best: 0,
};

function resetFlight(difficulty) {
  const d = DIFFICULTY[difficulty || S.difficulty];
  S.screen = 'flying';
  S.flightTime = 0;
  S.x = 0; S.z = -330; S.y = terrainHeight(0, -330) + 2.2;
  S.heading = 0; S.pitch = 0; S.roll = 0;
  S.speed = 0; S.throttle = 0; S.vy = 0;
  S.fuel = d.fuel; S.engineOn = true;
  S.ringIndex = 0; S.ringScore = 0; S.ringHits = [];
  S.result = null; S.shake = 0; S.stall = false; S.onGround = true; S.airborneLatch = false;
  S.message = 'Throttle up with SHIFT — rotate at 60 kt';
  S.messageUntil = S.time + 6;
  S.warning = '';
}

function headingDeg() {
  let d = Math.round(S.heading / DEG) % 360;
  if (d < 0) d += 360;
  return d === 0 ? 360 : d;
}
function compassPoint(deg) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
}
function groundBelow() { return terrainHeight(S.x, S.z); }
function altitudeAgl() { return S.y - Math.max(groundBelow(), 0); }

/* Direction the current ring faces (from the previous point of the course). */
function ringFacing(i) {
  const ring = RING_COURSE[i];
  const prev = i === 0 ? { x: 0, z: -330 } : RING_COURSE[i - 1];
  const dx = ring.x - prev.x, dz = ring.z - prev.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

/* One physics step. input: {pitch:-1..1, roll:-1..1, throttleDelta, brake} */
function stepFlight(dt, input) {
  if (S.screen !== 'flying') return;
  S.flightTime += dt;
  const diff = DIFFICULTY[S.difficulty];
  const ground = Math.max(groundBelow(), 0);
  const agl = S.y - ground;
  S.onGround = agl <= 2.4;

  // Throttle and engine.
  S.throttle = clamp(S.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (S.fuel > 0) {
    S.fuel = Math.max(0, S.fuel - dt * (0.16 + S.throttle * 0.62));
    S.engineOn = true;
  } else {
    S.engineOn = false;
    if (!S.warning) S.warning = 'FUEL EMPTY — glide her home';
  }
  const thrust = S.engineOn ? S.throttle : 0;

  // Airspeed: thrust against drag, gravity along the flight path, brakes.
  const drag = 0.00042 * S.speed * S.speed + (S.onGround ? 0.012 * S.speed : 0);
  let accel = thrust * 15.5 - drag - Math.sin(S.pitch) * 9.8;
  if (input.brake) accel -= S.onGround ? 9 : 4.5;
  S.speed = clamp(S.speed + accel * dt, 0, 118);

  // Controls bite harder with airspeed; the nose drops in a stall.
  const authority = clamp(S.speed / 46, 0, 1);
  S.stall = !S.onGround && S.speed < 34;
  const targetRoll = input.roll * 1.05 * authority;
  S.roll += (targetRoll - S.roll) * Math.min(1, dt * 3.4);
  let pitchRate = input.pitch * 0.62 * authority;
  if (S.stall) pitchRate -= 0.55;
  if (S.onGround && S.speed < 36) pitchRate = Math.min(pitchRate, 0);
  S.pitch = clamp(S.pitch + pitchRate * dt, -0.62, 0.58);
  if (S.onGround) S.pitch = clamp(S.pitch, -0.02, S.speed > 36 ? 0.3 : 0.02);

  // Banked turn plus a whisper of crosswind on the harder settings.
  if (!S.onGround) S.heading += Math.tan(S.roll) * 9.8 / Math.max(S.speed, 30) * dt;
  const windX = diff.wind * Math.sin(S.time * 0.05);

  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  const climb = Math.sin(S.pitch) * S.speed;
  // On the roll the wing only lifts her once she is fast and rotated.
  S.vy = S.onGround && S.speed < 37 ? 0
    : climb - (S.stall ? (34 - S.speed) * 0.55 : 0);
  if (agl > 9) S.airborneLatch = true;
  S.x += (fx * Math.cos(S.pitch) * S.speed + (S.onGround ? 0 : windX)) * dt;
  S.z += fz * Math.cos(S.pitch) * S.speed * dt;
  S.y += S.vy * dt;
  if (S.y > WORLD.ceiling) { S.y = WORLD.ceiling; S.pitch = Math.min(S.pitch, 0); }

  checkRingPass();
  checkTouchdown(ground);
}

let prevRingSide = null;
function checkRingPass() {
  if (S.ringIndex >= RING_COURSE.length) { prevRingSide = null; return; }
  const ring = RING_COURSE[S.ringIndex];
  const face = ringFacing(S.ringIndex);
  const side = (S.x - ring.x) * face.x + (S.z - ring.z) * face.z;
  if (prevRingSide !== null && prevRingSide < 0 && side >= 0 && !S.onGround) {
    // Where in the ring's disc did we cross? Centre hits score most.
    const px = -face.z, pz = face.x;
    const lateral = (S.x - ring.x) * px + (S.z - ring.z) * pz;
    const vertical = S.y - ring.y;
    const off = Math.hypot(lateral, vertical);
    const radius = DIFFICULTY[S.difficulty].ringRadius;
    if (off <= radius) {
      const accuracy = 1 - off / radius;
      const points = Math.round((400 + 600 * accuracy) * DIFFICULTY[S.difficulty].scoreMul);
      S.ringScore += points;
      S.ringHits.push({ label: ring.label, points, accuracy });
      S.message = ring.label + '  +' + points + (accuracy > 0.8 ? '  — dead centre!' : '');
      S.messageUntil = S.time + 3.2;
      S.ringIndex++;
      if (window.SKY_AUDIO) SKY_AUDIO.ring(accuracy);
      if (S.ringIndex >= RING_COURSE.length) {
        S.message = 'All rings clear — land on runway 36';
        S.messageUntil = S.time + 5;
      }
    } else if (off <= radius * 2.1) {
      S.message = 'Missed the ' + ring.label + ' — circle back';
      S.messageUntil = S.time + 3.2;
      if (window.SKY_AUDIO) SKY_AUDIO.miss();
    }
  }
  prevRingSide = side;
}

function checkTouchdown(ground) {
  const floorY = ground + 2.2;
  if (S.y > floorY) return;
  const sink = S.vy;
  const wasAirborne = S.airborneLatch === true;
  S.y = floorY;
  if (!wasAirborne) { S.vy = 0; return; }
  S.airborneLatch = false;
  const onStrip = onRunway(S.x, S.z);
  const headingErr = Math.abs(((headingDeg() - 360 + 540) % 360) - 180);
  const gentle = sink > -7.5 && S.speed < 78 && Math.abs(S.roll) < 0.5;
  if (!gentle || (ground <= 0.5 && !onStrip)) {
    return crashLanding(sink, onStrip);
  }
  if (onStrip && S.ringIndex >= RING_COURSE.length) {
    return finishLanding(sink, headingErr);
  }
  // A safe but early touchdown: roll out, turn around, take off again.
  S.vy = 0; S.pitch = 0; S.roll *= 0.4; S.shake = Math.max(S.shake, 0.25);
  if (S.speed < 20 && S.messageUntil < S.time) {
    S.message = onStrip ? 'Down safely — the circuit is not finished yet'
                        : 'Rough field landing — throttle up to fly out';
    S.messageUntil = S.time + 4;
  }
}

function finishLanding(sink, headingErr) {
  const centre = clamp(1 - Math.abs(S.x) / WORLD.runway.halfWidth, 0, 1);
  const softness = clamp(1 - Math.abs(sink) / 7.5, 0, 1);
  const speedScore = clamp(1 - Math.max(0, S.speed - 42) / 36, 0, 1);
  const landingPoints = Math.round((centre * 500 + softness * 600 + speedScore * 400)
    * DIFFICULTY[S.difficulty].scoreMul);
  const fuelPoints = Math.round(S.fuel * 9 * DIFFICULTY[S.difficulty].scoreMul);
  const timePoints = Math.max(0, Math.round((300 - S.flightTime) * 4));
  const total = S.ringScore + landingPoints + fuelPoints + timePoints;
  const grade = total > 9500 ? 'S — Sky Captain' : total > 7800 ? 'A — Ace of the Coast'
    : total > 6000 ? 'B — Smooth Operator' : total > 4200 ? 'C — Safe Pair of Hands'
    : 'D — Walked Away From It';
  S.result = {
    kind: 'landed', grade, total, landingPoints, fuelPoints, timePoints,
    sink, centre, headingErr, time: S.flightTime, fuelLeft: S.fuel,
  };
  S.screen = 'landed';
  S.best = Math.max(S.best, total);
  if (window.SKY_AUDIO) SKY_AUDIO.fanfare();
}

function crashLanding(sink, onStrip) {
  S.result = {
    kind: 'crashed',
    reason: S.fuel <= 0 && !S.engineOn ? 'Out of fuel, and the glide ran out'
      : sink <= -7.5 ? 'Came down far too hard'
      : S.speed >= 78 ? 'Touched down far too fast'
      : onStrip ? 'The gear folded on the strip' : 'The terrain won that one',
    rings: S.ringIndex, score: S.ringScore, time: S.flightTime,
  };
  S.screen = 'crashed';
  S.shake = 1;
  if (window.SKY_AUDIO) SKY_AUDIO.crash();
}
