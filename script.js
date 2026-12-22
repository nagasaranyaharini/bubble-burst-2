/**
 * Bubble Burst — Application Entry, Screen Controller & Canvas Game Scene
 * ---------------------------------------------------------------------------
 * Phase 03: Responsive HTML5 Canvas game scene with dark navy lighting,
 * decorative twinkling stars, soft ambient depth orbs, pointer coordinate
 * scaling, Back to Home navigation, and HUD slots ready for Phase 04.
 *
 * Scalable architecture reserved for exactly 5 playable levels.
 * No bubble gameplay mechanics are implemented yet.
 */

(() => {
  'use strict';

  /* -------------------------------------------------------------------------
   * 1. Configuration & Palette
   * ---------------------------------------------------------------------- */
  const CONFIG = Object.freeze({
    maxDpr: 2,
    maxDeltaSeconds: 0.05,
    gridSpacing: 52,
    totalLevels: 5,
    initialLives: 3,
    pointsPerPop: 10,
    sequenceBonusPoints: 50,
    screenTransitionMs: 420,
    starDensityDivisor: 14000,
    minStars: 38,
    maxStars: 96,
    ambientOrbCount: 5,
    palette: Object.freeze({
      backgroundTop: '#0a142d',
      backgroundMid: '#070e22',
      backgroundBottom: '#040814',
      cyanGlow: 'rgba(34, 211, 238, 0.16)',
      purpleGlow: 'rgba(168, 85, 247, 0.17)',
      pinkGlow: 'rgba(244, 114, 182, 0.1)',
      gridLine: 'rgba(148, 163, 184, 0.048)',
      guideRing: 'rgba(34, 211, 238, 0.08)',
      accentCyan: 'rgba(34, 211, 238, 0.6)',
      accentPurple: 'rgba(168, 85, 247, 0.58)',
      vignette: 'rgba(2, 5, 14, 0.58)',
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
    musicEnabled: true,
    motionEnabled: true,
    screen: 'landing',
    settingsOpen: false,
    // Phase 09–11 sequence, score & lives state (prepared for 5 levels)
    score: 0,
    bestScore: 0,
    currentLevel: 1,
    unlockedLevel: 1,
    completedLevels: [],
    lives: CONFIG.initialLives,
    maxLives: CONFIG.initialLives,
    mistakes: 0,
    sequence: [1, 2, 3, 4, 5],
    sequenceIndex: 0,
    isLevelComplete: false,
    isGameOver: false,
    isTransitioning: false,
    nextBubble: 1,
    viewport: {
      width: 0,
      height: 0,
      dpr: 1,
    },
    playfield: {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      padding: 20,
    },
  };

  // Scaled mouse/touch pointer coordinates in logical canvas space
  const pointer = {
    x: 0,
    y: 0,
    inside: false,
    isDown: false,
    type: 'mouse',
  };

  // Scene atmosphere layers (re-generated cleanly on resize)
  const sceneData = {
    stars: [],
    ambientOrbs: [],
  };

  const prefersReducedMotion =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : { matches: false };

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
      pointer,
      playfield: state.playfield,
      canvas: dom.canvas,
      ctx: dom.ctx,
      screenToCanvas,
      updateHud,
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
    levelSelectScreen: null,
    levelsBackBtn: null,
    restartGameBtn: null,
    bestScoreValue: null,
    progressText: null,
    progressFill: null,
    levelGrid: null,
    gameScreen: null,
    playNowBtn: null,
    backToHomeBtn: null,
    audioButtons: [],
    settingsButtons: [],
    settingsModal: null,
    settingsCloseBtn: null,
    settingsDoneBtn: null,
    settingsSoundSwitch: null,
    settingsMotionSwitch: null,
    hudScore: null,
    hudLevel: null,
    hudLives: null,
    hudLivesCard: null,
    hudNextBubble: null,
    sceneHint: null,
    levelCompleteBanner: null,
    completeEyebrow: null,
    completeTitle: null,
    completeStats: null,
    continueLevelBtn: null,
    replaySequenceBtn: null,
    gameOverBanner: null,
    gameOverStats: null,
    gameOverScore: null,
    gameOverLevels: null,
    gameOverBest: null,
    tryAgainBtn: null,
    gameOverLevelsBtn: null,
    gameOverHomeBtn: null,
    victoryBanner: null,
    victoryScore: null,
    victoryLevels: null,
    victoryBest: null,
    victoryPlayAgainBtn: null,
    victoryLevelsBtn: null,
    victoryHomeBtn: null,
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
   * 4. Screen Navigation (Landing <-> Game)
   * ---------------------------------------------------------------------- */
  function showScreen(targetScreen) {
    let nextScreen = 'landing';
    if (targetScreen === 'game') nextScreen = 'game';
    else if (targetScreen === 'levels') nextScreen = 'levels';

    state.screen = nextScreen;
    document.body.dataset.screen = nextScreen;

    if (canvasHideTimer !== null) {
      window.clearTimeout(canvasHideTimer);
      canvasHideTimer = null;
    }

    // Hide all screens first
    dom.landingScreen.classList.add('is-hidden');
    dom.landingScreen.setAttribute('aria-hidden', 'true');
    if (dom.levelSelectScreen) {
      dom.levelSelectScreen.classList.add('is-hidden');
      dom.levelSelectScreen.setAttribute('aria-hidden', 'true');
    }
    dom.gameScreen.classList.add('is-hidden');
    dom.gameScreen.setAttribute('aria-hidden', 'true');

    if (nextScreen === 'game') {
      dom.canvas.hidden = false;
      dom.gameScreen.classList.remove('is-hidden');
      dom.gameScreen.setAttribute('aria-hidden', 'false');

      if (dom.statusText) {
        dom.statusText.textContent = 'Ready';
      }
      updateHud();

      window.requestAnimationFrame(() => {
        resizeCanvas();
        if (!document.hidden) {
          startLoop();
        }
        dom.canvas.focus({ preventScroll: true });
      });
    } else if (nextScreen === 'levels') {
      stopLoop();
      pointer.inside = false;
      pointer.isDown = false;
      renderLevelSelect();

      if (dom.levelSelectScreen) {
        dom.levelSelectScreen.classList.remove('is-hidden');
        dom.levelSelectScreen.setAttribute('aria-hidden', 'false');
      }

      canvasHideTimer = window.setTimeout(() => {
        if (state.screen !== 'game' && dom.canvas) {
          dom.canvas.hidden = true;
        }
        canvasHideTimer = null;
      }, CONFIG.screenTransitionMs + 20);
    } else {
      stopLoop();
      pointer.inside = false;
      pointer.isDown = false;

      dom.landingScreen.classList.remove('is-hidden');
      dom.landingScreen.setAttribute('aria-hidden', 'false');

      canvasHideTimer = window.setTimeout(() => {
        if (state.screen !== 'game' && dom.canvas) {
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

  function handlePlayNow() {
    if (dom.playNowBtn) {
      dom.playNowBtn.classList.remove('is-clicked');
      void dom.playNowBtn.offsetWidth;
      dom.playNowBtn.classList.add('is-clicked');
    }

    if (state.settingsOpen) {
      closeSettings();
    }

    showScreen('levels');
  }

  /* -------------------------------------------------------------------------
   * 5. HUD Synchronization (Ready for Future Gameplay)
   * ---------------------------------------------------------------------- */
  function updateHud() {
    if (dom.hudScore) {
      dom.hudScore.textContent = String(state.score);
    }

    if (dom.hudLevel) {
      const levelDef = levelRegistry.get(state.currentLevel);
      dom.hudLevel.textContent = levelDef
        ? `${state.currentLevel}/${CONFIG.totalLevels} · ${levelDef.name}`
        : `${state.currentLevel} / ${CONFIG.totalLevels}`;
    }

    if (dom.hudLives) {
      const pips = dom.hudLives.querySelectorAll('.life-pip');
      pips.forEach((pip, index) => {
        pip.classList.toggle('is-lost', index >= state.lives);
      });
      dom.hudLives.setAttribute(
        'aria-label',
        `${state.lives} ${state.lives === 1 ? 'life' : 'lives'} remaining`
      );
    }

    if (dom.hudNextBubble) {
      const nextNum = state.isLevelComplete
        ? null
        : state.sequence[state.sequenceIndex] ?? null;

      if (nextNum === null) {
        dom.hudNextBubble.textContent = '✓';
        dom.hudNextBubble.classList.add('is-complete');
        dom.hudNextBubble.setAttribute('aria-label', 'Sequence complete');
      } else {
        const palette = BUBBLE_PALETTE[(nextNum - 1) % BUBBLE_PALETTE.length];
        dom.hudNextBubble.textContent = String(nextNum);
        dom.hudNextBubble.classList.remove('is-complete');
        dom.hudNextBubble.style.background = `radial-gradient(circle at 32% 30%, ${palette.highlight} 0%, ${palette.core} 42%, ${palette.deep} 100%)`;
        dom.hudNextBubble.style.boxShadow = `0 0 12px ${palette.glow}`;
        dom.hudNextBubble.setAttribute('aria-label', `Next bubble to pop: ${nextNum}`);
      }
    }

    if (dom.footerLevelInfo) {
      const levelDef = levelRegistry.get(state.currentLevel);
      const levelLabel = levelDef ? levelDef.name : `Level ${state.currentLevel}`;
      dom.footerLevelInfo.textContent = `v0.19.0 · ${levelLabel}`;
    }
  }

  function setSceneHint(message, tone = 'neutral') {
    if (dom.stageEyebrow) {
      dom.stageEyebrow.textContent = message;
    }
    if (!dom.sceneHint) return;
    dom.sceneHint.classList.remove('is-success', 'is-warning');
    if (tone === 'success') {
      dom.sceneHint.classList.add('is-success');
    } else if (tone === 'warning') {
      // Force reflow so rapid wrong taps replay the shake animation
      void dom.sceneHint.offsetWidth;
      dom.sceneHint.classList.add('is-warning');
    }
  }

  /* -------------------------------------------------------------------------
   * 6. Canvas Sizing & Coordinate Scaling
   * ---------------------------------------------------------------------- */
  function computePlayfieldBounds(width, height) {
    const padding = Math.min(28, Math.max(14, Math.min(width, height) * 0.04));
    state.playfield.x = padding;
    state.playfield.y = padding;
    state.playfield.width = Math.max(1, width - padding * 2);
    state.playfield.height = Math.max(1, height - padding * 2);
    state.playfield.padding = padding;
  }

  function resizeCanvas() {
    if (!dom.frame || !dom.canvas || !dom.ctx || dom.canvas.hidden) return;

    const rect = dom.frame.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);

    const sizeChanged =
      width !== state.viewport.width || height !== state.viewport.height;

    state.viewport.width = width;
    state.viewport.height = height;
    state.viewport.dpr = dpr;

    dom.canvas.width = Math.floor(width * dpr);
    dom.canvas.height = Math.floor(height * dpr);
    dom.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    computePlayfieldBounds(width, height);

    if (sizeChanged || sceneData.stars.length === 0) {
      populateSceneAtmosphere(width, height);
    }

    updateMetricsLabel();

    if (activeModule && typeof activeModule.onResize === 'function') {
      activeModule.onResize({ ...state.viewport }, { ...state.playfield });
    }

    render(dom.ctx);
  }

  /**
   * Converts browser client coordinates (mouse or touch) into logical canvas
   * coordinates matching the DPR-scaled 2D context space.
   *
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ x: number, y: number, inside: boolean }}
   */
  function screenToCanvas(clientX, clientY) {
    if (!dom.canvas) {
      return { x: 0, y: 0, inside: false };
    }
    const rect = dom.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: 0, y: 0, inside: false };
    }
    const scaleX = state.viewport.width / rect.width;
    const scaleY = state.viewport.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const inside =
      x >= 0 && x <= state.viewport.width && y >= 0 && y <= state.viewport.height;

    return { x, y, inside };
  }

  function updateMetricsLabel() {
    if (!dom.metrics) return;
    const { width, height, dpr } = state.viewport;
    const dprLabel = Number.isInteger(dpr) ? dpr : dpr.toFixed(1);
    dom.metrics.textContent = `Canvas: ${width} × ${height} @ ${dprLabel}x`;
  }

  /* -------------------------------------------------------------------------
   * 7. Decorative Scene Atmosphere (Stars & Soft Background Effects)
   * ---------------------------------------------------------------------- */
  function createSeededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function populateSceneAtmosphere(width, height) {
    const rand = createSeededRandom(202603);
    const area = width * height;
    const starCount = Math.min(
      CONFIG.maxStars,
      Math.max(CONFIG.minStars, Math.round(area / CONFIG.starDensityDivisor))
    );

    const starColors = [
      '232, 244, 255', // crisp white-blue
      '34, 211, 238',  // cyan
      '196, 181, 253', // soft lavender/purple
      '249, 168, 212', // soft pink
    ];

    sceneData.stars = Array.from({ length: starCount }, (_, i) => {
      const isSparkle = i % 11 === 0;
      const colorRoll = rand();
      let rgb = starColors[0];
      if (colorRoll > 0.78) rgb = starColors[1];
      else if (colorRoll > 0.62) rgb = starColors[2];
      else if (colorRoll > 0.54) rgb = starColors[3];

      return {
        x: rand() * width,
        y: rand() * height,
        radius: isSparkle ? 1.7 + rand() * 1.1 : 0.65 + rand() * 1.25,
        baseAlpha: isSparkle ? 0.52 + rand() * 0.34 : 0.22 + rand() * 0.48,
        twinkleSpeed: 0.7 + rand() * 1.6,
        twinklePhase: rand() * Math.PI * 2,
        driftSpeed: 2 + rand() * 5,
        rgb,
        isSparkle,
      };
    });

    const orbPalettes = [
      '34, 211, 238',
      '168, 85, 247',
      '244, 114, 182',
      '56, 189, 248',
      '192, 132, 252',
    ];
    const baseRadius = Math.min(width, height);

    sceneData.ambientOrbs = Array.from({ length: CONFIG.ambientOrbCount }, (_, i) => ({
      anchorX: (0.14 + rand() * 0.72) * width,
      anchorY: (0.14 + rand() * 0.72) * height,
      radius: Math.max(46, baseRadius * (0.12 + rand() * 0.14)),
      alpha: 0.045 + rand() * 0.04,
      orbitX: 12 + rand() * 22,
      orbitY: 10 + rand() * 20,
      speed: 0.18 + rand() * 0.22,
      phase: rand() * Math.PI * 2,
      rgb: orbPalettes[i % orbPalettes.length],
    }));
  }

  /* -------------------------------------------------------------------------
   * 8. Modular Update & Render Pipeline
   * ---------------------------------------------------------------------- */
  function isAmbientMotionActive() {
    return state.motionEnabled && !prefersReducedMotion.matches;
  }

  /**
   * Per-frame simulation hook.
   * Future gameplay entities, bubble movement, and collision detection
   * plug in through `activeModule.update(...)`.
   *
   * @param {number} dt Delta time in seconds (clamped).
   */
  function update(dt) {
    state.elapsed += dt;

    if (isAmbientMotionActive()) {
      const { height } = state.viewport;
      for (let i = 0; i < sceneData.stars.length; i++) {
        const star = sceneData.stars[i];
        star.y -= star.driftSpeed * dt;
        if (star.y < -4) {
          star.y = height + 4;
        }
      }
    }

    if (activeModule && typeof activeModule.update === 'function') {
      activeModule.update(dt, getRuntimeContext());
    }
  }

  /**
   * Layered scene renderer structured for easy extension in Phase 04+.
   *
   * @param {CanvasRenderingContext2D} ctx
   */
  function render(ctx) {
    const { width, height } = state.viewport;
    if (!width || !height) return;

    ctx.clearRect(0, 0, width, height);

    SceneRenderer.drawBackground(ctx, width, height);
    SceneRenderer.drawAmbientOrbs(ctx, state.elapsed);
    SceneRenderer.drawStars(ctx, state.elapsed);
    SceneRenderer.drawSubtleGrid(ctx, width, height);
    SceneRenderer.drawPlayfieldGuides(ctx, width, height);
    SceneRenderer.drawEntitiesLayer(ctx);
    SceneRenderer.drawCornerReticles(ctx, state.playfield);
    SceneRenderer.drawVignette(ctx, width, height);
  }

  const SceneRenderer = {
    drawBackground(ctx, width, height) {
      const baseGradient = ctx.createLinearGradient(0, 0, 0, height);
      baseGradient.addColorStop(0, CONFIG.palette.backgroundTop);
      baseGradient.addColorStop(0.55, CONFIG.palette.backgroundMid);
      baseGradient.addColorStop(1, CONFIG.palette.backgroundBottom);
      ctx.fillStyle = baseGradient;
      ctx.fillRect(0, 0, width, height);

      const maxDim = Math.max(width, height);

      const cyanGlow = ctx.createRadialGradient(
        width * 0.18,
        height * 0.16,
        0,
        width * 0.18,
        height * 0.16,
        maxDim * 0.56
      );
      cyanGlow.addColorStop(0, CONFIG.palette.cyanGlow);
      cyanGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = cyanGlow;
      ctx.fillRect(0, 0, width, height);

      const purpleGlow = ctx.createRadialGradient(
        width * 0.84,
        height * 0.78,
        0,
        width * 0.84,
        height * 0.78,
        maxDim * 0.58
      );
      purpleGlow.addColorStop(0, CONFIG.palette.purpleGlow);
      purpleGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = purpleGlow;
      ctx.fillRect(0, 0, width, height);

      const pinkGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.94,
        0,
        width * 0.5,
        height * 0.94,
        maxDim * 0.42
      );
      pinkGlow.addColorStop(0, CONFIG.palette.pinkGlow);
      pinkGlow.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = pinkGlow;
      ctx.fillRect(0, 0, width, height);
    },

    drawAmbientOrbs(ctx, elapsed) {
      const animate = isAmbientMotionActive();
      for (let i = 0; i < sceneData.ambientOrbs.length; i++) {
        const orb = sceneData.ambientOrbs[i];
        const t = animate ? elapsed * orb.speed + orb.phase : orb.phase;
        const x = orb.anchorX + Math.cos(t) * orb.orbitX;
        const y = orb.anchorY + Math.sin(t * 0.8) * orb.orbitY;

        const gradient = ctx.createRadialGradient(x, y, 0, x, y, orb.radius);
        gradient.addColorStop(0, `rgba(${orb.rgb}, ${orb.alpha})`);
        gradient.addColorStop(1, `rgba(${orb.rgb}, 0)`);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, orb.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    },

    drawStars(ctx, elapsed) {
      const animate = isAmbientMotionActive();
      ctx.save();

      for (let i = 0; i < sceneData.stars.length; i++) {
        const star = sceneData.stars[i];
        const twinkle = animate
          ? 0.58 + 0.42 * Math.sin(elapsed * star.twinkleSpeed + star.twinklePhase)
          : 0.85;
        const alpha = star.baseAlpha * twinkle;

        ctx.fillStyle = `rgba(${star.rgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();

        if (star.isSparkle) {
          const arm = star.radius * 3.1;
          ctx.strokeStyle = `rgba(${star.rgb}, ${(alpha * 0.65).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(star.x - arm, star.y);
          ctx.lineTo(star.x + arm, star.y);
          ctx.moveTo(star.x, star.y - arm);
          ctx.lineTo(star.x, star.y + arm);
          ctx.stroke();
        }
      }

      ctx.restore();
    },

    drawSubtleGrid(ctx, width, height) {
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
    },

    drawPlayfieldGuides(ctx, width, height) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const ringRadius = Math.min(width, height) * 0.24;

      ctx.save();
      ctx.strokeStyle = CONFIG.palette.guideRing;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([4, 8]);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.09)';
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius * 1.48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    },

    /**
     * Reserved render slot for future gameplay entities:
     * bubbles, sprites, aim lines, particles, and collision effects.
     */
    drawEntitiesLayer(ctx) {
      if (activeModule && typeof activeModule.render === 'function') {
        activeModule.render(ctx, getRuntimeContext());
      }
    },

    drawCornerReticles(ctx, bounds) {
      const { x, y, width, height } = bounds;
      const arm = Math.min(22, Math.max(12, Math.min(width, height) * 0.04));
      const right = x + width;
      const bottom = y + height;

      ctx.save();
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';

      ctx.strokeStyle = CONFIG.palette.accentCyan;
      ctx.beginPath();
      ctx.moveTo(x, y + arm);
      ctx.lineTo(x, y);
      ctx.lineTo(x + arm, y);

      ctx.moveTo(x, bottom - arm);
      ctx.lineTo(x, bottom);
      ctx.lineTo(x + arm, bottom);
      ctx.stroke();

      ctx.strokeStyle = CONFIG.palette.accentPurple;
      ctx.beginPath();
      ctx.moveTo(right - arm, y);
      ctx.lineTo(right, y);
      ctx.lineTo(right, y + arm);

      ctx.moveTo(right - arm, bottom);
      ctx.lineTo(right, bottom);
      ctx.lineTo(right, bottom - arm);
      ctx.stroke();

      ctx.restore();
    },

    drawVignette(ctx, width, height) {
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
    },
  };

  /* -------------------------------------------------------------------------
   * 8a-0. Phase 18 — Centralized Web Audio API Sound & Music Manager
   *       Respects autoplay policies, avoids overlapping glitches, and keeps
   *       SFX and looping ambient music independently muteable.
   * ---------------------------------------------------------------------- */
  const AudioManager = (() => {
    let ctx = null;
    let musicTimer = null;
    let musicStep = 0;

    // Pleasant pentatonic arpeggio frequencies (Hz) for looping arcade bed
    const MUSIC_NOTES = [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 392.0];

    function ensureContext() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function playTone({
      freq = 440,
      endFreq = null,
      type = 'sine',
      duration = 0.14,
      gain = 0.08,
      delay = 0,
    }) {
      if (!state.audioEnabled) return;
      const ac = ensureContext();
      if (!ac) return;

      const start = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const env = ac.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
      }

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(gain, start + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(env);
      env.connect(ac.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    function playMusicNote() {
      if (!state.musicEnabled || document.hidden || !ctx || ctx.state !== 'running') {
        return;
      }
      const freq = MUSIC_NOTES[musicStep % MUSIC_NOTES.length];
      musicStep += 1;

      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.022, start + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    }

    function startMusic() {
      if (musicTimer !== null || !state.musicEnabled) return;
      ensureContext();
      musicTimer = window.setInterval(playMusicNote, 420);
    }

    function stopMusic() {
      if (musicTimer !== null) {
        window.clearInterval(musicTimer);
        musicTimer = null;
      }
    }

    return Object.freeze({
      unlock() {
        ensureContext();
        if (state.musicEnabled) startMusic();
      },

      playClick() {
        playTone({ freq: 520, endFreq: 680, type: 'sine', duration: 0.055, gain: 0.045 });
      },

      playPop(stepIndex = 0) {
        const pitch = 360 + Math.min(stepIndex, 10) * 42;
        playTone({ freq: pitch, endFreq: pitch * 1.45, type: 'sine', duration: 0.11, gain: 0.095 });
        playTone({ freq: pitch * 2, type: 'triangle', duration: 0.075, gain: 0.04, delay: 0.025 });
      },

      playWrong() {
        playTone({ freq: 195, endFreq: 120, type: 'sawtooth', duration: 0.2, gain: 0.065 });
      },

      playLevelComplete() {
        playTone({ freq: 523.25, type: 'triangle', duration: 0.16, gain: 0.08, delay: 0 });
        playTone({ freq: 659.25, type: 'triangle', duration: 0.18, gain: 0.08, delay: 0.11 });
        playTone({ freq: 783.99, type: 'triangle', duration: 0.28, gain: 0.09, delay: 0.22 });
      },

      playGameOver() {
        playTone({ freq: 330, endFreq: 294, type: 'triangle', duration: 0.22, gain: 0.075, delay: 0 });
        playTone({ freq: 261.63, endFreq: 220, type: 'triangle', duration: 0.28, gain: 0.075, delay: 0.18 });
        playTone({ freq: 196, endFreq: 164.81, type: 'sine', duration: 0.36, gain: 0.07, delay: 0.38 });
      },

      playVictory() {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((f, i) => {
          playTone({
            freq: f,
            type: 'triangle',
            duration: i === notes.length - 1 ? 0.42 : 0.16,
            gain: 0.085,
            delay: i * 0.1,
          });
        });
      },

      syncMusic() {
        if (state.musicEnabled && !document.hidden) {
          startMusic();
        } else {
          stopMusic();
        }
      },

      stopMusic,
    });
  })();

  /* -------------------------------------------------------------------------
   * 8a. Phase 06 — Reusable Wall Collision Detection Module
   *     Kept separate from rendering logic so future phases can hook audio,
   *     particles, or gameplay rules into wall bounce events.
   * ---------------------------------------------------------------------- */
  const WallCollision = Object.freeze({
    /**
     * Resolves a single bubble's collision against all 4 playfield edges
     * using the bubble's effective radius (accounting for breathing scale).
     *
     * @param {Bubble} bubble
     * @param {{ x: number, y: number, width: number, height: number }} bounds
     * @returns {{ hitLeft: boolean, hitRight: boolean, hitTop: boolean, hitBottom: boolean, collided: boolean }}
     */
    resolve(bubble, bounds) {
      const result = {
        hitLeft: false,
        hitRight: false,
        hitTop: false,
        hitBottom: false,
        collided: false,
      };

      if (!bubble || !bounds || bubble.isPopped || !bubble.isActive) {
        return result;
      }

      const effectiveRadius = bubble.radius * Math.max(1, bubble.scale || 1);
      const edgeMargin = 4;
      const minX = bounds.x + effectiveRadius + edgeMargin;
      const maxX = bounds.x + bounds.width - effectiveRadius - edgeMargin;
      const minY = bounds.y + effectiveRadius + edgeMargin;
      const maxY = bounds.y + bounds.height - effectiveRadius - edgeMargin - 18;

      if (maxX > minX) {
        if (bubble.x <= minX) {
          bubble.x = minX;
          bubble.vx = Math.abs(bubble.vx);
          result.hitLeft = true;
        } else if (bubble.x >= maxX) {
          bubble.x = maxX;
          bubble.vx = -Math.abs(bubble.vx);
          result.hitRight = true;
        }
      } else {
        bubble.x = bounds.x + bounds.width * 0.5;
      }

      if (maxY > minY) {
        if (bubble.y <= minY) {
          bubble.y = minY;
          bubble.vy = Math.abs(bubble.vy);
          result.hitTop = true;
        } else if (bubble.y >= maxY) {
          bubble.y = maxY;
          bubble.vy = -Math.abs(bubble.vy);
          result.hitBottom = true;
        }
      } else {
        bubble.y = bounds.y + bounds.height * 0.5;
      }

      result.collided =
        result.hitLeft || result.hitRight || result.hitTop || result.hitBottom;
      return result;
    },
  });

  /* -------------------------------------------------------------------------
   * 8a-2. Phase 08 — Reusable Circle-Based Sprite Collision Module
   *       Kept separate from rendering and movement logic. Uses squared
   *       distance for fast, accurate point-in-circle hit detection.
   * ---------------------------------------------------------------------- */
  const CircleCollision = Object.freeze({
    /**
     * Tests whether a pointer coordinate lies inside a bubble's effective circle.
     *
     * @param {number} px
     * @param {number} py
     * @param {Bubble} bubble
     * @returns {boolean}
     */
    pointInBubble(px, py, bubble) {
      if (!bubble || bubble.isPopped || !bubble.isActive || bubble.radius <= 0) {
        return false;
      }
      const dx = px - bubble.x;
      const dy = py - bubble.y;
      const effectiveRadius = bubble.radius * (bubble.scale || 1);
      return dx * dx + dy * dy <= effectiveRadius * effectiveRadius;
    },

    /**
     * Returns the squared distance between a point and a bubble's center.
     */
    distanceSqToBubble(px, py, bubble) {
      const dx = px - bubble.x;
      const dy = py - bubble.y;
      return dx * dx + dy * dy;
    },

    /**
     * Finds the single visually topmost bubble hit by (px, py).
     * Iterates backwards matching canvas draw order so overlapping bubbles
     * always resolve consistently to the frontmost sprite.
     *
     * @param {Bubble[]} bubbles
     * @param {number} px
     * @param {number} py
     * @returns {{ bubble: Bubble, index: number, distanceSq: number } | null}
     */
    findTopmostHit(bubbles, px, py) {
      if (!Array.isArray(bubbles) || bubbles.length === 0) return null;

      for (let i = bubbles.length - 1; i >= 0; i--) {
        const bubble = bubbles[i];
        if (this.pointInBubble(px, py, bubble)) {
          return {
            bubble,
            index: i,
            distanceSq: this.distanceSqToBubble(px, py, bubble),
          };
        }
      }

      return null;
    },
  });

  /* -------------------------------------------------------------------------
   * 8a-3. Phase 10 — Centralized Score Management System
   *       Kept separate from movement and collision code.
   *       Guarantees each bubble pop and level bonus can only score once.
   * ---------------------------------------------------------------------- */
  const ScoreManager = (() => {
    const scoredPops = new Set();
    const awardedLevelBonuses = new Set();

    function triggerScoreBump() {
      if (!dom.hudScore) return;
      dom.hudScore.classList.remove('is-bumped');
      void dom.hudScore.offsetWidth;
      dom.hudScore.classList.add('is-bumped');
    }

    function addPoints(points) {
      if (!Number.isFinite(points) || points <= 0) return state.score;
      state.score += Math.round(points);
      if (state.score > state.bestScore) {
        state.bestScore = state.score;
        saveProgress();
      }
      updateHud();
      triggerScoreBump();
      return state.score;
    }

    return Object.freeze({
      getScore: () => state.score,

      awardPop(levelNumber, bubbleNumber) {
        const key = `${levelNumber}:${bubbleNumber}`;
        if (scoredPops.has(key)) return false;
        scoredPops.add(key);
        addPoints(CONFIG.pointsPerPop);
        return true;
      },

      awardSequenceBonus(levelNumber) {
        if (awardedLevelBonuses.has(levelNumber)) return false;
        awardedLevelBonuses.add(levelNumber);
        addPoints(CONFIG.sequenceBonusPoints);
        return true;
      },

      clearLevelPopLocks(levelNumber) {
        for (const key of Array.from(scoredPops)) {
          if (key.startsWith(`${levelNumber}:`)) {
            scoredPops.delete(key);
          }
        }
      },

      reset() {
        scoredPops.clear();
        awardedLevelBonuses.clear();
        state.score = 0;
        updateHud();
      },
    });
  })();

  /* -------------------------------------------------------------------------
   * 8a-4. Phase 11 — Centralized Lives & Mistake Tracking Module
   * ---------------------------------------------------------------------- */
  const LivesManager = (() => {
    function animateLifeLoss(lostIndex) {
      if (dom.hudLives) {
        const pips = dom.hudLives.querySelectorAll('.life-pip');
        const lostPip = pips[lostIndex];
        if (lostPip) {
          lostPip.classList.remove('is-losing');
          void lostPip.offsetWidth;
          lostPip.classList.add('is-losing');
        }
      }

      if (dom.hudLivesCard) {
        dom.hudLivesCard.classList.remove('is-hurt');
        void dom.hudLivesCard.offsetWidth;
        dom.hudLivesCard.classList.add('is-hurt');
        window.setTimeout(() => {
          if (dom.hudLivesCard) dom.hudLivesCard.classList.remove('is-hurt');
        }, 420);
      }
    }

    return Object.freeze({
      getLives: () => state.lives,
      getMistakes: () => state.mistakes,

      recordMistake() {
        if (state.lives <= 0) return { lives: 0, gameOver: true };
        state.mistakes += 1;
        state.lives = Math.max(0, state.lives - 1);
        const lostIndex = state.lives;
        updateHud();
        animateLifeLoss(lostIndex);
        return {
          lives: state.lives,
          gameOver: state.lives <= 0,
        };
      },

      reset() {
        state.lives = state.maxLives;
        state.mistakes = 0;
        state.isGameOver = false;
        if (dom.hudLives) {
          dom.hudLives.querySelectorAll('.life-pip').forEach((pip) => {
            pip.classList.remove('is-losing');
          });
        }
        updateHud();
      },
    });
  })();

  /* -------------------------------------------------------------------------
   * 8a-5. Phase 12–13 — Level Configurations (Reusable for Levels 1–5)
   * ---------------------------------------------------------------------- */
  const LEVEL_1 = Object.freeze({
    id: 1,
    name: 'Warm Up',
    sequence: [1, 2, 3, 4, 5],
    speedMultiplier: 0.72, // Slow, beginner-friendly pace
    bonusPoints: CONFIG.sequenceBonusPoints,
  });

  const LEVEL_2 = Object.freeze({
    id: 2,
    name: 'Picking Up Pace',
    sequence: [1, 2, 3, 4, 5, 6],
    speedMultiplier: 1.08, // Faster than Level 1 with 6 bubbles
    bonusPoints: CONFIG.sequenceBonusPoints,
  });

  const LEVEL_3 = Object.freeze({
    id: 3,
    name: 'Rising Tide',
    sequence: [1, 2, 3, 4, 5, 6, 7],
    speedMultiplier: 1.42, // Challenging speed with 7 bubbles
    bonusPoints: CONFIG.sequenceBonusPoints,
  });

  const LEVEL_4 = Object.freeze({
    id: 4,
    name: 'Velocity Shift',
    sequence: [1, 2, 3, 4, 5, 6, 7, 8],
    speedMultiplier: 1.78, // Advanced speed with 8 bubbles
    bonusPoints: CONFIG.sequenceBonusPoints,
  });

  const LEVEL_5 = Object.freeze({
    id: 5,
    name: 'Grand Finale',
    sequence: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    speedMultiplier: 2.15, // Highest speed across all 5 levels
    bonusPoints: CONFIG.sequenceBonusPoints,
  });

  /* -------------------------------------------------------------------------
   * 8a-6. Phase 17 — Persistent Progression & Level Selection Rendering
   * ---------------------------------------------------------------------- */
  const STORAGE_KEY = 'bubble_burst_progress_v1';
  const LEVEL_DIFFICULTIES = Object.freeze({
    1: 'Easy',
    2: 'Normal',
    3: 'Hard',
    4: 'Expert',
    5: 'Master',
  });

  function loadProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        state.bestScore = Math.max(0, Number(data.bestScore) || 0);
        state.unlockedLevel = Math.min(
          CONFIG.totalLevels,
          Math.max(1, Number(data.unlockedLevel) || 1)
        );
        if (Array.isArray(data.completedLevels)) {
          state.completedLevels = data.completedLevels
            .map(Number)
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= CONFIG.totalLevels);
        }
      }
    } catch {
      // Ignore storage read errors in restricted contexts
    }
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          bestScore: state.bestScore,
          unlockedLevel: state.unlockedLevel,
          completedLevels: state.completedLevels,
        })
      );
    } catch {
      // Ignore storage write errors
    }
  }

  function renderLevelSelect() {
    if (!dom.levelGrid) return;

    const completedSet = new Set(state.completedLevels);
    const completedCount = completedSet.size;

    if (dom.bestScoreValue) {
      dom.bestScoreValue.textContent = String(state.bestScore);
    }
    if (dom.progressText) {
      dom.progressText.textContent = `${completedCount} / ${CONFIG.totalLevels} Completed`;
    }
    if (dom.progressFill) {
      const pct = Math.round((completedCount / CONFIG.totalLevels) * 100);
      dom.progressFill.style.width = `${pct}%`;
    }

    dom.levelGrid.innerHTML = '';

    for (let id = 1; id <= CONFIG.totalLevels; id++) {
      const levelDef = levelRegistry.get(id);
      if (!levelDef) continue;

      const isUnlocked = id <= state.unlockedLevel;
      const isCompleted = completedSet.has(id);
      const difficulty = LEVEL_DIFFICULTIES[id] || 'Normal';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.setAttribute('role', 'listitem');
      card.disabled = !isUnlocked;

      if (isCompleted) {
        card.classList.add('is-completed');
      } else if (!isUnlocked) {
        card.classList.add('is-locked');
      }

      const statusLabel = isCompleted ? 'Completed' : isUnlocked ? 'Unlocked' : 'Locked';
      const ctaLabel = isCompleted ? 'Replay Level' : isUnlocked ? 'Play Level' : 'Locked';

      card.innerHTML = `
        <div class="level-card__top">
          <span class="level-card__num">0${id}</span>
          <span class="level-card__badge">${statusLabel}</span>
        </div>
        <h3 class="level-card__name">${levelDef.name}</h3>
        <p class="level-card__meta">${levelDef.sequence.length} Bubbles &middot; ${difficulty}</p>
        <span class="level-card__cta">${ctaLabel}</span>
      `;

      if (isUnlocked) {
        card.addEventListener('click', () => {
          BubbleScene.loadLevel(id);
          showScreen('game');
        });
      }

      dom.levelGrid.appendChild(card);
    }
  }

  function handleRestartGame() {
    const confirmed = window.confirm(
      'Reset all Bubble Burst progress, unlocked levels, and best score?'
    );
    if (!confirmed) return;

    state.currentLevel = 1;
    state.unlockedLevel = 1;
    state.completedLevels = [];
    state.bestScore = 0;
    ScoreManager.reset();
    LivesManager.reset();
    saveProgress();
    renderLevelSelect();
  }

  /* -------------------------------------------------------------------------
   * 8b. Phase 04–05 — Bubble Sprite Class & Scene Module
   *     Kept separate from the main game loop via setActiveModule().
   *     No player popping or bubble-to-bubble collision implemented yet.
   * ---------------------------------------------------------------------- */
  const BUBBLE_PALETTE = Object.freeze([
    Object.freeze({
      name: 'cyan',
      highlight: '#cffafe',
      core: '#22d3ee',
      mid: '#06b6d4',
      deep: '#0e7490',
      glow: 'rgba(34, 211, 238, 0.42)',
      rim: 'rgba(207, 250, 254, 0.72)',
      reflection: 'rgba(165, 243, 252, 0.35)',
    }),
    Object.freeze({
      name: 'purple',
      highlight: '#f3e8ff',
      core: '#c084fc',
      mid: '#9333ea',
      deep: '#581c87',
      glow: 'rgba(168, 85, 247, 0.44)',
      rim: 'rgba(243, 232, 255, 0.68)',
      reflection: 'rgba(216, 180, 254, 0.35)',
    }),
    Object.freeze({
      name: 'pink',
      highlight: '#fce7f3',
      core: '#f472b6',
      mid: '#ec4899',
      deep: '#9d174d',
      glow: 'rgba(244, 114, 182, 0.42)',
      rim: 'rgba(252, 231, 243, 0.7)',
      reflection: 'rgba(249, 168, 212, 0.35)',
    }),
    Object.freeze({
      name: 'amber',
      highlight: '#fef3c7',
      core: '#fbbf24',
      mid: '#f59e0b',
      deep: '#92400e',
      glow: 'rgba(251, 191, 36, 0.38)',
      rim: 'rgba(254, 243, 199, 0.72)',
      reflection: 'rgba(253, 224, 71, 0.32)',
    }),
    Object.freeze({
      name: 'emerald',
      highlight: '#d1fae5',
      core: '#34d399',
      mid: '#10b981',
      deep: '#065f46',
      glow: 'rgba(52, 211, 153, 0.4)',
      rim: 'rgba(209, 250, 229, 0.72)',
      reflection: 'rgba(110, 231, 183, 0.34)',
    }),
    Object.freeze({
      name: 'indigo',
      highlight: '#e0e7ff',
      core: '#818cf8',
      mid: '#6366f1',
      deep: '#312e81',
      glow: 'rgba(99, 102, 241, 0.44)',
      rim: 'rgba(224, 231, 255, 0.72)',
      reflection: 'rgba(165, 180, 252, 0.34)',
    }),
    Object.freeze({
      name: 'coral',
      highlight: '#ffe4e6',
      core: '#fb7185',
      mid: '#e11d48',
      deep: '#881337',
      glow: 'rgba(251, 113, 133, 0.44)',
      rim: 'rgba(255, 228, 230, 0.72)',
      reflection: 'rgba(253, 164, 175, 0.34)',
    }),
    Object.freeze({
      name: 'sky',
      highlight: '#e0f2fe',
      core: '#38bdf8',
      mid: '#0284c7',
      deep: '#075985',
      glow: 'rgba(56, 189, 248, 0.44)',
      rim: 'rgba(224, 242, 254, 0.72)',
      reflection: 'rgba(125, 211, 252, 0.34)',
    }),
    Object.freeze({
      name: 'fuchsia',
      highlight: '#fae8ff',
      core: '#e879f9',
      mid: '#c026d3',
      deep: '#701a75',
      glow: 'rgba(232, 121, 249, 0.44)',
      rim: 'rgba(250, 232, 255, 0.72)',
      reflection: 'rgba(240, 171, 252, 0.34)',
    }),
    Object.freeze({
      name: 'lime',
      highlight: '#ecfccb',
      core: '#a3e635',
      mid: '#65a30d',
      deep: '#365314',
      glow: 'rgba(163, 230, 53, 0.4)',
      rim: 'rgba(236, 252, 203, 0.72)',
      reflection: 'rgba(190, 242, 100, 0.34)',
    }),
  ]);

  let cachedBubbleFontFamily = 'system-ui, sans-serif';

  /**
   * Reusable Bubble sprite object.
   * Phase 05: Continuous independent velocity and safe boundary bouncing.
   * Prepared for future collision detection and popping (Phase 06+).
   */
  class Bubble {
    constructor({ number, x, y, radius, palette, vx = 0, vy = 0 }) {
      this.number = number;
      this.x = x;
      this.y = y;
      this.radius = radius;
      this.palette = palette;

      // Independent velocity (pixels per second)
      this.vx = vx;
      this.vy = vy;

      // Subtle visual float phase for fluid organic feel
      this.floatPhase = Math.random() * Math.PI * 2;
      this.floatSpeed = 1.4 + Math.random() * 1.1;

      // Prepared gameplay properties (Phase 09 adds wrong-tap shake feedback)
      this.scale = 1;
      this.opacity = 1;
      this.isHovered = false;
      this.isSelected = false;
      this.selectPulse = 0; // Decays 1 -> 0 for positive feedback
      this.warningTimer = 0; // Decays 1 -> 0 for wrong-order shake/flash
      this.isPopped = false;
      this.isActive = true;
    }

    /**
     * Per-frame movement update.
     * Wall collision resolution is delegated to WallCollision.resolve().
     *
     * @param {number} dt Delta time in seconds (clamped).
     * @param {{ x: number, y: number, width: number, height: number }} bounds
     * @returns {{ hitLeft: boolean, hitRight: boolean, hitTop: boolean, hitBottom: boolean, collided: boolean }}
     */
    update(dt, bounds) {
      if (this.isPopped || !this.isActive || !bounds) {
        return {
          hitLeft: false,
          hitRight: false,
          hitTop: false,
          hitBottom: false,
          collided: false,
        };
      }

      this.floatPhase += this.floatSpeed * dt;

      if (this.selectPulse > 0) {
        this.selectPulse = Math.max(0, this.selectPulse - dt * 2.8);
      }

      if (this.warningTimer > 0) {
        this.warningTimer = Math.max(0, this.warningTimer - dt * 2.6);
      }

      // Subtle breathing scale + hover/selection feedback boost
      const breathe = Math.sin(this.floatPhase) * 0.025;
      const hoverBoost = this.isHovered ? 0.05 : 0;
      const pulseBoost = Math.sin(this.selectPulse * Math.PI) * 0.12;
      this.scale = 1 + breathe + hoverBoost + pulseBoost;

      // Move by independent horizontal & vertical velocity
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      return WallCollision.resolve(this, bounds);
    }

    /**
     * Clamps the bubble inside updated bounds after a screen resize.
     */
    clampToBounds(bounds, newRadius) {
      this.radius = newRadius;
      const edgeMargin = 4;
      const minX = bounds.x + this.radius + edgeMargin;
      const maxX = bounds.x + bounds.width - this.radius - edgeMargin;
      const minY = bounds.y + this.radius + edgeMargin;
      const maxY = bounds.y + bounds.height - this.radius - edgeMargin - 18;

      this.x = maxX > minX
        ? Math.min(maxX, Math.max(minX, this.x))
        : bounds.x + bounds.width * 0.5;
      this.y = maxY > minY
        ? Math.min(maxY, Math.max(minY, this.y))
        : bounds.y + bounds.height * 0.5;
    }

    /**
     * Hit-test helper for future pointer selection & popping.
     */
    containsPoint(px, py) {
      const dx = px - this.x;
      const dy = py - this.y;
      return dx * dx + dy * dy <= this.radius * this.radius;
    }

    /**
     * Circle-circle overlap helper for future collision detection.
     */
    intersects(other, gap = 0) {
      if (!other) return false;
      const dx = other.x - this.x;
      const dy = other.y - this.y;
      const minDist = this.radius + other.radius + gap;
      return dx * dx + dy * dy < minDist * minDist;
    }

    /**
     * Renders the glossy circular bubble with gradients, highlights,
     * soft shadow, subtle glow, and centered number.
     * @param {CanvasRenderingContext2D} ctx
     */
    draw(ctx) {
      if (this.isPopped || !this.isActive || this.radius <= 0) return;

      const r = this.radius * this.scale;
      const { palette } = this;

      ctx.save();
      ctx.globalAlpha = this.opacity;
      const shakeX =
        this.warningTimer > 0
          ? Math.sin(this.warningTimer * Math.PI * 6) * 7 * this.warningTimer
          : 0;
      ctx.translate(this.x + shakeX, this.y);

      // 1. Soft drop shadow & subtle colored outer glow
      ctx.save();
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = Math.max(12, r * 0.65);
      ctx.shadowOffsetY = Math.max(3, r * 0.14);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = palette.deep;
      ctx.fill();
      ctx.restore();

      // 2. Main glossy radial sphere gradient
      const bodyGrad = ctx.createRadialGradient(
        -r * 0.32,
        -r * 0.34,
        r * 0.08,
        0,
        0,
        r
      );
      bodyGrad.addColorStop(0, palette.highlight);
      bodyGrad.addColorStop(0.26, palette.core);
      bodyGrad.addColorStop(0.68, palette.mid);
      bodyGrad.addColorStop(1, palette.deep);

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // 3. Subtle inner bounced reflection (bottom-right)
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
      ctx.clip();

      const bounceGrad = ctx.createRadialGradient(
        r * 0.36,
        r * 0.42,
        r * 0.05,
        r * 0.36,
        r * 0.42,
        r * 0.62
      );
      bounceGrad.addColorStop(0, palette.reflection);
      bounceGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = bounceGrad;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();

      // 4. Translucent glossy rim stroke
      ctx.beginPath();
      ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = Math.max(1.2, r * 0.045);
      ctx.stroke();

      // 4b. Subtle hover / warning / selection highlight ring
      if (this.warningTimer > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 113, 133, ${(this.warningTimer * 0.95).toFixed(3)})`;
        ctx.lineWidth = 3;
        ctx.shadowColor = 'rgba(251, 113, 133, 0.75)';
        ctx.shadowBlur = 16;
        ctx.stroke();
        ctx.restore();
      } else if (this.isHovered || this.isSelected || this.selectPulse > 0) {
        const ringAlpha = this.isSelected
          ? 0.85
          : Math.max(this.isHovered ? 0.45 : 0, this.selectPulse * 0.9);
        const ringRadius = r + 5 + (1 - this.selectPulse) * (this.selectPulse > 0 ? 10 : 0);
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle = this.isSelected
          ? `rgba(255, 255, 255, ${ringAlpha.toFixed(3)})`
          : `rgba(34, 211, 238, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = this.isSelected ? 2.5 : 2;
        ctx.shadowColor = palette.glow;
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Primary specular highlight oval (top-left)
      ctx.save();
      ctx.translate(-r * 0.32, -r * 0.34);
      ctx.rotate(-Math.PI / 5.2);
      const specGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.34);
      specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
      specGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0.28)');
      specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.3, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 6. Small secondary glint dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(-r * 0.14, -r * 0.56, Math.max(1.8, r * 0.07), 0, Math.PI * 2);
      ctx.fill();

      // 7. Clear centered bubble number (uses cached font family)
      const fontSize = Math.round(Math.max(16, r * 0.84));
      ctx.font = `800 ${fontSize}px ${cachedBubbleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.strokeStyle = 'rgba(6, 11, 24, 0.42)';
      ctx.strokeText(String(this.number), 0, r * 0.04);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(this.number), 0, r * 0.04);

      ctx.restore();
    }
  }

  /**
   * Computes a consistent, responsive bubble radius that fits cleanly on
   * desktop, tablet, and mobile playfields.
   */
  function computeBubbleRadius(bounds) {
    const minSide = Math.min(bounds.width, bounds.height);
    const ideal = Math.round(minSide * 0.105);
    return Math.min(46, Math.max(22, ideal));
  }

  /**
   * Computes a consistent, responsive speed scale based on playfield size
   * and the active level's difficulty multiplier.
   */
  function computeBaseSpeed(bounds, speedMultiplier = 1) {
    const minSide = Math.min(bounds.width, bounds.height);
    const raw = Math.min(92, Math.max(46, minSide * 0.145));
    return raw * speedMultiplier;
  }

  /**
   * Places numbered bubbles randomly within safe canvas boundaries
   * without overlapping, each with a unique velocity speed and direction.
   */
  function createNonOverlappingBubbles(count, bounds, speedMultiplier = 1) {
    const radius = computeBubbleRadius(bounds);
    const baseSpeed = computeBaseSpeed(bounds, speedMultiplier);
    const edgeMargin = Math.max(10, radius * 0.25);
    const gap = Math.max(14, radius * 0.45);

    const minX = bounds.x + radius + edgeMargin;
    const maxX = bounds.x + bounds.width - radius - edgeMargin;
    const minY = bounds.y + radius + edgeMargin;
    const maxY = bounds.y + bounds.height - radius - edgeMargin - 24;

    const hasValidRange = maxX > minX && maxY > minY;
    const bubbles = [];

    // Spread initial directions evenly around the circle with variation
    const baseAngleOffset = Math.random() * Math.PI * 2;

    for (let i = 0; i < count; i++) {
      const palette = BUBBLE_PALETTE[i % BUBBLE_PALETTE.length];
      const speedFactor = 0.78 + i * 0.14 + Math.random() * 0.16;
      const angle = baseAngleOffset + (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.55;
      const speed = baseSpeed * speedFactor;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;

      let placed = null;

      if (hasValidRange) {
        const maxAttempts = 250;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const x = minX + Math.random() * (maxX - minX);
          const y = minY + Math.random() * (maxY - minY);
          const candidate = new Bubble({
            number: i + 1,
            x,
            y,
            radius,
            palette,
            vx,
            vy,
          });

          const overlaps = bubbles.some((b) => candidate.intersects(b, gap));
          if (!overlaps) {
            placed = candidate;
            break;
          }
        }
      }

      if (!placed) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const safeSpanX = Math.max(0, bounds.width - radius * 2 - edgeMargin * 2);
        const fx = bounds.x + radius + edgeMargin + safeSpanX * t;
        const fy = bounds.y + bounds.height * 0.46;
        placed = new Bubble({
          number: i + 1,
          x: fx,
          y: fy,
          radius,
          palette,
          vx,
          vy,
        });
      }

      bubbles.push(placed);
    }

    return bubbles;
  }

  /**
   * Separate scene module responsible for the 5 moving bubble sprites
   * and lightweight pointer interaction feedback (hover, selection, ripples).
   * Plugs cleanly into the existing main loop without coupling rendering logic.
   */
  const BubbleScene = {
    bubbles: [],
    ripples: [],
    particles: [],
    floatingTexts: [],
    selectedBubble: null,

    ensureLayout(bounds) {
      if (!bounds || bounds.width < 1 || bounds.height < 1) return;
      const levelDef = levelRegistry.get(state.currentLevel) || LEVEL_1;
      if (this.bubbles.length === 0 && !state.isLevelComplete) {
        this.bubbles = createNonOverlappingBubbles(
          state.sequence.length,
          bounds,
          levelDef.speedMultiplier
        );
      } else {
        const newRadius = computeBubbleRadius(bounds);
        for (let i = 0; i < this.bubbles.length; i++) {
          this.bubbles[i].clampToBounds(bounds, newRadius);
        }
      }
    },

    resetSequence() {
      const levelDef = levelRegistry.get(state.currentLevel) || LEVEL_1;
      state.sequence = levelDef.sequence.slice();
      state.sequenceIndex = 0;
      state.isLevelComplete = false;
      state.isGameOver = false;
      state.isTransitioning = false;
      state.nextBubble = state.sequence[0] ?? null;
      this.selectedBubble = null;
      this.particles = [];
      this.ripples = [];
      this.floatingTexts = [];
      ScoreManager.clearLevelPopLocks(state.currentLevel);
      this.bubbles = createNonOverlappingBubbles(
        state.sequence.length,
        state.playfield,
        levelDef.speedMultiplier
      );

      if (dom.levelCompleteBanner) {
        dom.levelCompleteBanner.classList.add('is-hidden');
        dom.levelCompleteBanner.setAttribute('aria-hidden', 'true');
      }
      if (dom.gameOverBanner) {
        dom.gameOverBanner.classList.add('is-hidden');
        dom.gameOverBanner.setAttribute('aria-hidden', 'true');
      }
      if (dom.victoryBanner) {
        dom.victoryBanner.classList.add('is-hidden');
        dom.victoryBanner.setAttribute('aria-hidden', 'true');
      }

      updateHud();
      setSceneHint(`Level ${levelDef.id}: Pop bubble ${state.sequence[0]} next`, 'neutral');
    },

    startNewGame() {
      state.currentLevel = 1;
      ScoreManager.reset();
      LivesManager.reset();
      this.resetSequence();
    },

    animateCounter(el, targetValue) {
      if (!el) return;
      const target = Math.max(0, Math.round(targetValue));
      const start = 0;
      const duration = 520;
      const startTime = performance.now();

      const step = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = String(Math.round(start + (target - start) * eased));
        if (t < 1) {
          window.requestAnimationFrame(step);
        }
      };
      window.requestAnimationFrame(step);
    },

    spawnVictoryConfetti() {
      const colors = ['#22d3ee', '#a855f7', '#f472b6', '#34d399', '#fbbf24', '#ffffff'];
      const cx = state.playfield.x + state.playfield.width * 0.5;
      const cy = state.playfield.y + state.playfield.height * 0.42;
      for (let i = 0; i < 42; i++) {
        const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.3;
        const speed = 90 + Math.random() * 190;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          radius: 3 + Math.random() * 4,
          color: colors[i % colors.length],
          alpha: 1,
        });
      }
    },

    triggerVictoryScreen() {
      state.isLevelComplete = true;
      state.isTransitioning = true;
      state.nextBubble = null;

      if (dom.levelCompleteBanner) {
        dom.levelCompleteBanner.classList.add('is-hidden');
        dom.levelCompleteBanner.setAttribute('aria-hidden', 'true');
      }

      if (dom.victoryLevels) {
        dom.victoryLevels.textContent = `${state.completedLevels.length} / ${CONFIG.totalLevels}`;
      }
      this.animateCounter(dom.victoryScore, state.score);
      this.animateCounter(dom.victoryBest, state.bestScore);
      this.spawnVictoryConfetti();

      if (dom.victoryBanner) {
        dom.victoryBanner.classList.remove('is-hidden');
        dom.victoryBanner.setAttribute('aria-hidden', 'false');
      }
      setSceneHint('Victory! All 5 levels completed!', 'success');

      window.setTimeout(() => {
        state.isTransitioning = false;
      }, 400);
    },

    triggerGameOver() {
      state.isGameOver = true;
      state.isTransitioning = true;
      updateHud();
      setSceneHint('Game Over — out of lives!', 'warning');

      if (dom.gameOverLevels) {
        dom.gameOverLevels.textContent = `${state.completedLevels.length} / ${CONFIG.totalLevels}`;
      }
      this.animateCounter(dom.gameOverScore, state.score);
      this.animateCounter(dom.gameOverBest, state.bestScore);

      if (dom.gameOverBanner) {
        dom.gameOverBanner.classList.remove('is-hidden');
        dom.gameOverBanner.setAttribute('aria-hidden', 'false');
      }
      if (dom.canvas) {
        dom.canvas.style.cursor = 'default';
      }

      window.setTimeout(() => {
        state.isTransitioning = false;
      }, 350);
    },

    findBubbleAt(x, y) {
      const hit = CircleCollision.findTopmostHit(this.bubbles, x, y);
      return hit ? hit.bubble : null;
    },

    updateHover(x, y, inside) {
      if (state.isLevelComplete || state.isGameOver || state.isTransitioning) {
        if (dom.canvas) dom.canvas.style.cursor = 'default';
        return null;
      }
      let hovered = null;
      if (inside) {
        hovered = this.findBubbleAt(x, y);
      }
      for (let i = 0; i < this.bubbles.length; i++) {
        this.bubbles[i].isHovered = this.bubbles[i] === hovered;
      }
      if (dom.canvas) {
        dom.canvas.style.cursor = hovered ? 'pointer' : 'default';
      }
      return hovered;
    },

    spawnPopBurst(x, y, palette) {
      const count = 12;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = 75 + Math.random() * 110;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 2.5 + Math.random() * 3.5,
          color: i % 2 === 0 ? palette.core : palette.highlight,
          alpha: 1,
        });
      }
    },

    loadLevel(levelNumber) {
      const levelDef = levelRegistry.get(levelNumber);
      if (!levelDef) return false;
      state.currentLevel = levelDef.id;
      this.resetSequence();
      if (dom.replaySequenceBtn) {
        dom.replaySequenceBtn.textContent = `Replay Level ${levelDef.id}`;
      }
      if (dom.frame) {
        dom.frame.classList.remove('is-transition');
        void dom.frame.offsetWidth;
        dom.frame.classList.add('is-transition');
      }
      return true;
    },

    triggerLevelComplete() {
      state.isLevelComplete = true;
      state.isTransitioning = true;
      state.nextBubble = null;

      if (!state.completedLevels.includes(state.currentLevel)) {
        state.completedLevels.push(state.currentLevel);
      }

      if (state.currentLevel < CONFIG.totalLevels) {
        state.unlockedLevel = Math.max(
          state.unlockedLevel,
          state.currentLevel + 1
        );
      }

      saveProgress();

      const bonusAwarded = ScoreManager.awardSequenceBonus(state.currentLevel);
      if (bonusAwarded) {
        this.spawnFloatingText(
          state.playfield.x + state.playfield.width * 0.5,
          state.playfield.y + state.playfield.height * 0.42,
          `+${CONFIG.sequenceBonusPoints} BONUS`,
          '#34d399'
        );
      }

      updateHud();
      setSceneHint(
        bonusAwarded
          ? `Sequence complete! +${CONFIG.sequenceBonusPoints} bonus`
          : `All ${state.sequence.length} bubbles popped in order!`,
        'success'
      );

      const levelDef = levelRegistry.get(state.currentLevel) || LEVEL_1;
      const isFinalLevel = levelDef.id >= CONFIG.totalLevels;
      if (isFinalLevel) {
        AudioManager.playVictory();
      } else {
        AudioManager.playLevelComplete();
      }
      if (dom.completeEyebrow) {
        dom.completeEyebrow.textContent = isFinalLevel
          ? 'All 5 Levels Complete'
          : `Level ${levelDef.id} Complete`;
      }
      if (dom.completeTitle) {
        dom.completeTitle.textContent = isFinalLevel
          ? 'Victory!'
          : `${levelDef.name} Cleared!`;
      }
      if (dom.completeStats) {
        dom.completeStats.textContent = isFinalLevel
          ? `Final Score: ${state.score} · +${CONFIG.sequenceBonusPoints} Finale Bonus`
          : `Score: ${state.score} · +${CONFIG.sequenceBonusPoints} Bonus Awarded`;
      }
      if (dom.continueLevelBtn) {
        const label = dom.continueLevelBtn.querySelector('.play-button__label');
        if (label) {
          label.textContent = isFinalLevel ? 'Finish' : 'Continue';
        }
      }
      if (dom.levelCompleteBanner) {
        dom.levelCompleteBanner.classList.remove('is-hidden');
        dom.levelCompleteBanner.setAttribute('aria-hidden', 'false');
      }
      if (dom.canvas) {
        dom.canvas.style.cursor = 'default';
      }

      // Brief transition lock prevents accidental stray taps
      window.setTimeout(() => {
        state.isTransitioning = false;
      }, 450);
    },

    selectBubbleAt(x, y) {
      if (state.isLevelComplete || state.isGameOver || state.isTransitioning) {
        return null;
      }

      const target = this.findBubbleAt(x, y);
      if (!target) {
        this.spawnRipple(x, y, 'rgba(34, 211, 238, 0.45)');
        return null;
      }

      const expectedNumber = state.sequence[state.sequenceIndex];

      if (target.number === expectedNumber) {
        // Correct bubble popped in sequence
        target.isPopped = true;
        target.isActive = false;
        AudioManager.playPop(state.sequenceIndex);
        this.spawnRipple(target.x, target.y, target.palette.core);
        this.spawnPopBurst(target.x, target.y, target.palette);

        const scored = ScoreManager.awardPop(state.currentLevel, target.number);
        if (scored) {
          this.spawnFloatingText(
            target.x,
            target.y - target.radius * 0.35,
            `+${CONFIG.pointsPerPop}`,
            '#cffafe'
          );
        }

        state.sequenceIndex += 1;
        state.nextBubble = state.sequence[state.sequenceIndex] ?? null;

        if (state.sequenceIndex >= state.sequence.length) {
          this.triggerLevelComplete();
        } else {
          updateHud();
          setSceneHint(
            `+${CONFIG.pointsPerPop} · Now pop bubble ${state.nextBubble}`,
            'success'
          );
        }
      } else {
        // Incorrect order: deduct one life and show warning feedback
        target.warningTimer = 1;
        AudioManager.playWrong();
        if (dom.frame) {
          dom.frame.classList.remove('is-wrong');
          void dom.frame.offsetWidth;
          dom.frame.classList.add('is-wrong');
        }
        this.spawnRipple(target.x, target.y, 'rgba(251, 113, 133, 0.85)');
        const result = LivesManager.recordMistake();
        if (result.gameOver) {
          AudioManager.playGameOver();
          this.triggerGameOver();
        } else {
          setSceneHint(
            `Wrong order! Pop bubble ${expectedNumber} · ${result.lives} ${result.lives === 1 ? 'life' : 'lives'} left`,
            'warning'
          );
        }
      }

      return target;
    },

    spawnFloatingText(x, y, text, color) {
      this.floatingTexts.push({
        x,
        y,
        text,
        color,
        alpha: 1,
        vy: -42,
      });
    },

    spawnRipple(x, y, color) {
      this.ripples.push({
        x,
        y,
        color,
        radius: 8,
        maxRadius: 48,
        alpha: 0.8,
      });
    },

    mount(context) {
      this.ensureLayout(context.playfield);
      setSceneHint(
        state.isLevelComplete
          ? 'All 5 bubbles popped in order!'
          : `Pop bubble ${state.sequence[state.sequenceIndex]} next`,
        state.isLevelComplete ? 'success' : 'neutral'
      );
    },

    unmount() {
      this.bubbles = [];
      this.ripples = [];
      this.particles = [];
      this.selectedBubble = null;
    },

    onResize(_viewport, playfield) {
      if (playfield) {
        this.ensureLayout(playfield);
      }
    },

    update(dt, context) {
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const ripple = this.ripples[i];
        ripple.radius += dt * 130;
        ripple.alpha -= dt * 2.0;
        if (ripple.alpha <= 0 || ripple.radius >= ripple.maxRadius) {
          this.ripples.splice(i, 1);
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.alpha -= dt * 2.1;
        if (p.alpha <= 0) {
          this.particles.splice(i, 1);
        }
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.alpha -= dt * 1.15;
        if (ft.alpha <= 0) {
          this.floatingTexts.splice(i, 1);
        }
      }

      if (!isAmbientMotionActive()) {
        for (let i = 0; i < this.bubbles.length; i++) {
          const b = this.bubbles[i];
          if (b.selectPulse > 0) b.selectPulse = Math.max(0, b.selectPulse - dt * 2.8);
          if (b.warningTimer > 0) b.warningTimer = Math.max(0, b.warningTimer - dt * 2.6);
        }
        return;
      }

      for (let i = 0; i < this.bubbles.length; i++) {
        this.bubbles[i].update(dt, context.playfield);
      }
    },

    render(ctx, context) {
      if (this.bubbles.length === 0 && !state.isLevelComplete) {
        this.ensureLayout(context.playfield);
      }

      for (let i = 0; i < this.bubbles.length; i++) {
        this.bubbles[i].draw(ctx);
      }

      if (this.particles.length > 0) {
        ctx.save();
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (this.ripples.length > 0) {
        ctx.save();
        for (let i = 0; i < this.ripples.length; i++) {
          const ripple = this.ripples[i];
          ctx.beginPath();
          ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
          ctx.strokeStyle = ripple.color;
          ctx.globalAlpha = Math.max(0, ripple.alpha);
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      if (this.floatingTexts.length > 0) {
        ctx.save();
        ctx.font = `800 16px ${cachedBubbleFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < this.floatingTexts.length; i++) {
          const ft = this.floatingTexts[i];
          ctx.globalAlpha = Math.max(0, ft.alpha);
          ctx.fillStyle = ft.color;
          ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.restore();
      }
    },
  };

  /* -------------------------------------------------------------------------
   * 9. Animation Loop Lifecycle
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
   * 10. Pointer Events (Reusable Mouse & Touch Handling, Single-Tap Safe)
   * ---------------------------------------------------------------------- */
  let activePointerId = null;

  function updatePointerFromEvent(event) {
    const coords = screenToCanvas(event.clientX, event.clientY);
    pointer.x = coords.x;
    pointer.y = coords.y;
    pointer.inside = coords.inside;
    pointer.type = event.pointerType || 'mouse';
    return coords;
  }

  function handlePointerMove(event) {
    const coords = updatePointerFromEvent(event);
    if (state.screen === 'game' && pointer.type === 'mouse') {
      BubbleScene.updateHover(coords.x, coords.y, coords.inside);
    }
  }

  function handlePointerDown(event) {
    if (state.screen !== 'game') return;

    // Prevent accidental page scroll/zoom & ignore secondary simultaneous touches
    if (event.cancelable) {
      event.preventDefault();
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (activePointerId !== null) return;

    activePointerId = event.pointerId;
    const coords = updatePointerFromEvent(event);
    pointer.isDown = true;

    if (coords.inside) {
      BubbleScene.selectBubbleAt(coords.x, coords.y);
    }
  }

  function handlePointerEnd(event) {
    if (event.pointerId === activePointerId) {
      activePointerId = null;
      pointer.isDown = false;
    }
    updatePointerFromEvent(event);
    if (event.pointerType !== 'mouse') {
      BubbleScene.updateHover(0, 0, false);
    }
  }

  function handlePointerLeave() {
    pointer.inside = false;
    BubbleScene.updateHover(0, 0, false);
  }

  function bindPointerEvents() {
    if (!dom.canvas) return;

    dom.canvas.addEventListener('pointermove', handlePointerMove);
    dom.canvas.addEventListener('pointerdown', handlePointerDown);
    dom.canvas.addEventListener('pointerup', handlePointerEnd);
    dom.canvas.addEventListener('pointercancel', handlePointerEnd);
    dom.canvas.addEventListener('pointerleave', handlePointerLeave);
  }

  /* -------------------------------------------------------------------------
   * 11. UI Controls (Audio, Settings, Fullscreen)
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
    if (state.audioEnabled) {
      AudioManager.unlock();
      AudioManager.playClick();
    }
  }

  function syncMusicUI() {
    if (dom.settingsMusicSwitch) {
      dom.settingsMusicSwitch.setAttribute('aria-checked', String(state.musicEnabled));
    }
  }

  function handleMusicToggle() {
    state.musicEnabled = !state.musicEnabled;
    syncMusicUI();
    AudioManager.syncMusic();
    AudioManager.playClick();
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
      AudioManager.stopMusic();
      if (state.screen === 'game' && dom.statusText) {
        dom.statusText.textContent = 'Idle';
      }
    } else {
      AudioManager.syncMusic();
      if (state.screen === 'game') {
        startLoop();
        if (dom.statusText) dom.statusText.textContent = 'Ready';
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 12. Initialization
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
      dom.playNowBtn.addEventListener('click', () => {
        AudioManager.unlock();
        AudioManager.playClick();
        handlePlayNow();
      });
    }

    if (dom.backToHomeBtn) {
      dom.backToHomeBtn.addEventListener('click', () => showScreen('levels'));
    }

    if (dom.levelsBackBtn) {
      dom.levelsBackBtn.addEventListener('click', () => showScreen('landing'));
    }

    if (dom.restartGameBtn) {
      dom.restartGameBtn.addEventListener('click', handleRestartGame);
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

    if (dom.settingsMusicSwitch) {
      dom.settingsMusicSwitch.addEventListener('click', handleMusicToggle);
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

    if (dom.continueLevelBtn) {
      dom.continueLevelBtn.addEventListener('click', () => {
        if (state.isTransitioning) return;
        AudioManager.playClick();
        const nextLevelId = state.currentLevel + 1;
        if (nextLevelId <= CONFIG.totalLevels && levelRegistry.has(nextLevelId)) {
          BubbleScene.loadLevel(nextLevelId);
        } else {
          BubbleScene.triggerVictoryScreen();
        }
      });
    }

    if (dom.replaySequenceBtn) {
      dom.replaySequenceBtn.addEventListener('click', () => {
        AudioManager.playClick();
        BubbleScene.resetSequence();
      });
    }

    if (dom.tryAgainBtn) {
      dom.tryAgainBtn.addEventListener('click', () => {
        AudioManager.playClick();
        BubbleScene.startNewGame();
      });
    }

    if (dom.gameOverLevelsBtn) {
      dom.gameOverLevelsBtn.addEventListener('click', () => {
        AudioManager.playClick();
        showScreen('levels');
      });
    }

    if (dom.gameOverHomeBtn) {
      dom.gameOverHomeBtn.addEventListener('click', () => {
        AudioManager.playClick();
        showScreen('landing');
      });
    }

    if (dom.victoryPlayAgainBtn) {
      dom.victoryPlayAgainBtn.addEventListener('click', () => {
        AudioManager.playClick();
        BubbleScene.startNewGame();
      });
    }

    if (dom.victoryLevelsBtn) {
      dom.victoryLevelsBtn.addEventListener('click', () => {
        AudioManager.playClick();
        showScreen('levels');
      });
    }

    if (dom.victoryHomeBtn) {
      dom.victoryHomeBtn.addEventListener('click', () => {
        AudioManager.playClick();
        showScreen('landing');
      });
    }

    bindPointerEvents();
  }

  function init() {
    dom.landingScreen = document.getElementById('landingScreen');
    dom.levelSelectScreen = document.getElementById('levelSelectScreen');
    dom.levelsBackBtn = document.getElementById('levelsBackBtn');
    dom.restartGameBtn = document.getElementById('restartGameBtn');
    dom.bestScoreValue = document.getElementById('bestScoreValue');
    dom.progressText = document.getElementById('progressText');
    dom.progressFill = document.getElementById('progressFill');
    dom.levelGrid = document.getElementById('levelGrid');
    dom.gameScreen = document.getElementById('gameScreen');
    dom.playNowBtn = document.getElementById('playNowBtn');
    dom.backToHomeBtn = document.getElementById('backToHomeBtn');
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
    dom.settingsMusicSwitch = document.getElementById('settingsMusicSwitch');
    dom.settingsMotionSwitch = document.getElementById('settingsMotionSwitch');
    dom.hudScore = document.getElementById('hudScore');
    dom.hudLevel = document.getElementById('hudLevel');
    dom.hudLives = document.getElementById('hudLives');
    dom.hudLivesCard = document.getElementById('hudLivesCard');
    dom.hudNextBubble = document.getElementById('hudNextBubble');
    dom.sceneHint = document.getElementById('sceneHint');
    dom.levelCompleteBanner = document.getElementById('levelCompleteBanner');
    dom.completeEyebrow = document.getElementById('completeEyebrow');
    dom.completeTitle = document.getElementById('completeTitle');
    dom.completeStats = document.getElementById('completeStats');
    dom.continueLevelBtn = document.getElementById('continueLevelBtn');
    dom.replaySequenceBtn = document.getElementById('replaySequenceBtn');
    dom.gameOverBanner = document.getElementById('gameOverBanner');
    dom.gameOverStats = document.getElementById('gameOverStats');
    dom.gameOverScore = document.getElementById('gameOverScore');
    dom.gameOverLevels = document.getElementById('gameOverLevels');
    dom.gameOverBest = document.getElementById('gameOverBest');
    dom.tryAgainBtn = document.getElementById('tryAgainBtn');
    dom.gameOverLevelsBtn = document.getElementById('gameOverLevelsBtn');
    dom.gameOverHomeBtn = document.getElementById('gameOverHomeBtn');
    dom.victoryBanner = document.getElementById('victoryBanner');
    dom.victoryScore = document.getElementById('victoryScore');
    dom.victoryLevels = document.getElementById('victoryLevels');
    dom.victoryBest = document.getElementById('victoryBest');
    dom.victoryPlayAgainBtn = document.getElementById('victoryPlayAgainBtn');
    dom.victoryLevelsBtn = document.getElementById('victoryLevelsBtn');
    dom.victoryHomeBtn = document.getElementById('victoryHomeBtn');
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

    // Cache CSS font family once to avoid per-frame layout style lookups
    cachedBubbleFontFamily =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--font-sans')
        .trim() || 'system-ui, sans-serif';

    // Ensure landing is first screen and canvas stays hidden until start
    dom.canvas.hidden = true;
    syncAudioUI();
    syncMusicUI();
    syncMotionUI();
    syncFullscreenButton();
    registerLevel(1, LEVEL_1);
    registerLevel(2, LEVEL_2);
    registerLevel(3, LEVEL_3);
    registerLevel(4, LEVEL_4);
    registerLevel(5, LEVEL_5);
    loadProgress();
    updateHud();
    renderLevelSelect();
    setActiveModule(BubbleScene);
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
    Bubble,
    WallCollision,
    CircleCollision,
    ScoreManager,
    LivesManager,
    AudioManager,
    startNewGame: () => BubbleScene.startNewGame(),
    getBubbles: () => BubbleScene.bubbles.slice(),
    showScreen,
    screenToCanvas,
    updateHud,
    registerLevel,
    getLevel: (levelNumber) => levelRegistry.get(levelNumber) || null,
    getRegisteredLevelIds: () => Array.from(levelRegistry.keys()).sort((a, b) => a - b),
    setActiveModule,
    getPointerState: () => ({ ...pointer }),
    getPlayfieldBounds: () => ({ ...state.playfield }),
    getState: () => ({
      isRunning: state.isRunning,
      audioEnabled: state.audioEnabled,
      motionEnabled: state.motionEnabled,
      screen: state.screen,
      score: state.score,
      lives: state.lives,
      currentLevel: state.currentLevel,
      totalLevels: CONFIG.totalLevels,
      viewport: { ...state.viewport },
    }),
  });
})();
