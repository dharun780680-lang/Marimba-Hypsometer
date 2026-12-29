(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Configuration & Palette
  // ---------------------------------------------------------------------------
  const CONFIG = {
    title: "MARIMBA HYPSOMETER",
    subtitle: "Ready for gameplay — move mouse or press keys to test input",
    maxDeltaSeconds: 0.05,
    maxDevicePixelRatio: 2,
    gridSpacing: 48,
    barCount: 7,
    preventDefaultKeys: new Set([
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Space",
    ]),
  };

  const PALETTE = {
    bgCenter: "#2a201b",
    bgEdge: "#14100f",
    gridLine: "rgba(217, 164, 91, 0.08)",
    gridMajor: "rgba(217, 164, 91, 0.16)",
    brass: "#d9a45b",
    brassSoft: "rgba(217, 164, 91, 0.35)",
    cream: "#f3ece2",
    muted: "#b5a695",
    rosewood: ["#7c3f2c", "#914a32", "#a55638", "#b96740", "#c87948", "#d28b52", "#d9a45b"],
    panel: "rgba(18, 14, 13, 0.68)",
  };

  // ---------------------------------------------------------------------------
  // Canvas Setup & Responsive Sizing
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("game-canvas");
  if (!canvas) {
    throw new Error("Canvas element #game-canvas not found.");
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D rendering context.");
  }

  const viewport = {
    width: 0,
    height: 0,
    dpr: 1,
  };

  function resizeCanvas() {
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDevicePixelRatio);

    if (width === viewport.width && height === viewport.height && dpr === viewport.dpr) {
      return;
    }

    viewport.width = Math.max(1, width);
    viewport.height = Math.max(1, height);
    viewport.dpr = dpr;

    canvas.width = Math.round(viewport.width * dpr);
    canvas.height = Math.round(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    // Scale context so all drawing uses CSS pixel coordinates.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---------------------------------------------------------------------------
  // Input Manager (Keyboard + Mouse)
  // ---------------------------------------------------------------------------
  const input = {
    keyboard: {
      down: new Set(),
      pressed: new Set(),
      released: new Set(),
      isDown(code) {
        return this.down.has(code);
      },
      wasPressed(code) {
        return this.pressed.has(code);
      },
      wasReleased(code) {
        return this.released.has(code);
      },
    },
    mouse: {
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      dx: 0,
      dy: 0,
      inside: false,
      buttonsDown: new Set(),
      buttonsPressed: new Set(),
      buttonsReleased: new Set(),
      wheelDeltaY: 0,
      isDown(button = 0) {
        return this.buttonsDown.has(button);
      },
      wasPressed(button = 0) {
        return this.buttonsPressed.has(button);
      },
      wasReleased(button = 0) {
        return this.buttonsReleased.has(button);
      },
    },
    clearFrame() {
      this.keyboard.pressed.clear();
      this.keyboard.released.clear();
      this.mouse.buttonsPressed.clear();
      this.mouse.buttonsReleased.clear();
      this.mouse.dx = 0;
      this.mouse.dy = 0;
      this.mouse.wheelDeltaY = 0;
      this.mouse.prevX = this.mouse.x;
      this.mouse.prevY = this.mouse.y;
    },
    resetHeld() {
      this.keyboard.down.clear();
      this.mouse.buttonsDown.clear();
    },
  };

  function getCanvasPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function onKeyDown(event) {
    if (CONFIG.preventDefaultKeys.has(event.code)) {
      event.preventDefault();
    }

    if (!input.keyboard.down.has(event.code)) {
      input.keyboard.pressed.add(event.code);
    }
    input.keyboard.down.add(event.code);
  }

  function onKeyUp(event) {
    input.keyboard.down.delete(event.code);
    input.keyboard.released.add(event.code);
  }

  function onMouseMove(event) {
    const pos = getCanvasPosition(event);
    if (input.mouse.inside) {
      input.mouse.dx += pos.x - input.mouse.x;
      input.mouse.dy += pos.y - input.mouse.y;
    } else {
      input.mouse.prevX = pos.x;
      input.mouse.prevY = pos.y;
    }
    input.mouse.x = pos.x;
    input.mouse.y = pos.y;
    input.mouse.inside = true;
  }

  function onMouseDown(event) {
    canvas.focus({ preventScroll: true });
    const pos = getCanvasPosition(event);
    input.mouse.x = pos.x;
    input.mouse.y = pos.y;
    input.mouse.inside = true;

    if (!input.mouse.buttonsDown.has(event.button)) {
      input.mouse.buttonsPressed.add(event.button);
    }
    input.mouse.buttonsDown.add(event.button);
  }

  function onMouseUp(event) {
    const pos = getCanvasPosition(event);
    input.mouse.x = pos.x;
    input.mouse.y = pos.y;
    input.mouse.buttonsDown.delete(event.button);
    input.mouse.buttonsReleased.add(event.button);
  }

  function onMouseLeave() {
    input.mouse.inside = false;
  }

  function onWheel(event) {
    input.mouse.wheelDeltaY += event.deltaY;
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onWindowBlur() {
    input.resetHeld();
  }

  let resizeObserver = null;

  function bindEvents() {
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("mouseleave", onMouseLeave);
    canvas.addEventListener("wheel", onWheel, { passive: true });
    canvas.addEventListener("contextmenu", onContextMenu);

    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      resizeObserver = new ResizeObserver(resizeCanvas);
      resizeObserver.observe(canvas.parentElement);
    }
  }

  function unbindEvents() {
    window.removeEventListener("resize", resizeCanvas);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onWindowBlur);

    canvas.removeEventListener("mousemove", onMouseMove);
    canvas.removeEventListener("mousedown", onMouseDown);
    window.removeEventListener("mouseup", onMouseUp);
    canvas.removeEventListener("mouseleave", onMouseLeave);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("contextmenu", onContextMenu);

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    running: false,
    paused: false,
    elapsed: 0,
    fps: 0,
    lastFrameTime: 0,
    rafId: null,
    fpsSampleTime: 0,
    fpsFrameCount: 0,
    lastClickPulse: 0,
    lastClickX: 0,
    lastClickY: 0,
  };

  // ---------------------------------------------------------------------------
  // Update & Render
  // ---------------------------------------------------------------------------
  function update(dt) {
    // Toggle pause with P or Escape.
    if (input.keyboard.wasPressed("KeyP") || input.keyboard.wasPressed("Escape")) {
      state.paused = !state.paused;
    }

    if (state.paused) {
      return;
    }

    state.elapsed += dt;

    // Sample click feedback so mouse input readiness is visible on screen.
    if (input.mouse.wasPressed(0)) {
      state.lastClickX = input.mouse.x;
      state.lastClickY = input.mouse.y;
      state.lastClickPulse = 1;
    }

    if (state.lastClickPulse > 0) {
      state.lastClickPulse = Math.max(0, state.lastClickPulse - dt * 1.8);
    }
  }

  function drawBackground(w, h) {
    const gradient = ctx.createRadialGradient(
      w * 0.5,
      h * 0.42,
      Math.min(w, h) * 0.05,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.75
    );
    gradient.addColorStop(0, PALETTE.bgCenter);
    gradient.addColorStop(1, PALETTE.bgEdge);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    // Subtle hypsometer measurement grid.
    const step = CONFIG.gridSpacing;
    ctx.lineWidth = 1;

    for (let x = step; x < w; x += step) {
      ctx.strokeStyle = x % (step * 4) === 0 ? PALETTE.gridMajor : PALETTE.gridLine;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }

    for (let y = step; y < h; y += step) {
      ctx.strokeStyle = y % (step * 4) === 0 ? PALETTE.gridMajor : PALETTE.gridLine;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    // Left-edge elevation ticks.
    const tickStep = 24;
    ctx.strokeStyle = PALETTE.brassSoft;
    for (let y = tickStep; y < h - tickStep; y += tickStep) {
      const isMajor = y % (tickStep * 4) === 0;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(isMajor ? 18 : 9, y + 0.5);
      ctx.stroke();
    }
  }

  function drawCenterMotif(w, h) {
    const cx = w * 0.5;
    const cy = h * 0.46;
    const compact = w < 640;

    // Stylized marimba bar silhouette with gentle breathing motion.
    const barGap = compact ? 8 : 12;
    const barWidth = compact ? 22 : 30;
    const totalWidth = CONFIG.barCount * barWidth + (CONFIG.barCount - 1) * barGap;
    const startX = cx - totalWidth * 0.5;
    const baseHeight = compact ? 110 : 148;

    for (let i = 0; i < CONFIG.barCount; i++) {
      const t = i / (CONFIG.barCount - 1);
      const pulse = state.paused ? 0 : Math.sin(state.elapsed * 2.2 - i * 0.45) * 4;
      const barHeight = baseHeight * (1 - t * 0.42) + pulse;
      const x = startX + i * (barWidth + barGap);
      const y = cy - 42 - barHeight * 0.5;

      ctx.fillStyle = PALETTE.rosewood[i % PALETTE.rosewood.length];
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 6);
      ctx.fill();

      ctx.strokeStyle = "rgba(243, 236, 226, 0.16)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Title & subtitle.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = PALETTE.cream;
    ctx.font = `700 ${compact ? 26 : 38}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(CONFIG.title, cx, cy + (compact ? 48 : 62));

    ctx.fillStyle = PALETTE.muted;
    ctx.font = `400 ${compact ? 13 : 15}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      state.paused ? "PAUSED — Press P or Esc to resume" : CONFIG.subtitle,
      cx,
      cy + (compact ? 78 : 96)
    );
  }

  function drawPointerFeedback() {
    if (state.lastClickPulse > 0) {
      const radius = 12 + (1 - state.lastClickPulse) * 44;
      ctx.strokeStyle = `rgba(217, 164, 91, ${state.lastClickPulse * 0.85})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(state.lastClickX, state.lastClickY, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (!input.mouse.inside) {
      return;
    }

    const { x, y } = input.mouse;
    const arm = 10;

    ctx.strokeStyle = PALETTE.brass;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, y, input.mouse.isDown(0) ? 7 : 5, 0, Math.PI * 2);
    ctx.moveTo(x - arm, y);
    ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y);
    ctx.lineTo(x + arm, y);
    ctx.moveTo(x, y - arm);
    ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x, y + arm);
    ctx.stroke();
  }

  function drawHud(w, h) {
    const pad = 16;
    const activeKeys = Array.from(input.keyboard.down).join(", ") || "none";
    const mouseLabel = input.mouse.inside
      ? `${Math.round(input.mouse.x)}, ${Math.round(input.mouse.y)}`
      : "outside";

    ctx.font = `500 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = "middle";

    // Top-right status pill.
    const statusText = `${Math.round(w)}×${Math.round(h)}  |  ${state.fps} FPS  |  ${
      state.paused ? "PAUSED" : "RUNNING"
    }`;
    const statusWidth = ctx.measureText(statusText).width + 24;
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.brassSoft;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(w - statusWidth - pad, pad, statusWidth, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.cream;
    ctx.textAlign = "right";
    ctx.fillText(statusText, w - pad - 12, pad + 15);

    // Bottom-left input diagnostics strip.
    const inputText = `Mouse: ${mouseLabel}   Buttons: ${
      input.mouse.buttonsDown.size > 0
        ? Array.from(input.mouse.buttonsDown).join(",")
        : "none"
    }   Keys: ${activeKeys}   [P / Esc: Pause]`;
    const inputWidth = Math.min(w - pad * 2, ctx.measureText(inputText).width + 24);
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(pad, h - 46, inputWidth, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = "left";
    ctx.fillText(inputText, pad + 12, h - 31, inputWidth - 24);
  }

  function render() {
    const w = viewport.width;
    const h = viewport.height;

    ctx.clearRect(0, 0, w, h);
    drawBackground(w, h);
    drawCenterMotif(w, h);
    drawPointerFeedback();
    drawHud(w, h);
  }

  // ---------------------------------------------------------------------------
  // Main Game Loop
  // ---------------------------------------------------------------------------
  function frame(timestamp) {
    if (!state.running) {
      return;
    }

    if (state.lastFrameTime === 0) {
      state.lastFrameTime = timestamp;
    }

    const rawDt = (timestamp - state.lastFrameTime) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), CONFIG.maxDeltaSeconds);
    state.lastFrameTime = timestamp;

    // Update FPS readout twice per second.
    state.fpsSampleTime += rawDt;
    state.fpsFrameCount += 1;
    if (state.fpsSampleTime >= 0.5) {
      state.fps = Math.round(state.fpsFrameCount / state.fpsSampleTime);
      state.fpsSampleTime = 0;
      state.fpsFrameCount = 0;
    }

    update(dt);
    render();
    input.clearFrame();

    state.rafId = window.requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------------
  // Lifecycle Control
  // ---------------------------------------------------------------------------
  function start() {
    if (state.running) {
      return;
    }

    resizeCanvas();
    bindEvents();
    canvas.focus({ preventScroll: true });

    state.running = true;
    state.lastFrameTime = 0;
    state.rafId = window.requestAnimationFrame(frame);
  }

  function stop() {
    state.running = false;
    if (state.rafId !== null) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    unbindEvents();
  }

  // Public handle for future modules or debugging.
  window.MarimbaHypsometer = {
    canvas,
    ctx,
    viewport,
    input,
    state,
    start,
    stop,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
