import {
  MAX_PINNED_PROBES,
  MAX_LOG_ENTRIES,
  WORKLOADS,
  SOC_PROFILES,
  COMPARE_SCENARIOS,
  formatClock
} from './constants.js';
import { ThermalSimulation } from './thermal-engine.js';
import { PhoneRenderer } from './phone-renderer.js';
import { TelemetryChart } from './chart-renderer.js';
import {
  formatTelemetryCSV,
  formatTelemetryJSON,
  downloadTextFile
} from './export.js';

function initThermalLabApp() {
  const uiState = {
    running: true,
    speed: 1,
    view: 'thermal', // 'thermal' | 'xray' | 'screen'
    mode: 'single',  // 'single' | 'compare'
    compareScenario: 'soc',
    showFlow: true,
    showVectors: true,
    showLabels: true,
    hoverCell: null,
    pinnedProbes: [],
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches
  };

  // DOM References
  const el = {
    btnModeSingle: document.getElementById('btnModeSingle'),
    btnModeCompare: document.getElementById('btnModeCompare'),
    btnPause: document.getElementById('btnPause'),
    btnReset: document.getElementById('btnReset'),
    btnHelp: document.getElementById('btnHelp'),
    speedBtns: document.querySelectorAll('.speed-btn'),
    presetBtns: document.querySelectorAll('#presetGrid button'),
    socBtns: document.querySelectorAll('#socRow button'),
    fpsBtns: document.querySelectorAll('#fpsRow button'),
    ambientChips: document.querySelectorAll('.ambient-chip'),
    compareScenarioBtns: document.querySelectorAll('#compareScenarioRow button'),
    viewTabs: Array.from(document.querySelectorAll('#viewTabs [role="tab"]')),

    powerBadge: document.getElementById('powerBadge'),
    customPowerWrap: document.getElementById('customPowerWrap'),
    customPowerSlider: document.getElementById('customPowerSlider'),
    customPowerVal: document.getElementById('customPowerVal'),
    limitSlider: document.getElementById('limitSlider'),
    limitVal: document.getElementById('limitVal'),
    targetFpsVal: document.getElementById('targetFpsVal'),
    ambientSlider: document.getElementById('ambientSlider'),
    ambientVal: document.getElementById('ambientVal'),
    toggleGos: document.getElementById('toggleGos'),
    toggleShutdown: document.getElementById('toggleShutdown'),
    toggleCharge: document.getElementById('toggleCharge'),
    toggleCooler: document.getElementById('toggleCooler'),
    toggleCase: document.getElementById('toggleCase'),
    coolerCaseHint: document.getElementById('coolerCaseHint'),

    singleStage: document.getElementById('singleStage'),
    compareStage: document.getElementById('compareStage'),
    phoneWrap: document.getElementById('phoneWrap'),
    phoneWrapA: document.getElementById('phoneWrapA'),
    phoneWrapB: document.getElementById('phoneWrapB'),
    phoneCanvas: document.getElementById('phoneCanvas'),
    phoneCanvasA: document.getElementById('phoneCanvasA'),
    phoneCanvasB: document.getElementById('phoneCanvasB'),
    thermalScale: document.getElementById('thermalScale'),
    compareLabelA: document.getElementById('compareLabelA'),
    compareLabelB: document.getElementById('compareLabelB'),
    compareMetaA: document.getElementById('compareMetaA'),
    compareMetaB: document.getElementById('compareMetaB'),
    deltaSkin: document.getElementById('deltaSkin'),
    deltaSoc: document.getElementById('deltaSoc'),
    deltaFps: document.getElementById('deltaFps'),
    deltaWatts: document.getElementById('deltaWatts'),

    stageOptions: document.getElementById('stageOptions'),
    stageOptionsHint: document.getElementById('stageOptionsHint'),
    chkFlow: document.getElementById('chkFlow'),
    chkVectors: document.getElementById('chkVectors'),
    chkLabels: document.getElementById('chkLabels'),

    probeZone: document.getElementById('probeZone'),
    probeTemp: document.getElementById('probeTemp'),
    probeHint: document.getElementById('probeHint'),
    pinnedProbesBar: document.getElementById('pinnedProbesBar'),
    pinnedProbesList: document.getElementById('pinnedProbesList'),
    btnClearPins: document.getElementById('btnClearPins'),

    shutdownActions: document.getElementById('shutdownActions'),
    btnPowerOn: document.getElementById('btnPowerOn'),
    btnForceCool: document.getElementById('btnForceCool'),

    simClock: document.getElementById('simClock'),
    kpiSkinLabel: document.getElementById('kpiSkinLabel'),
    kpiSkin: document.getElementById('kpiSkin'),
    kpiAvg: document.getElementById('kpiAvg'),
    barSkin: document.getElementById('barSkin'),
    kpiSocLabel: document.getElementById('kpiSocLabel'),
    kpiSoc: document.getElementById('kpiSoc'),
    kpiBatTemp: document.getElementById('kpiBatTemp'),
    barSoc: document.getElementById('barSoc'),
    kpiFpsLabel: document.getElementById('kpiFpsLabel'),
    kpiFps: document.getElementById('kpiFps'),
    kpiMs: document.getElementById('kpiMs'),
    barFps: document.getElementById('barFps'),
    kpiPerfLabel: document.getElementById('kpiPerfLabel'),
    kpiPerf: document.getElementById('kpiPerf'),
    kpiClock: document.getElementById('kpiClock'),
    barPerf: document.getElementById('barPerf'),

    chartCanvas: document.getElementById('chartCanvas'),
    chartTooltip: document.getElementById('chartTooltip'),
    chartLegendSingle: document.getElementById('chartLegendSingle'),
    chartLegendCompare: document.getElementById('chartLegendCompare'),
    legendCompareA: document.getElementById('legendCompareA'),
    legendCompareB: document.getElementById('legendCompareB'),
    btnExportCsv: document.getElementById('btnExportCsv'),
    btnExportJson: document.getElementById('btnExportJson'),

    logBox: document.getElementById('logBox'),
    btnClearLog: document.getElementById('btnClearLog'),
    helpDialog: document.getElementById('helpDialog'),
    srAnnouncer: document.getElementById('srAnnouncer'),
    srAlert: document.getElementById('srAlert')
  };

  function announce(message, urgent = false) {
    const target = urgent ? el.srAlert : el.srAnnouncer;
    if (!target) return;
    target.textContent = '';
    window.setTimeout(() => {
      target.textContent = message;
    }, 30);
  }

  function appendLogEntry(simTime, message, level = 'info', prefix = '') {
    const row = document.createElement('div');
    row.className = `log-entry log-${level}`;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = `[${formatClock(simTime)}]`;

    row.appendChild(timeSpan);
    if (prefix) {
      const tag = document.createElement('span');
      tag.className = 'log-tag';
      tag.textContent = `${prefix} `;
      row.appendChild(tag);
    }
    row.appendChild(document.createTextNode(message));

    el.logBox.prepend(row);
    while (el.logBox.children.length > MAX_LOG_ENTRIES) {
      el.logBox.removeChild(el.logBox.lastChild);
    }

    if (level === 'crit') {
      announce(`${prefix ? prefix + ' ' : ''}${message}`, true);
    }
  }

  // Create simulation instances
  const simA = new ThermalSimulation({
    onEvent: (entry) => {
      const prefix = uiState.mode === 'compare' ? '[A]' : '';
      appendLogEntry(entry.time, entry.message, entry.level, prefix);
    }
  });

  const simB = new ThermalSimulation({
    onEvent: (entry) => {
      if (uiState.mode === 'compare') {
        appendLogEntry(entry.time, entry.message, entry.level, '[B]');
      }
    }
  });

  // Renderers
  const rendererSingle = new PhoneRenderer(el.phoneCanvas, { width: 300, height: 610 });
  const rendererCompareA = new PhoneRenderer(el.phoneCanvasA, { width: 228, height: 464 });
  const rendererCompareB = new PhoneRenderer(el.phoneCanvasB, { width: 228, height: 464 });
  const telemetryChart = new TelemetryChart(el.chartCanvas, el.chartTooltip);

  function getBaseConfig() {
    return simA.getConfigSnapshot();
  }

  function syncCompareConfigs(shouldReset = false) {
    const scenario = COMPARE_SCENARIOS[uiState.compareScenario] || COMPARE_SCENARIOS.soc;
    const shared = {
      preset: simA.state.preset,
      targetFps: simA.state.targetFps,
      ambient: simA.state.ambient,
      charging: simA.state.charging,
      shutdownEnabled: simA.state.shutdownEnabled,
      customSocW: simA.state.customSocW,
      vaporChamberEnabled: true,
      soc: uiState.compareScenario === 'soc' ? 'sd8g1' : simA.state.soc,
      gosEnabled: uiState.compareScenario === 'gos' ? true : simA.state.gosEnabled,
      thermalLimit: uiState.compareScenario === 'gos' ? 46.0 : simA.state.thermalLimit,
      cooler: uiState.compareScenario === 'cooler' ? false : simA.state.cooler,
      thickCase: uiState.compareScenario === 'case' ? false : simA.state.thickCase
    };

    simA.applyConfig({ ...shared, ...scenario.patchA });
    simB.applyConfig({ ...shared, ...scenario.patchB });

    el.compareLabelA.textContent = scenario.labelA;
    el.compareLabelB.textContent = scenario.labelB;
    el.legendCompareA.textContent = scenario.labelA;
    el.legendCompareB.textContent = scenario.labelB;

    if (shouldReset) {
      resetAll(true);
    } else {
      syncControlsFromState();
      updateUI();
    }
  }

  function setMode(nextMode) {
    if (uiState.mode === nextMode) return;
    uiState.mode = nextMode;
    const isCompare = nextMode === 'compare';

    el.btnModeSingle.classList.toggle('active', !isCompare);
    el.btnModeSingle.setAttribute('aria-pressed', String(!isCompare));
    el.btnModeCompare.classList.toggle('active', isCompare);
    el.btnModeCompare.setAttribute('aria-pressed', String(isCompare));

    el.singleStage.hidden = isCompare;
    el.compareStage.hidden = !isCompare;
    el.chartLegendSingle.hidden = isCompare;
    el.chartLegendCompare.hidden = !isCompare;
    el.probeHint.textContent = isCompare
      ? 'Đang so sánh song song 2 cấu hình'
      : 'Nhấp lên máy để ghim điểm đo (tối đa 3)';

    if (isCompare) {
      syncCompareConfigs(true);
      announce('Đã chuyển sang chế độ so sánh song song A/B.');
    } else {
      simA.applyConfig({ vaporChamberEnabled: true });
      resetAll(true);
      announce('Đã chuyển sang chế độ mô phỏng đơn.');
    }
    telemetryChart.resize();
    updateUI();
  }

  function resetAll(clearLog = true) {
    if (clearLog) {
      el.logBox.replaceChildren();
    }
    simA.reset(true);
    rendererSingle.initParticles(simA.state.charging);
    rendererCompareA.initParticles(simA.state.charging);
    if (uiState.mode === 'compare') {
      simB.reset(false);
      rendererCompareB.initParticles(simB.state.charging);
    }
    el.shutdownActions.classList.remove('show');
    renderPhones(0.016);
    updateUI();
  }

  function setView(nextView) {
    uiState.view = nextView;
    for (const tab of el.viewTabs) {
      const selected = tab.dataset.view === nextView;
      tab.setAttribute('aria-selected', String(selected));
      tab.setAttribute('tabindex', selected ? '0' : '-1');
      tab.classList.toggle('active', selected);
    }

    const isScreen = nextView === 'screen';
    el.thermalScale.style.visibility = isScreen ? 'hidden' : 'visible';
    el.stageOptions.classList.toggle('is-muted', isScreen);
    el.stageOptionsHint.hidden = !isScreen;
    el.chkFlow.disabled = isScreen;
    el.chkVectors.disabled = isScreen;
    el.chkLabels.disabled = isScreen;

    renderPhones(0.016);
  }

  function syncControlsFromState() {
    const s = simA.state;

    el.presetBtns.forEach((btn) => {
      const active = btn.dataset.preset === s.preset;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    el.customPowerWrap.hidden = s.preset !== 'custom';
    el.customPowerSlider.value = String(s.customSocW);
    el.customPowerVal.textContent = `${s.customSocW.toFixed(1)} W`;

    el.socBtns.forEach((btn) => {
      const active = btn.dataset.soc === s.soc;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    el.fpsBtns.forEach((btn) => {
      const active = Number(btn.dataset.fps) === s.targetFps;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    el.targetFpsVal.textContent = `${s.targetFps} FPS`;

    el.limitSlider.value = String(s.thermalLimit);
    el.limitVal.textContent = `${s.thermalLimit.toFixed(1)} °C`;

    el.ambientSlider.value = String(s.ambient);
    el.ambientVal.textContent = `${Math.round(s.ambient)} °C`;
    el.ambientChips.forEach((chip) => {
      const active = Number(chip.dataset.ambient) === Math.round(s.ambient);
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });

    el.toggleGos.checked = s.gosEnabled;
    el.toggleShutdown.checked = s.shutdownEnabled;
    el.toggleCharge.checked = s.charging;
    el.toggleCooler.checked = s.cooler;
    el.toggleCase.checked = s.thickCase;

    el.coolerCaseHint.hidden = !(s.cooler && s.thickCase);
  }

  function applySharedPatch(patch, logMsg = null) {
    simA.applyConfig(patch);
    if (uiState.mode === 'compare') {
      const scenario = COMPARE_SCENARIOS[uiState.compareScenario] || COMPARE_SCENARIOS.soc;
      simB.applyConfig(patch);
      simA.applyConfig(scenario.patchA);
      simB.applyConfig(scenario.patchB);
    }
    syncControlsFromState();
    if (logMsg) {
      appendLogEntry(simA.state.simTime, logMsg, 'info');
    }
    updateUI();
  }

  // Pinned probes
  function togglePinAt(cell) {
    const existingIdx = uiState.pinnedProbes.findIndex(
      (p) => Math.abs(p.x - cell.x) <= 1 && Math.abs(p.y - cell.y) <= 1
    );
    if (existingIdx >= 0) {
      uiState.pinnedProbes.splice(existingIdx, 1);
    } else {
      if (uiState.pinnedProbes.length >= MAX_PINNED_PROBES) {
        uiState.pinnedProbes.shift();
      }
      uiState.pinnedProbes.push({ x: cell.x, y: cell.y });
    }
    renderPinnedProbeChips();
    renderPhones(0.016);
  }

  function renderPinnedProbeChips() {
    const hasPins = uiState.pinnedProbes.length > 0;
    el.pinnedProbesBar.hidden = !hasPins;
    if (!hasPins) {
      el.pinnedProbesList.replaceChildren();
      return;
    }

    const fragment = document.createDocumentFragment();
    uiState.pinnedProbes.forEach((pin, idx) => {
      const info = simA.getCellInfo(pin.x, pin.y);
      const chip = document.createElement('div');
      chip.className = 'pin-chip';

      const label = document.createElement('span');
      label.className = 'pin-chip-text';
      label.textContent = `P${idx + 1}: ${info.zoneName} `;

      const tempStrong = document.createElement('strong');
      tempStrong.dataset.pinIdx = String(idx);
      tempStrong.textContent = `${info.temp.toFixed(1)}°C`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pin-remove';
      removeBtn.setAttribute('aria-label', `Xóa điểm ghim P${idx + 1}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        uiState.pinnedProbes.splice(idx, 1);
        renderPinnedProbeChips();
        renderPhones(0.016);
      });

      chip.appendChild(label);
      chip.appendChild(tempStrong);
      chip.appendChild(removeBtn);
      fragment.appendChild(chip);
    });

    el.pinnedProbesList.replaceChildren(fragment);
  }

  function updatePinnedProbeTemps() {
    if (uiState.pinnedProbes.length === 0) return;
    const tempNodes = el.pinnedProbesList.querySelectorAll('strong[data-pin-idx]');
    tempNodes.forEach((node) => {
      const idx = Number(node.dataset.pinIdx);
      const pin = uiState.pinnedProbes[idx];
      if (!pin) return;
      const info = simA.getCellInfo(pin.x, pin.y);
      node.textContent = `${info.temp.toFixed(1)}°C`;
    });
  }

  // Telemetry & UI updates
  function setMeter(node, ratio, color) {
    const pct = Math.max(0, Math.min(100, ratio * 100));
    node.style.width = `${pct}%`;
    node.style.background = color;
  }

  function setEffect(rowId, pillId, level, text) {
    const row = document.getElementById(rowId);
    const pill = document.getElementById(pillId);
    row.className = 'effect-item' + (level ? ` ${level}` : '');
    pill.textContent = text;
  }

  function formatDelta(val, digits = 1, unit = '', invertGood = false) {
    const sign = val > 0 ? '+' : '';
    const text = `${sign}${val.toFixed(digits)}${unit}`;
    let cls = 'delta-neutral';
    if (Math.abs(val) >= (digits === 0 ? 1 : 0.3)) {
      const isGood = invertGood ? val < 0 : val > 0;
      cls = isGood ? 'delta-good' : 'delta-bad';
    }
    return { text, cls };
  }

  function updateUI() {
    const s = simA.state;
    const isCompare = uiState.mode === 'compare';
    const clocks = simA.getClockTelemetry();

    el.simClock.textContent = formatClock(s.simTime);
    el.powerBadge.textContent = isCompare
      ? `A ${s.totalWatts.toFixed(1)}W | B ${simB.state.totalWatts.toFixed(1)}W`
      : `${s.totalWatts.toFixed(1)} W`;

    // Shutdown banner & heat shake
    const anyShutdown = s.isShutdown || (isCompare && simB.state.isShutdown);
    el.shutdownActions.classList.toggle('show', anyShutdown);
    el.phoneWrap.classList.toggle('overheating', !isCompare && s.tSkinMax >= 49.5 && !s.isShutdown);
    el.phoneWrapA.classList.toggle('overheating', isCompare && s.tSkinMax >= 49.5 && !s.isShutdown);
    el.phoneWrapB.classList.toggle('overheating', isCompare && simB.state.tSkinMax >= 49.5 && !simB.state.isShutdown);

    // KPI Labels adapt for Compare mode
    el.kpiSkinLabel.textContent = isCompare ? 'Nhiệt độ Vỏ (A)' : 'Nhiệt độ Vỏ (Đỉnh)';
    el.kpiSocLabel.textContent = isCompare ? 'Chip SoC (A)' : 'Nhiệt độ Chip SoC';
    el.kpiFpsLabel.textContent = isCompare ? 'FPS Thực tế (A)' : 'FPS Thực tế';
    el.kpiPerfLabel.textContent = isCompare ? 'Hiệu năng (A)' : 'Hiệu năng / Xung nhịp';

    el.kpiSkin.textContent = `${s.tSkinMax.toFixed(1)}°C`;
    el.kpiSkin.style.color = s.tSkinMax >= 48 ? '#ef4444' : (s.tSkinMax >= 42 ? '#f59e0b' : '#10b981');
    el.kpiAvg.textContent = `${s.tSkinAvg.toFixed(1)}°C`;
    setMeter(el.barSkin, (s.tSkinMax - 20) / 38, el.kpiSkin.style.color);

    el.kpiSoc.textContent = `${s.tSocJunction.toFixed(0)}°C`;
    el.kpiSoc.style.color = s.tSocJunction >= 90 ? '#ef4444' : (s.tSocJunction >= 75 ? '#fb7185' : '#38bdf8');
    el.kpiBatTemp.textContent = `${s.tBattery.toFixed(1)}°C`;
    setMeter(el.barSoc, (s.tSocJunction - 25) / 80, el.kpiSoc.style.color);

    el.kpiFps.textContent = s.isShutdown ? 'OFF' : String(Math.round(s.actualFps));
    el.kpiFps.style.color = s.actualFps < 35 ? '#ef4444' : (s.actualFps < 52 ? '#f59e0b' : '#38bdf8');
    el.kpiMs.textContent = s.isShutdown ? '--' : `${s.frameTimeMs.toFixed(1)} ms`;
    setMeter(el.barFps, s.actualFps / Math.max(30, s.targetFps), el.kpiFps.style.color);

    const perfPct = Math.round(s.throttleFactor * 100);
    el.kpiPerf.textContent = `${perfPct}%`;
    el.kpiPerf.style.color = perfPct < 60 ? '#ef4444' : (perfPct < 88 ? '#f59e0b' : '#10b981');
    el.kpiClock.textContent = s.isShutdown
      ? 'Đã ngắt nguồn bảo vệ'
      : `CPU ${clocks.cpuGhz.toFixed(2)}GHz • GPU ${clocks.gpuMhz}MHz`;
    setMeter(el.barPerf, s.throttleFactor, el.kpiPerf.style.color);

    // Compare mode live badges & deltas
    if (isCompare) {
      const sb = simB.state;
      el.compareMetaA.textContent = `${s.tSkinMax.toFixed(1)}°C • ${s.isShutdown ? 'OFF' : Math.round(s.actualFps) + ' FPS'} • ${s.totalWatts.toFixed(1)}W`;
      el.compareMetaB.textContent = `${sb.tSkinMax.toFixed(1)}°C • ${sb.isShutdown ? 'OFF' : Math.round(sb.actualFps) + ' FPS'} • ${sb.totalWatts.toFixed(1)}W`;

      const dSkin = formatDelta(sb.tSkinMax - s.tSkinMax, 1, '°C', true);
      const dSoc = formatDelta(sb.tSocJunction - s.tSocJunction, 0, '°C', true);
      const dFps = formatDelta(sb.actualFps - s.actualFps, 0, ' FPS', false);
      const dW = formatDelta(sb.totalWatts - s.totalWatts, 1, 'W', true);

      el.deltaSkin.textContent = dSkin.text;
      el.deltaSkin.className = `delta-val ${dSkin.cls}`;
      el.deltaSoc.textContent = dSoc.text;
      el.deltaSoc.className = `delta-val ${dSoc.cls}`;
      el.deltaFps.textContent = dFps.text;
      el.deltaFps.className = `delta-val ${dFps.cls}`;
      el.deltaWatts.textContent = dW.text;
      el.deltaWatts.className = `delta-val ${dW.cls}`;
    }

    // Effects checklist (tracks A)
    setEffect(
      'effThrottle',
      'effThrottleVal',
      perfPct < 95 ? (perfPct < 65 ? 'crit' : 'warn') : '',
      s.isShutdown ? 'Đã tắt' : (perfPct < 95 ? `-${100 - perfPct}% xung` : 'Bình thường')
    );
    setEffect(
      'effHz',
      'effHzVal',
      s.isShutdown ? 'crit' : ((s.preset !== 'idle' && s.refreshHz < 120) ? 'warn' : ''),
      s.isShutdown ? '0 Hz' : `${s.refreshHz} Hz`
    );
    const br = Math.round(s.brightness);
    setEffect(
      'effDim',
      'effDimVal',
      br < 60 ? 'crit' : (br < 90 ? 'warn' : ''),
      `${br}% sáng`
    );
    setEffect(
      'effStutter',
      'effStutterVal',
      s.stutterLevel > 0.45 ? 'crit' : (s.stutterLevel > 0.12 ? 'warn' : ''),
      s.isShutdown ? 'Ngắt' : (s.stutterLevel > 0.45 ? 'Giật nặng' : (s.stutterLevel > 0.12 ? 'Khựng nhẹ' : 'Ổn định'))
    );
    setEffect(
      'effCharge',
      'effChargeVal',
      s.chargingPaused ? 'warn' : '',
      !s.charging ? 'Không sạc' : (s.chargingPaused ? 'Đã ngắt 45W' : 'Đang sạc 45W')
    );
    setEffect(
      'effCritical',
      'effCriticalVal',
      s.isShutdown ? 'crit' : (s.tSkinMax >= 49.5 ? 'crit' : (s.tSkinMax >= 45.5 ? 'warn' : '')),
      s.isShutdown ? 'ĐÃ TẮT MÁY' : (s.tSkinMax >= 49.5 ? 'Quá tải!' : (s.tSkinMax >= 45.5 ? 'Cảnh báo nóng' : 'An toàn'))
    );

    // Live probe readout
    if (uiState.hoverCell && uiState.mode === 'single') {
      const info = simA.getCellInfo(uiState.hoverCell.x, uiState.hoverCell.y);
      el.probeZone.textContent = info.zoneName;
      el.probeTemp.textContent = `${info.temp.toFixed(1)} °C`;
    }

    updatePinnedProbeTemps();

    if (isCompare) {
      const scenario = COMPARE_SCENARIOS[uiState.compareScenario] || COMPARE_SCENARIOS.soc;
      telemetryChart.renderCompare(simA, simB, scenario.labelA, scenario.labelB);
    } else {
      telemetryChart.renderSingle(simA);
    }
  }

  function renderPhones(realDt) {
    const commonOpts = {
      view: uiState.view,
      showFlow: uiState.showFlow,
      showVectors: uiState.showVectors,
      showLabels: uiState.showLabels,
      running: uiState.running,
      realDt,
      reducedMotion: uiState.reducedMotion
    };

    if (uiState.mode === 'single') {
      rendererSingle.render(simA, {
        ...commonOpts,
        hoverCell: uiState.hoverCell,
        pinnedProbes: uiState.pinnedProbes
      });
    } else {
      rendererCompareA.render(simA, { ...commonOpts, hoverCell: null, pinnedProbes: [] });
      rendererCompareB.render(simB, { ...commonOpts, hoverCell: null, pinnedProbes: [] });
    }
  }

  function togglePause() {
    uiState.running = !uiState.running;
    el.btnPause.textContent = uiState.running ? '⏸ Tạm dừng' : '▶ Tiếp tục';
    el.btnPause.classList.toggle('active', !uiState.running);
    announce(uiState.running ? 'Đã tiếp tục mô phỏng.' : 'Đã tạm dừng mô phỏng.');
  }

  function openHelpDialog() {
    if (typeof el.helpDialog.showModal === 'function') {
      el.helpDialog.showModal();
    } else {
      el.helpDialog.setAttribute('open', '');
    }
  }

  // Event Bindings
  el.btnModeSingle.addEventListener('click', () => setMode('single'));
  el.btnModeCompare.addEventListener('click', () => setMode('compare'));

  el.btnPause.addEventListener('click', togglePause);
  el.btnReset.addEventListener('click', () => {
    resetAll(true);
    announce('Đã làm nguội và đặt lại mô phỏng.');
  });
  el.btnHelp.addEventListener('click', openHelpDialog);

  // Light-dismiss fallback for <dialog> when closedby isn't supported
  el.helpDialog.addEventListener('click', (e) => {
    if (e.target === el.helpDialog) {
      el.helpDialog.close();
    }
  });

  el.speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.speed = Number(btn.dataset.speed);
      el.speedBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  });

  el.presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      const wl = WORKLOADS[preset];
      applySharedPatch({ preset }, `Chuyển tác vụ sang: ${wl ? wl.name : preset}`);
    });
  });

  el.customPowerSlider.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    el.customPowerVal.textContent = `${val.toFixed(1)} W`;
    applySharedPatch({ preset: 'custom', customSocW: val });
  });

  el.socBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const soc = btn.dataset.soc;
      if (uiState.mode === 'compare' && uiState.compareScenario === 'soc') {
        appendLogEntry(simA.state.simTime, 'Đang so sánh SD 8 Gen 1 vs Exynos 2200 nên chip cố định theo kịch bản.', 'info');
        return;
      }
      applySharedPatch({ soc }, `Đổi SoC sang ${SOC_PROFILES[soc].name}`);
    });
  });

  el.fpsBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const fps = Number(btn.dataset.fps);
      applySharedPatch({ targetFps: fps });
    });
  });

  el.limitSlider.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    if (uiState.mode === 'compare' && uiState.compareScenario === 'gos') {
      el.limitVal.textContent = `${val.toFixed(1)} °C`;
      simA.applyConfig({ thermalLimit: val });
      simB.applyConfig({ thermalLimit: val });
      updateUI();
      return;
    }
    applySharedPatch({ thermalLimit: val });
  });

  el.ambientSlider.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    applySharedPatch({ ambient: val });
  });

  el.ambientChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const val = Number(chip.dataset.ambient);
      applySharedPatch({ ambient: val }, `Đặt nhiệt độ phòng ${val}°C.`);
    });
  });

  el.toggleGos.addEventListener('change', (e) => {
    if (uiState.mode === 'compare' && uiState.compareScenario === 'gos') {
      syncControlsFromState();
      appendLogEntry(simA.state.simTime, 'Đang ở kịch bản so sánh GOS Bật vs Tắt.', 'info');
      return;
    }
    const enabled = e.target.checked;
    applySharedPatch(
      { gosEnabled: enabled },
      enabled
        ? 'Đã BẬT GOS (ưu tiên mát máy, bóp xung sớm từ ~40.5°C).'
        : 'Đã TẮT GOS (bung tối đa hiệu năng tới ngưỡng Thermal Limit).'
    );
  });

  el.toggleShutdown.addEventListener('change', (e) => {
    applySharedPatch({ shutdownEnabled: e.target.checked });
  });

  el.toggleCharge.addEventListener('change', (e) => {
    const checked = e.target.checked;
    applySharedPatch(
      { charging: checked },
      checked ? 'Cắm sạc nhanh 45W Super Fast Charging.' : 'Đã rút dây sạc.'
    );
  });

  el.toggleCooler.addEventListener('change', (e) => {
    if (uiState.mode === 'compare' && uiState.compareScenario === 'cooler') {
      syncControlsFromState();
      appendLogEntry(simA.state.simTime, 'Đang ở kịch bản so sánh Sò lạnh Peltier.', 'info');
      return;
    }
    const checked = e.target.checked;
    applySharedPatch(
      { cooler: checked },
      checked ? 'Đã gắn quạt sò lạnh Peltier vào mặt lưng.' : 'Đã tháo quạt sò lạnh.'
    );
  });

  el.toggleCase.addEventListener('change', (e) => {
    if (uiState.mode === 'compare' && uiState.compareScenario === 'case') {
      syncControlsFromState();
      appendLogEntry(simA.state.simTime, 'Đang ở kịch bản so sánh Ốp lưng dày.', 'info');
      return;
    }
    const checked = e.target.checked;
    applySharedPatch(
      { thickCase: checked },
      checked ? 'Đã lắp ốp lưng dày (giảm thoát nhiệt & hiệu quả sò lạnh).' : 'Đã tháo ốp lưng (thoát nhiệt tốt hơn).'
    );
  });

  el.compareScenarioBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.compareScenario = btn.dataset.scenario;
      el.compareScenarioBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      syncCompareConfigs(true);
    });
  });

  // View tablist clicks + ARIA keyboard navigation (ArrowLeft/Right/Home/End)
  el.viewTabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => setView(tab.dataset.view));
    tab.addEventListener('keydown', (e) => {
      let targetIdx = null;
      if (e.key === 'ArrowRight') targetIdx = (idx + 1) % el.viewTabs.length;
      else if (e.key === 'ArrowLeft') targetIdx = (idx - 1 + el.viewTabs.length) % el.viewTabs.length;
      else if (e.key === 'Home') targetIdx = 0;
      else if (e.key === 'End') targetIdx = el.viewTabs.length - 1;

      if (targetIdx !== null) {
        e.preventDefault();
        const nextTab = el.viewTabs[targetIdx];
        setView(nextTab.dataset.view);
        nextTab.focus();
      }
    });
  });

  el.chkFlow.addEventListener('change', (e) => { uiState.showFlow = e.target.checked; renderPhones(0.016); });
  el.chkVectors.addEventListener('change', (e) => { uiState.showVectors = e.target.checked; renderPhones(0.016); });
  el.chkLabels.addEventListener('change', (e) => { uiState.showLabels = e.target.checked; renderPhones(0.016); });

  el.btnClearPins.addEventListener('click', () => {
    uiState.pinnedProbes.length = 0;
    renderPinnedProbeChips();
    renderPhones(0.016);
  });

  el.btnForceCool.addEventListener('click', () => resetAll(true));
  el.btnPowerOn.addEventListener('click', () => {
    const resA = simA.tryPowerOn();
    let resB = { ok: true };
    if (uiState.mode === 'compare' && simB.state.isShutdown) {
      resB = simB.tryPowerOn();
    }
    if (resA.ok && resB.ok) {
      el.shutdownActions.classList.remove('show');
    }
    updateUI();
    renderPhones(0.016);
  });

  el.btnClearLog.addEventListener('click', () => {
    el.logBox.replaceChildren();
    appendLogEntry(simA.state.simTime, 'Đã xóa nhật ký hiển thị.', 'info');
  });

  // Export CSV / JSON
  el.btnExportCsv.addEventListener('click', () => {
    const isCompare = uiState.mode === 'compare';
    const scenario = COMPARE_SCENARIOS[uiState.compareScenario];
    const csv = formatTelemetryCSV(
      simA,
      isCompare ? simB : null,
      isCompare ? { labelA: scenario.labelA, labelB: scenario.labelB } : {}
    );
    const stamp = formatClock(simA.state.simTime).replace(':', 'm') + 's';
    downloadTextFile(`s22-thermal-${uiState.mode}-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    appendLogEntry(simA.state.simTime, 'Đã xuất dữ liệu telemetry ra CSV.', 'info');
  });

  el.btnExportJson.addEventListener('click', () => {
    const isCompare = uiState.mode === 'compare';
    const scenario = COMPARE_SCENARIOS[uiState.compareScenario];
    const json = formatTelemetryJSON(
      simA,
      isCompare ? simB : null,
      isCompare
        ? { scenario: uiState.compareScenario, labelA: scenario.labelA, labelB: scenario.labelB }
        : { labelA: SOC_PROFILES[simA.state.soc].name }
    );
    const stamp = formatClock(simA.state.simTime).replace(':', 'm') + 's';
    downloadTextFile(`s22-thermal-${uiState.mode}-${stamp}.json`, json, 'application/json;charset=utf-8');
    appendLogEntry(simA.state.simTime, 'Đã xuất cấu hình, telemetry và log ra JSON.', 'info');
  });

  // Pointer Probe & Click-to-Pin on Single Phone Canvas
  el.phoneCanvas.addEventListener('mousemove', (e) => {
    uiState.hoverCell = rendererSingle.clientToGridCell(e.clientX, e.clientY);
  });
  el.phoneCanvas.addEventListener('mouseleave', () => {
    uiState.hoverCell = null;
    el.probeZone.textContent = 'Di chuột lên điện thoại để đo từng vị trí';
    el.probeTemp.textContent = '--.- °C';
  });
  el.phoneCanvas.addEventListener('click', (e) => {
    if (uiState.mode !== 'single' || uiState.view === 'screen') return;
    const cell = rendererSingle.clientToGridCell(e.clientX, e.clientY);
    if (cell) togglePinAt(cell);
  });
  el.phoneCanvas.addEventListener('touchstart', (e) => {
    if (e.touches[0]) {
      uiState.hoverCell = rendererSingle.clientToGridCell(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });
  el.phoneCanvas.addEventListener('touchmove', (e) => {
    if (e.touches[0]) {
      uiState.hoverCell = rendererSingle.clientToGridCell(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  // Reduced Motion media listener
  const motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (typeof motionMedia.addEventListener === 'function') {
    motionMedia.addEventListener('change', (e) => {
      uiState.reducedMotion = e.matches;
    });
  }

  // Global Keyboard Shortcuts (ignored while editing inputs or activating buttons/tabs)
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (el.helpDialog.open) return;

    const tag = e.target.tagName;
    const isInteractive = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A' || e.target.getAttribute('role') === 'tab';

    if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        openHelpDialog();
      }
      return;
    }

    if (isInteractive && (e.key === ' ' || e.key === 'Enter')) return;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const lower = e.key.toLowerCase();
    if (e.key === ' ' || lower === 'p') {
      e.preventDefault();
      togglePause();
    } else if (lower === 'r') {
      e.preventDefault();
      resetAll(true);
    } else if (e.key === '1') {
      setView('thermal');
    } else if (e.key === '2') {
      setView('xray');
    } else if (e.key === '3') {
      setView('screen');
    } else if (lower === 'c') {
      setMode(uiState.mode === 'single' ? 'compare' : 'single');
    }
  });

  // Main Animation Loop
  let lastTime = performance.now();
  let uiAccum = 0;

  function loop(now) {
    const realDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (uiState.running) {
      const simDt = realDt * uiState.speed;
      const particleDt = realDt * (0.7 + uiState.speed * 0.3);
      simA.step(simDt);
      if (uiState.mode === 'single') {
        rendererSingle.updateParticles(simA, particleDt, uiState.reducedMotion);
      } else {
        simB.step(simDt);
        rendererCompareA.updateParticles(simA, particleDt, uiState.reducedMotion);
        rendererCompareB.updateParticles(simB, particleDt, uiState.reducedMotion);
      }
    }

    renderPhones(realDt);

    uiAccum += realDt;
    if (uiAccum >= 0.08) {
      uiAccum = 0;
      updateUI();
    }

    requestAnimationFrame(loop);
  }

  // Boot
  syncControlsFromState();
  setView('thermal');
  resetAll(true);
  requestAnimationFrame(loop);
}

initThermalLabApp();
