// Telemetry CSV/JSON serialization and browser file download helper

export function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function fmtNum(val, digits = 2) {
  return Number.isFinite(val) ? val.toFixed(digits) : '0';
}

export function formatTelemetryCSV(simA, simB = null, meta = {}) {
  const rows = [];
  const samplesA = simA.exportSamples;

  if (!simB) {
    rows.push([
      'time_s',
      'skin_max_c',
      'skin_avg_c',
      'soc_junction_c',
      'battery_c',
      'fps',
      'frame_time_ms',
      'watts',
      'throttle_pct',
      'effective_limit_c',
      'refresh_hz',
      'brightness_pct'
    ].join(','));

    for (const s of samplesA) {
      rows.push([
        fmtNum(s.time, 2),
        fmtNum(s.skin, 2),
        fmtNum(s.skinAvg, 2),
        fmtNum(s.soc, 2),
        fmtNum(s.battery, 2),
        fmtNum(s.fps, 1),
        fmtNum(s.frameTimeMs, 2),
        fmtNum(s.watts, 2),
        fmtNum(s.throttle * 100, 1),
        fmtNum(s.limit, 1),
        Math.round(s.refreshHz),
        Math.round(s.brightness)
      ].map(csvEscape).join(','));
    }
  } else {
    const samplesB = simB.exportSamples;
    const len = Math.max(samplesA.length, samplesB.length);
    const labelA = meta.labelA || 'A';
    const labelB = meta.labelB || 'B';

    rows.push([
      'time_s',
      'label_a',
      'a_skin_max_c',
      'a_soc_c',
      'a_battery_c',
      'a_fps',
      'a_watts',
      'a_throttle_pct',
      'label_b',
      'b_skin_max_c',
      'b_soc_c',
      'b_battery_c',
      'b_fps',
      'b_watts',
      'b_throttle_pct',
      'delta_skin_b_minus_a_c',
      'delta_fps_b_minus_a'
    ].map(csvEscape).join(','));

    for (let i = 0; i < len; i++) {
      const a = samplesA[i] || samplesA[samplesA.length - 1];
      const b = samplesB[i] || samplesB[samplesB.length - 1];
      const t = a ? a.time : (b ? b.time : 0);
      const dSkin = (a && b) ? (b.skin - a.skin) : 0;
      const dFps = (a && b) ? (b.fps - a.fps) : 0;

      rows.push([
        fmtNum(t, 2),
        labelA,
        a ? fmtNum(a.skin, 2) : '',
        a ? fmtNum(a.soc, 2) : '',
        a ? fmtNum(a.battery, 2) : '',
        a ? fmtNum(a.fps, 1) : '',
        a ? fmtNum(a.watts, 2) : '',
        a ? fmtNum(a.throttle * 100, 1) : '',
        labelB,
        b ? fmtNum(b.skin, 2) : '',
        b ? fmtNum(b.soc, 2) : '',
        b ? fmtNum(b.battery, 2) : '',
        b ? fmtNum(b.fps, 1) : '',
        b ? fmtNum(b.watts, 2) : '',
        b ? fmtNum(b.throttle * 100, 1) : '',
        fmtNum(dSkin, 2),
        fmtNum(dFps, 1)
      ].map(csvEscape).join(','));
    }
  }

  // Prepend UTF-8 BOM for proper Excel Vietnamese display
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

export function formatTelemetryJSON(simA, simB = null, meta = {}) {
  const payload = {
    schemaVersion: '2.0.0',
    exportedAt: new Date().toISOString(),
    mode: simB ? 'compare' : 'single',
    scenario: meta.scenario || null,
    primary: {
      label: meta.labelA || 'Primary',
      config: simA.getConfigSnapshot(),
      samples: simA.exportSamples,
      events: simA.events
    }
  };

  if (simB) {
    payload.secondary = {
      label: meta.labelB || 'Secondary',
      config: simB.getConfigSnapshot(),
      samples: simB.exportSamples,
      events: simB.events
    };
  }

  return JSON.stringify(payload, null, 2);
}

export function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
