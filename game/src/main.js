'use strict';
/* SKYLANE boot: canvas, keyboard + mouse input, procedural WebAudio engine,
   the main loop, title-screen autopilot and deterministic screenshot poses. */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  VIEW.w = canvas.width;
  VIEW.h = canvas.height;
  VIEW.cx = VIEW.w / 2;
  VIEW.cy = VIEW.h * 0.46;
  VIEW.f = VIEW.h * 0.98;
}
addEventListener('resize', resize);
resize();

try { S.best = Number(localStorage.getItem('skylane-best')) || 0; } catch (e) { S.best = 0; }
function saveBest() {
  try { localStorage.setItem('skylane-best', String(S.best)); } catch (e) { /* private mode */ }
}

/* ---------------- procedural audio ---------------- */
const SKY_AUDIO = (() => {
  let ac = null, engineOsc = null, engineGain = null, windGain = null, master = null;
  function ensure() {
    if (ac || S.muted) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = 0.55;
      master.connect(ac.destination);
      engineOsc = ac.createOscillator();
      engineOsc.type = 'sawtooth';
      const engineFilter = ac.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ac.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(master);
      engineOsc.start();
      const noiseLen = ac.sampleRate * 2;
      const buffer = ac.createBuffer(1, noiseLen, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
      const wind = ac.createBufferSource();
      wind.buffer = buffer;
      wind.loop = true;
      const windFilter = ac.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 900;
      windGain = ac.createGain();
      windGain.gain.value = 0;
      wind.connect(windFilter).connect(windGain).connect(master);
      wind.start();
    } catch (e) { ac = null; }
  }
  function tone(freq, at, dur, type, vol) {
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const t = ac.currentTime + at;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol || 0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  return {
    ensure,
    update() {
      if (!ac) return;
      const flying = S.screen === 'flying';
      const rpm = S.engineOn ? 46 + S.throttle * 88 : 0;
      engineOsc.frequency.setTargetAtTime(rpm, ac.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(flying && S.engineOn ? 0.05 + S.throttle * 0.075 : 0,
        ac.currentTime, 0.12);
      windGain.gain.setTargetAtTime(flying ? clamp((S.speed - 30) / 900, 0, 0.11) : 0,
        ac.currentTime, 0.2);
    },
    ring(accuracy) {
      spawnRingBurst();
      tone(accuracy > 0.8 ? 1320 : 990, 0, 0.34, 'sine', 0.26);
      tone(accuracy > 0.8 ? 1980 : 1485, 0.09, 0.42, 'sine', 0.2);
    },
    miss() { tone(220, 0, 0.3, 'triangle', 0.18); tone(174, 0.12, 0.36, 'triangle', 0.16); },
    crash() {
      tone(64, 0, 0.7, 'sawtooth', 0.4);
      tone(41, 0.05, 0.9, 'square', 0.3);
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.55, 'triangle', 0.24));
      tone(1319, 0.6, 0.9, 'sine', 0.2);
    },
    toggleMute() {
      S.muted = !S.muted;
      if (master) master.gain.value = S.muted ? 0 : 0.55;
      if (!S.muted) ensure();
    },
  };
})();
window.SKY_AUDIO = SKY_AUDIO;

/* ---------------- input ---------------- */
const keys = new Set();
const mouse = { down: false, steerX: 0, steerY: 0, lastX: 0, lastY: 0 };
function startFlight() {
  SKY_AUDIO.ensure();
  resetFlight(S.difficulty);
  prevRingSide = null;
  S.camera = 'chase';
  statusEl.textContent = 'Flight started. Throttle up with Shift, rotate at 75 knots.';
}
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  if (k === '1' || k === '2' || k === '3') {
    if (S.screen === 'title' || S.screen === 'landed' || S.screen === 'crashed') {
      S.difficulty = Number(k);
    }
  }
  if (k === 'enter') {
    if (S.screen === 'title' || S.screen === 'landed' || S.screen === 'crashed') startFlight();
    else if (S.screen === 'paused') S.screen = 'flying';
  }
  if (k === 'p' || k === 'escape') {
    if (S.screen === 'flying') S.screen = 'paused';
    else if (S.screen === 'paused') S.screen = 'flying';
  }
  if (k === 'c' && (S.screen === 'flying' || S.screen === 'paused')) {
    S.camera = S.camera === 'chase' ? 'cockpit' : 'chase';
    S.message = S.camera === 'cockpit' ? 'Cockpit view' : 'Chase view';
    S.messageUntil = S.time + 1.6;
  }
  if (k === 'm') SKY_AUDIO.toggleMute();
  if (k === 'r' && S.screen !== 'title') startFlight();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', e => {
  SKY_AUDIO.ensure();
  if (S.screen === 'title') {
    // Clicking a difficulty card selects it; anywhere else takes off.
    const cardH = Math.min(VIEW.h * 0.37, 252);
    const cardY = VIEW.h - cardH - VIEW.h * 0.045;
    const cardW = Math.min(760, VIEW.w * 0.86);
    const cardX = VIEW.w / 2 - cardW / 2;
    const px = e.clientX * (VIEW.w / innerWidth), py = e.clientY * (VIEW.h / innerHeight);
    if (py > cardY + 144 && py < cardY + 190) {
      for (let n = 1; n <= 3; n++) {
        const bx = cardX + cardW * 0.06 + (n - 1) * cardW * 0.295;
        if (px > bx && px < bx + cardW * 0.27) { S.difficulty = n; return; }
      }
    }
    startFlight();
    return;
  }
  if (S.screen === 'landed' || S.screen === 'crashed') { saveBest(); startFlight(); return; }
  mouse.down = true;
  mouse.lastX = e.clientX;
  mouse.lastY = e.clientY;
});
addEventListener('pointermove', e => {
  if (!mouse.down) return;
  mouse.steerX = clamp(mouse.steerX + (e.clientX - mouse.lastX) / 130, -1, 1);
  mouse.steerY = clamp(mouse.steerY + (mouse.lastY - e.clientY) / 130, -1, 1);
  mouse.lastX = e.clientX;
  mouse.lastY = e.clientY;
});
addEventListener('pointerup', () => { mouse.down = false; });
addEventListener('wheel', e => {
  if (S.screen === 'flying') S.throttle = clamp(S.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: true });

function readInput(dt) {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has('arrowup') || keys.has('w')) pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('shift')) throttleDelta += 1;
  if (keys.has('control')) throttleDelta -= 1;
  if (mouse.down) {
    roll += mouse.steerX;
    pitch += mouse.steerY;
  } else {
    mouse.steerX *= Math.pow(0.001, dt);
    mouse.steerY *= Math.pow(0.001, dt);
  }
  return {
    pitch: clamp(pitch, -1, 1),
    roll: clamp(roll, -1, 1),
    throttleDelta,
    brake: keys.has(' '),
  };
}

/* ---------------- title autopilot + screenshot poses ---------------- */
function titleAutopilot() {
  const t = S.time * 0.045;
  const cx = -150, cz = 2250, radius = 980;
  S.x = cx + Math.sin(t) * radius;
  S.z = cz + Math.cos(t) * radius;
  S.y = 400 + Math.sin(S.time * 0.16) * 46;
  S.heading = t + Math.PI / 2 + Math.PI;
  S.roll = -0.34;
  S.pitch = 0.03;
  S.speed = 76;
  S.throttle = 0.68;
  S.fuel = 82;
  S.ringIndex = 1;
  S.ringScore = 0;
}
function poseShot(name) {
  S.time = 12.4;
  if (name === 'title') {
    S.screen = 'title';
    S.x = -880; S.y = 370; S.z = 430;
    S.heading = 36 * DEG; S.roll = -0.24; S.pitch = 0.04;
    S.speed = 76; S.throttle = 0.68; S.fuel = 82; S.ringIndex = 1;
  } else if (name === 'flight') {
    S.screen = 'flying';
    S.x = -46; S.y = 224; S.z = 588;
    S.heading = Math.atan2(0 - S.x, 1150 - S.z);
    S.roll = 0.13; S.pitch = 0.02;
    S.speed = 74; S.throttle = 0.82; S.fuel = 94;
    S.ringIndex = 0; S.ringScore = 0; S.flightTime = 26;
    S.message = 'Departure Gate — climb out over the fields';
    S.messageUntil = S.time + 99;
  } else if (name === 'cockpit') {
    S.screen = 'flying';
    S.camera = 'cockpit';
    S.x = -438; S.y = 292; S.z = 1715;
    S.heading = Math.atan2(-760 - S.x, 2050 - S.z);
    S.roll = -0.18; S.pitch = 0.02;
    S.speed = 79; S.throttle = 0.78; S.fuel = 74;
    S.ringIndex = 1; S.ringScore = 1480; S.flightTime = 63;
    S.message = 'Cliffside Ring ahead — line her up';
    S.messageUntil = S.time + 99;
  } else if (name === 'landing') {
    S.screen = 'flying';
    S.x = 7; S.y = 84; S.z = -655;
    S.heading = 1.5 * DEG; S.roll = 0.05; S.pitch = -0.055;
    S.speed = 45; S.throttle = 0.30; S.fuel = 33;
    S.ringIndex = 8; S.ringScore = 7240; S.flightTime = 171;
    S.message = 'All rings clear — land on runway 36';
    S.messageUntil = S.time + 99;
  }
}
if (SHOT) poseShot(SHOT);

/* ---------------- main loop ---------------- */
let lastStamp = performance.now();
let statusTimer = 0;
function frame(stamp) {
  requestAnimationFrame(frame);
  const dt = SHOT ? 0 : clamp((stamp - lastStamp) / 1000, 0, 0.05);
  lastStamp = stamp;
  if (!SHOT) S.time += dt;
  if (S.screen === 'title' && !SHOT) titleAutopilot();
  if (S.screen === 'flying' && dt > 0) {
    stepFlight(dt, readInput(dt));
    if (S.fuel > 0 && S.warning.startsWith('FUEL')) S.warning = '';
    if (S.screen === 'landed' || S.screen === 'crashed') saveBest();
  }
  SKY_AUDIO.update();
  drawScene(ctx, Math.max(dt, 0.001));
  drawHud(ctx);
  statusTimer -= dt;
  if (statusTimer <= 0 && S.screen === 'flying') {
    statusTimer = 2.5;
    statusEl.textContent = `Altitude ${Math.round(S.y * 3.281)} feet, speed ${Math.round(S.speed * 1.6)} knots, ` +
      `heading ${headingDeg()} degrees, ring ${Math.min(S.ringIndex + 1, 8)} of 8.`;
  }
}
requestAnimationFrame(frame);

/* Exposed for play-testing in a console; not used by the game itself. */
window.SKYLANE = { S, resetFlight, startFlight, terrainHeight, RING_COURSE };
