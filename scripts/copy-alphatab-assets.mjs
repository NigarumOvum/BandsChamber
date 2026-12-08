#!/usr/bin/env node

/**
 * Copies alphaTab's versioned font and SoundFont assets from the installed
 * package into `public/alphatab/`.
 *
 * The viewer requests them from `/alphatab/font/` and
 * `/alphatab/soundfont/sonivox.sf2`. They are git-ignored build inputs, so they
 * must exist before `next dev` / `next build` runs (the webpack plugin's asset
 * copy is disabled to keep ~7 MB of binaries out of every compiler pass).
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_DIR = path.join(ROOT_DIR, "public", "alphatab");
const SUBDIRS = ["font", "soundfont"];

const alphaTabDistDir = path.dirname(require.resolve("@coderline/alphatab"));

for (const subdir of SUBDIRS) {
  const sourceDir = path.join(alphaTabDistDir, subdir);
  if (!fs.existsSync(sourceDir)) {
    console.warn(`[alphatab-assets] Missing ${sourceDir}, skipping.`);
    continue;
  }
  const targetDir = path.join(OUTPUT_DIR, subdir);
  fs.mkdirSync(targetDir, { recursive: true });
  let copied = 0;
  for (const file of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (!file.isFile()) continue;
    const source = path.join(sourceDir, file.name);
    const target = path.join(targetDir, file.name);
    const sourceStat = fs.statSync(source);
    const targetStat = fs.existsSync(target) ? fs.statSync(target) : null;
    if (
      targetStat &&
      targetStat.size === sourceStat.size &&
      targetStat.mtimeMs >= sourceStat.mtimeMs
    ) {
      continue;
    }
    fs.copyFileSync(source, target);
    copied += 1;
  }
  console.log(`[alphatab-assets] ${subdir}: ${copied} file(s) copied.`);
}
