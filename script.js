/**
 * Bubble Burst — Application Entry & Canvas Shell
 * ---------------------------------------------------------------------------
 * Organized foundation prepared for future 2D arcade gameplay.
 * No gameplay mechanics are implemented yet.
 */

(() => {
  'use strict';

  /* -------------------------------------------------------------------------
   * 1. Configuration & Palette
   * ---------------------------------------------------------------------- */
  const CONFIG = Object.freeze({
    maxDpr: 2,
    maxDeltaSeconds: 0.05,
    gridSpacing: 48,
    totalLevels: 5,
    palette: Object.freeze({
      backgroundTop: '#081024',
      backgroundBottom: '#050914',
      cyanGlow: 'rgba(34, 211, 238, 0.14)',
      purpleGlow: 'rgba(168, 85, 247, 0.16)',
      gridLine: 'rgba(148, 163, 184, 0.055)',
      accentCyan: 'rgba(34, 211, 238, 0.55)',
      accentPurple: 'rgba(168, 85, 247, 0.55)',
      vignette: 'rgba(2, 5, 14, 0.6)',
    }),
  });

  /* -------------------------------------------------------------------------
   * 2. Application State
   * ---------------------------------------------------------------------- */
  const state = {
    isRunning: false,
    rafId: null,
    lastTimestamp: 0,
    elapsed: 0,
    audioEnabled: true,
    screen: 'ready',
    currentLevel: 1,
    viewport: {
      width: 0,
      height: 0,
      dpr: 1,
    },
  };

  /* -------------------------------------------------------------------------
   * 2b. Extension Points (Reserved for Future Gameplay Phases)
   * ---------------------------------------------------------------------- */
  const levelRegistry = new Map();
  let activeModule = null;

  function getRuntimeContext() {
    return {
      config: CONFIG,
      state,
      canvas: dom.canvas,
      ctx: dom.ctx,
    };
  }

  function registerLevel(levelNumber, definition) {
    if (
      !Number.isInteger(levelNumber) ||
      levelNumber < 1 ||
      levelNumber > CONFIG.totalLevels
    ) {
      throw new RangeError(
        `Level number must be an integer between 1 and ${CONFIG.totalLevels}.`
      );
    }
    levelRegistry.set(levelNumber, definition);
  }

  function setActiveModule(moduleRef) {
    if (activeModule && typeof activeModule.unmount === 'function') {
      activeModule.unmount(getRuntimeContext());
    }
    activeModule = moduleRef || null;
    if (activeModule && typeof activeModule.mount === 'function') {
      activeModule.mount(getRuntimeContext());
    }
  }

  /* -------------------------------------------------------------------------
   * 3. DOM References
   * ---------------------------------------------------------------------- */
  const dom = {
    frame: null,
    canvas: null,
    ctx: null,
    metrics: null,
    statusText: null,
    audioToggleBtn: null,
    fullscreenToggleBtn: null,
  };

  let resizeObserver = null;

  /* -------------------------------------------------------------------------
   * 4. Canvas Sizing (DPR-Aware)
   * ---------------------------------------------------------------------- */
  function resizeCanvas() {
    if (!dom.frame || !dom.canvas || !dom.ctx) return;

    const rect = dom.frame.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);

    state.viewport.width = width;
    state.viewport.height = height;
    state.viewport.dpr = dpr;

    dom.canvas.width = Math.floor(width * dpr);
    dom.canvas.height = Math.floor(height * dpr);
    dom.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    updateMetricsLabel();

    if (activeModule && typeof activeModule.onResize === 'function') {
      activeModule.onResize({ ...state.viewport });
    }

    render(dom.ctx);
  }

  function updateMetricsLabel() {
    if (!dom.metrics) return;
    const { width, height, dpr } = state.viewport;
    const dprLabel = Number.isInteger(dpr) ? dpr : dpr.toFixed(1);
    dom.metrics.textContent = `Canvas: ${width} × ${height} @ ${dprLabel}x`;
  }

  /* -------------------------------------------------------------------------
   * 5. Update & Render Pipeline
   * ---------------------------------------------------------------------- */

  /**
   * Per-frame simulation hook.
   * Gameplay updates (entities, collisions, scoring, timers) will live here.
   *
   * @param {number} dt Delta time in seconds (clamped).
   */
  function update(dt) {
    state.elapsed += dt;

    if (activeModule && typeof activeModule.update === 'function') {
      activeModule.update(dt, getRuntimeContext());
    }
  }

  /**
   * Renders the minimal arcade canvas backdrop.
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  function render(ctx) {
    const { width, height } = state.viewport;
    if (!width || !height) return;

    ctx.clearRect(0, 0, width, height);

    drawBackground(ctx, width, height);
    drawSubtleGrid(ctx, width, height);
    drawCornerReticles(ctx, width, height);
    drawVignette(ctx, width, height);

    if (activeModule && typeof activeModule.render === 'function') {
      activeModule.render(ctx, getRuntimeContext());
    }
  }

  function drawBackground(ctx, width, height) {
    const baseGradient = ctx.createLinearGradient(0, 0, 0, height);
    baseGradient.addColorStop(0, CONFIG.palette.backgroundTop);
    baseGradient.addColorStop(1, CONFIG.palette.backgroundBottom);
    ctx.fillStyle = baseGradient;
    ctx.fillRect(0, 0, width, height);

    const maxDim = Math.max(width, height);

    // Subtle cyan ambient glow (top-left)
    const cyanGlow = ctx.createRadialGradient(
      width * 0.2,
      height * 0.18,
      0,
      width * 0.2,
      height * 0.18,
      maxDim * 0.55
    );
    cyanGlow.addColorStop(0, CONFIG.palette.cyanGlow);
    cyanGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = cyanGlow;
    ctx.fillRect(0, 0, width, height);

    // Subtle purple ambient glow (bottom-right)
    const purpleGlow = ctx.createRadialGradient(
      width * 0.82,
      height * 0.82,
      0,
      width * 0.82,
      height * 0.82,
      maxDim * 0.55
    );
    purpleGlow.addColorStop(0, CONFIG.palette.purpleGlow);
    purpleGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = purpleGlow;
    ctx.fillRect(0, 0, width, height);
  }

  function drawSubtleGrid(ctx, width, height) {
    const spacing = CONFIG.gridSpacing;
    const offsetX = (width % spacing) / 2;
    const offsetY = (height % spacing) / 2;

    ctx.save();
    ctx.strokeStyle = CONFIG.palette.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = offsetX; x <= width; x += spacing) {
      const snappedX = Math.floor(x) + 0.5;
      ctx.moveTo(snappedX, 0);
      ctx.lineTo(snappedX, height);
    }

    for (let y = offsetY; y <= height; y += spacing) {
      const snappedY = Math.floor(y) + 0.5;
      ctx.moveTo(0, snappedY);
      ctx.lineTo(width, snappedY);
    }

    ctx.stroke();
    ctx.restore();
  }

  function drawCornerReticles(ctx, width, height) {
    const inset = Math.min(24, Math.max(14, Math.min(width, height) * 0.04));
    const arm = Math.min(20, Math.max(12, Math.min(width, height) * 0.04));

    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';

    // Top-left & bottom-left (cyan)
    ctx.strokeStyle = CONFIG.palette.accentCyan;
    ctx.beginPath();
    ctx.moveTo(inset, inset + arm);
    ctx.lineTo(inset, inset);
    ctx.lineTo(inset + arm, inset);

    ctx.moveTo(inset, height - inset - arm);
    ctx.lineTo(inset, height - inset);
    ctx.lineTo(inset + arm, height - inset);
    ctx.stroke();

    // Top-right & bottom-right (purple)
    ctx.strokeStyle = CONFIG.palette.accentPurple;
    ctx.beginPath();
    ctx.moveTo(width - inset - arm, inset);
    ctx.lineTo(width - inset, inset);
    ctx.lineTo(width - inset, inset + arm);

    ctx.moveTo(width - inset - arm, height - inset);
    ctx.lineTo(width - inset, height - inset);
    ctx.lineTo(width - inset, height - inset - arm);
    ctx.stroke();

    ctx.restore();
  }

  function drawVignette(ctx, width, height) {
    const radius = Math.hypot(width, height) * 0.56;
    const vignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.42,
      width / 2,
      height / 2,
      radius
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, CONFIG.palette.vignette);

    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  /* -------------------------------------------------------------------------
   * 6. Animation Loop Lifecycle
   * ---------------------------------------------------------------------- */
  function frame(timestamp) {
    if (!state.isRunning) return;

    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }

    const rawDt = (timestamp - state.lastTimestamp) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), CONFIG.maxDeltaSeconds);
    state.lastTimestamp = timestamp;

    update(dt);
    render(dom.ctx);

    state.rafId = window.requestAnimationFrame(frame);
  }

  function startLoop() {
    if (state.isRunning) return;
    state.isRunning = true;
    state.lastTimestamp = 0;
    state.rafId = window.requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (!state.isRunning) return;
    state.isRunning = false;
    if (state.rafId !== null) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  /* -------------------------------------------------------------------------
   * 7. UI Controls (Shell Utilities)
   * ---------------------------------------------------------------------- */
  function handleAudioToggle() {
    state.audioEnabled = !state.audioEnabled;
    if (dom.audioToggleBtn) {
      dom.audioToggleBtn.setAttribute(
        'aria-pressed',
        String(state.audioEnabled)
      );
      dom.audioToggleBtn.setAttribute(
        'title',
        state.audioEnabled ? 'Mute sound' : 'Unmute sound'
      );
    }
  }

  async function handleFullscreenToggle() {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection on unsupported mobile browsers
    }
  }

  function syncFullscreenButton() {
    if (!dom.fullscreenToggleBtn) return;
    const isFullscreen = Boolean(document.fullscreenElement);
    dom.fullscreenToggleBtn.setAttribute('aria-pressed', String(isFullscreen));
    dom.fullscreenToggleBtn.setAttribute(
      'title',
      isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'
    );
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopLoop();
      if (dom.statusText) dom.statusText.textContent = 'Idle';
    } else {
      startLoop();
      if (dom.statusText) dom.statusText.textContent = 'Ready';
    }
  }

  /* -------------------------------------------------------------------------
   * 8. Initialization
   * ---------------------------------------------------------------------- */
  function bindEvents() {
    if (typeof ResizeObserver !== 'undefined' && dom.frame) {
      resizeObserver = new ResizeObserver(resizeCanvas);
      resizeObserver.observe(dom.frame);
    }
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', syncFullscreenButton);

    if (dom.audioToggleBtn) {
      dom.audioToggleBtn.addEventListener('click', handleAudioToggle);
    }

    if (dom.fullscreenToggleBtn) {
      if (!document.fullscreenEnabled) {
        dom.fullscreenToggleBtn.hidden = true;
      } else {
        dom.fullscreenToggleBtn.addEventListener('click', handleFullscreenToggle);
      }
    }
  }

  function init() {
    dom.frame = document.getElementById('canvasFrame');
    dom.canvas = document.getElementById('gameCanvas');
    dom.metrics = document.getElementById('canvasMetrics');
    dom.statusText = document.getElementById('statusText');
    dom.audioToggleBtn = document.getElementById('audioToggleBtn');
    dom.fullscreenToggleBtn = document.getElementById('fullscreenToggleBtn');

    if (!dom.frame || !dom.canvas) {
      console.error('[BubbleBurst] Required canvas elements were not found.');
      return;
    }

    dom.ctx = dom.canvas.getContext('2d');
    if (!dom.ctx) {
      console.error('[BubbleBurst] 2D Canvas context could not be initialized.');
      return;
    }

    bindEvents();
    syncFullscreenButton();
    resizeCanvas();
    startLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  // Expose minimal namespace for future level/gameplay modules
  window.BubbleBurst = Object.freeze({
    config: CONFIG,
    registerLevel,
    getLevel: (levelNumber) => levelRegistry.get(levelNumber) || null,
    getRegisteredLevelIds: () => Array.from(levelRegistry.keys()).sort((a, b) => a - b),
    setActiveModule,
    getState: () => ({
      isRunning: state.isRunning,
      audioEnabled: state.audioEnabled,
      screen: state.screen,
      currentLevel: state.currentLevel,
      totalLevels: CONFIG.totalLevels,
      viewport: { ...state.viewport },
    }),
  });
})();
