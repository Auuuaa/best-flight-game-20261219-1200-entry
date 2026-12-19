// SKYLANE — Ember Coast Run, handed in for make.fun's flight-game bounty.
//
// The playable game is the static site under game/ (open game/index.html in a
// desktop browser; it flies fully offline). This program is only the courier:
// it copies game/ and screenshots/ into the output directory and writes
// dossier.json beside them with the kit's vendored library, unchanged.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** Where the hand-in goes: the grader's /output, an override for local runs,
 *  or — if neither is writable — a folder beside this file. Never the cwd:
 *  the grader runs with cwd=/ on a read-only filesystem. */
function pickOutputDir(): string {
  const candidates = [process.env.MAKEFUN_OUTPUT_DIR, '/output', join(repoRoot, 'out')]
    .filter((v): v is string => Boolean(v));
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true });
      return dir;
    } catch {
      // Not writable here; try the next candidate.
    }
  }
  throw new Error('no writable output directory');
}

const outDir = pickOutputDir();

cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The scorer's caps for this competition: dossier text, screenshot count and
// size, and the game/ file budget. Refuse locally rather than at the gate.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`SKYLANE handed in: game/, screenshots/ and dossier.json (${dossier.length} bytes) in ${outDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused: ${err.message}`);
    console.error('Fix the named file (screenshot size/count or game/ budget) and run again.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
