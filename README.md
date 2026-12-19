# best-flight-game-20261219-1200-entry

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Auuuaa/best-flight-game-20261219-1200-entry/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Auuuaa/best-flight-game-20261219-1200-entry/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**SKYLANE — Ember Coast Run.** A complete little flight game in one static
page: take off from runway 36 in the cream-and-crimson Emberwing, thread eight
glowing rings around the Ember Coast — sea cliffs and a lighthouse, a river
mouth, a high mountain pass, the towers of Harbour City — then come back and
land her home for a graded score. Chase and cockpit cameras, lit analogue
instruments, speed/altitude tapes, heading ribbon, chart minimap, three
difficulties with wind and fuel pressure, procedural engine/wind/chime audio,
stall and fuel warnings, and a landing report card. Pure canvas, no libraries,
no network: everything (terrain, city, clouds, aircraft) is drawn from code.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Or hand the entry in the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How to fly

- **Enter / click** — start. **1 / 2 / 3** — Cadet / Pilot / Captain.
- **← →** roll, **↑ ↓** pitch (or **WASD**); hold and drag the **mouse** to steer, wheel for throttle.
- **Shift / Ctrl** — throttle up/down. Rotate at about 60 kt. **Space** — brake.
- **C** — chase/cockpit camera. **P** — pause. **M** — sound. **R** — restart.
- Centre hits on a ring score most; watch the fuel gauge, mind the stall
  warning, and land soft, centred and slow on runway 36 to top the grade.

---

<sub>Entered on [make.fun](https://make.fun/?ref=j8zsssgk&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
