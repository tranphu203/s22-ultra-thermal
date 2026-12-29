import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempToRGB } from '../src/constants.js';
import { ThermalSimulation } from '../src/thermal-engine.js';
import { formatTelemetryCSV, formatTelemetryJSON } from '../src/export.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('tempToRGB clamps below 20C and above 58C and interpolates mid-range', () => {
  assert.deepEqual(tempToRGB(5), [11, 13, 61]);
  assert.deepEqual(tempToRGB(20), [11, 13, 61]);
  assert.deepEqual(tempToRGB(58), [255, 255, 255]);
  assert.deepEqual(tempToRGB(99), [255, 255, 255]);

  const mid = tempToRGB(39);
  assert.ok(mid[0] > 180 && mid[0] < 245, `Unexpected mid red channel: ${mid[0]}`);
});

test('formatTelemetryCSV generates valid UTF-8 BOM CSV for single and compare modes', () => {
  const simA = new ThermalSimulation({ preset: 'genshin', rng: () => 0.5 });
  const simB = new ThermalSimulation({ preset: 'genshin', soc: 'exynos2200', rng: () => 0.5 });
  for (let i = 0; i < 60; i++) {
    simA.step(0.1);
    simB.step(0.1);
  }

  const singleCsv = formatTelemetryCSV(simA);
  assert.ok(singleCsv.startsWith('\uFEFFtime_s,skin_max_c,'));
  const singleLines = singleCsv.trim().split('\r\n');
  assert.equal(singleLines.length, simA.exportSamples.length + 1);

  const compareCsv = formatTelemetryCSV(simA, simB, {
    labelA: 'A: SD 8 Gen 1',
    labelB: 'B: Exynos 2200'
  });
  assert.ok(compareCsv.includes('delta_skin_b_minus_a_c'));
  const compareLines = compareCsv.trim().split('\r\n');
  assert.equal(compareLines.length, simA.exportSamples.length + 1);
});

test('formatTelemetryJSON outputs valid structured payload with config, samples, and events', () => {
  const simA = new ThermalSimulation({ preset: 'genshin', rng: () => 0.5 });
  const simB = new ThermalSimulation({ preset: 'genshin', soc: 'exynos2200', rng: () => 0.5 });
  for (let i = 0; i < 30; i++) {
    simA.step(0.1);
    simB.step(0.1);
  }

  const parsed = JSON.parse(formatTelemetryJSON(simA, simB, {
    scenario: 'soc',
    labelA: 'SD 8 Gen 1',
    labelB: 'Exynos 2200'
  }));
  assert.equal(parsed.schemaVersion, '2.0.0');
  assert.equal(parsed.mode, 'compare');
  assert.equal(parsed.scenario, 'soc');
  assert.equal(parsed.primary.config.soc, 'sd8g1');
  assert.equal(parsed.secondary.config.soc, 'exynos2200');
  assert.ok(parsed.primary.samples.length > 1);
  assert.ok(parsed.secondary.samples.length > 1);
});

test('standalone bundle is in sync, self-contained, and passes syntax verification', () => {
  const checkScript = path.join(ROOT, 'scripts/build-standalone.mjs');
  execFileSync(process.execPath, [checkScript, '--check'], { cwd: ROOT, stdio: 'pipe' });

  const standalonePath = path.join(ROOT, 's22-ultra-thermal-sim.html');
  const html = fs.readFileSync(standalonePath, 'utf8');

  assert.doesNotMatch(html, /href=["']\.\/styles\//, 'Standalone HTML must not reference external ./styles/');
  assert.doesNotMatch(html, /src=["']\.\/src\//, 'Standalone HTML must not reference external ./src/');
  assert.match(html, /<style>[\s\S]+<\/style>/, 'Standalone HTML must inline CSS');

  const scriptMatch = html.match(/<script>([\s\S]+)<\/script>/);
  assert.ok(scriptMatch, 'Standalone HTML must contain inline <script>');
  assert.doesNotThrow(() => {
    new vm.Script(scriptMatch[1], { filename: 's22-ultra-thermal-sim.html' });
  });
});
