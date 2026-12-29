// Shared simulation constants, hardware profiles, and pure helper functions

export const NX = 24;
export const NY = 48;
export const CELL_COUNT = NX * NY;
export const HISTORY_INTERVAL = 0.6;
export const MAX_HISTORY = 180;
export const MAX_EXPORT_SAMPLES = 3600;
export const MAX_PINNED_PROBES = 3;
export const MAX_LOG_ENTRIES = 60;

export const WORKLOADS = {
  idle: {
    name: 'Chờ (Idle)',
    shortName: 'Idle',
    socW: 0.7,
    camW: 0.0,
    dispW: 0.5,
    demandFps: 24,
    maxFps: 24,
    baseLoad: 0.12
  },
  youtube: {
    name: 'YouTube 4K HDR',
    shortName: 'YouTube 4K',
    socW: 2.3,
    camW: 0.0,
    dispW: 1.1,
    demandFps: 60,
    maxFps: 60,
    baseLoad: 0.35
  },
  camera8k: {
    name: 'Quay Video 8K/108MP',
    shortName: 'Quay 8K',
    socW: 4.6,
    camW: 2.0,
    dispW: 0.9,
    demandFps: 30,
    maxFps: 30,
    baseLoad: 0.72
  },
  genshin: {
    name: 'Genshin Impact Max',
    shortName: 'Genshin',
    socW: 7.9,
    camW: 0.0,
    dispW: 1.2,
    demandFps: 60,
    maxFps: 120,
    baseLoad: 0.92
  },
  stress: {
    name: '3DMark Stress Test',
    shortName: '3DMark',
    socW: 10.1,
    camW: 0.0,
    dispW: 1.1,
    demandFps: 120,
    maxFps: 120,
    baseLoad: 1.00
  },
  overload: {
    name: 'Burn-in Quá tải',
    shortName: 'Burn-in',
    socW: 12.8,
    camW: 0.6,
    dispW: 1.4,
    demandFps: 120,
    maxFps: 120,
    baseLoad: 1.00
  },
  custom: {
    name: 'Tùy chỉnh công suất',
    shortName: 'Custom',
    socW: 8.5,
    camW: 0.0,
    dispW: 1.1,
    demandFps: 90,
    maxFps: 120,
    baseLoad: 0.95,
    isCustom: true
  }
};

export const SOC_PROFILES = {
  sd8g1: {
    name: 'Snapdragon 8 Gen 1',
    shortName: 'SD 8 Gen 1',
    maxCpu: 3.00,
    maxGpu: 818,
    heatMult: 1.00,
    perfMult: 1.00,
    rjc: 3.7
  },
  exynos2200: {
    name: 'Exynos 2200',
    shortName: 'Exynos 2200',
    maxCpu: 2.80,
    maxGpu: 1300,
    heatMult: 1.06,
    perfMult: 0.93,
    rjc: 3.9
  }
};

export const COMPARE_SCENARIOS = {
  soc: {
    label: 'SD 8 Gen 1 vs Exynos 2200',
    labelA: 'A: SD 8 Gen 1',
    labelB: 'B: Exynos 2200',
    patchA: { soc: 'sd8g1' },
    patchB: { soc: 'exynos2200' }
  },
  gos: {
    label: 'GOS Bật vs GOS Tắt',
    labelA: 'A: GOS Bật',
    labelB: 'B: GOS Tắt',
    patchA: { gosEnabled: true, thermalLimit: 46.0 },
    patchB: { gosEnabled: false, thermalLimit: 46.0 }
  },
  cooler: {
    label: 'Không quạt vs Sò lạnh Peltier',
    labelA: 'A: Không quạt',
    labelB: 'B: Sò lạnh Peltier',
    patchA: { cooler: false },
    patchB: { cooler: true }
  },
  case: {
    label: 'Trần máy vs Ốp dày',
    labelA: 'A: Không ốp',
    labelB: 'B: Ốp dày',
    patchA: { thickCase: false },
    patchB: { thickCase: true }
  },
  vc: {
    label: 'Có Buồng hơi vs Không VC',
    labelA: 'A: Có Vapor Chamber',
    labelB: 'B: Không có VC',
    patchA: { vaporChamberEnabled: true },
    patchB: { vaporChamberEnabled: false }
  }
};

// S22 Ultra 0.4mm double-bonded stainless-steel S-shaped / dog-leg Vapor Chamber
export function isVaporChamberCell(x, y) {
  return (
    (x >= 11 && x <= 18 && y >= 7 && y <= 15) ||
    (x >= 10 && x <= 15 && y >= 16 && y <= 18) ||
    (x >= 8 && x <= 13 && y >= 19 && y <= 21) ||
    (x >= 8 && x <= 12 && y >= 22 && y <= 34)
  );
}

// Exact grid-cell outer contour matching isVaporChamberCell(x, y)
export const VAPOR_CHAMBER_POLYGON = [
  [11, 7],
  [19, 7],
  [19, 16],
  [16, 16],
  [16, 19],
  [14, 19],
  [14, 22],
  [13, 22],
  [13, 35],
  [8, 35],
  [8, 19],
  [10, 19],
  [10, 16],
  [11, 16]
];

// Zones: 0=Frame, 1=Body/Graphite, 2=SoC, 3=Camera, 4=VaporChamber, 5=Battery, 6=ChargingIC, 7=SPen
export const BASE_ZONE_NAMES = [
  'Khung Armor Aluminum',
  'Mặt lưng kính + Graphite',
  'SoC',
  'Cụm Camera 108MP & ISP',
  'Buồng hơi Thép 0.4mm (Vapor Chamber)',
  'Khối Pin 5000mAh',
  'IC Sạc nhanh 45W / USB-C',
  'Khe bút S-Pen'
];

export const IRONBOW_PALETTE = [
  [11, 13, 61],    // 20°C deep navy
  [59, 15, 112],   // ~26°C purple-indigo
  [140, 41, 129],  // ~33°C magenta
  [222, 73, 104],  // ~39°C crimson
  [254, 159, 109], // ~45°C orange
  [252, 253, 191], // ~52°C pale yellow
  [255, 255, 255]  // 58°C white hot
];

export const TEMP_SCALE_MIN = 20;
export const TEMP_SCALE_MAX = 58;

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function formatClock(sec) {
  const safeSec = Math.max(0, Math.floor(sec));
  const m = Math.floor(safeSec / 60).toString().padStart(2, '0');
  const s = (safeSec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function getZoneDisplayName(zoneIdx, socKey = 'sd8g1') {
  if (zoneIdx === 2) {
    const profile = SOC_PROFILES[socKey] || SOC_PROFILES.sd8g1;
    return `${profile.name} + Gel-TIM (SoC)`;
  }
  return BASE_ZONE_NAMES[zoneIdx] ?? 'Không xác định';
}

export function tempToRGB(t) {
  const norm = clamp((t - TEMP_SCALE_MIN) / (TEMP_SCALE_MAX - TEMP_SCALE_MIN), 0, 1);
  const scaled = norm * (IRONBOW_PALETTE.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const c0 = IRONBOW_PALETTE[idx];
  const c1 = IRONBOW_PALETTE[Math.min(IRONBOW_PALETTE.length - 1, idx + 1)];
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * frac),
    Math.round(c0[1] + (c1[1] - c0[1]) * frac),
    Math.round(c0[2] + (c1[2] - c0[2]) * frac)
  ];
}
