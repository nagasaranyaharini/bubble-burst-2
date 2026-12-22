/**
 * Bubble Burst — Application Entry, Screen Controller & Canvas Shell
 * ---------------------------------------------------------------------------
 * Phase 02: Elegant Landing Screen & Smooth Screen Transition.
 * Scalable architecture reserved for exactly 5 playable levels.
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
    screenTransitionMs: 420,
    palette: Object.freeze({
      backgroundTop: '#081024',
      backgroundBottom: '#050914',
      cyanGlow: 'rgba(34, 211, 238, 0.14)',
      purpleGlow: 'rgba(168, 85, 247, 0.16)',
      pinkGlow: 'rgba(244, 114, 182, 0.09)',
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
    motionEnabled: true,
    screen: 'landing',
    currentLevel: 1,
    settingsOpen: false,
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
  let canvasHideTimer = null;
  let lastSettingsTrigger = null;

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
    landingScreen: null,
    gameScreen: null,
    playNowBtn: null,
    backToLandingBtn: null,
    audioButtons: [],
    settingsButtons: [],
    settingsModal: null,
    settingsCloseBtn: null,
    settingsDoneBtn: null,
    settingsSoundSwitch: null,
    settingsMotionSwitch: null,
    stageEyebrow: null,
    footerLevelInfo: null,
    frame: null,
    canvas: null,
    ctx: null,
    metrics: null,
    statusText: null,
    fullscreenToggleBtn: null,
  };

  let resizeObserver = null;

  /* -------------------------------------------------------------------------
   * 4. Screen Management (Landing <-> Game)
   * ---------------------------------------------------------------------- */
  function showScreen(targetScreen) {
    const nextScreen = targetScreen === 'game' ? 'game' : 'landing';
    state.screen = nextScreen;
    document.body.dataset.screen = nextScreen;

    if (canvasHideTimer !== null) {
      window.clearTimeout(canvasHideTimer);
      canvasHideTimer = null;
    }

    if (nextScreen === 'game') {
      // Reveal canvas only when entering the game screen
      dom.canvas.hidden = false;
      dom.gameScreen.classList.remove('is-hidden');
      dom.gameScreen.setAttribute('aria-hidden', 'false');

      dom.landingScreen.classList.add('is-hidden');
      dom.landingScreen.setAttribute('aria-hidden', 'true');

      if (dom.statusText) {
        dom.statusText.textContent = 'Ready';
      }
      updateLevelLabels();

      // Measure and start canvas render loop once layout is visible
      window.requestAnimationFrame(() => {
        resizeCanvas();
        if (!document.hidden) {
          startLoop();
        }
        dom.canvas.focus({ preventScroll: true });
      });
    } else {
      stopLoop();

      dom.landingScreen.classList.remove('is-hidden');
      dom.landingScreen.setAttribute('aria-hidden', 'false');

      dom.gameScreen.classList.add('is-hidden');
      dom.gameScreen.setAttribute('aria-hidden', 'true');

      // Keep canvas truly hidden after fade-out completes
      canvasHideTimer = window.setTimeout(() => {
        if (state.screen === 'landing' && dom.canvas) {
          dom.canvas.hidden = true;
        }
        canvasHideTimer = null;
      }, CONFIG.screenTransitionMs + 20);

      if (dom.playNowBtn) {
        window.requestAnimationFrame(() => {
          dom.playNowBtn.focus({ preventScroll: true });
        });
      }
    }
  }

  function updateLevelLabels() {
    if (dom.stageEyebrow) {
      dom.stageEyebrow.textContent = `Level ${state.currentLevel} of ${CONFIG.totalLevels}`;
    }
    if (dom.footerLevelInfo) {
      dom.footerLevelInfo.textContent = `v0.2.0 · ${CONFIG.totalLevels} Levels`;
    }
  }

  function handlePlayNow() {
    if (dom.playNowBtn) {
      dom.playNowBtn.classList.remove('is-clicked');
      // Force reflow so rapid clicks replay the ripple cleanly
      void dom.playNowBtn.offsetWidth;
      dom.playNowBtn.classList.add('is-clicked');
    }

    if (state.settingsOpen) {
      closeSettings();
    }

    showScreen('game');
  }

  /* -------------------------------------------------------------------------
   * 5. Canvas Sizing (DPR-Aware)
   * ---------------------------------------------------------------------- */
  function resizeCanvas() {
    if (!dom.frame || !dom.canvas || !dom.ctx || dom.canvas.hidden) return;

    const rect = dom.frame.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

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
   * 6. Update & Render Pipeline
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

    const purpleGlow = ctx.createRadialGradient(
      width * 0.82,
      height * 0.78,
      0,
      width * 0.82,
      height * 0.78,
      maxDim * 0.55
    );
    purpleGlow.addColorStop(0, CONFIG.palette.purpleGlow);
    purpleGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = purpleGlow;
    ctx.fillRect(0, 0, width, height);

    const pinkGlow = ctx.createRadialGradient(
      width * 0.52,
      height * 0.92,
      0,
      width * 0.52,
      height * 0.92,
      maxDim * 0.45
    );
    pinkGlow.addColorStop(0, CONFIG.palette.pinkGlow);
    pinkGlow.addColorStop(1, 'rgba(244, 114, 182, 0)');
    ctx.fillStyle = pinkGlow;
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

    ctx.strokeStyle = CONFIG.palette.accentCyan;
    ctx.beginPath();
    ctx.moveTo(inset, inset + arm);
    ctx.lineTo(inset, inset);
    ctx.lineTo(inset + arm, inset);

    ctx.moveTo(inset, height - inset - arm);
    ctx.lineTo(inset, height - inset);
    ctx.lineTo(inset + arm, height - inset);
    ctx.stroke();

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
   * 7. Animation Loop Lifecycle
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
    if (state.isRunning || state.screen !== 'game') return;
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
   * 8. UI Controls (Audio, Settings, Fullscreen)
   * ---------------------------------------------------------------------- */
  function syncAudioUI() {
    dom.audioButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(state.audioEnabled));
      btn.setAttribute('title', state.audioEnabled ? 'Mute sound' : 'Unmute sound');
      btn.setAttribute(
        'aria-label',
        state.audioEnabled ? 'Mute sound' : 'Unmute sound'
      );
    });

    if (dom.settingsSoundSwitch) {
      dom.settingsSoundSwitch.setAttribute('aria-checked', String(state.audioEnabled));
    }
  }

  function handleAudioToggle() {
    state.audioEnabled = !state.audioEnabled;
    syncAudioUI();
  }

  function syncMotionUI() {
    document.body.classList.toggle('reduce-motion', !state.motionEnabled);
    if (dom.settingsMotionSwitch) {
      dom.settingsMotionSwitch.setAttribute('aria-checked', String(state.motionEnabled));
    }
  }

  function handleMotionToggle() {
    state.motionEnabled = !state.motionEnabled;
    syncMotionUI();
  }

  function openSettings(triggerEl) {
    if (!dom.settingsModal) return;
    lastSettingsTrigger = triggerEl || document.activeElement;
    state.settingsOpen = true;

    dom.settingsModal.classList.remove('is-hidden');
    dom.settingsModal.setAttribute('aria-hidden', 'false');
    dom.settingsButtons.forEach((btn) => {
      btn.setAttribute('aria-expanded', 'true');
    });

    if (dom.settingsCloseBtn) {
      dom.settingsCloseBtn.focus({ preventScroll: true });
    }
  }

  function closeSettings() {
    if (!dom.settingsModal || !state.settingsOpen) return;
    state.settingsOpen = false;

    dom.settingsModal.classList.add('is-hidden');
    dom.settingsModal.setAttribute('aria-hidden', 'true');
    dom.settingsButtons.forEach((btn) => {
      btn.setAttribute('aria-expanded', 'false');
    });

    if (lastSettingsTrigger && typeof lastSettingsTrigger.focus === 'function') {
      lastSettingsTrigger.focus({ preventScroll: true });
    }
    lastSettingsTrigger = null;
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

  function handleKeyDown(event) {
    if (event.key === 'Escape' && state.settingsOpen) {
      closeSettings();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopLoop();
      if (state.screen === 'game' && dom.statusText) {
        dom.statusText.textContent = 'Idle';
      }
    } else if (state.screen === 'game') {
      startLoop();
      if (dom.statusText) dom.statusText.textContent = 'Ready';
    }
  }

  /* -------------------------------------------------------------------------
   * 9. Initialization
   * ---------------------------------------------------------------------- */
  function bindEvents() {
    if (typeof ResizeObserver !== 'undefined' && dom.frame) {
      resizeObserver = new ResizeObserver(() => {
        if (state.screen === 'game') {
          resizeCanvas();
        }
      });
      resizeObserver.observe(dom.frame);
    }

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', syncFullscreenButton);
    document.addEventListener('keydown', handleKeyDown);

    if (dom.playNowBtn) {
      dom.playNowBtn.addEventListener('click', handlePlayNow);
    }

    if (dom.backToLandingBtn) {
      dom.backToLandingBtn.addEventListener('click', () => showScreen('landing'));
    }

    dom.audioButtons.forEach((btn) => {
      btn.addEventListener('click', handleAudioToggle);
    });

    dom.settingsButtons.forEach((btn) => {
      btn.addEventListener('click', () => openSettings(btn));
    });

    if (dom.settingsCloseBtn) {
      dom.settingsCloseBtn.addEventListener('click', closeSettings);
    }

    if (dom.settingsDoneBtn) {
      dom.settingsDoneBtn.addEventListener('click', closeSettings);
    }

    if (dom.settingsModal) {
      dom.settingsModal.addEventListener('click', (event) => {
        if (event.target === dom.settingsModal) {
          closeSettings();
        }
      });
    }

    if (dom.settingsSoundSwitch) {
      dom.settingsSoundSwitch.addEventListener('click', handleAudioToggle);
    }

    if (dom.settingsMotionSwitch) {
      dom.settingsMotionSwitch.addEventListener('click', handleMotionToggle);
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
    dom.landingScreen = document.getElementById('landingScreen');
    dom.gameScreen = document.getElementById('gameScreen');
    dom.playNowBtn = document.getElementById('playNowBtn');
    dom.backToLandingBtn = document.getElementById('backToLandingBtn');
    dom.audioButtons = Array.from(
      document.querySelectorAll('[data-action="toggle-audio"]')
    );
    dom.settingsButtons = Array.from(
      document.querySelectorAll('[data-action="open-settings"]')
    );
    dom.settingsModal = document.getElementById('settingsModal');
    dom.settingsCloseBtn = document.getElementById('settingsCloseBtn');
    dom.settingsDoneBtn = document.getElementById('settingsDoneBtn');
    dom.settingsSoundSwitch = document.getElementById('settingsSoundSwitch');
    dom.settingsMotionSwitch = document.getElementById('settingsMotionSwitch');
    dom.stageEyebrow = document.getElementById('stageEyebrow');
    dom.footerLevelInfo = document.getElementById('footerLevelInfo');
    dom.frame = document.getElementById('canvasFrame');
    dom.canvas = document.getElementById('gameCanvas');
    dom.metrics = document.getElementById('canvasMetrics');
    dom.statusText = document.getElementById('statusText');
    dom.fullscreenToggleBtn = document.getElementById('fullscreenToggleBtn');

    if (!dom.landingScreen || !dom.gameScreen || !dom.frame || !dom.canvas) {
      console.error('[BubbleBurst] Required screen or canvas elements were not found.');
      return;
    }

    dom.ctx = dom.canvas.getContext('2d');
    if (!dom.ctx) {
      console.error('[BubbleBurst] 2D Canvas context could not be initialized.');
      return;
    }

    // Ensure landing is first screen and canvas stays hidden until start
    dom.canvas.hidden = true;
    syncAudioUI();
    syncMotionUI();
    syncFullscreenButton();
    updateLevelLabels();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  // Expose minimal namespace for future level/gameplay modules
  window.BubbleBurst = Object.freeze({
    config: CONFIG,
    showScreen,
    registerLevel,
    getLevel: (levelNumber) => levelRegistry.get(levelNumber) || null,
    getRegisteredLevelIds: () => Array.from(levelRegistry.keys()).sort((a, b) => a - b),
    setActiveModule,
    getState: () => ({
      isRunning: state.isRunning,
      audioEnabled: state.audioEnabled,
      motionEnabled: state.motionEnabled,
      screen: state.screen,
      currentLevel: state.currentLevel,
      totalLevels: CONFIG.totalLevels,
      viewport: { ...state.viewport },
    }),
  });
})();
