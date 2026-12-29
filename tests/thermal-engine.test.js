import test from 'node:test';
import assert from 'node:assert/strict';
import { ThermalSimulation } from '../src/thermal-engine.js';
import { NX, CELL_COUNT, HISTORY_INTERVAL } from '../src/constants.js';

const deterministicRng = () => 0.5;

function advance(sim, seconds, dt = 0.05) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
  }
}

test('initializes grid at ambient temp with all 8 hardware zones', () => {
  const sim = new ThermalSimulation({ ambient: 25, rng: deterministicRng });
  assert.equal(sim.temp.length, CELL_COUNT);

  const zonesSeen = new Set();
  for (let i = 0; i < CELL_COUNT; i++) {
    assert.equal(sim.temp[i], 25);
    zonesSeen.add(sim.zoneId[i]);
  }
  assert.deepEqual([...zonesSeen].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(sim.state.tSkinMax, 25);
  assert.equal(sim.state.tSkinAvg, 25);
  assert.equal(sim.state.tBattery, 25);
});

test('heats realistically under Genshin Max with valid temperature hierarchy', () => {
  const sim = new ThermalSimulation({ preset: 'genshin', ambient: 27, rng: deterministicRng });
  advance(sim, 30);

  assert.ok(sim.state.tSkinAvg > 27, `Expected tSkinAvg > 27, got ${sim.state.tSkinAvg}`);
  assert.ok(sim.state.tSkinMax > sim.state.tSkinAvg, 'Hotspot should exceed average skin temp');
  assert.ok(sim.state.tSocJunction > sim.state.tSkinMax, 'SoC junction should exceed skin temp');
});

test('LTPO 48Hz branch triggers when skin temperature exceeds effectiveLimit + 6.0C', () => {
  const sim = new ThermalSimulation({
    preset: 'overload',
    gosEnabled: false,
    shutdownEnabled: false,
    thermalLimit: 38.0,
    ambient: 36,
    thickCase: true,
    charging: true,
    rng: deterministicRng
  });

  let saw60Hz = false;
  let saw48Hz = false;
  for (let i = 0; i < 600; i++) {
    sim.step(0.1);
    if (sim.state.refreshHz === 60) saw60Hz = true;
    if (sim.state.refreshHz === 48) {
      saw48Hz = true;
      assert.ok(sim.state.tSkinMax > 44.0, '48Hz should trigger only after exceeding limit + 6.0C');
      break;
    }
  }
  assert.ok(saw60Hz, 'Expected intermediate step-down to 60Hz');
  assert.ok(saw48Hz, 'Expected LTPO step-down to 48Hz (regression check for dead branch)');
});

test('SoC zone display label updates dynamically between SD 8 Gen 1 and Exynos 2200', () => {
  const sim = new ThermalSimulation({ soc: 'sd8g1', rng: deterministicRng });
  assert.match(sim.getZoneName(2), /Snapdragon 8 Gen 1/);

  sim.applyConfig({ soc: 'exynos2200' });
  assert.match(sim.getZoneName(2), /Exynos 2200/);
});

test('Peltier cooling effectiveness degrades realistically through thick case', () => {
  const makeWarmSim = (cooler, thickCase) => {
    const sim = new ThermalSimulation({
      preset: 'idle',
      ambient: 27,
      cooler,
      thickCase,
      rng: deterministicRng
    });
    sim.temp.fill(46);
    sim.state.tSkinMax = 46;
    sim.state.tSkinAvg = 46;
    sim.state.tBattery = 46;
    return sim;
  };

  const peltierBare = makeWarmSim(true, false);
  const peltierCase = makeWarmSim(true, true);
  const passiveCase = makeWarmSim(false, true);

  advance(peltierBare, 20);
  advance(peltierCase, 20);
  advance(passiveCase, 20);

  assert.ok(
    peltierBare.state.tSkinAvg < peltierCase.state.tSkinAvg,
    `Bare Peltier (${peltierBare.state.tSkinAvg.toFixed(2)}) should cool faster than Peltier+Case (${peltierCase.state.tSkinAvg.toFixed(2)})`
  );
  assert.ok(
    peltierCase.state.tSkinAvg < passiveCase.state.tSkinAvg,
    `Peltier+Case (${peltierCase.state.tSkinAvg.toFixed(2)}) should still cool faster than passive Case (${passiveCase.state.tSkinAvg.toFixed(2)})`
  );
});

test('GOS ON throttles earlier and maintains lower skin temperature than GOS OFF', () => {
  const gosOn = new ThermalSimulation({
    preset: 'stress',
    gosEnabled: true,
    thermalLimit: 46,
    shutdownEnabled: false,
    rng: deterministicRng
  });
  const gosOff = new ThermalSimulation({
    preset: 'stress',
    gosEnabled: false,
    thermalLimit: 46,
    shutdownEnabled: false,
    rng: deterministicRng
  });

  advance(gosOn, 45);
  advance(gosOff, 45);

  assert.ok(gosOn.state.tSkinMax < gosOff.state.tSkinMax, 'GOS ON should run cooler than GOS OFF');
  assert.ok(gosOn.state.throttleFactor < gosOff.state.throttleFactor, 'GOS ON should throttle more aggressively');
});

test('Exynos 2200 runs hotter with lower sustained FPS than Snapdragon 8 Gen 1', () => {
  const sd = new ThermalSimulation({
    preset: 'stress',
    soc: 'sd8g1',
    gosEnabled: false,
    thermalLimit: 48,
    targetFps: 120,
    shutdownEnabled: false,
    rng: deterministicRng
  });
  const ex = new ThermalSimulation({
    preset: 'stress',
    soc: 'exynos2200',
    gosEnabled: false,
    thermalLimit: 48,
    targetFps: 120,
    shutdownEnabled: false,
    rng: deterministicRng
  });

  advance(sd, 35);
  advance(ex, 35);

  assert.ok(ex.state.tSocJunction > sd.state.tSocJunction, 'Exynos should run hotter at junction');
  assert.ok(ex.state.actualFps < sd.state.actualFps, 'Exynos should deliver lower FPS under sustained stress');
});

test('enforces workload FPS caps for YouTube (60) and Camera 8K (30)', () => {
  const yt = new ThermalSimulation({ preset: 'youtube', targetFps: 120, rng: deterministicRng });
  const cam = new ThermalSimulation({ preset: 'camera8k', targetFps: 120, rng: deterministicRng });

  advance(yt, 5);
  advance(cam, 5);

  assert.ok(yt.state.actualFps <= 60.01, `YouTube exceeded 60 FPS cap: ${yt.state.actualFps}`);
  assert.ok(cam.state.actualFps <= 30.01, `Camera 8K exceeded 30 FPS cap: ${cam.state.actualFps}`);
});

test('custom workload slider adjusts heat generation proportionally', () => {
  const low = new ThermalSimulation({ preset: 'custom', customSocW: 2.0, rng: deterministicRng });
  const high = new ThermalSimulation({ preset: 'custom', customSocW: 14.0, shutdownEnabled: false, rng: deterministicRng });

  advance(low, 25);
  advance(high, 25);

  assert.ok(high.state.tSkinMax > low.state.tSkinMax + 8, '14W custom load should heat much more than 2W');
});

test('fast-charge thermal guard pauses on overheat and resumes after cooling', () => {
  const sim = new ThermalSimulation({
    preset: 'overload',
    charging: true,
    gosEnabled: false,
    shutdownEnabled: false,
    thermalLimit: 50,
    ambient: 32,
    rng: deterministicRng
  });

  let paused = false;
  for (let i = 0; i < 600; i++) {
    sim.step(0.1);
    if (sim.state.chargingPaused) {
      paused = true;
      break;
    }
  }
  assert.ok(paused, 'Charging should pause when battery/skin exceeds thermal threshold');

  // Switch to idle with Peltier in cool room until charge resumes
  sim.applyConfig({ preset: 'idle', ambient: 20, cooler: true });
  let resumed = false;
  for (let i = 0; i < 900; i++) {
    sim.step(0.1);
    if (!sim.state.chargingPaused) {
      resumed = true;
      break;
    }
  }
  assert.ok(resumed, 'Charging should resume once cooled below hysteresis thresholds');
});

test('emergency thermal shutdown cuts power and enforces reboot guard until cooled', () => {
  const sim = new ThermalSimulation({
    preset: 'overload',
    gosEnabled: false,
    shutdownEnabled: true,
    thermalLimit: 53,
    thickCase: true,
    charging: true,
    ambient: 36,
    rng: deterministicRng
  });

  let triggered = false;
  for (let i = 0; i < 1200; i++) {
    sim.step(0.1);
    if (sim.state.isShutdown) {
      triggered = true;
      break;
    }
  }
  assert.ok(triggered, 'Expected emergency thermal shutdown under extreme burn-in');
  assert.equal(sim.state.totalWatts, 0);
  assert.equal(sim.state.actualFps, 0);

  // Immediately attempting reboot must fail while hot
  const blocked = sim.tryPowerOn();
  assert.equal(blocked.ok, false);
  assert.equal(sim.state.isShutdown, true);

  // Cool device below thresholds and retry reboot
  sim.applyConfig({ ambient: 20, cooler: true, thickCase: false });
  advance(sim, 120, 0.2);
  const allowed = sim.tryPowerOn();
  assert.equal(allowed.ok, true);
  assert.equal(sim.state.isShutdown, false);
});

test('maintains numerical stability at 5x speed dt and exact 0.6s history cadence', () => {
  const sim = new ThermalSimulation({ preset: 'overload', shutdownEnabled: false, rng: deterministicRng });
  for (let i = 0; i < 80; i++) {
    sim.step(0.25); // 5x speed with max frame step 0.05s
  }

  for (let i = 0; i < CELL_COUNT; i++) {
    assert.ok(Number.isFinite(sim.temp[i]), `Cell ${i} became non-finite`);
  }
  assert.ok(Number.isFinite(sim.state.tSocJunction));
  assert.ok(sim.history.length >= 30);

  for (let i = 1; i < sim.history.length; i++) {
    const dtSample = sim.history[i].time - sim.history[i - 1].time;
    assert.ok(
      Math.abs(dtSample - HISTORY_INTERVAL) < 0.02,
      `Expected ~${HISTORY_INTERVAL}s between samples, got ${dtSample}`
    );
  }
});

test('reset restores telemetry, battery, shutdown flag, and history cleanly', () => {
  const sim = new ThermalSimulation({ preset: 'stress', ambient: 24, rng: deterministicRng });
  advance(sim, 20);
  assert.ok(sim.state.simTime > 19);
  assert.ok(sim.exportSamples.length > 5);

  sim.reset(true);
  assert.equal(sim.state.simTime, 0);
  assert.equal(sim.state.tSkinMax, 24);
  assert.equal(sim.state.batteryPct, 84.0);
  assert.equal(sim.state.isShutdown, false);
  assert.equal(sim.history.length, 1);
  assert.equal(sim.exportSamples.length, 1);
  assert.equal(sim.events.length, 1);
});

test('rear-view hardware layout places Camera top-left, SoC upper-right, S-Pen bottom-right, and Battery left-center', () => {
  const sim = new ThermalSimulation({ rng: deterministicRng });
  const cellAt = (x, y) => y * NX + x;

  assert.equal(sim.zoneId[cellAt(4, 8)], 3, 'Camera should be at top-left (4, 8)');
  assert.equal(sim.zoneId[cellAt(15, 11)], 2, 'SoC should be at upper-right (15, 11)');
  assert.equal(sim.zoneId[cellAt(21, 33)], 7, 'S-Pen silo should be at bottom-right (21, 33) on rear view');
  assert.equal(sim.batMask[cellAt(6, 30)], 1, 'Battery should occupy left-center (6, 30)');
});

test('multi-layer stack-up preserves SoC evaporator conductivity and battery capacitance beneath Vapor Chamber', () => {
  const sim = new ThermalSimulation({ vaporChamberEnabled: true, rng: deterministicRng });
  const cellAt = (x, y) => y * NX + x;

  const socIdx = cellAt(15, 11);
  assert.equal(sim.socMask[socIdx], 1);
  assert.equal(sim.vcMask[socIdx], 1);
  assert.ok(sim.kCond[socIdx] > 2.0, `Expected high kCond over SoC evaporator, got ${sim.kCond[socIdx]}`);

  const overlapIdx = cellAt(10, 28);
  assert.equal(sim.batMask[overlapIdx], 1);
  assert.equal(sim.vcMask[overlapIdx], 1);
  assert.ok(sim.cap[overlapIdx] >= 2.15, `Expected preserved battery capacitance >= 2.15 under VC, got ${sim.cap[overlapIdx]}`);
});

test('2-phase Vapor Chamber lowers peak skin temperature >= 3C and spreads heat to battery vs no VC', () => {
  const withVc = new ThermalSimulation({
    preset: 'genshin',
    vaporChamberEnabled: true,
    gosEnabled: true,
    thermalLimit: 43,
    ambient: 27,
    rng: deterministicRng
  });
  const noVc = new ThermalSimulation({
    preset: 'genshin',
    vaporChamberEnabled: false,
    gosEnabled: true,
    thermalLimit: 43,
    ambient: 27,
    rng: deterministicRng
  });

  advance(withVc, 60);
  advance(noVc, 60);

  const skinDelta = noVc.state.tSkinMax - withVc.state.tSkinMax;
  const batSpread = withVc.state.tBattery - noVc.state.tBattery;
  assert.ok(skinDelta >= 3.0, `Expected VC to lower peak skin temp by >= 3.0C, got ${skinDelta.toFixed(2)}C`);
  assert.ok(batSpread > 1.0, `Expected VC to spread heat into battery (> 1.0C warmer than no-VC), got ${batSpread.toFixed(2)}C`);
});

test('battery cells overlapped by Vapor Chamber still generate internal heat during 45W charging', () => {
  const sim = new ThermalSimulation({
    preset: 'idle',
    charging: true,
    ambient: 27,
    vaporChamberEnabled: true,
    rng: deterministicRng
  });
  advance(sim, 25);

  const overlapIdx = 28 * NX + 10;
  const bareBatIdx = 30 * NX + 6;
  assert.equal(sim.batMask[overlapIdx], 1);
  assert.equal(sim.vcMask[overlapIdx], 1);
  assert.ok(sim.temp[overlapIdx] > 27.3, `Expected overlapped battery+VC cell to warm under 45W charge, got ${sim.temp[overlapIdx]}`);
  assert.ok(sim.temp[bareBatIdx] > 27.3, `Expected non-overlapped battery cell to warm under 45W charge, got ${sim.temp[bareBatIdx]}`);
});

