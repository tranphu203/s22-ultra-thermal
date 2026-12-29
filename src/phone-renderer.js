import {
  NX,
  NY,
  CELL_COUNT,
  WORKLOADS,
  SOC_PROFILES,
  VAPOR_CHAMBER_POLYGON,
  clamp,
  formatClock,
  tempToRGB
} from './constants.js';

const NUM_FLOW_PARTICLES = 135;
const PHONE_PAD = 12;

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export class PhoneRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.logicalW = options.width ?? 300;
    this.logicalH = options.height ?? 610;
    this.dpr = 1;

    this.offCanvas = document.createElement('canvas');
    this.offCanvas.width = NX;
    this.offCanvas.height = NY;
    this.offCtx = this.offCanvas.getContext('2d');
    this.imgData = this.offCtx.createImageData(NX, NY);

    this.particles = [];
    this.screenAngle = 0;
    this.screenRenderAccum = 0;
    this.hitchCountdown = 0;

    this.resize(this.logicalW, this.logicalH);
    this.initParticles(false);
  }

  resize(logicalW, logicalH) {
    this.logicalW = logicalW;
    this.logicalH = logicalH;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);

    this.canvas.width = Math.round(logicalW * this.dpr);
    this.canvas.height = Math.round(logicalH * this.dpr);
    this.canvas.style.width = `${logicalW}px`;
    this.canvas.style.height = `${logicalH}px`;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.innerX = PHONE_PAD;
    this.innerY = PHONE_PAD;
    this.innerW = logicalW - PHONE_PAD * 2;
    this.innerH = logicalH - PHONE_PAD * 2;
    this.scale = logicalW / 300;
  }

  initParticles(charging = false) {
    this.particles.length = 0;
    for (let i = 0; i < NUM_FLOW_PARTICLES; i++) {
      this.particles.push(this.spawnParticle(charging));
    }
  }

  spawnParticle(charging = false) {
    const r = Math.random();
    let x;
    let y;
    if (r < 0.65) {
      x = 12 + Math.random() * 6.5;
      y = 8 + Math.random() * 7.5;
    } else if (r < 0.82 && charging) {
      x = 6 + Math.random() * 10;
      y = 26 + Math.random() * 16;
    } else {
      x = 2 + Math.random() * (NX - 4);
      y = 3 + Math.random() * (NY - 6);
    }
    return {
      x,
      y,
      life: Math.random(),
      maxLife: 0.8 + Math.random() * 1.4
    };
  }

  updateParticles(sim, dt, reducedMotion = false) {
    const speedMult = reducedMotion ? 0.25 : 1.0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life += dt * 0.55 * speedMult;
      const gx = clamp(Math.floor(p.x), 0, NX - 1);
      const gy = clamp(Math.floor(p.y), 0, NY - 1);
      const idx = gy * NX + gx;

      const vx = sim.gradX[idx] * 2.2;
      const vy = sim.gradY[idx] * 2.2;
      const mag = Math.hypot(vx, vy);

      if (mag > 0.04) {
        p.x += vx * dt * 2.4 * speedMult;
        p.y += vy * dt * 2.4 * speedMult;
      } else {
        p.life += dt * 1.4 * speedMult;
      }

      if (p.life > p.maxLife || p.x < 0.5 || p.x > NX - 0.5 || p.y < 0.5 || p.y > NY - 0.5) {
        this.particles[i] = this.spawnParticle(sim.state.charging);
      }
    }
  }

  clientToGridCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = (clientX - rect.left) * (this.logicalW / rect.width);
    const y = (clientY - rect.top) * (this.logicalH / rect.height);
    const gx = Math.floor(((x - this.innerX) / this.innerW) * NX);
    const gy = Math.floor(((y - this.innerY) / this.innerH) * NY);
    if (gx >= 0 && gx < NX && gy >= 0 && gy < NY) {
      return { x: gx, y: gy };
    }
    return null;
  }

  render(sim, opts = {}) {
    const {
      view = 'thermal',
      showFlow = true,
      showVectors = true,
      showLabels = true,
      hoverCell = null,
      pinnedProbes = [],
      running = true,
      realDt = 0.016,
      reducedMotion = false
    } = opts;

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.logicalW, this.logicalH);

    this.drawChassisFrame(ctx, sim, view);

    ctx.save();
    drawRoundedRectPath(ctx, this.innerX, this.innerY, this.innerW, this.innerH, 14 * this.scale);
    ctx.clip();

    if (view === 'thermal' || view === 'xray') {
      const d = this.imgData.data;
      for (let i = 0; i < CELL_COUNT; i++) {
        const [r, g, b] = tempToRGB(sim.temp[i]);
        const o = i * 4;
        d[o] = r;
        d[o + 1] = g;
        d[o + 2] = b;
        d[o + 3] = 255;
      }
      this.offCtx.putImageData(this.imgData, 0, 0);

      if (view === 'xray') {
        ctx.fillStyle = '#0c1322';
        ctx.fillRect(this.innerX, this.innerY, this.innerW, this.innerH);
        this.drawInternalComponents(ctx, sim, 0.95);
        ctx.globalAlpha = 0.58;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.offCanvas, this.innerX, this.innerY, this.innerW, this.innerH);
        ctx.globalAlpha = 1.0;
      } else {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.offCanvas, this.innerX, this.innerY, this.innerW, this.innerH);
        this.drawInternalComponents(ctx, sim, 0.25);
      }

      if (sim.state.cooler) {
        this.drawPeltierOverlay(ctx, sim);
      }

      if (showVectors) {
        this.drawFlowVectors(ctx, sim);
      }

      if (showFlow) {
        this.drawFlowParticles(ctx, sim);
      }

      if (showLabels) {
        this.drawComponentLabels(ctx, sim);
      }

      this.drawCameraRings(ctx);
      this.drawHotspotMarker(ctx, sim);

      if (sim.state.thickCase) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.lineWidth = Math.max(4, 7 * this.scale);
        drawRoundedRectPath(
          ctx,
          this.innerX + 3 * this.scale,
          this.innerY + 3 * this.scale,
          this.innerW - 6 * this.scale,
          this.innerH - 6 * this.scale,
          12 * this.scale
        );
        ctx.stroke();
      }
    } else {
      this.drawFrontScreen(ctx, sim, realDt, running, reducedMotion);
    }

    // Pinned probes (always drawn on rear views)
    if (view !== 'screen' && pinnedProbes.length > 0) {
      this.drawPinnedProbes(ctx, sim, pinnedProbes);
    }

    // Live hover crosshair
    if (hoverCell && view !== 'screen') {
      const px = this.innerX + ((hoverCell.x + 0.5) / NX) * this.innerW;
      const py = this.innerY + ((hoverCell.y + 0.5) / NY) * this.innerH;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 7 * this.scale, 0, Math.PI * 2);
      ctx.moveTo(px - 12 * this.scale, py);
      ctx.lineTo(px + 12 * this.scale, py);
      ctx.moveTo(px, py - 12 * this.scale);
      ctx.lineTo(px, py + 12 * this.scale);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawChassisFrame(ctx, sim, view = 'thermal') {
    const grad = ctx.createLinearGradient(0, 0, this.logicalW, this.logicalH);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    drawRoundedRectPath(ctx, 2, 2, this.logicalW - 4, this.logicalH - 4, 20 * this.scale);
    ctx.fill();

    ctx.strokeStyle = sim.state.tSkinMax > 48 ? 'rgba(239, 68, 68, 0.85)' : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Side buttons: right edge on front AMOLED view, left edge on rear FLIR/X-Ray view
    const btnX = view === 'screen' ? this.logicalW - 3 : 0;
    ctx.fillStyle = '#64748b';
    ctx.fillRect(btnX, 130 * this.scale, 3, 62 * this.scale);
    ctx.fillRect(btnX, 212 * this.scale, 3, 34 * this.scale);
  }

  drawInternalComponents(ctx, sim, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const cw = this.innerW / NX;
    const ch = this.innerH / NY;

    // S-Pen Silo (bottom-right on rear view)
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.fillRect(this.innerX + 20 * cw, this.innerY + 21 * ch, 3 * cw, 25 * ch);
    ctx.strokeRect(this.innerX + 20 * cw, this.innerY + 21 * ch, 3 * cw, 25 * ch);

    // 5000mAh Battery (left-center below camera module)
    ctx.fillStyle = '#172554';
    ctx.strokeStyle = '#38bdf8';
    ctx.fillRect(this.innerX + 3 * cw, this.innerY + 19 * ch, 16 * cw, 21 * ch);
    ctx.strokeRect(this.innerX + 3 * cw, this.innerY + 19 * ch, 16 * cw, 21 * ch);

    // Charging IC / USB-C Bottom sub-board
    ctx.fillStyle = '#064e3b';
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.2;
    ctx.fillRect(this.innerX + 7 * cw, this.innerY + 41 * ch, 10 * cw, 5 * ch);
    ctx.strokeRect(this.innerX + 7 * cw, this.innerY + 41 * ch, 10 * cw, 5 * ch);

    // Double-Bonded 0.4mm Stainless-Steel S-Shaped Vapor Chamber + Gel-TIM/Nano-TIM
    if (sim.state.vaporChamberEnabled) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      VAPOR_CHAMBER_POLYGON.forEach(([px, py], idx) => {
        const vx = this.innerX + px * cw;
        const vy = this.innerY + py * ch;
        if (idx === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Internal 2-phase vapor micro-channel groove path (SoC evaporator -> battery condenser)
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(this.innerX + 15 * cw, this.innerY + 12 * ch);
      ctx.lineTo(this.innerX + 13 * cw, this.innerY + 17.5 * ch);
      ctx.lineTo(this.innerX + 10.5 * cw, this.innerY + 20.5 * ch);
      ctx.lineTo(this.innerX + 10.5 * cw, this.innerY + 33 * ch);
      ctx.stroke();
      ctx.restore();

      // Gel-TIM + Nano-TIM thermal interface pad collar over SoC
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(this.innerX + 11.5 * cw, this.innerY + 7.5 * ch, 7.2 * cw, 8.2 * ch);
    }

    // SoC Chipset Die (upper-right mainboard)
    ctx.fillStyle = '#0f2942';
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 1.8;
    ctx.fillRect(this.innerX + 12 * cw, this.innerY + 8 * ch, 7 * cw, 8 * ch);
    ctx.strokeRect(this.innerX + 12 * cw, this.innerY + 8 * ch, 7 * cw, 8 * ch);

    ctx.restore();
  }

  drawPeltierOverlay(ctx, sim) {
    const cx = this.innerX + (12 / NX) * this.innerW;
    const cy = this.innerY + (18.5 / NY) * this.innerH;
    const rad = (5.4 / NX) * this.innerW;
    const reducedContact = sim.state.thickCase;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fillStyle = reducedContact ? 'rgba(245, 158, 11, 0.22)' : 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = reducedContact ? '#f59e0b' : '#38bdf8';
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = reducedContact ? '#fef3c7' : '#e0f2fe';
    ctx.font = `bold ${Math.max(8, Math.round(9.5 * this.scale))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(reducedContact ? 'PELTIER (35%)' : 'PELTIER COOLER', cx, cy + 3 * this.scale);
    ctx.restore();
  }

  drawCameraRings(ctx) {
    const cw = this.innerW / NX;
    const ch = this.innerH / NY;
    const lenses = [
      { x: 4.2, y: 5.5, r: 16 },
      { x: 4.2, y: 9.8, r: 16 },
      { x: 4.2, y: 14.1, r: 16 },
      { x: 7.7, y: 7.5, r: 10 },
      { x: 7.7, y: 12.1, r: 11 }
    ];
    ctx.save();
    for (const l of lenses) {
      const cx = this.innerX + l.x * cw;
      const cy = this.innerY + l.y * ch;
      ctx.beginPath();
      ctx.arc(cx, cy, l.r * this.scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 15, 28, 0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFlowVectors(ctx, sim) {
    const cw = this.innerW / NX;
    const ch = this.innerH / NY;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 1.1;

    for (let y = 2; y < NY - 1; y += 3) {
      for (let x = 2; x < NX - 1; x += 3) {
        const i = y * NX + x;
        const gx = sim.gradX[i];
        const gy = sim.gradY[i];
        const mag = Math.hypot(gx, gy);
        if (mag < 0.08) continue;

        const len = Math.min(18 * this.scale, mag * 8.5 * this.scale);
        const angle = Math.atan2(gy, gx);
        const sx = this.innerX + (x + 0.5) * cw;
        const sy = this.innerY + (y + 0.5) * ch;
        const ex = sx + Math.cos(angle) * len;
        const ey = sy + Math.sin(angle) * len;
        const head = 4.2 * this.scale;

        ctx.globalAlpha = Math.min(0.85, mag * 0.45);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex - Math.cos(angle - 0.5) * head, ey - Math.sin(angle - 0.5) * head);
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - Math.cos(angle + 0.5) * head, ey - Math.sin(angle + 0.5) * head);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawFlowParticles(ctx, sim) {
    const cw = this.innerW / NX;
    const ch = this.innerH / NY;
    ctx.save();
    for (const p of this.particles) {
      const gx = clamp(Math.floor(p.x), 0, NX - 1);
      const gy = clamp(Math.floor(p.y), 0, NY - 1);
      const idx = gy * NX + gx;
      const mag = Math.hypot(sim.gradX[idx], sim.gradY[idx]);
      if (mag < 0.06) continue;

      const alpha = Math.sin((p.life / p.maxLife) * Math.PI) * Math.min(1, mag * 0.7);
      const px = this.innerX + p.x * cw;
      const py = this.innerY + p.y * ch;

      ctx.fillStyle = sim.temp[idx] > 42
        ? `rgba(255, 250, 180, ${alpha})`
        : `rgba(125, 211, 252, ${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, 2.2 * this.scale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawComponentLabels(ctx, sim) {
    const cw = this.innerW / NX;
    const ch = this.innerH / NY;
    const fontSize = Math.max(8, Math.round(9.8 * this.scale));
    const socP = SOC_PROFILES[sim.state.soc] || SOC_PROFILES.sd8g1;

    ctx.save();
    ctx.font = `bold ${fontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';

    const labels = [
      { txt: socP.shortName, x: 15.5, y: 11.8, temp: sim.getZoneAvgTemp(2) },
      sim.state.vaporChamberEnabled
        ? { txt: 'VC Thép 0.4mm', x: 11.0, y: 25.5, temp: sim.getZoneAvgTemp(4) }
        : { txt: 'Không có VC', x: 11.0, y: 25.5, temp: sim.getZoneAvgTemp(5) },
      { txt: 'Pin 5000mAh', x: 10.8, y: 36.2, temp: sim.state.tBattery },
      {
        txt: sim.state.charging
          ? (sim.state.chargingPaused ? 'Sạc Tạm Ngắt' : 'Sạc 45W')
          : 'IC Sạc',
        x: 12.0,
        y: 43.5,
        temp: sim.getZoneAvgTemp(6)
      }
    ];

    for (const lb of labels) {
      const lx = this.innerX + lb.x * cw;
      const ly = this.innerY + lb.y * ch;
      const text = `${lb.txt} (${lb.temp.toFixed(1)}°)`;
      const w = ctx.measureText(text).width + 10 * this.scale;
      const h = fontSize + 6 * this.scale;
      ctx.fillStyle = 'rgba(8, 12, 20, 0.78)';
      drawRoundedRectPath(ctx, lx - w / 2, ly - h / 2, w, h, 4 * this.scale);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(text, lx, ly + fontSize * 0.34);
    }

    // S-Pen vertical tag (bottom-right on rear view)
    ctx.save();
    ctx.translate(this.innerX + 21.5 * cw, this.innerY + 33.5 * ch);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.fillText('S-PEN', 0, fontSize * 0.3);
    ctx.restore();

    ctx.restore();
  }

  drawHotspotMarker(ctx, sim) {
    const hotspot = sim.getHotspotCell();
    const px = this.innerX + ((hotspot.x + 0.5) / NX) * this.innerW;
    const py = this.innerY + ((hotspot.y + 0.5) / NY) * this.innerH;
    const fontSize = Math.max(8, Math.round(9.8 * this.scale));

    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px - 6 * this.scale, py);
    ctx.lineTo(px + 6 * this.scale, py);
    ctx.moveTo(px, py - 6 * this.scale);
    ctx.lineTo(px, py + 6 * this.scale);
    ctx.stroke();

    ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
    const tag = `MAX ${hotspot.temp.toFixed(1)}°C`;
    ctx.font = `bold ${fontSize}px ui-monospace, monospace`;
    const tw = ctx.measureText(tag).width + 8 * this.scale;
    const th = fontSize + 5 * this.scale;
    const tx = clamp(px - tw / 2, this.innerX + 4, this.innerX + this.innerW - tw - 4);
    const ty = Math.max(this.innerY + 6, py - 24 * this.scale);
    drawRoundedRectPath(ctx, tx, ty, tw, th, 4 * this.scale);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(tag, tx + 4 * this.scale, ty + th - 4 * this.scale);
    ctx.restore();
  }

  drawPinnedProbes(ctx, sim, pinnedProbes) {
    const fontSize = Math.max(8, Math.round(9.5 * this.scale));
    ctx.save();
    ctx.font = `bold ${fontSize}px ui-monospace, monospace`;

    for (let i = 0; i < pinnedProbes.length; i++) {
      const pin = pinnedProbes[i];
      const info = sim.getCellInfo(pin.x, pin.y);
      const px = this.innerX + ((pin.x + 0.5) / NX) * this.innerW;
      const py = this.innerY + ((pin.y + 0.5) / NY) * this.innerH;

      // Crosshair dot
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0b0f17';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 4.5 * this.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Live temperature pill
      const tag = `P${i + 1} ${info.temp.toFixed(1)}°`;
      const tw = ctx.measureText(tag).width + 8 * this.scale;
      const th = fontSize + 5 * this.scale;
      const tx = clamp(px + 8 * this.scale, this.innerX + 4, this.innerX + this.innerW - tw - 4);
      const ty = clamp(py - th / 2, this.innerY + 4, this.innerY + this.innerH - th - 4);

      ctx.fillStyle = 'rgba(11, 15, 23, 0.88)';
      drawRoundedRectPath(ctx, tx, ty, tw, th, 4 * this.scale);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.textAlign = 'left';
      ctx.fillText(tag, tx + 4 * this.scale, ty + th - 4 * this.scale);
    }

    ctx.restore();
  }

  drawFrontScreen(ctx, sim, realDt, running, reducedMotion) {
    const s = this.scale;
    ctx.fillStyle = '#050810';
    ctx.fillRect(this.innerX, this.innerY, this.innerW, this.innerH);

    // Emergency Shutdown Screen
    if (sim.state.isShutdown) {
      const cx = this.innerX + this.innerW / 2;
      ctx.fillStyle = '#000000';
      ctx.fillRect(this.innerX, this.innerY, this.innerW, this.innerH);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ef4444';
      ctx.font = `bold ${Math.round(32 * s)}px system-ui, sans-serif`;
      ctx.fillText('🌡️', cx, this.innerY + 215 * s);
      ctx.font = `bold ${Math.round(14 * s)}px system-ui, sans-serif`;
      ctx.fillText('THIẾT BỊ ĐÃ TẮT DO QUÁ NHIỆT', cx, this.innerY + 255 * s);
      ctx.fillStyle = '#94a3b8';
      ctx.font = `${Math.round(11.5 * s)}px system-ui, sans-serif`;
      ctx.fillText('Galaxy S22 Ultra đang hạ nhiệt bảo vệ SoC', cx, this.innerY + 280 * s);
      ctx.fillStyle = '#38bdf8';
      ctx.font = `bold ${Math.round(16 * s)}px ui-monospace, monospace`;
      ctx.fillText(
        `Vỏ: ${sim.state.tSkinMax.toFixed(1)}°C | SoC: ${sim.state.tSocJunction.toFixed(0)}°C`,
        cx,
        this.innerY + 318 * s
      );
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `${Math.round(11 * s)}px ui-monospace, monospace`;
      ctx.fillText(
        `Thời gian làm mát: ${formatClock(sim.state.shutdownTimer)}`,
        cx,
        this.innerY + 344 * s
      );
      return;
    }

    // Cadence limiter: advances scene at actual simulated FPS + frame hitches
    if (running) {
      const motionScale = reducedMotion ? 0.25 : 1.0;
      if (this.hitchCountdown > 0) {
        this.hitchCountdown -= realDt;
      } else {
        this.screenRenderAccum += realDt;
        const stepInterval = 1 / Math.max(6, sim.state.actualFps);
        if (this.screenRenderAccum >= stepInterval) {
          const angularRate = sim.state.preset === 'idle' ? 0.35 : 2.1;
          this.screenAngle += stepInterval * angularRate * motionScale;
          this.screenRenderAccum %= stepInterval;
          if (!reducedMotion && sim.state.stutterLevel > 0.25 && Math.random() < sim.state.stutterLevel * 0.22) {
            this.hitchCountdown = 0.08 + Math.random() * 0.14 * sim.state.stutterLevel;
          }
        }
      }
    }

    const cx = this.innerX + this.innerW / 2;
    const cy = this.innerY + this.innerH * 0.48;

    const bgGrad = ctx.createRadialGradient(cx, cy, 20 * s, cx, cy, 240 * s);
    bgGrad.addColorStop(0, sim.state.tSkinMax > 47 ? '#3b0a14' : '#0f2847');
    bgGrad.addColorStop(1, '#050810');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(this.innerX, this.innerY, this.innerW, this.innerH);

    // Rotating 3D-projected rings (cyan / amber / coral thermal palette)
    const ringColors = ['#38bdf8', '#f59e0b', '#fb7185'];
    ctx.save();
    ctx.translate(cx, cy);
    for (let ring = 0; ring < 3; ring++) {
      const a = this.screenAngle * (1 + ring * 0.35) + ring * 1.1;
      const rx = (86 - ring * 16) * s;
      const ry = (Math.abs((38 + ring * 14) * Math.sin(a * 0.6)) + 12) * s;
      ctx.strokeStyle = ringColors[ring];
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, a * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      for (let n = 0; n < 6; n++) {
        const theta = a + (n * Math.PI * 2) / 6;
        const ox = Math.cos(theta) * rx;
        const oy = Math.sin(theta) * ry;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ox, oy, 3 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const pulse = (18 + Math.sin(this.screenAngle * 3) * 4) * s;
    ctx.fillStyle = sim.state.tSkinMax > 46 ? '#ef4444' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Frame pacing smoothness bar
    const barY = this.innerY + this.innerH - 118 * s;
    const markerX = this.innerX + 24 * s + ((Math.sin(this.screenAngle * 1.8) + 1) / 2) * (this.innerW - 48 * s);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(this.innerX + 20 * s, barY, this.innerW - 40 * s, 8 * s);
    ctx.fillStyle = sim.state.actualFps < 35 ? '#ef4444' : (sim.state.actualFps < 55 ? '#f59e0b' : '#10b981');
    ctx.fillRect(markerX - 16 * s, barY - 3 * s, 32 * s, 14 * s);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `${Math.round(10.5 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Thanh kiểm tra độ mượt (Frame Pacing)', cx, barY + 25 * s);

    // Top Status Bar + Punch-hole Camera
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `bold ${Math.round(10.5 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('5G  12:00', this.innerX + 14 * s, this.innerY + 20 * s);
    ctx.textAlign = 'right';
    const chargePrefix = sim.state.charging && !sim.state.chargingPaused ? '⚡' : '';
    ctx.fillText(`${chargePrefix}${Math.round(sim.state.batteryPct)}%`, this.innerX + this.innerW - 14 * s, this.innerY + 20 * s);

    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(cx, this.innerY + 16 * s, 6.2 * s, 0, Math.PI * 2);
    ctx.fill();

    // Floating Perf Z / FPS HUD
    ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
    drawRoundedRectPath(ctx, this.innerX + 12 * s, this.innerY + 34 * s, this.innerW - 24 * s, 58 * s, 10 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = sim.state.actualFps < 35 ? '#f87171' : (sim.state.actualFps < 52 ? '#fbbf24' : '#34d399');
    ctx.font = `bold ${Math.round(19 * s)}px ui-monospace, monospace`;
    ctx.fillText(`${Math.round(sim.state.actualFps)} FPS`, this.innerX + 20 * s, this.innerY + 60 * s);

    ctx.fillStyle = '#94a3b8';
    ctx.font = `${Math.round(10 * s)}px ui-monospace, monospace`;
    ctx.fillText(
      `${sim.state.refreshHz}Hz • ${sim.state.frameTimeMs.toFixed(1)}ms • ${Math.round(sim.state.brightness)}%`,
      this.innerX + 20 * s,
      this.innerY + 80 * s
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = sim.state.tSkinMax > 45 ? '#f87171' : '#fbbf24';
    ctx.font = `bold ${Math.round(14.5 * s)}px ui-monospace, monospace`;
    ctx.fillText(`${sim.state.tSkinMax.toFixed(1)}°C`, this.innerX + this.innerW - 20 * s, this.innerY + 58 * s);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `${Math.round(10 * s)}px system-ui, sans-serif`;
    const wl = WORKLOADS[sim.state.preset] || WORKLOADS.genshin;
    ctx.fillText(wl.shortName, this.innerX + this.innerW - 20 * s, this.innerY + 78 * s);

    // One UI Overheat Warning Banner
    if (sim.state.tSkinMax >= 45.5) {
      const severe = sim.state.tSkinMax >= 49.5;
      ctx.fillStyle = severe ? 'rgba(185, 28, 28, 0.94)' : 'rgba(180, 83, 9, 0.92)';
      drawRoundedRectPath(ctx, this.innerX + 14 * s, this.innerY + 106 * s, this.innerW - 28 * s, 54 * s, 12 * s);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.round(10.8 * s)}px system-ui, sans-serif`;
      ctx.fillText(
        severe ? 'CẢNH BÁO QUÁ NHIỆT NGUY HIỂM' : 'Điện thoại đang quá nóng',
        this.innerX + 22 * s,
        this.innerY + 127 * s
      );
      ctx.font = `${Math.round(9.8 * s)}px system-ui, sans-serif`;
      ctx.fillStyle = '#fef2f2';
      ctx.fillText(
        severe ? 'Đang đóng ứng dụng & chuẩn bị ngắt nguồn...' : 'Đã giảm độ sáng màn hình & giới hạn GPU.',
        this.innerX + 22 * s,
        this.innerY + 146 * s
      );
    }

    // Physical dimming overlay
    const dimOpacity = Math.max(0, (100 - sim.state.brightness) / 100) * 0.72;
    if (dimOpacity > 0.01) {
      ctx.fillStyle = `rgba(0, 0, 0, ${dimOpacity})`;
      ctx.fillRect(this.innerX, this.innerY, this.innerW, this.innerH);
    }

    // Red thermal edge vignette on severe overheating
    if (sim.state.tSkinMax > 46) {
      const glow = Math.min(0.42, (sim.state.tSkinMax - 46) * 0.06);
      const vGrad = ctx.createRadialGradient(cx, cy, 80 * s, cx, cy, 290 * s);
      vGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      vGrad.addColorStop(1, `rgba(239, 68, 68, ${glow})`);
      ctx.fillStyle = vGrad;
      ctx.fillRect(this.innerX, this.innerY, this.innerW, this.innerH);
    }
  }
}
