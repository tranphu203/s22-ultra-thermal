import { clamp, formatClock } from './constants.js';

const CHART_PAD_LEFT = 36;
const CHART_PAD_RIGHT = 34;
const CHART_PAD_TOP = 14;
const CHART_PAD_BOTTOM = 22;
const CHART_TEMP_MIN = 20;
const CHART_TEMP_MAX = 60;
const CHART_FPS_MIN = 0;
const CHART_FPS_MAX = 120;

export class TelemetryChart {
  constructor(canvas, tooltipEl = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltipEl = tooltipEl;

    this.width = 330;
    this.height = 195;
    this.dpr = 1;
    this.hoverIndex = null;
    this.lastRenderArgs = null;

    this.resizeObserver = null;
    this.bindEvents();
    this.resize();
  }

  bindEvents() {
    if (typeof ResizeObserver === 'function' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
        if (this.lastRenderArgs) {
          this.redrawLast();
        }
      });
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    const handleMove = (clientX) => {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width) return;
      const x = clientX - rect.left;
      const plotW = this.width - CHART_PAD_LEFT - CHART_PAD_RIGHT;
      if (x < CHART_PAD_LEFT || x > CHART_PAD_LEFT + plotW || !this.lastRenderArgs) {
        this.hoverIndex = null;
        this.hideTooltip();
        return;
      }

      const simA = this.lastRenderArgs.simA;
      const len = simA.history.length;
      if (len < 2) {
        this.hoverIndex = null;
        this.hideTooltip();
        return;
      }

      const frac = clamp((x - CHART_PAD_LEFT) / plotW, 0, 1);
      this.hoverIndex = Math.round(frac * (len - 1));
      this.redrawLast();
    };

    this.canvas.addEventListener('mousemove', (e) => handleMove(e.clientX));
    this.canvas.addEventListener('mouseleave', () => {
      this.hoverIndex = null;
      this.hideTooltip();
      if (this.lastRenderArgs) this.redrawLast();
    });
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX);
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (e) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX);
    }, { passive: true });
    this.canvas.addEventListener('touchend', () => {
      this.hoverIndex = null;
      this.hideTooltip();
      if (this.lastRenderArgs) this.redrawLast();
    }, { passive: true });
  }

  resize() {
    const parent = this.canvas.parentElement;
    const cssW = parent ? Math.max(220, Math.floor(parent.clientWidth)) : 330;
    const cssH = parent ? Math.max(150, Math.floor(parent.clientHeight)) : 195;

    this.width = cssW;
    this.height = cssH;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);

    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  getPlotBox() {
    const plotW = Math.max(40, this.width - CHART_PAD_LEFT - CHART_PAD_RIGHT);
    const plotH = Math.max(40, this.height - CHART_PAD_TOP - CHART_PAD_BOTTOM);
    return {
      left: CHART_PAD_LEFT,
      top: CHART_PAD_TOP,
      w: plotW,
      h: plotH,
      right: CHART_PAD_LEFT + plotW,
      bottom: CHART_PAD_TOP + plotH
    };
  }

  tempToY(degC, box) {
    const norm = clamp((degC - CHART_TEMP_MIN) / (CHART_TEMP_MAX - CHART_TEMP_MIN), 0, 1);
    return box.top + (1 - norm) * box.h;
  }

  fpsToY(fps, box) {
    const norm = clamp((fps - CHART_FPS_MIN) / (CHART_FPS_MAX - CHART_FPS_MIN), 0, 1);
    return box.top + (1 - norm) * box.h;
  }

  drawAxesAndGrid(ctx, box, historyA) {
    ctx.clearRect(0, 0, this.width, this.height);

    // Subtle plot background
    ctx.fillStyle = '#0a101d';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = 'rgba(37, 52, 79, 0.75)';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, monospace';

    // Temperature ticks (left axis) & FPS ticks (right axis)
    const tempTicks = [20, 30, 40, 50, 60];
    for (let i = 0; i < tempTicks.length; i++) {
      const deg = tempTicks[i];
      const y = this.tempToY(deg, box);
      ctx.beginPath();
      ctx.moveTo(box.left, y);
      ctx.lineTo(box.right, y);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(`${deg}°`, box.left - 5, y + 3.5);

      const fpsTick = i * 30;
      ctx.fillStyle = '#7dd3fc';
      ctx.textAlign = 'left';
      ctx.fillText(`${fpsTick}`, box.right + 5, y + 3.5);
    }

    // Time axis labels (start, mid, end)
    if (historyA.length >= 2) {
      const tStart = historyA[0].time ?? 0;
      const tEnd = historyA[historyA.length - 1].time ?? 0;
      const tMid = (tStart + tEnd) * 0.5;
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'left';
      ctx.fillText(formatClock(tStart), box.left, this.height - 6);
      ctx.textAlign = 'center';
      ctx.fillText(formatClock(tMid), box.left + box.w / 2, this.height - 6);
      ctx.textAlign = 'right';
      ctx.fillText(formatClock(tEnd), box.right, this.height - 6);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.fillText('Đang thu thập dữ liệu...', box.left + box.w / 2, box.top + box.h / 2 + 3);
    }
  }

  plotSeries(ctx, box, samples, valueFn, yMapFn, color, dashed = false) {
    if (samples.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = box.left + (i / (samples.length - 1)) * box.w;
      const y = yMapFn(valueFn(samples[i]), box);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  redrawLast() {
    if (!this.lastRenderArgs) return;
    const args = this.lastRenderArgs;
    if (args.mode === 'compare') {
      this.renderCompare(args.simA, args.simB, args.labelA, args.labelB);
    } else {
      this.renderSingle(args.simA);
    }
  }

  renderSingle(sim) {
    this.lastRenderArgs = { mode: 'single', simA: sim };
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const box = this.getPlotBox();
    const samples = sim.history;
    this.drawAxesAndGrid(ctx, box, samples);

    // Effective thermal limit horizontal guide (uses exact same tempToY scale as curves!)
    const effLim = sim.getEffectiveLimit();
    const limY = this.tempToY(effLim, box);
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(box.left, limY);
    ctx.lineTo(box.right, limY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 9.5px ui-monospace, monospace';
    ctx.textAlign = 'left';
    const limLabelY = limY < box.top + 12 ? limY + 11 : limY - 4;
    ctx.fillText(`Lim ${effLim.toFixed(1)}°C`, box.left + 4, limLabelY);
    ctx.restore();

    if (samples.length < 2) {
      this.hideTooltip();
      return;
    }

    this.plotSeries(ctx, box, samples, (h) => h.fps, (v, b) => this.fpsToY(v, b), '#38bdf8', false);
    this.plotSeries(ctx, box, samples, (h) => h.soc / 2, (v, b) => this.tempToY(v, b), '#fb7185', true);
    this.plotSeries(ctx, box, samples, (h) => h.skin, (v, b) => this.tempToY(v, b), '#f97316', false);

    if (this.hoverIndex !== null) {
      const idx = clamp(this.hoverIndex, 0, samples.length - 1);
      const sample = samples[idx];
      const x = box.left + (idx / (samples.length - 1)) * box.w;
      this.drawCrosshair(ctx, box, x, [
        { y: this.tempToY(sample.skin, box), color: '#f97316' },
        { y: this.tempToY(sample.soc / 2, box), color: '#fb7185' },
        { y: this.fpsToY(sample.fps, box), color: '#38bdf8' }
      ]);
      this.showTooltip(
        `${formatClock(sample.time)} • Vỏ ${sample.skin.toFixed(1)}°C • SoC ${sample.soc.toFixed(0)}°C • Pin ${sample.battery.toFixed(1)}°C • ${Math.round(sample.fps)} FPS • ${sample.watts.toFixed(1)}W`
      );
    } else {
      this.hideTooltip();
    }
  }

  renderCompare(simA, simB, labelA = 'A', labelB = 'B') {
    this.lastRenderArgs = { mode: 'compare', simA, simB, labelA, labelB };
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const box = this.getPlotBox();
    const samplesA = simA.history;
    const samplesB = simB.history;
    this.drawAxesAndGrid(ctx, box, samplesA);

    if (samplesA.length < 2 || samplesB.length < 2) {
      this.hideTooltip();
      return;
    }

    this.plotSeries(ctx, box, samplesA, (h) => h.fps, (v, b) => this.fpsToY(v, b), '#38bdf8', false);
    this.plotSeries(ctx, box, samplesB, (h) => h.fps, (v, b) => this.fpsToY(v, b), '#10b981', true);
    this.plotSeries(ctx, box, samplesA, (h) => h.skin, (v, b) => this.tempToY(v, b), '#f97316', false);
    this.plotSeries(ctx, box, samplesB, (h) => h.skin, (v, b) => this.tempToY(v, b), '#fb7185', true);

    if (this.hoverIndex !== null) {
      const len = Math.min(samplesA.length, samplesB.length);
      const idx = clamp(this.hoverIndex, 0, len - 1);
      const a = samplesA[idx];
      const b = samplesB[idx];
      const x = box.left + (idx / Math.max(1, len - 1)) * box.w;
      this.drawCrosshair(ctx, box, x, [
        { y: this.tempToY(a.skin, box), color: '#f97316' },
        { y: this.tempToY(b.skin, box), color: '#fb7185' },
        { y: this.fpsToY(a.fps, box), color: '#38bdf8' },
        { y: this.fpsToY(b.fps, box), color: '#10b981' }
      ]);
      const dSkin = b.skin - a.skin;
      const dFps = b.fps - a.fps;
      this.showTooltip(
        `${formatClock(a.time)} • Vỏ A ${a.skin.toFixed(1)}° / B ${b.skin.toFixed(1)}° (Δ${dSkin >= 0 ? '+' : ''}${dSkin.toFixed(1)}°) • FPS A ${Math.round(a.fps)} / B ${Math.round(b.fps)} (Δ${dFps >= 0 ? '+' : ''}${Math.round(dFps)})`
      );
    } else {
      this.hideTooltip();
    }
  }

  drawCrosshair(ctx, box, x, dots) {
    ctx.save();
    ctx.strokeStyle = 'rgba(237, 242, 251, 0.4)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(x, box.top);
    ctx.lineTo(x, box.bottom);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const d of dots) {
      ctx.fillStyle = d.color;
      ctx.strokeStyle = '#0a101d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, d.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  showTooltip(text) {
    if (!this.tooltipEl) return;
    this.tooltipEl.textContent = text;
    this.tooltipEl.hidden = false;
  }

  hideTooltip() {
    if (!this.tooltipEl) return;
    this.tooltipEl.hidden = true;
    this.tooltipEl.textContent = '';
  }

  destroy() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
  }
}
