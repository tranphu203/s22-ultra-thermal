import {
  NX,
  NY,
  CELL_COUNT,
  HISTORY_INTERVAL,
  MAX_HISTORY,
  MAX_EXPORT_SAMPLES,
  WORKLOADS,
  SOC_PROFILES,
  clamp,
  getZoneDisplayName,
  isVaporChamberCell
} from './constants.js';

export class ThermalSimulation {
  constructor(options = {}) {
    const { rng = Math.random, onEvent = null, ...initialConfig } = options;
    this.rng = rng;
    this.onEvent = onEvent;

    this.config = {
      preset: 'genshin',
      soc: 'sd8g1',
      thermalLimit: 43.0,
      targetFps: 60,
      gosEnabled: true,
      shutdownEnabled: true,
      ambient: 27.0,
      charging: false,
      cooler: false,
      thickCase: false,
      vaporChamberEnabled: true,
      customSocW: 8.5,
      ...initialConfig
    };

    this.state = { ...this.config };

    // Thermal grid typed arrays
    this.temp = new Float32Array(CELL_COUNT);
    this.nextTemp = new Float32Array(CELL_COUNT);
    this.kCond = new Float32Array(CELL_COUNT);
    this.cap = new Float32Array(CELL_COUNT);
    this.zoneId = new Uint8Array(CELL_COUNT);
    this.gradX = new Float32Array(CELL_COUNT);
    this.gradY = new Float32Array(CELL_COUNT);

    // Multi-layer stack-up masks (SoC, 0.4mm SS Vapor Chamber, 5000mAh Battery)
    this.vcMask = new Uint8Array(CELL_COUNT);
    this.batMask = new Uint8Array(CELL_COUNT);
    this.socMask = new Uint8Array(CELL_COUNT);
    this.vcCells = [];

    this.history = [];
    this.exportSamples = [];
    this.events = [];
    this.historyAccum = 0;

    this.buildHardwareGrid();
    this.reset(false);
  }

  buildHardwareGrid() {
    this.vcMask.fill(0);
    this.batMask.fill(0);
    this.socMask.fill(0);
    this.vcCells.length = 0;

    for (let y = 0; y < NY; y++) {
      for (let x = 0; x < NX; x++) {
        const i = y * NX + x;
        const inFrame = (x === 0 || x === NX - 1 || y === 0 || y === NY - 1);
        // Rear-view S22 Ultra layout: cameras top-left, SoC upper-right, battery left-center, S-Pen bottom-right
        const inSPen = (!inFrame && x >= 20 && x <= 22 && y >= 21 && y <= 45);
        const inCam = (!inFrame && x >= 2 && x <= 8 && y >= 3 && y <= 16);
        const inSoc = (!inFrame && x >= 12 && x <= 18 && y >= 8 && y <= 15);
        const inBat = (!inFrame && x >= 3 && x <= 18 && y >= 19 && y <= 39);
        const inChg = (!inFrame && x >= 7 && x <= 16 && y >= 41 && y <= 45);
        const inVc = (!inFrame && this.state.vaporChamberEnabled && isVaporChamberCell(x, y));

        if (inSoc) this.socMask[i] = 1;
        if (inBat) this.batMask[i] = 1;
        if (inVc) {
          this.vcMask[i] = 1;
          this.vcCells.push(i);
        }

        // Base layer: Gorilla Glass Victus+ rear + pyrolytic graphite spreader
        let z = 1;
        let k = 0.55;
        let c = 1.05;

        if (inFrame) {
          z = 0;
          k = 0.88;
          c = 1.25;
        } else if (inSPen) {
          z = 7;
          k = 0.24;
          c = 0.82;
        } else if (inCam) {
          z = 3;
          k = 0.48;
          c = 1.25;
        } else if (inChg) {
          z = 6;
          k = 0.65;
          c = 1.00;
        } else if (inBat) {
          z = 5;
          k = 0.45;
          c = 2.15;
        }

        // Composite stack-up: SoC evaporator + 0.4mm SS Vapor Chamber overlapping Battery without losing battery mass
        if (inSoc) {
          z = 2;
          k = inVc ? 2.35 : 0.72;
          c = 0.68 + (inVc ? 0.10 : 0);
        } else if (inVc) {
          z = 4;
          k = 2.65;
          c = (inBat ? 2.15 : 1.05) + 0.10;
        }

        this.zoneId[i] = z;
        this.kCond[i] = k;
        this.cap[i] = c;
      }
    }
  }

  getConfigSnapshot() {
    return {
      preset: this.state.preset,
      soc: this.state.soc,
      thermalLimit: this.state.thermalLimit,
      targetFps: this.state.targetFps,
      gosEnabled: this.state.gosEnabled,
      shutdownEnabled: this.state.shutdownEnabled,
      ambient: this.state.ambient,
      charging: this.state.charging,
      cooler: this.state.cooler,
      thickCase: this.state.thickCase,
      vaporChamberEnabled: this.state.vaporChamberEnabled,
      customSocW: this.state.customSocW
    };
  }

  applyConfig(patch) {
    Object.assign(this.state, patch);
    Object.assign(this.config, patch);
    if ('vaporChamberEnabled' in patch) {
      this.buildHardwareGrid();
    }
  }

  getEffectiveLimit() {
    return this.state.gosEnabled
      ? Math.min(this.state.thermalLimit, 40.5)
      : this.state.thermalLimit;
  }

  getWorkloadSocPower(wl) {
    return wl.isCustom ? this.state.customSocW : wl.socW;
  }

  getEffectiveDemandFps(wl) {
    if (wl.isCustom) {
      return Math.round(clamp(this.state.targetFps, 30, 120));
    }
    return wl.demandFps;
  }

  getZoneName(zoneIdx) {
    return getZoneDisplayName(zoneIdx, this.state.soc);
  }

  getZoneAvgTemp(zTarget) {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.zoneId[i] === zTarget) {
        sum += this.temp[i];
        count++;
      }
    }
    return count ? sum / count : this.state.ambient;
  }

  getHotspotCell() {
    let maxIdx = 0;
    for (let i = 1; i < CELL_COUNT; i++) {
      if (this.temp[i] > this.temp[maxIdx]) maxIdx = i;
    }
    const x = maxIdx % NX;
    const y = Math.floor(maxIdx / NX);
    return {
      x,
      y,
      index: maxIdx,
      temp: this.temp[maxIdx],
      zone: this.zoneId[maxIdx]
    };
  }

  getCellInfo(x, y) {
    const cx = clamp(Math.floor(x), 0, NX - 1);
    const cy = clamp(Math.floor(y), 0, NY - 1);
    const index = cy * NX + cx;
    const zone = this.zoneId[index];
    return {
      x: cx,
      y: cy,
      index,
      temp: this.temp[index],
      zone,
      zoneName: this.getZoneName(zone)
    };
  }

  getClockTelemetry() {
    const socP = SOC_PROFILES[this.state.soc] || SOC_PROFILES.sd8g1;
    if (this.state.isShutdown) {
      return { cpuGhz: 0, gpuMhz: 0 };
    }
    return {
      cpuGhz: socP.maxCpu * (0.35 + 0.65 * this.state.throttleFactor),
      gpuMhz: Math.round(socP.maxGpu * (0.30 + 0.70 * this.state.throttleFactor))
    };
  }

  emitEvent(message, level = 'info') {
    const entry = {
      time: this.state.simTime,
      message,
      level
    };
    this.events.push(entry);
    if (this.events.length > 200) {
      this.events.shift();
    }
    if (typeof this.onEvent === 'function') {
      this.onEvent(entry);
    }
  }

  reset(emitResetLog = true) {
    const amb = this.state.ambient;
    for (let i = 0; i < CELL_COUNT; i++) {
      this.temp[i] = amb;
      this.nextTemp[i] = amb;
      this.gradX[i] = 0;
      this.gradY[i] = 0;
    }

    const wl = WORKLOADS[this.state.preset] || WORKLOADS.genshin;
    const initHz = this.state.preset === 'idle' ? 24 : 120;
    const initFps = Math.min(this.state.targetFps, initHz, wl.maxFps);

    this.state.simTime = 0;
    this.state.isShutdown = false;
    this.state.shutdownTimer = 0;
    this.state.batteryPct = 84.0;
    this.state.chargingPaused = false;

    this.state.tSocJunction = amb + 2;
    this.state.tSkinMax = amb;
    this.state.tSkinAvg = amb;
    this.state.tBattery = amb;

    this.state.throttleFactor = 1.0;
    this.state.actualFps = initFps;
    this.state.frameTimeMs = initFps > 0 ? 1000 / initFps : 0;
    this.state.refreshHz = initHz;
    this.state.brightness = 100;
    this.state.stutterLevel = 0;
    this.state.vcEfficiency = this.state.vaporChamberEnabled ? 0.15 : 0;
    this.state.totalWatts = this.getWorkloadSocPower(wl) + wl.camW + wl.dispW;

    this.state.lastWarnLevel = 0;
    this.state.lastDimState = false;
    this.state.lastChargePaused = false;
    this.state.lastThrottleState = false;

    this.history.length = 0;
    this.exportSamples.length = 0;
    this.events.length = 0;
    this.historyAccum = 0;

    // Seed initial sample at t = 0 so charts & exports start cleanly
    this.pushSample();

    if (emitResetLog) {
      this.emitEvent(`Hệ thống đã làm nguội về ${amb.toFixed(0)}°C. Sẵn sàng thử nghiệm.`, 'info');
    }
  }

  tryPowerOn() {
    if (!this.state.isShutdown) {
      return { ok: true };
    }
    if (this.state.tSkinMax > 48.0 || this.state.tSocJunction > 85.0) {
      const reason = `Máy vẫn còn quá nóng (Vỏ ${this.state.tSkinMax.toFixed(1)}°C / SoC ${this.state.tSocJunction.toFixed(0)}°C). Hãy đợi vỏ ≤ 48°C và SoC ≤ 85°C hoặc bấm Làm mát nhanh.`;
      this.emitEvent(reason, 'warn');
      return { ok: false, reason };
    }

    this.state.isShutdown = false;
    this.state.shutdownTimer = 0;
    this.state.throttleFactor = 0.65;
    this.state.brightness = 75;
    this.state.refreshHz = this.state.preset === 'idle' ? 24 : 60;
    this.state.chargingPaused = false;
    this.state.lastWarnLevel = this.state.tSkinMax >= 45.5 ? 1 : 0;
    this.state.lastDimState = this.state.brightness < 85;
    this.state.lastThrottleState = true;
    this.state.lastChargePaused = false;

    this.emitEvent('Đã khởi động lại Galaxy S22 Ultra ở chế độ bảo vệ nhiệt.', 'info');
    return { ok: true };
  }

  step(dt) {
    const safeDt = Math.max(0, dt);
    if (safeDt === 0) return;

    this.state.simTime += safeDt;

    const wl = WORKLOADS[this.state.preset] || WORKLOADS.genshin;
    const socP = SOC_PROFILES[this.state.soc] || SOC_PROFILES.sd8g1;

    // Emergency shutdown state: 0W active draw, passive/active cooling
    if (this.state.isShutdown) {
      this.state.shutdownTimer += safeDt;
      this.state.throttleFactor = 0;
      this.state.actualFps = 0;
      this.state.frameTimeMs = 0;
      this.state.refreshHz = 0;
      this.state.brightness = 0;
      this.state.stutterLevel = 0;
      this.state.totalWatts = 0;
      this.state.chargingPaused = this.state.charging;
      this.stepHeatGrid(safeDt, 0, 0, 0, 0);
      this.state.tSocJunction += (this.state.tSkinMax - this.state.tSocJunction) * Math.min(1, safeDt * 0.45);
      this.recordHistory(safeDt);
      return;
    }

    // 1. Effective thermal limit (GOS caps threshold aggressively)
    const effectiveLimit = this.getEffectiveLimit();

    // 2. Thermal pressure from skin temp & SoC junction temp
    const skinExcess = this.state.tSkinMax - effectiveLimit;
    const junctionExcess = (this.state.tSocJunction - (this.state.gosEnabled ? 82 : 90)) * 0.25;
    const pressure = Math.max(0, skinExcess, junctionExcess);

    const slope = this.state.gosEnabled ? 0.13 : 0.095;
    const targetThrottle = clamp(1.0 - pressure * slope, 0.24, 1.0);
    const responseRate = targetThrottle < this.state.throttleFactor ? 0.85 : 0.45;
    this.state.throttleFactor += (targetThrottle - this.state.throttleFactor) * Math.min(1, safeDt * responseRate);

    // 3. Auto Screen Dimming
    let targetBright = 100;
    if (this.state.tSkinMax > effectiveLimit + 1.5) targetBright = 75;
    if (this.state.tSkinMax > effectiveLimit + 4.0) targetBright = 52;
    if (this.state.tSkinMax > effectiveLimit + 6.5) targetBright = 34;
    this.state.brightness += (targetBright - this.state.brightness) * Math.min(1, safeDt * 1.4);

    // 4. LTPO Refresh Rate step-down (check strictest +6.0°C -> 48Hz threshold BEFORE +2.5°C -> 60Hz)
    if (this.state.preset === 'idle') {
      this.state.refreshHz = 24;
    } else if (this.state.tSkinMax > effectiveLimit + 6.0) {
      this.state.refreshHz = 48;
    } else if (this.state.tSkinMax > effectiveLimit + 2.5) {
      this.state.refreshHz = 60;
    } else {
      this.state.refreshHz = 120;
    }

    // 5. Fast-charge thermal protection hysteresis
    if (this.state.charging) {
      if (!this.state.chargingPaused && (this.state.tBattery > 42.5 || this.state.tSkinMax > 46.5)) {
        this.state.chargingPaused = true;
      } else if (this.state.chargingPaused && this.state.tBattery < 39.5 && this.state.tSkinMax < 43.5) {
        this.state.chargingPaused = false;
      }
    } else {
      this.state.chargingPaused = false;
    }

    // 6. Power draw (Watts)
    const effectivePowerFps = Math.min(this.state.targetFps, this.state.refreshHz, wl.maxFps);
    const fpsPowerScale = 0.72 + 0.28 * (effectivePowerFps / 60);
    const powerThrottle = Math.pow(this.state.throttleFactor, 1.35);
    const pSoc = this.getWorkloadSocPower(wl) * socP.heatMult * fpsPowerScale * (0.22 + 0.78 * powerThrottle);
    const pCam = wl.camW * (0.4 + 0.6 * this.state.throttleFactor);
    const pDisp = wl.dispW * (0.35 + 0.65 * (this.state.brightness / 100));
    const pCharge = (this.state.charging && !this.state.chargingPaused) ? 4.2 : 0.0;
    const pBatLoss = (pSoc + pCam + pDisp) * 0.14;

    this.state.totalWatts = pSoc + pCam + pDisp + pCharge;

    // Battery percentage update
    const netBatW = (this.state.charging && !this.state.chargingPaused)
      ? (28 - (pSoc + pCam + pDisp))
      : -(pSoc + pCam + pDisp);
    this.state.batteryPct = clamp(
      this.state.batteryPct + (netBatW / 19.4) * (safeDt / 3600) * 100 * 12,
      1,
      100
    );

    // 7. 2D Heat diffusion step
    this.stepHeatGrid(safeDt, pSoc, pCam, pDisp, pCharge + pBatLoss);

    // 8. SoC Junction temp above local SoC surface (Gel-TIM + Nano-TIM lowers R_jc when VC stack is present)
    const socSurfaceTemp = this.getZoneAvgTemp(2);
    const rjcEffective = this.state.vaporChamberEnabled ? socP.rjc : socP.rjc + 1.15;
    const targetJunction = socSurfaceTemp + pSoc * rjcEffective;
    this.state.tSocJunction += (targetJunction - this.state.tSocJunction) * Math.min(1, safeDt * 1.15);

    // 9. Real-time FPS & frame pacing stutter
    const capFps = Math.min(this.state.targetFps, this.state.refreshHz, wl.maxFps);
    const effectiveDemandFps = this.getEffectiveDemandFps(wl);
    const rawCapability = (effectiveDemandFps * 1.12) * socP.perfMult * this.state.throttleFactor;
    let baseFps = Math.min(capFps, Math.max(10, rawCapability));
    if (this.state.preset === 'idle') {
      baseFps = Math.min(capFps, 24);
    }

    const stutterRisk = Math.max(0, (0.78 - this.state.throttleFactor) * 1.5, (this.state.tSocJunction - 85) / 14);
    this.state.stutterLevel = clamp(stutterRisk, 0, 1);

    let jitter = (this.rng() - 0.5) * 1.5;
    if (this.state.stutterLevel > 0.12 && this.rng() < this.state.stutterLevel * 0.55) {
      jitter -= baseFps * (0.25 + this.rng() * 0.35) * this.state.stutterLevel;
    }
    const instantFps = clamp(baseFps + jitter, 8, Math.max(8, capFps));
    this.state.actualFps += (instantFps - this.state.actualFps) * Math.min(1, safeDt * 5.0);
    this.state.frameTimeMs = 1000 / Math.max(1, this.state.actualFps);

    // 10. Emergency Thermal Shutdown check
    if (this.state.shutdownEnabled && (this.state.tSkinMax >= 54.0 || this.state.tSocJunction >= 100.0)) {
      this.state.isShutdown = true;
      this.state.shutdownTimer = 0;
      const peakSkin = this.state.tSkinMax;
      const peakSoc = this.state.tSocJunction;
      this.state.throttleFactor = 0;
      this.state.actualFps = 0;
      this.state.frameTimeMs = 0;
      this.state.refreshHz = 0;
      this.state.brightness = 0;
      this.state.stutterLevel = 0;
      this.state.totalWatts = 0;
      this.state.chargingPaused = this.state.charging;
      this.emitEvent(
        `QUÁ NHIỆT CỰC HẠN (Vỏ ${peakSkin.toFixed(1)}°C / SoC ${peakSoc.toFixed(0)}°C)! Hệ thống tự ngắt nguồn bảo vệ.`,
        'crit'
      );
    }

    // 11. Edge-triggered event logs & exact history cadence
    this.checkEventLogs();
    this.recordHistory(safeDt);
  }

  stepHeatGrid(dt, pSoc, pCam, pDisp, pBat) {
    // Sub-stepping preserves numerical stability (CFL condition) at up to 5x sim speed
    const subSteps = Math.max(2, Math.ceil(dt / 0.035));
    const sdt = dt / subSteps;

    const caseFactor = this.state.thickCase ? 0.62 : 1.0;
    const hAirBase = 0.088 * caseFactor;
    const peltierContact = this.state.thickCase ? 0.35 : 1.0;
    const peltierSink = Math.min(this.state.ambient - 11, 14);

    // Heat injection per cell in each zone
    const qSoc = pSoc * 0.415;
    const qCam = pCam * 0.24;
    const qBat = pBat * 0.048;
    const qChg = (this.state.charging && !this.state.chargingPaused) ? 0.52 : 0.0;
    const qDisp = pDisp * 0.011;

    for (let s = 0; s < subSteps; s++) {
      // Energy-conserving 2-phase vapor core saturation temperature (evaporation -> condensation)
      let wSum = 0;
      let wtSum = 0;
      if (this.state.vaporChamberEnabled && this.vcCells.length > 0) {
        for (let v = 0; v < this.vcCells.length; v++) {
          const idx = this.vcCells[v];
          const w = this.socMask[idx] ? 0.55 : 0.34;
          wSum += w;
          wtSum += w * this.temp[idx];
        }
      }
      const tVapor = wSum > 0 ? wtSum / wSum : this.state.ambient;
      const boilAct = clamp((tVapor - this.state.ambient) / 3.5, 0.15, 1.0);
      // 0.4mm stainless-steel VC partial wick dry-out above ~8.5W SoC flux
      const dryOut = pSoc > 8.5 ? Math.max(0.35, 1.0 - (pSoc - 8.5) * 0.11) : 1.0;
      const vcEff = this.state.vaporChamberEnabled ? (boilAct * dryOut) : 0;
      const gVc = 0.58 * vcEff;
      this.state.vcEfficiency = vcEff;

      for (let y = 0; y < NY; y++) {
        for (let x = 0; x < NX; x++) {
          const i = y * NX + x;
          const t = this.temp[i];
          const k = this.kCond[i];
          const c = this.cap[i];
          const z = this.zoneId[i];

          // 4-neighbor Laplacian using harmonic mean conductivity across material interfaces
          let flux = 0;
          if (x > 0)      { const kn = this.kCond[i - 1];  flux += ((2 * k * kn) / (k + kn)) * (this.temp[i - 1] - t); }
          if (x < NX - 1) { const kn = this.kCond[i + 1];  flux += ((2 * k * kn) / (k + kn)) * (this.temp[i + 1] - t); }
          if (y > 0)      { const kn = this.kCond[i - NX]; flux += ((2 * k * kn) / (k + kn)) * (this.temp[i - NX] - t); }
          if (y < NY - 1) { const kn = this.kCond[i + NX]; flux += ((2 * k * kn) / (k + kn)) * (this.temp[i + NX] - t); }

          // Multi-layer heat sources + 2-phase latent heat exchange inside Vapor Chamber
          let q = qDisp;
          if (this.socMask[i]) q += qSoc;
          else if (z === 3) q += qCam;
          if (this.batMask[i]) q += qBat;
          if (z === 6) q += qChg;
          if (this.vcMask[i]) {
            const w = this.socMask[i] ? 0.55 : 0.34;
            q += gVc * w * (tVapor - t);
          }

          // Separate passive air convection from active Peltier extraction
          const hAir = hAirBase * (z === 0 ? 1.35 : 1.0);
          let coolingFlux = hAir * (t - this.state.ambient);

          if (this.state.cooler && x >= 7 && x <= 17 && y >= 12 && y <= 25) {
            const dx = (x - 12) / 5.5;
            const dy = (y - 18.5) / 6.5;
            const dist2 = dx * dx + dy * dy;
            if (dist2 <= 1.0) {
              const hPeltier = (1.0 - dist2 * 0.5) * 0.62 * peltierContact;
              coolingFlux += hPeltier * (t - peltierSink);
            }
          }

          const dT = ((flux * 0.85) + q - coolingFlux) / c;
          this.nextTemp[i] = clamp(t + dT * sdt, 10, 72);
        }
      }
      this.temp.set(this.nextTemp);
    }

    // Compute aggregate metrics & negative temperature gradients (-k * grad T)
    let maxT = -999;
    let sumT = 0;
    let batSum = 0;
    let batCnt = 0;

    for (let y = 0; y < NY; y++) {
      for (let x = 0; x < NX; x++) {
        const i = y * NX + x;
        const t = this.temp[i];
        if (t > maxT) maxT = t;
        sumT += t;

        if (this.batMask[i]) {
          batSum += t;
          batCnt++;
        }

        const tL = x > 0 ? this.temp[i - 1] : t;
        const tR = x < NX - 1 ? this.temp[i + 1] : t;
        const tU = y > 0 ? this.temp[i - NX] : t;
        const tD = y < NY - 1 ? this.temp[i + NX] : t;
        this.gradX[i] = -this.kCond[i] * (tR - tL) * 0.5;
        this.gradY[i] = -this.kCond[i] * (tD - tU) * 0.5;
      }
    }

    this.state.tSkinMax = maxT;
    this.state.tSkinAvg = sumT / CELL_COUNT;
    this.state.tBattery = batCnt ? batSum / batCnt : this.state.tSkinAvg;
  }

  checkEventLogs() {
    if (this.state.isShutdown) return;

    const throttled = this.state.throttleFactor < 0.92;
    if (throttled && !this.state.lastThrottleState) {
      this.emitEvent(
        `${this.state.gosEnabled ? 'GOS kích hoạt' : 'Thermal Limit kích hoạt'} giảm xung tại ${this.state.tSkinMax.toFixed(1)}°C để kìm nhiệt.`,
        'warn'
      );
    } else if (!throttled && this.state.lastThrottleState) {
      this.emitEvent('Nhiệt độ ổn định trở lại — Đã khôi phục xung nhịp đầy đủ.', 'info');
    }
    this.state.lastThrottleState = throttled;

    const dimmed = this.state.brightness < 85;
    if (dimmed && !this.state.lastDimState) {
      this.emitEvent(
        `Màn hình AMOLED tự giảm độ sáng xuống ${Math.round(this.state.brightness)}% do máy nóng.`,
        'warn'
      );
    }
    this.state.lastDimState = dimmed;

    if (this.state.chargingPaused && !this.state.lastChargePaused) {
      this.emitEvent(
        `Tạm dừng sạc nhanh 45W vì Pin đạt ${this.state.tBattery.toFixed(1)}°C / Vỏ ${this.state.tSkinMax.toFixed(1)}°C.`,
        'warn'
      );
    } else if (!this.state.chargingPaused && this.state.lastChargePaused && this.state.charging) {
      this.emitEvent('Đã tiếp tục sạc nhanh 45W khi pin hạ nhiệt.', 'info');
    }
    this.state.lastChargePaused = this.state.chargingPaused;

    const warnLevel = this.state.tSkinMax >= 49.5 ? 2 : (this.state.tSkinMax >= 45.5 ? 1 : 0);
    if (warnLevel > this.state.lastWarnLevel) {
      if (warnLevel === 1) {
        this.emitEvent('Nhiệt độ vượt 45.5°C: Cầm tay bắt đầu nóng rát, khung hình dễ tụt.', 'warn');
      } else if (warnLevel === 2) {
        this.emitEvent('CẢNH BÁO QUÁ NHIỆT (>49.5°C): Đóng ứng dụng nền, nguy cơ sập nguồn!', 'crit');
      }
    }
    this.state.lastWarnLevel = warnLevel;
  }

  pushSample(sampleTime = this.state.simTime) {
    const sample = {
      time: Number(sampleTime.toFixed(2)),
      skin: this.state.tSkinMax,
      skinAvg: this.state.tSkinAvg,
      soc: this.state.tSocJunction,
      battery: this.state.tBattery,
      fps: this.state.actualFps,
      watts: this.state.totalWatts,
      throttle: this.state.throttleFactor,
      limit: this.getEffectiveLimit(),
      refreshHz: this.state.refreshHz,
      brightness: this.state.brightness,
      frameTimeMs: this.state.frameTimeMs
    };

    this.history.push(sample);
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
    }

    this.exportSamples.push(sample);
    if (this.exportSamples.length > MAX_EXPORT_SAMPLES) {
      this.exportSamples.shift();
    }
  }

  recordHistory(dt) {
    this.historyAccum += dt;
    while (this.historyAccum >= HISTORY_INTERVAL) {
      this.historyAccum -= HISTORY_INTERVAL;
      const sampleTime = Math.max(0, this.state.simTime - this.historyAccum);
      this.pushSample(sampleTime);
    }
  }
}
