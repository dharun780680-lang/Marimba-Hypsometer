(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Configuration & Palette
  // ---------------------------------------------------------------------------
  const CONFIG = {
    title: "MARIMBA HYPSOMETER",
    maxDeltaSeconds: 0.05,
    maxDevicePixelRatio: 2,
    marimbaBarCount: 15,
    moteCount: 58,
    preventDefaultKeys: new Set([
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Space",
    ]),
  };

  const PALETTE = {
    skyTop: "#06080e",
    skyMid: "#111420",
    skyHorizon: "#23191d",
    stoneDark: "#14141d",
    stoneMid: "#1e1d29",
    stoneRim: "rgba(182, 168, 152, 0.14)",
    stoneWarmRim: "rgba(232, 178, 108, 0.22)",
    woodDark: "#1c110e",
    woodMid: "#361e16",
    woodRich: "#552d1d",
    woodHighlight: "#7b452c",
    woodStepEdge: "#c9924d",
    brassDark: "#6a4822",
    brassMid: "#b98442",
    brassLight: "#f1cf8a",
    copperDark: "#4e2318",
    copperMid: "#a65031",
    copperLight: "#e39467",
    pewterDark: "#242c36",
    pewterMid: "#596a7c",
    pewterLight: "#a7b8c9",
    amberGlow: "rgba(244, 173, 82, 0.92)",
    cyanGlow: "rgba(104, 214, 224, 0.85)",
    moonlight: "rgba(155, 192, 240, 0.14)",
    cream: "#f3ece2",
    muted: "#b9aa97",
    panel: "rgba(10, 11, 16, 0.68)",
    rosewoodGrad: [
      "#4f2419", "#5c2a1c", "#68301e", "#743621", "#803c23",
      "#8c4326", "#974a29", "#a3532d", "#ad5b32", "#b66538",
      "#bf703e", "#c77c45", "#cf884d", "#d69456", "#dda060",
    ],
  };

  // ---------------------------------------------------------------------------
  // Deterministic Seeded PRNG (stable procedural textures across frames)
  // ---------------------------------------------------------------------------
  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------------------
  // Canvas Setup & Offscreen Static Cache
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("game-canvas");
  if (!canvas) {
    throw new Error("Canvas element #game-canvas not found.");
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D rendering context.");
  }

  const bgCanvas = document.createElement("canvas");
  const bgCtx = bgCanvas.getContext("2d");
  const fgCanvas = document.createElement("canvas");
  const fgCtx = fgCanvas.getContext("2d");

  const viewport = {
    width: 0,
    height: 0,
    dpr: 1,
  };

  let layout = null;
  let motes = [];

  // ---------------------------------------------------------------------------
  // Responsive Scene Layout Calculator
  // ---------------------------------------------------------------------------
  function computeLayout(w, h) {
    const cx = w * 0.5;
    const minDim = Math.min(w, h);
    const scale = Math.max(0.55, Math.min(1.45, Math.min(w / 1280, h / 760)));

    const horizonY = h * 0.41;
    const stageCenterY = h * 0.655;
    const stageWidth = Math.min(w * 0.72, 920 * scale + 120);
    const stageTopY = stageCenterY - 68 * scale;
    const stageFrontY = stageCenterY + 34 * scale;
    const stageStepHeight = 16 * scale;
    const walkwayTopY = stageFrontY + stageStepHeight * 2.25;
    const walkwayBottomY = h + 14;
    const walkwayTopHalf = Math.min(stageWidth * 0.145, 118 * scale);
    const walkwayBottomHalf = Math.min(w * 0.25, 290 * scale);

    // Vertical measurement shafts flanking the stage
    const shaftWidth = Math.max(30, 48 * scale);
    const innerShaftOffset = stageWidth * 0.34;
    const outerShaftOffset = stageWidth * 0.49;

    const shafts = [
      {
        side: -1,
        tier: "outer",
        x: cx - outerShaftOffset - shaftWidth * 0.5,
        y: h * 0.08,
        w: shaftWidth * 0.84,
        h: stageTopY - h * 0.08 + 26 * scale,
        basePhase: 0.4,
        color: "amber",
        labelStep: 25,
        maxVal: 150,
      },
      {
        side: -1,
        tier: "inner",
        x: cx - innerShaftOffset - shaftWidth * 0.5,
        y: h * 0.035,
        w: shaftWidth,
        h: stageTopY - h * 0.035 + 10 * scale,
        basePhase: 1.7,
        color: "cyan",
        labelStep: 20,
        maxVal: 100,
      },
      {
        side: 1,
        tier: "inner",
        x: cx + innerShaftOffset - shaftWidth * 0.5,
        y: h * 0.035,
        w: shaftWidth,
        h: stageTopY - h * 0.035 + 10 * scale,
        basePhase: 3.1,
        color: "cyan",
        labelStep: 20,
        maxVal: 100,
      },
      {
        side: 1,
        tier: "outer",
        x: cx + outerShaftOffset - shaftWidth * 0.5,
        y: h * 0.08,
        w: shaftWidth * 0.84,
        h: stageTopY - h * 0.08 + 26 * scale,
        basePhase: 4.5,
        color: "amber",
        labelStep: 25,
        maxVal: 150,
      },
    ];

    // Metallic barometric tubes arrayed in symmetric arcs behind the shafts
    const tubes = [];
    const tubeBaseY = stageTopY + 10 * scale;
    for (const side of [-1, 1]) {
      const specs = [
        { dx: 0.165, w: 17, h: 250, metal: "brass", fluid: "amber", phase: 0.2 },
        { dx: 0.205, w: 21, h: 315, metal: "copper", fluid: "cyan", phase: 1.1 },
        { dx: 0.248, w: 15, h: 225, metal: "pewter", fluid: "amber", phase: 2.0 },
        { dx: 0.285, w: 23, h: 345, metal: "brass", fluid: "amber", phase: 2.8 },
        { dx: 0.405, w: 20, h: 295, metal: "copper", fluid: "amber", phase: 3.7 },
        { dx: 0.440, w: 16, h: 235, metal: "pewter", fluid: "cyan", phase: 4.6 },
        { dx: 0.545, w: 19, h: 265, metal: "brass", fluid: "amber", phase: 5.2 },
        { dx: 0.580, w: 14, h: 195, metal: "copper", fluid: "cyan", phase: 0.8 },
      ];
      specs.forEach((sp, idx) => {
        const tx = cx + side * (stageWidth * sp.dx);
        const th = sp.h * scale;
        tubes.push({
          x: tx,
          w: sp.w * scale,
          topY: tubeBaseY - th,
          bottomY: tubeBaseY + (idx > 5 ? 18 * scale : 0),
          metal: sp.metal,
          fluid: sp.fluid,
          phase: sp.phase + (side > 0 ? 1.35 : 0),
          side,
          hasGauge: idx === 1 || idx === 3 || idx === 4,
        });
      });
    }

    // Centerpiece marimba bar geometry (computed here for both render & hit-testing)
    const marimbaWidth = Math.min(stageWidth * 0.58, 500 * scale);
    const marimbaCenterY = stageCenterY - 46 * scale;
    const marimbaDeckLeft = cx - marimbaWidth * 0.5;
    const barGap = 4.5 * scale;
    const barWidth = (marimbaWidth - barGap * (CONFIG.marimbaBarCount - 1)) / CONFIG.marimbaBarCount;
    const bars = [];
    for (let i = 0; i < CONFIG.marimbaBarCount; i++) {
      const t = i / (CONFIG.marimbaBarCount - 1);
      const bx = marimbaDeckLeft + i * (barWidth + barGap);
      const barTop = marimbaCenterY - (34 - t * 14) * scale;
      const barH = (56 - t * 19) * scale;
      const resH = (102 - t * 52) * scale;
      bars.push({
        index: i,
        x: bx,
        y: barTop,
        w: barWidth,
        h: barH,
        resBottom: marimbaCenterY + 18 * scale + resH * 0.62,
        color: PALETTE.rosewoodGrad[i % PALETTE.rosewoodGrad.length],
        pitchRatio: t,
      });
    }

    // Amphitheater sconces
    const sconces = [];
    const sconceRows = [
      { y: horizonY - 96 * scale, spread: 0.42, count: 6 },
      { y: horizonY - 34 * scale, spread: 0.48, count: 8 },
    ];
    for (const row of sconceRows) {
      for (let i = 0; i < row.count; i++) {
        const u = i / (row.count - 1) * 2 - 1;
        if (Math.abs(u) < 0.22) continue;
        sconces.push({
          x: cx + u * w * row.spread,
          y: row.y + (1 - u * u) * -18 * scale,
          r: (14 + (row.y / h) * 8) * scale,
          phase: i * 1.9 + row.y * 0.02,
        });
      }
    }

    // Walkway perspective lanterns
    const lanterns = [];
    const lanternSteps = [0.16, 0.44, 0.78];
    for (const t of lanternSteps) {
      const persp = Math.pow(t, 1.32);
      const ly = walkwayTopY + (walkwayBottomY - walkwayTopY) * persp;
      const halfW = walkwayTopHalf + (walkwayBottomHalf - walkwayTopHalf) * persp;
      const offset = halfW + (18 + persp * 26) * scale;
      for (const side of [-1, 1]) {
        lanterns.push({
          x: cx + side * offset,
          y: ly,
          scale: (0.68 + persp * 0.56) * scale,
          side,
          phase: t * 5 + (side > 0 ? 1.1 : 0),
        });
      }
    }

    // Decorative percussion anchors
    const instruments = {
      gong: {
        x: cx - stageWidth * 0.46,
        y: stageFrontY + 8 * scale,
        s: scale * 0.96,
      },
      timpaniLeft: {
        x: cx - stageWidth * 0.295,
        y: stageFrontY + 2 * scale,
        s: scale * 0.92,
      },
      chimes: {
        x: cx + stageWidth * 0.455,
        y: stageFrontY + 8 * scale,
        s: scale * 0.95,
      },
      congas: {
        x: cx + stageWidth * 0.295,
        y: stageFrontY + 12 * scale,
        s: scale * 0.92,
      },
      frameDrums: {
        x: cx + stageWidth * 0.62,
        y: horizonY + 150 * scale,
        s: scale * 0.85,
      },
      slitDrum: {
        x: cx - stageWidth * 0.61,
        y: horizonY + 152 * scale,
        s: scale * 0.86,
      },
    };

    // Gameplay nodes anchored to the two inner vertical shafts
    const nodeA = {
      id: "A",
      label: "NODE A",
      shaft: shafts[1],
      stationX: shafts[1].x + shafts[1].w * 0.5,
      railTop: shafts[1].y + 28 * scale,
      railBottom: shafts[1].y + shafts[1].h - 28 * scale,
      color: "#68d6e0",
      accent: "#9ff3fa",
    };

    const nodeB = {
      id: "B",
      label: "NODE B",
      shaft: shafts[2],
      stationX: shafts[2].x + shafts[2].w * 0.5,
      railTop: shafts[2].y + 28 * scale,
      railBottom: shafts[2].y + shafts[2].h - 28 * scale,
      color: "#f4ad52",
      accent: "#ffe09a",
    };

    // Adjustable mallet stations mounted beside the outer edges of the marimba platform
    const stationHalfH = 72 * scale;
    const stationMidY = stageCenterY - 26 * scale;
    const malletStations = [
      {
        id: "A",
        label: "MALLET A",
        x: marimbaDeckLeft - 46 * scale,
        topY: stationMidY - stationHalfH,
        bottomY: stationMidY + stationHalfH,
        w: 22 * scale,
        color: nodeA.color,
        keysHint: "W / S",
      },
      {
        id: "B",
        label: "MALLET B",
        x: marimbaDeckLeft + marimbaWidth + 46 * scale,
        topY: stationMidY - stationHalfH,
        bottomY: stationMidY + stationHalfH,
        w: 22 * scale,
        color: nodeB.color,
        keysHint: "↑ / ↓",
      },
    ];

    // Clearly visible central player interaction area covering the marimba & upper stage entry
    const interactionArea = {
      x: marimbaDeckLeft - 18 * scale,
      y: marimbaCenterY - 48 * scale,
      w: marimbaWidth + 36 * scale,
      h: stageFrontY - (marimbaCenterY - 48 * scale) + 4 * scale,
      cx,
      cy: marimbaCenterY + 6 * scale,
    };

    // Interactive barometric boiler tubes linked directly to Node A & Node B
    const boilerA = tubes.find((t) => t.side === -1 && t.hasGauge) || tubes[1];
    const boilerB = tubes.find((t) => t.side === 1 && t.hasGauge) || tubes[9];
    const boilers = [
      { id: "A", label: "BOILER A", keyHint: "Q / Click", tube: boilerA, node: nodeA, color: "#68d6e0" },
      { id: "B", label: "BOILER B", keyHint: "R / Click", tube: boilerB, node: nodeB, color: "#f4ad52" },
    ];

    // Additional outer hypsometer nodes (activated in Level 2 advanced amphitheater)
    const outerNodes = [
      { id: "C", label: "NODE C", shaft: shafts[0], stationX: shafts[0].x + shafts[0].w * 0.5, railTop: shafts[0].y + 24 * scale, railBottom: shafts[0].y + shafts[0].h - 24 * scale, color: "#7ce3c4", accent: "#c7f9e5" },
      { id: "D", label: "NODE D", shaft: shafts[3], stationX: shafts[3].x + shafts[3].w * 0.5, railTop: shafts[3].y + 24 * scale, railBottom: shafts[3].y + shafts[3].h - 24 * scale, color: "#f78954", accent: "#ffd6ba" },
    ];

    return {
      w,
      h,
      cx,
      minDim,
      scale,
      horizonY,
      stageCenterY,
      stageWidth,
      stageTopY,
      stageFrontY,
      stageStepHeight,
      walkwayTopY,
      walkwayBottomY,
      walkwayTopHalf,
      walkwayBottomHalf,
      shafts,
      tubes,
      boilers,
      nodes: [nodeA, nodeB],
      outerNodes,
      malletStations,
      interactionArea,
      hub: {
        x: cx,
        y: Math.max(88 * scale, nodeA.railTop + 34 * scale),
      },
      marimba: {
        cx,
        centerY: marimbaCenterY,
        width: marimbaWidth,
        left: marimbaDeckLeft,
        right: marimbaDeckLeft + marimbaWidth,
        bars,
      },
      sconces,
      lanterns,
      instruments,
    };
  }

  function initMotes(w, h) {
    const rng = createRng(90421);
    motes = [];
    for (let i = 0; i < CONFIG.moteCount; i++) {
      motes.push({
        x: rng() * w,
        y: rng() * h * 0.86,
        vx: (rng() - 0.5) * 8,
        vy: -4 - rng() * 10,
        r: 0.9 + rng() * 2.1,
        alpha: 0.16 + rng() * 0.46,
        phase: rng() * Math.PI * 2,
        warm: rng() > 0.38,
      });
    }
  }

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
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    bgCanvas.width = canvas.width;
    bgCanvas.height = canvas.height;
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    fgCanvas.width = canvas.width;
    fgCanvas.height = canvas.height;
    fgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    layout = computeLayout(viewport.width, viewport.height);
    initMotes(viewport.width, viewport.height);
    renderStaticLayers();
  }

  // ---------------------------------------------------------------------------
  // Metallic Gradient Helper
  // ---------------------------------------------------------------------------
  function createMetalGradient(gctx, x, w, metal) {
    const g = gctx.createLinearGradient(x, 0, x + w, 0);
    if (metal === "copper") {
      g.addColorStop(0, PALETTE.copperDark);
      g.addColorStop(0.24, PALETTE.copperMid);
      g.addColorStop(0.42, PALETTE.copperLight);
      g.addColorStop(0.68, PALETTE.copperMid);
      g.addColorStop(1, "#2f130d");
    } else if (metal === "pewter") {
      g.addColorStop(0, PALETTE.pewterDark);
      g.addColorStop(0.28, PALETTE.pewterMid);
      g.addColorStop(0.45, PALETTE.pewterLight);
      g.addColorStop(0.7, PALETTE.pewterMid);
      g.addColorStop(1, "#151a22");
    } else {
      g.addColorStop(0, PALETTE.brassDark);
      g.addColorStop(0.26, PALETTE.brassMid);
      g.addColorStop(0.44, PALETTE.brassLight);
      g.addColorStop(0.68, PALETTE.brassMid);
      g.addColorStop(1, "#3b2511");
    }
    return g;
  }

  // ---------------------------------------------------------------------------
  // Static Amphitheater Environment Renderer (split back/front caches per resize)
  // ---------------------------------------------------------------------------
  function renderStaticLayers() {
    const L = layout;
    const { w, h, cx, scale, horizonY } = L;
    const rng = createRng(1337);

    bgCtx.clearRect(0, 0, w, h);
    fgCtx.clearRect(0, 0, w, h);

    // ==================== BACK LAYER (bgCtx) ====================
    // 1. Deep nocturnal sky / vaulted ceiling
    const bgGrad = bgCtx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, PALETTE.skyTop);
    bgGrad.addColorStop(0.32, PALETTE.skyMid);
    bgGrad.addColorStop(0.56, PALETTE.skyHorizon);
    bgGrad.addColorStop(0.78, "#161114");
    bgGrad.addColorStop(1, "#0a090d");
    bgCtx.fillStyle = bgGrad;
    bgCtx.fillRect(0, 0, w, h);

    // Subtle vaulted oculus glow at top center
    const oculusGrad = bgCtx.createRadialGradient(cx, -h * 0.08, 10, cx, h * 0.04, Math.max(w, h) * 0.56);
    oculusGrad.addColorStop(0, "rgba(138, 174, 224, 0.28)");
    oculusGrad.addColorStop(0.45, "rgba(72, 92, 134, 0.12)");
    oculusGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    bgCtx.fillStyle = oculusGrad;
    bgCtx.fillRect(0, 0, w, h * 0.72);

    // Distant delicate stars inside upper vault
    for (let i = 0; i < 65; i++) {
      const sx = rng() * w;
      const sy = rng() * (horizonY * 0.72);
      const sr = 0.5 + rng() * 1.1;
      const sa = 0.12 + rng() * 0.32;
      bgCtx.fillStyle = `rgba(218, 228, 248, ${sa})`;
      bgCtx.beginPath();
      bgCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      bgCtx.fill();
    }

    // 2. Curved acoustic timber slat walls flanking the upper dome
    bgCtx.save();
    for (let side of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const x = cx + side * (w * 0.18 + i * w * 0.024);
        const tilt = side * (i * 2.4 * scale);
        bgCtx.strokeStyle = i % 2 === 0 ? "rgba(56, 38, 30, 0.42)" : "rgba(25, 22, 32, 0.48)";
        bgCtx.lineWidth = 4 * scale;
        bgCtx.beginPath();
        bgCtx.moveTo(x - tilt * 0.35, 0);
        bgCtx.quadraticCurveTo(x + tilt * 0.15, horizonY * 0.55, x - tilt * 0.1, horizonY + 80 * scale);
        bgCtx.stroke();
      }
    }
    bgCtx.restore();

    // 3. Semicircular tiered amphitheater seating & stone balconies
    const tiers = [
      { rx: w * 0.66, ry: 215 * scale, y: horizonY - 12 * scale, fill: "#12121a", edge: "rgba(170,158,150,0.09)" },
      { rx: w * 0.62, ry: 175 * scale, y: horizonY + 42 * scale, fill: "#171620", edge: "rgba(190,168,144,0.12)" },
      { rx: w * 0.58, ry: 138 * scale, y: horizonY + 98 * scale, fill: "#1d1a22", edge: "rgba(218,176,118,0.14)" },
      { rx: w * 0.54, ry: 102 * scale, y: horizonY + 156 * scale, fill: "#211b20", edge: "rgba(226,178,108,0.18)" },
    ];

    for (let ti = 0; ti < tiers.length; ti++) {
      const t = tiers[ti];
      bgCtx.beginPath();
      bgCtx.ellipse(cx, t.y + 85 * scale, t.rx, t.ry, 0, Math.PI, 0, false);
      bgCtx.lineTo(cx + t.rx, h);
      bgCtx.lineTo(cx - t.rx, h);
      bgCtx.closePath();

      const tGrad = bgCtx.createLinearGradient(0, t.y - t.ry, 0, t.y + 180 * scale);
      tGrad.addColorStop(0, t.fill);
      tGrad.addColorStop(0.55, "#151218");
      tGrad.addColorStop(1, "#0d0b10");
      bgCtx.fillStyle = tGrad;
      bgCtx.fill();

      bgCtx.save();
      bgCtx.beginPath();
      bgCtx.ellipse(cx, t.y + 85 * scale, t.rx, t.ry, 0, Math.PI, 0, false);
      bgCtx.strokeStyle = t.edge;
      bgCtx.lineWidth = (1.6 + ti * 0.3) * scale;
      bgCtx.stroke();

      const postCount = 26;
      bgCtx.strokeStyle = "rgba(18, 15, 22, 0.55)";
      bgCtx.lineWidth = 2 * scale;
      for (let p = 1; p < postCount; p++) {
        const ang = Math.PI + (p / postCount) * Math.PI;
        const px = cx + Math.cos(ang) * t.rx;
        const py = t.y + 85 * scale + Math.sin(ang) * t.ry;
        bgCtx.beginPath();
        bgCtx.moveTo(px, py);
        bgCtx.lineTo(px, py + (24 + ti * 5) * scale);
        bgCtx.stroke();
      }
      bgCtx.restore();
    }

    // Main vaulted acoustic arch framing the rear stage alcove
    bgCtx.save();
    const archR = Math.min(w * 0.36, 460 * scale);
    const archY = horizonY + 135 * scale;
    const alcoveGrad = bgCtx.createRadialGradient(cx, archY - 40 * scale, 10, cx, archY, archR * 1.15);
    alcoveGrad.addColorStop(0, "rgba(74, 46, 32, 0.34)");
    alcoveGrad.addColorStop(0.55, "rgba(26, 20, 26, 0.45)");
    alcoveGrad.addColorStop(1, "rgba(8, 8, 12, 0)");
    bgCtx.fillStyle = alcoveGrad;
    bgCtx.beginPath();
    bgCtx.arc(cx, archY, archR, Math.PI, 0, false);
    bgCtx.lineTo(cx + archR, L.stageFrontY + 40 * scale);
    bgCtx.lineTo(cx - archR, L.stageFrontY + 40 * scale);
    bgCtx.closePath();
    bgCtx.fill();

    bgCtx.strokeStyle = "rgba(217, 164, 91, 0.28)";
    bgCtx.lineWidth = 2.5 * scale;
    bgCtx.beginPath();
    bgCtx.arc(cx, archY, archR, Math.PI * 1.06, -Math.PI * 0.06, false);
    bgCtx.stroke();

    bgCtx.strokeStyle = "rgba(217, 164, 91, 0.12)";
    bgCtx.lineWidth = 1.2 * scale;
    bgCtx.beginPath();
    bgCtx.arc(cx, archY, archR - 14 * scale, Math.PI * 1.08, -Math.PI * 0.08, false);
    bgCtx.stroke();
    bgCtx.restore();

    // 4. Lower stone amphitheater floor plane
    const floorGrad = bgCtx.createLinearGradient(0, L.stageTopY - 20 * scale, 0, h);
    floorGrad.addColorStop(0, "#121018");
    floorGrad.addColorStop(0.35, "#19151a");
    floorGrad.addColorStop(0.72, "#131015");
    floorGrad.addColorStop(1, "#09080c");
    bgCtx.fillStyle = floorGrad;
    bgCtx.fillRect(0, L.stageTopY - 12 * scale, w, h - (L.stageTopY - 12 * scale));

    // Faint curved floor terrace joints receding to center
    bgCtx.strokeStyle = "rgba(210, 178, 134, 0.055)";
    bgCtx.lineWidth = 1;
    for (let r = 1; r <= 7; r++) {
      const fy = L.stageFrontY + r * 36 * scale;
      bgCtx.beginPath();
      bgCtx.ellipse(cx, fy - 42 * scale, w * (0.34 + r * 0.06), (34 + r * 12) * scale, 0, 0.12, Math.PI - 0.12);
      bgCtx.stroke();
    }

    // 5. Rear wall sconce fixtures (halos animated live)
    for (const sc of L.sconces) {
      bgCtx.fillStyle = "#3f2e1d";
      bgCtx.beginPath();
      bgCtx.roundRect(sc.x - 4 * scale, sc.y - 2 * scale, 8 * scale, 13 * scale, 2 * scale);
      bgCtx.fill();
      bgCtx.fillStyle = "#d9a45b";
      bgCtx.beginPath();
      bgCtx.arc(sc.x, sc.y - 3 * scale, 3.2 * scale, 0, Math.PI * 2);
      bgCtx.fill();
    }

    // 6. Metallic barometric tubes (static housings + manifold pipes + flanges)
    drawBarometricManifolds(bgCtx, L);
    for (const tube of L.tubes) {
      drawStaticBarometricTube(bgCtx, tube, scale);
    }

    // 7. Vertical measurement shafts (static frames, etched rulers & glass chambers)
    for (const shaft of L.shafts) {
      drawStaticMeasurementShaft(bgCtx, shaft, scale);
    }

    // ==================== FOREGROUND LAYER (fgCtx) ====================
    // 8. Central Walkway (perspective stone aisle + inlaid brass meridian + curbs)
    drawStaticWalkway(fgCtx, L, rng);

    // 9. Wooden Marimba Platform (raised semicircular hardwood stage + steps)
    drawStaticMarimbaPlatform(fgCtx, L, rng);

    // 10. Grand Marimba frame & hanging metallic resonators
    drawStaticMarimbaFrameAndResonators(fgCtx, L);

    // 11. Decorative Percussion Instruments (properly occluding lower shafts/tubes)
    drawSlitDrum(fgCtx, L.instruments.slitDrum);
    drawFrameDrums(fgCtx, L.instruments.frameDrums);
    drawSymphonicGong(fgCtx, L.instruments.gong);
    drawTimpaniPair(fgCtx, L.instruments.timpaniLeft);
    drawTubularChimes(fgCtx, L.instruments.chimes);
    drawCongaTrio(fgCtx, L.instruments.congas);

    // 12. Walkway lantern stands (glow halos drawn live)
    for (const ln of L.lanterns) {
      drawStaticLanternStand(fgCtx, ln);
    }

    // 13. Subtle grounding shadow vignette around bottom corners
    const vig = fgCtx.createRadialGradient(cx, h * 0.52, Math.min(w, h) * 0.28, cx, h * 0.54, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(4,4,8,0.58)");
    fgCtx.fillStyle = vig;
    fgCtx.fillRect(0, 0, w, h);
  }

  function drawBarometricManifolds(gctx, L) {
    const { scale, stageTopY } = L;
    gctx.save();
    for (const side of [-1, 1]) {
      const group = L.tubes.filter((t) => t.side === side);
      if (group.length < 2) continue;

      const minX = Math.min(...group.map((t) => t.x));
      const maxX = Math.max(...group.map((t) => t.x));
      const pipeY = stageTopY - 38 * scale;
      const pipeY2 = stageTopY - 122 * scale;

      for (const py of [pipeY, pipeY2]) {
        const g = gctx.createLinearGradient(0, py - 5 * scale, 0, py + 5 * scale);
        g.addColorStop(0, "#3b2615");
        g.addColorStop(0.35, "#b68344");
        g.addColorStop(0.55, "#e6c37d");
        g.addColorStop(1, "#2f1e10");
        gctx.fillStyle = g;
        gctx.fillRect(minX - 6 * scale, py - 4 * scale, maxX - minX + 12 * scale, 8 * scale);

        // Riveted collar brackets
        gctx.fillStyle = "#5c3d1e";
        for (const t of group) {
          gctx.fillRect(t.x - t.w * 0.62, py - 6 * scale, t.w * 1.24, 12 * scale);
        }
      }
    }
    gctx.restore();
  }

  function drawStaticBarometricTube(gctx, tube, scale) {
    const { x, w, topY, bottomY, metal, hasGauge } = tube;
    const h = bottomY - topY;
    const left = x - w * 0.5;

    gctx.save();

    // Soft cast shadow behind tube
    gctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    gctx.fillRect(left + 4 * scale, topY + 6 * scale, w, h);

    // Cylindrical metallic body
    gctx.fillStyle = createMetalGradient(gctx, left, w, metal);
    gctx.fillRect(left, topY, w, h);

    // Domed top cap & finial spire
    gctx.beginPath();
    gctx.arc(x, topY, w * 0.5, Math.PI, 0, false);
    gctx.fill();

    gctx.fillStyle = PALETTE.brassLight;
    gctx.beginPath();
    gctx.arc(x, topY - w * 0.68, Math.max(2, w * 0.14), 0, Math.PI * 2);
    gctx.fill();

    gctx.strokeStyle = PALETTE.brassMid;
    gctx.lineWidth = Math.max(1.2, 2 * scale);
    gctx.beginPath();
    gctx.moveTo(x, topY - w * 0.45);
    gctx.lineTo(x, topY - w * 1.05);
    gctx.stroke();

    // Flanged structural collars
    const collarPositions = [0.06, 0.28, 0.52, 0.78, 0.94];
    for (const cp of collarPositions) {
      const cy = topY + h * cp;
      gctx.fillStyle = createMetalGradient(gctx, left - 3 * scale, w + 6 * scale, metal);
      gctx.beginPath();
      gctx.roundRect(left - 3 * scale, cy - 3.5 * scale, w + 6 * scale, 7 * scale, 2 * scale);
      gctx.fill();
      gctx.strokeStyle = "rgba(0,0,0,0.45)";
      gctx.lineWidth = 0.8;
      gctx.stroke();
    }

    // Recessed glass sight-window backing (fluid column drawn dynamically)
    const glassW = w * 0.46;
    const glassX = x - glassW * 0.5;
    const glassTop = topY + h * 0.14;
    const glassH = h * 0.72;
    gctx.fillStyle = "#0b0e14";
    gctx.beginPath();
    gctx.roundRect(glassX, glassTop, glassW, glassH, glassW * 0.5);
    gctx.fill();

    // Subtle glass rim reflection
    gctx.strokeStyle = "rgba(255, 240, 215, 0.24)";
    gctx.lineWidth = 1;
    gctx.stroke();

    // Optional analog brass pressure dial gauge
    if (hasGauge) {
      const gr = Math.max(7, 10 * scale);
      const gy = topY + h * 0.52;
      gctx.fillStyle = "#2b1d12";
      gctx.beginPath();
      gctx.arc(x, gy, gr + 2.5 * scale, 0, Math.PI * 2);
      gctx.fill();
      gctx.strokeStyle = PALETTE.brassLight;
      gctx.lineWidth = 1.4 * scale;
      gctx.stroke();

      gctx.fillStyle = "#efe4ce";
      gctx.beginPath();
      gctx.arc(x, gy, gr * 0.82, 0, Math.PI * 2);
      gctx.fill();

      // Tiny dial ticks
      gctx.strokeStyle = "#33261b";
      gctx.lineWidth = 0.9;
      for (let k = -3; k <= 3; k++) {
        const a = -Math.PI * 0.5 + k * 0.36;
        gctx.beginPath();
        gctx.moveTo(x + Math.cos(a) * gr * 0.55, gy + Math.sin(a) * gr * 0.55);
        gctx.lineTo(x + Math.cos(a) * gr * 0.76, gy + Math.sin(a) * gr * 0.76);
        gctx.stroke();
      }
    }

    gctx.restore();
  }

  function drawStaticMeasurementShaft(gctx, shaft, scale) {
    const { x, y, w, h, labelStep, maxVal } = shaft;
    gctx.save();

    // Deep vertical recess shadow
    gctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    gctx.fillRect(x - 4 * scale, y - 4 * scale, w + 8 * scale, h + 10 * scale);

    // Outer bronze/iron structural shaft housing
    const housingGrad = gctx.createLinearGradient(x, 0, x + w, 0);
    housingGrad.addColorStop(0, "#1c1512");
    housingGrad.addColorStop(0.18, "#473524");
    housingGrad.addColorStop(0.5, "#191821");
    housingGrad.addColorStop(0.82, "#473524");
    housingGrad.addColorStop(1, "#18110e");
    gctx.fillStyle = housingGrad;
    gctx.beginPath();
    gctx.roundRect(x, y, w, h, 4 * scale);
    gctx.fill();

    // Brass border bevel
    gctx.strokeStyle = "rgba(217, 164, 91, 0.46)";
    gctx.lineWidth = 1.6 * scale;
    gctx.stroke();

    // Inner glass chamber
    const pad = Math.max(4, w * 0.14);
    const ix = x + pad;
    const iw = w - pad * 2;
    const iy = y + 16 * scale;
    const ih = h - 32 * scale;
    const glassGrad = gctx.createLinearGradient(ix, iy, ix + iw, iy);
    glassGrad.addColorStop(0, "#0a0e16");
    glassGrad.addColorStop(0.38, "#16202d");
    glassGrad.addColorStop(0.65, "#0f1520");
    glassGrad.addColorStop(1, "#090c12");
    gctx.fillStyle = glassGrad;
    gctx.fillRect(ix, iy, iw, ih);

    // Center plumb guide cable
    gctx.strokeStyle = "rgba(217, 164, 91, 0.35)";
    gctx.lineWidth = 1;
    gctx.beginPath();
    gctx.moveTo(x + w * 0.5, iy);
    gctx.lineTo(x + w * 0.5, iy + ih);
    gctx.stroke();

    // Precision hypsometer graduation ticks & subtle elevation numbers
    const tickCount = 30;
    gctx.font = `500 ${Math.max(7, Math.round(8.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    gctx.textBaseline = "middle";
    for (let i = 0; i <= tickCount; i++) {
      const t = i / tickCount;
      const ty = iy + ih * (1 - t);
      const isMajor = i % 5 === 0;
      const isMid = i % 2 === 0;
      const len = isMajor ? iw * 0.38 : isMid ? iw * 0.22 : iw * 0.12;

      gctx.strokeStyle = isMajor ? "rgba(235, 194, 126, 0.72)" : "rgba(182, 198, 214, 0.34)";
      gctx.lineWidth = isMajor ? 1.2 : 0.8;
      gctx.beginPath();
      gctx.moveTo(ix, ty);
      gctx.lineTo(ix + len, ty);
      gctx.moveTo(ix + iw, ty);
      gctx.lineTo(ix + iw - len * 0.65, ty);
      gctx.stroke();

      if (isMajor && i > 0 && i < tickCount) {
        const val = Math.round((t * maxVal) / labelStep) * labelStep;
        gctx.fillStyle = "rgba(241, 207, 138, 0.58)";
        gctx.textAlign = "right";
        gctx.fillText(String(val), ix + iw - 3, ty - 4.5 * scale);
      }
    }

    // Ornate top & bottom brass caps
    for (const cy of [y, y + h - 10 * scale]) {
      gctx.fillStyle = createMetalGradient(gctx, x - 4 * scale, w + 8 * scale, "brass");
      gctx.beginPath();
      gctx.roundRect(x - 4 * scale, cy, w + 8 * scale, 10 * scale, 2.5 * scale);
      gctx.fill();
    }

    // Glass specular streak
    gctx.fillStyle = "rgba(210, 232, 255, 0.08)";
    gctx.fillRect(ix + iw * 0.18, iy, iw * 0.14, ih);

    gctx.restore();
  }

  function drawStaticWalkway(gctx, L, rng) {
    const { cx, scale, walkwayTopY, walkwayBottomY, walkwayTopHalf, walkwayBottomHalf } = L;
    gctx.save();

    // Soft side drop shadows framing the stone walkway
    gctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    gctx.beginPath();
    gctx.moveTo(cx - walkwayTopHalf - 16 * scale, walkwayTopY);
    gctx.lineTo(cx + walkwayTopHalf + 16 * scale, walkwayTopY);
    gctx.lineTo(cx + walkwayBottomHalf + 34 * scale, walkwayBottomY);
    gctx.lineTo(cx - walkwayBottomHalf - 34 * scale, walkwayBottomY);
    gctx.closePath();
    gctx.fill();

    // Main perspective walkway surface
    const walkGrad = gctx.createLinearGradient(0, walkwayTopY, 0, walkwayBottomY);
    walkGrad.addColorStop(0, "#3a2e2a");
    walkGrad.addColorStop(0.28, "#292328");
    walkGrad.addColorStop(0.7, "#1b181f");
    walkGrad.addColorStop(1, "#110f16");
    gctx.fillStyle = walkGrad;
    gctx.beginPath();
    gctx.moveTo(cx - walkwayTopHalf, walkwayTopY);
    gctx.lineTo(cx + walkwayTopHalf, walkwayTopY);
    gctx.lineTo(cx + walkwayBottomHalf, walkwayBottomY);
    gctx.lineTo(cx - walkwayBottomHalf, walkwayBottomY);
    gctx.closePath();
    gctx.fill();

    // Clip masonry flagstones & inlaid brass runner
    gctx.save();
    gctx.clip();

    // Warm crimson/walnut runner border sheen down the center
    const runnerGrad = gctx.createLinearGradient(0, walkwayTopY, 0, walkwayBottomY);
    runnerGrad.addColorStop(0, "rgba(116, 48, 34, 0.56)");
    runnerGrad.addColorStop(0.65, "rgba(86, 36, 28, 0.42)");
    runnerGrad.addColorStop(1, "rgba(52, 22, 18, 0.28)");
    gctx.fillStyle = runnerGrad;
    gctx.beginPath();
    gctx.moveTo(cx - walkwayTopHalf * 0.56, walkwayTopY);
    gctx.lineTo(cx + walkwayTopHalf * 0.56, walkwayTopY);
    gctx.lineTo(cx + walkwayBottomHalf * 0.56, walkwayBottomY);
    gctx.lineTo(cx - walkwayBottomHalf * 0.56, walkwayBottomY);
    gctx.closePath();
    gctx.fill();

    // Horizontal perspective flagstone courses
    const rows = 9;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const p = Math.pow(t, 1.38);
      const y = walkwayTopY + (walkwayBottomY - walkwayTopY) * p;
      const hw = walkwayTopHalf + (walkwayBottomHalf - walkwayTopHalf) * p;

      gctx.strokeStyle = `rgba(10, 9, 14, ${0.42 + p * 0.22})`;
      gctx.lineWidth = 1.2 + p * 1.4;
      gctx.beginPath();
      gctx.moveTo(cx - hw, y);
      gctx.lineTo(cx + hw, y);
      gctx.stroke();

      // Subtle bevel highlight along stone course front edge
      gctx.strokeStyle = `rgba(220, 188, 146, ${0.09 + (1 - p) * 0.08})`;
      gctx.lineWidth = 1;
      gctx.beginPath();
      gctx.moveTo(cx - hw, y + 1.5);
      gctx.lineTo(cx + hw, y + 1.5);
      gctx.stroke();

      // Occasional stone speckling
      if (i < rows) {
        const nextP = Math.pow((i + 1) / rows, 1.38);
        const ny = walkwayTopY + (walkwayBottomY - walkwayTopY) * nextP;
        const nhw = walkwayTopHalf + (walkwayBottomHalf - walkwayTopHalf) * nextP;
        gctx.fillStyle = `rgba(255, 224, 184, ${0.015 + rng() * 0.025})`;
        for (const side of [-1, 1]) {
          gctx.beginPath();
          gctx.moveTo(cx + side * hw * 0.62, y);
          gctx.lineTo(cx + side * hw * 0.96, y);
          gctx.lineTo(cx + side * nhw * 0.96, ny);
          gctx.lineTo(cx + side * nhw * 0.62, ny);
          gctx.closePath();
          gctx.fill();
        }
      }

      // Hypsometer distance ticks inlaid in brass along the centerline
      if (i > 0 && i < rows) {
        const tickW = (10 + p * 22) * scale;
        gctx.strokeStyle = "rgba(217, 164, 91, 0.34)";
        gctx.lineWidth = 1.2;
        gctx.beginPath();
        gctx.moveTo(cx - tickW, y);
        gctx.lineTo(cx + tickW, y);
        gctx.stroke();
      }
    }

    // Converging perspective brass inlay strips along runner edges & center meridian
    const strips = [
      { ratio: -0.56, width: 2.2, alpha: 0.44 },
      { ratio: 0.56, width: 2.2, alpha: 0.44 },
      { ratio: -0.51, width: 1.0, alpha: 0.22 },
      { ratio: 0.51, width: 1.0, alpha: 0.22 },
      { ratio: 0, width: 1.6, alpha: 0.28 },
    ];
    for (const st of strips) {
      gctx.strokeStyle = `rgba(222, 174, 102, ${st.alpha})`;
      gctx.lineWidth = st.width * scale;
      gctx.beginPath();
      gctx.moveTo(cx + walkwayTopHalf * st.ratio, walkwayTopY);
      gctx.lineTo(cx + walkwayBottomHalf * st.ratio, walkwayBottomY);
      gctx.stroke();
    }

    gctx.restore();

    // Raised stone/timber border curbs flanking the central walkway
    for (const side of [-1, 1]) {
      const curbTop = 8 * scale;
      const curbBot = 24 * scale;
      const curbGrad = gctx.createLinearGradient(0, walkwayTopY, 0, walkwayBottomY);
      curbGrad.addColorStop(0, "#4e392a");
      curbGrad.addColorStop(0.5, "#322622");
      curbGrad.addColorStop(1, "#1e1615");
      gctx.fillStyle = curbGrad;
      gctx.beginPath();
      gctx.moveTo(cx + side * walkwayTopHalf, walkwayTopY);
      gctx.lineTo(cx + side * (walkwayTopHalf + curbTop), walkwayTopY);
      gctx.lineTo(cx + side * (walkwayBottomHalf + curbBot), walkwayBottomY);
      gctx.lineTo(cx + side * walkwayBottomHalf, walkwayBottomY);
      gctx.closePath();
      gctx.fill();

      gctx.strokeStyle = "rgba(232, 184, 114, 0.26)";
      gctx.lineWidth = 1.2;
      gctx.stroke();
    }

    gctx.restore();
  }

  function drawStaticMarimbaPlatform(gctx, L, rng) {
    const { cx, scale, stageWidth, stageTopY, stageFrontY, stageStepHeight } = L;
    gctx.save();

    const halfW = stageWidth * 0.5;
    const backHalfW = stageWidth * 0.44;
    const depthY = stageFrontY - stageTopY;

    // Platform ground shadow
    gctx.fillStyle = "rgba(0, 0, 0, 0.52)";
    gctx.beginPath();
    gctx.ellipse(cx, stageFrontY + stageStepHeight * 2.15, halfW * 1.04, 24 * scale, 0, 0, Math.PI * 2);
    gctx.fill();

    // Lower front step riser (step 2)
    const step2W = halfW + 22 * scale;
    const step2Y = stageFrontY + stageStepHeight;
    const stepGrad = gctx.createLinearGradient(0, stageFrontY, 0, step2Y + stageStepHeight);
    stepGrad.addColorStop(0, "#3a2117");
    stepGrad.addColorStop(1, "#180f0c");
    gctx.fillStyle = stepGrad;
    gctx.beginPath();
    gctx.roundRect(cx - step2W, step2Y, step2W * 2, stageStepHeight * 1.15, [0, 0, 10 * scale, 10 * scale]);
    gctx.fill();

    // Step 2 brass trim strip
    gctx.fillStyle = PALETTE.brassMid;
    gctx.fillRect(cx - step2W + 6 * scale, step2Y + 1, step2W * 2 - 12 * scale, 2.2 * scale);

    // Upper front step riser (step 1)
    const step1W = halfW + 10 * scale;
    const riserGrad = gctx.createLinearGradient(0, stageFrontY, 0, stageFrontY + stageStepHeight);
    riserGrad.addColorStop(0, "#4c2b1d");
    riserGrad.addColorStop(1, "#21130e");
    gctx.fillStyle = riserGrad;
    gctx.beginPath();
    gctx.roundRect(cx - step1W, stageFrontY, step1W * 2, stageStepHeight * 1.05, [0, 0, 8 * scale, 8 * scale]);
    gctx.fill();

    // Recessed decorative panels along stage front fascia
    const panelCount = 7;
    const pw = (step1W * 1.82) / panelCount;
    for (let i = 0; i < panelCount; i++) {
      const px = cx - step1W * 0.91 + i * pw + 4 * scale;
      gctx.strokeStyle = "rgba(217, 164, 91, 0.28)";
      gctx.lineWidth = 1;
      gctx.strokeRect(px, stageFrontY + 3.5 * scale, pw - 8 * scale, stageStepHeight - 6 * scale);
    }

    // Wooden main deck surface (chamfered wide trapezoid)
    const deckGrad = gctx.createLinearGradient(0, stageTopY, 0, stageFrontY);
    deckGrad.addColorStop(0, "#3a2117");
    deckGrad.addColorStop(0.45, "#5c3322");
    deckGrad.addColorStop(0.88, "#472518");
    deckGrad.addColorStop(1, "#331a11");
    gctx.fillStyle = deckGrad;
    gctx.beginPath();
    gctx.moveTo(cx - backHalfW, stageTopY);
    gctx.lineTo(cx + backHalfW, stageTopY);
    gctx.lineTo(cx + halfW, stageFrontY);
    gctx.lineTo(cx - halfW, stageFrontY);
    gctx.closePath();
    gctx.fill();

    // Clipped hardwood planks + subtle wood grain streaks
    gctx.save();
    gctx.clip();

    const plankRows = 7;
    for (let r = 1; r < plankRows; r++) {
      const py = stageTopY + (depthY * r) / plankRows;
      gctx.strokeStyle = "rgba(18, 10, 8, 0.42)";
      gctx.lineWidth = 1;
      gctx.beginPath();
      gctx.moveTo(cx - halfW, py);
      gctx.lineTo(cx + halfW, py);
      gctx.stroke();

      gctx.strokeStyle = "rgba(224, 166, 108, 0.08)";
      gctx.beginPath();
      gctx.moveTo(cx - halfW, py + 1.2);
      gctx.lineTo(cx + halfW, py + 1.2);
      gctx.stroke();
    }

    // Subtle radial perspective plank seams
    const seams = 14;
    for (let s = 1; s < seams; s++) {
      const u = s / seams * 2 - 1;
      gctx.strokeStyle = "rgba(16, 8, 6, 0.28)";
      gctx.lineWidth = 1;
      gctx.beginPath();
      gctx.moveTo(cx + u * backHalfW, stageTopY);
      gctx.lineTo(cx + u * halfW, stageFrontY);
      gctx.stroke();
    }

    // Subtle golden pool light reflected on wooden stage center
    const sheen = gctx.createRadialGradient(
      cx,
      stageTopY + depthY * 0.42,
      10 * scale,
      cx,
      stageTopY + depthY * 0.5,
      stageWidth * 0.34
    );
    sheen.addColorStop(0, "rgba(246, 198, 128, 0.22)");
    sheen.addColorStop(0.6, "rgba(217, 146, 78, 0.08)");
    sheen.addColorStop(1, "rgba(0,0,0,0)");
    gctx.fillStyle = sheen;
    gctx.fillRect(cx - halfW, stageTopY, stageWidth, depthY);

    // Subtle wood grain lines
    gctx.strokeStyle = "rgba(255, 200, 140, 0.045)";
    for (let i = 0; i < 28; i++) {
      const gy = stageTopY + rng() * depthY;
      const gx = cx + (rng() - 0.5) * stageWidth * 0.9;
      gctx.beginPath();
      gctx.moveTo(gx - 30 * scale, gy);
      gctx.lineTo(gx + 30 * scale, gy);
      gctx.stroke();
    }

    gctx.restore();

    // Brass edge nosing around the wooden platform rim
    gctx.strokeStyle = PALETTE.brassLight;
    gctx.lineWidth = 2.2 * scale;
    gctx.beginPath();
    gctx.moveTo(cx - halfW, stageFrontY);
    gctx.lineTo(cx + halfW, stageFrontY);
    gctx.stroke();

    // Subtle dark rear edge bevel
    gctx.strokeStyle = "rgba(217, 164, 91, 0.24)";
    gctx.lineWidth = 1.2 * scale;
    gctx.beginPath();
    gctx.moveTo(cx - backHalfW, stageTopY);
    gctx.lineTo(cx + backHalfW, stageTopY);
    gctx.stroke();

    // Central mini steps linking walkway smoothly to the marimba stage
    const stepWTop = L.walkwayTopHalf * 1.15;
    for (let i = 0; i < 2; i++) {
      const sy = stageFrontY + i * stageStepHeight;
      const sw = stepWTop + i * 10 * scale;
      gctx.fillStyle = i === 0 ? "#5a3220" : "#492819";
      gctx.fillRect(cx - sw, sy, sw * 2, stageStepHeight * 0.88);
      gctx.fillStyle = "rgba(241, 207, 138, 0.55)";
      gctx.fillRect(cx - sw, sy, sw * 2, 2 * scale);
    }

    gctx.restore();
  }

  function drawStaticMarimbaFrameAndResonators(gctx, L) {
    const { scale, marimba, stageFrontY } = L;
    const { left, right, centerY, bars } = marimba;
    gctx.save();

    const frameTopY = centerY - 22 * scale;
    const frameBottomY = stageFrontY - 6 * scale;

    // Ground contact shadow beneath grand marimba
    gctx.fillStyle = "rgba(0, 0, 0, 0.44)";
    gctx.beginPath();
    gctx.ellipse(marimba.cx, frameBottomY + 4 * scale, marimba.width * 0.53, 12 * scale, 0, 0, Math.PI * 2);
    gctx.fill();

    // Sweeping horizontal brace beam behind resonators
    const railGrad = gctx.createLinearGradient(0, frameBottomY - 24 * scale, 0, frameBottomY - 14 * scale);
    railGrad.addColorStop(0, "#3b2016");
    railGrad.addColorStop(0.5, "#1f120d");
    railGrad.addColorStop(1, "#0d0806");
    gctx.fillStyle = railGrad;
    gctx.fillRect(left + 4 * scale, frameBottomY - 24 * scale, marimba.width - 8 * scale, 9 * scale);

    // Sculpted metallic resonator tubes sweeping beneath each rosewood bar
    for (const bar of bars) {
      const rw = bar.w * 0.72;
      const rx = bar.x + (bar.w - rw) * 0.5;
      const rt = bar.y + bar.h - 4 * scale;
      const rh = Math.max(18 * scale, bar.resBottom - rt);

      gctx.fillStyle = createMetalGradient(gctx, rx, rw, "brass");
      gctx.beginPath();
      gctx.roundRect(rx, rt, rw, rh, [0, 0, rw * 0.45, rw * 0.45]);
      gctx.fill();

      // Dark bottom acoustic aperture hint
      gctx.fillStyle = "rgba(18, 10, 6, 0.52)";
      gctx.beginPath();
      gctx.ellipse(rx + rw * 0.5, rt + rh - 2 * scale, rw * 0.34, 2.2 * scale, 0, 0, Math.PI * 2);
      gctx.fill();
    }

    // Carved dark mahogany side trestle frames (left taller, right slightly shorter)
    for (const side of [-1, 1]) {
      const fx = side < 0 ? left - 10 * scale : right - 2 * scale;
      const legW = 12 * scale;
      const legTop = frameTopY + (side > 0 ? 6 * scale : 0);

      gctx.fillStyle = "#26140f";
      gctx.beginPath();
      gctx.roundRect(fx, legTop, legW, frameBottomY - legTop, 4 * scale);
      gctx.fill();

      gctx.strokeStyle = "rgba(217, 164, 91, 0.35)";
      gctx.lineWidth = 1.2;
      gctx.stroke();

      // Curved stabilizer feet
      gctx.fillStyle = "#1a0e0b";
      gctx.beginPath();
      gctx.roundRect(fx - 10 * scale, frameBottomY - 6 * scale, legW + 20 * scale, 8 * scale, 4 * scale);
      gctx.fill();

      // Brass caster wheel accents
      gctx.fillStyle = PALETTE.brassMid;
      for (const wx of [fx - 5 * scale, fx + legW + 5 * scale]) {
        gctx.beginPath();
        gctx.arc(wx, frameBottomY + 2 * scale, 2.8 * scale, 0, Math.PI * 2);
        gctx.fill();
      }
    }

    // Front wooden resonator rail edge
    gctx.fillStyle = "#321a12";
    gctx.fillRect(left - 6 * scale, centerY - 2 * scale, marimba.width + 12 * scale, 6 * scale);
    gctx.fillStyle = "rgba(241, 207, 138, 0.42)";
    gctx.fillRect(left - 6 * scale, centerY - 2 * scale, marimba.width + 12 * scale, 1.4 * scale);

    gctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Decorative Percussion Instruments
  // ---------------------------------------------------------------------------
  function drawSymphonicGong(gctx, { x, y, s }) {
    gctx.save();
    gctx.translate(x, y);

    // Ground shadow
    gctx.fillStyle = "rgba(0,0,0,0.45)";
    gctx.beginPath();
    gctx.ellipse(0, 2 * s, 56 * s, 10 * s, 0, 0, Math.PI * 2);
    gctx.fill();

    // Carved dark hardwood arch frame
    gctx.fillStyle = "#241510";
    gctx.fillRect(-52 * s, -124 * s, 10 * s, 124 * s);
    gctx.fillRect(42 * s, -124 * s, 10 * s, 124 * s);
    // Feet
    gctx.fillRect(-62 * s, -6 * s, 30 * s, 8 * s);
    gctx.fillRect(32 * s, -6 * s, 30 * s, 8 * s);
    // Curved torii-style crossbar
    gctx.beginPath();
    gctx.moveTo(-66 * s, -128 * s);
    gctx.quadraticCurveTo(0, -112 * s, 66 * s, -128 * s);
    gctx.lineTo(64 * s, -114 * s);
    gctx.quadraticCurveTo(0, -100 * s, -64 * s, -114 * s);
    gctx.closePath();
    gctx.fill();
    gctx.strokeStyle = "rgba(217, 164, 91, 0.4)";
    gctx.lineWidth = 1.2 * s;
    gctx.stroke();

    // Hanging suspension cords
    gctx.strokeStyle = "#b98442";
    gctx.lineWidth = 1.8 * s;
    gctx.beginPath();
    gctx.moveTo(-18 * s, -110 * s);
    gctx.lineTo(-14 * s, -84 * s);
    gctx.moveTo(18 * s, -110 * s);
    gctx.lineTo(14 * s, -84 * s);
    gctx.stroke();

    // Metallic bronze gong disc with concentric hammered rings
    const gr = 38 * s;
    const gy = -60 * s;
    const gGrad = gctx.createRadialGradient(-10 * s, gy - 12 * s, 3 * s, 0, gy, gr);
    gGrad.addColorStop(0, "#f5d790");
    gGrad.addColorStop(0.28, "#c28638");
    gGrad.addColorStop(0.62, "#6c421c");
    gGrad.addColorStop(0.88, "#9c6b2d");
    gGrad.addColorStop(1, "#2f1b0d");
    gctx.fillStyle = gGrad;
    gctx.beginPath();
    gctx.arc(0, gy, gr, 0, Math.PI * 2);
    gctx.fill();

    // Concentric shimmer rings
    for (const rr of [0.82, 0.62, 0.34]) {
      gctx.strokeStyle = rr === 0.34 ? "rgba(245, 215, 144, 0.55)" : "rgba(255, 210, 140, 0.2)";
      gctx.lineWidth = 1.1 * s;
      gctx.beginPath();
      gctx.arc(0, gy, gr * rr, 0, Math.PI * 2);
      gctx.stroke();
    }

    // Center raised boss
    gctx.fillStyle = "#e8be70";
    gctx.beginPath();
    gctx.arc(0, gy, gr * 0.16, 0, Math.PI * 2);
    gctx.fill();

    // Hanging padded gong mallet on right post
    gctx.strokeStyle = "#6c4828";
    gctx.lineWidth = 2.6 * s;
    gctx.beginPath();
    gctx.moveTo(46 * s, -98 * s);
    gctx.lineTo(54 * s, -64 * s);
    gctx.stroke();
    gctx.fillStyle = "#e9decb";
    gctx.beginPath();
    gctx.arc(55 * s, -60 * s, 7 * s, 0, Math.PI * 2);
    gctx.fill();

    gctx.restore();
  }

  function drawTimpaniPair(gctx, { x, y, s }) {
    const drums = [
      { dx: -26, dy: -6, r: 28 },
      { dx: 22, dy: 4, r: 23 },
    ];
    for (const d of drums) {
      gctx.save();
      gctx.translate(x + d.dx * s, y + d.dy * s);
      const r = d.r * s;

      // Ground shadow
      gctx.fillStyle = "rgba(0,0,0,0.44)";
      gctx.beginPath();
      gctx.ellipse(0, 2 * s, r * 1.05, 8 * s, 0, 0, Math.PI * 2);
      gctx.fill();

      // Tripod brass legs
      gctx.strokeStyle = "#3a2818";
      gctx.lineWidth = 3.2 * s;
      for (const lx of [-r * 0.55, 0, r * 0.55]) {
        gctx.beginPath();
        gctx.moveTo(lx * 0.7, -20 * s);
        gctx.lineTo(lx, 0);
        gctx.stroke();
      }

      // Burnished hammered copper bowl
      const bowlGrad = gctx.createLinearGradient(-r, -34 * s, r, -16 * s);
      bowlGrad.addColorStop(0, PALETTE.copperDark);
      bowlGrad.addColorStop(0.32, PALETTE.copperLight);
      bowlGrad.addColorStop(0.65, PALETTE.copperMid);
      bowlGrad.addColorStop(1, "#2a120c");
      gctx.fillStyle = bowlGrad;
      gctx.beginPath();
      gctx.arc(0, -36 * s, r, 0, Math.PI, false);
      gctx.closePath();
      gctx.fill();

      // Brass rim hoop
      gctx.strokeStyle = PALETTE.brassLight;
      gctx.lineWidth = 2.4 * s;
      gctx.beginPath();
      gctx.ellipse(0, -36 * s, r, r * 0.34, 0, 0, Math.PI * 2);
      gctx.stroke();

      // Taut parchment drum head
      const headGrad = gctx.createRadialGradient(-r * 0.2, -39 * s, 2, 0, -36 * s, r);
      headGrad.addColorStop(0, "#f5ead6");
      headGrad.addColorStop(0.75, "#cab495");
      headGrad.addColorStop(1, "#8e7356");
      gctx.fillStyle = headGrad;
      gctx.beginPath();
      gctx.ellipse(0, -36 * s, r * 0.94, r * 0.31, 0, 0, Math.PI * 2);
      gctx.fill();

      // Tension tuning lugs around bowl
      gctx.fillStyle = PALETTE.brassMid;
      for (let i = -2; i <= 2; i++) {
        const lx = i * r * 0.36;
        gctx.fillRect(lx - 1.4 * s, -34 * s, 2.8 * s, 8 * s);
      }

      gctx.restore();
    }
  }

  function drawTubularChimes(gctx, { x, y, s }) {
    gctx.save();
    gctx.translate(x, y);

    // Shadow
    gctx.fillStyle = "rgba(0,0,0,0.44)";
    gctx.beginPath();
    gctx.ellipse(0, 2 * s, 50 * s, 9 * s, 0, 0, Math.PI * 2);
    gctx.fill();

    // Tall iron/wood chime frame
    gctx.fillStyle = "#1f191d";
    gctx.fillRect(-44 * s, -142 * s, 8 * s, 142 * s);
    gctx.fillRect(36 * s, -142 * s, 8 * s, 142 * s);
    gctx.fillRect(-52 * s, -6 * s, 24 * s, 8 * s);
    gctx.fillRect(28 * s, -6 * s, 24 * s, 8 * s);
    gctx.fillRect(-48 * s, -142 * s, 96 * s, 10 * s);
    gctx.fillStyle = PALETTE.brassMid;
    gctx.fillRect(-48 * s, -138 * s, 96 * s, 2.2 * s);

    // Graduated hanging gilded brass chime tubes
    const count = 9;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const tx = (-30 + i * 7.5) * s;
      const th = (118 - t * 44) * s;
      const tw = 5.2 * s;
      gctx.fillStyle = createMetalGradient(gctx, tx - tw * 0.5, tw, "brass");
      gctx.fillRect(tx - tw * 0.5, -132 * s, tw, th);
    }

    gctx.restore();
  }

  function drawCongaTrio(gctx, { x, y, s }) {
    const drums = [
      { dx: -26, h: 66, w: 22 },
      { dx: 0, h: 74, w: 24 },
      { dx: 26, h: 62, w: 20 },
    ];
    for (const d of drums) {
      gctx.save();
      gctx.translate(x + d.dx * s, y);
      const hw = d.w * 0.5 * s;
      const h = d.h * s;

      gctx.fillStyle = "rgba(0,0,0,0.4)";
      gctx.beginPath();
      gctx.ellipse(0, 2 * s, hw * 0.9, 5 * s, 0, 0, Math.PI * 2);
      gctx.fill();

      // Lacquered stave wood barrel
      const bodyGrad = gctx.createLinearGradient(-hw, 0, hw, 0);
      bodyGrad.addColorStop(0, "#2f140d");
      bodyGrad.addColorStop(0.35, "#8d4324");
      bodyGrad.addColorStop(0.55, "#b86438");
      bodyGrad.addColorStop(1, "#29110a");
      gctx.fillStyle = bodyGrad;
      gctx.beginPath();
      gctx.moveTo(-hw * 0.92, -h);
      gctx.quadraticCurveTo(-hw * 1.18, -h * 0.58, -hw * 0.62, 0);
      gctx.lineTo(hw * 0.62, 0);
      gctx.quadraticCurveTo(hw * 1.18, -h * 0.58, hw * 0.92, -h);
      gctx.closePath();
      gctx.fill();

      // Brass tension bands
      gctx.strokeStyle = PALETTE.brassLight;
      gctx.lineWidth = 1.6 * s;
      for (const bp of [0.14, 0.42]) {
        const bw = hw * (bp < 0.2 ? 0.96 : 1.02);
        gctx.beginPath();
        gctx.moveTo(-bw, -h * (1 - bp));
        gctx.lineTo(bw, -h * (1 - bp));
        gctx.stroke();
      }

      // Rawhide top head
      gctx.fillStyle = "#e8d7bc";
      gctx.beginPath();
      gctx.ellipse(0, -h, hw * 0.9, hw * 0.32, 0, 0, Math.PI * 2);
      gctx.fill();

      gctx.restore();
    }
  }

  function drawSlitDrum(gctx, { x, y, s }) {
    gctx.save();
    gctx.translate(x, y);
    gctx.fillStyle = "rgba(0,0,0,0.4)";
    gctx.beginPath();
    gctx.ellipse(0, 2 * s, 36 * s, 8 * s, 0, 0, Math.PI * 2);
    gctx.fill();

    // Carved wooden stand
    gctx.fillStyle = "#24140e";
    gctx.fillRect(-26 * s, -28 * s, 6 * s, 28 * s);
    gctx.fillRect(20 * s, -28 * s, 6 * s, 28 * s);

    // Log slit drum body
    const g = gctx.createLinearGradient(0, -56 * s, 0, -24 * s);
    g.addColorStop(0, "#8f4e2e");
    g.addColorStop(0.5, "#5d2f1a");
    g.addColorStop(1, "#2a140c");
    gctx.fillStyle = g;
    gctx.beginPath();
    gctx.roundRect(-36 * s, -54 * s, 72 * s, 30 * s, 14 * s);
    gctx.fill();

    // Acoustic H-slit cut
    gctx.strokeStyle = "#160a06";
    gctx.lineWidth = 3 * s;
    gctx.beginPath();
    gctx.moveTo(-20 * s, -44 * s);
    gctx.lineTo(20 * s, -44 * s);
    gctx.moveTo(-14 * s, -50 * s);
    gctx.lineTo(-14 * s, -38 * s);
    gctx.moveTo(14 * s, -50 * s);
    gctx.lineTo(14 * s, -38 * s);
    gctx.stroke();

    gctx.restore();
  }

  function drawFrameDrums(gctx, { x, y, s }) {
    gctx.save();
    gctx.translate(x, y);

    // Ground shadow
    gctx.fillStyle = "rgba(0,0,0,0.4)";
    gctx.beginPath();
    gctx.ellipse(0, 2 * s, 32 * s, 7 * s, 0, 0, Math.PI * 2);
    gctx.fill();

    // Wooden stand legs
    gctx.strokeStyle = "#2b1912";
    gctx.lineWidth = 3.2 * s;
    gctx.beginPath();
    gctx.moveTo(-16 * s, -22 * s);
    gctx.lineTo(-22 * s, 0);
    gctx.moveTo(-12 * s, -20 * s);
    gctx.lineTo(-4 * s, 0);
    gctx.moveTo(14 * s, -16 * s);
    gctx.lineTo(10 * s, 0);
    gctx.moveTo(18 * s, -16 * s);
    gctx.lineTo(24 * s, 0);
    gctx.stroke();

    const items = [
      { dx: -14, dy: -26, r: 22 },
      { dx: 16, dy: -20, r: 17 },
    ];
    for (const it of items) {
      gctx.fillStyle = "#3a1e13";
      gctx.beginPath();
      gctx.arc(it.dx * s, it.dy * s, it.r * s, 0, Math.PI * 2);
      gctx.fill();
      gctx.strokeStyle = PALETTE.brassMid;
      gctx.lineWidth = 2 * s;
      gctx.stroke();
      gctx.fillStyle = "#e0cfb2";
      gctx.beginPath();
      gctx.arc(it.dx * s, it.dy * s, it.r * 0.84 * s, 0, Math.PI * 2);
      gctx.fill();
      // Subtle rim lacing detail
      gctx.strokeStyle = "rgba(116, 70, 38, 0.25)";
      gctx.lineWidth = 1;
      gctx.beginPath();
      gctx.arc(it.dx * s, it.dy * s, it.r * 0.7 * s, 0, Math.PI * 2);
      gctx.stroke();
    }
    gctx.restore();
  }

  function drawStaticLanternStand(gctx, ln) {
    const { x, y, scale: ls } = ln;
    gctx.save();
    gctx.translate(x, y);

    // Contact shadow
    gctx.fillStyle = "rgba(0,0,0,0.45)";
    gctx.beginPath();
    gctx.ellipse(0, 2 * ls, 13 * ls, 4.5 * ls, 0, 0, Math.PI * 2);
    gctx.fill();

    // Brass bollard pedestal
    gctx.fillStyle = createMetalGradient(gctx, -6 * ls, 12 * ls, "brass");
    gctx.beginPath();
    gctx.roundRect(-6 * ls, -34 * ls, 12 * ls, 34 * ls, [2 * ls, 2 * ls, 4 * ls, 4 * ls]);
    gctx.fill();

    // Lantern glass cage
    gctx.fillStyle = "#1d140e";
    gctx.fillRect(-8 * ls, -52 * ls, 16 * ls, 19 * ls);
    gctx.fillStyle = "#ffcb78";
    gctx.fillRect(-5 * ls, -49 * ls, 10 * ls, 13 * ls);

    // Conical cap
    gctx.fillStyle = "#4d351d";
    gctx.beginPath();
    gctx.moveTo(-12 * ls, -52 * ls);
    gctx.lineTo(0, -63 * ls);
    gctx.lineTo(12 * ls, -52 * ls);
    gctx.closePath();
    gctx.fill();

    gctx.restore();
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
  // Mallet-Pitch Scale & Web Audio Synthesizer
  // ---------------------------------------------------------------------------
  const PITCH_STOPS = [
    { note: "C4", freq: 261.63, color: "#5ec8d8" },
    { note: "D4", freq: 293.66, color: "#68d6e0" },
    { note: "E4", freq: 329.63, color: "#7ce3c4" },
    { note: "G4", freq: 392.00, color: "#9ee89d" },
    { note: "A4", freq: 440.00, color: "#e8d278" },
    { note: "C5", freq: 523.25, color: "#f4ad52" },
    { note: "D5", freq: 587.33, color: "#f78954" },
  ];

  const MARIMBA_BAR_FREQS = [
    196.00, 220.00, 246.94, 261.63, 293.66,
    329.63, 349.23, 392.00, 440.00, 493.88,
    523.25, 587.33, 659.25, 698.46, 783.99,
  ];

  let audioCtx = null;

  function ensureAudioContext() {
    if (!audioCtx && typeof window !== "undefined") {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        audioCtx = new AC();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playMarimbaTone(freq, brightness = 1, gainLevel = 0.22) {
    if (state.muted) return;
    const ac = ensureAudioContext();
    if (!ac) return;

    const now = ac.currentTime;
    const master = ac.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(gainLevel, now + 0.006);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
    master.connect(ac.destination);

    // Warm wooden fundamental
    const osc1 = ac.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, now);
    osc1.connect(master);
    osc1.start(now);
    osc1.stop(now + 0.96);

    // Characteristic marimba overtone (~4x fundamental, shorter decay)
    const overtoneGain = ac.createGain();
    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.linearRampToValueAtTime(gainLevel * 0.28 * brightness, now + 0.004);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    overtoneGain.connect(ac.destination);

    const osc2 = ac.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 4, now);
    osc2.connect(overtoneGain);
    osc2.start(now);
    osc2.stop(now + 0.18);
  }

  function getPitchForElevation(elev) {
    const t = Math.max(0, Math.min(1, elev / 100));
    const idx = Math.min(PITCH_STOPS.length - 1, Math.round(t * (PITCH_STOPS.length - 1)));
    return { index: idx, ...PITCH_STOPS[idx] };
  }

  function getBarIndexForPitch(pitchIndex) {
    const ratio = pitchIndex / Math.max(1, PITCH_STOPS.length - 1);
    return Math.min(CONFIG.marimbaBarCount - 1, Math.round(ratio * (CONFIG.marimbaBarCount - 1)));
  }

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    running: false,
    paused: false,
    inMenu: true,
    muted: false,
    showDiagnostics: false,
    elapsed: 0,
    fps: 0,
    lastFrameTime: 0,
    rafId: null,
    fpsSampleTime: 0,
    fpsFrameCount: 0,
    hoveredBarIndex: -1,
    barEnergies: new Array(CONFIG.marimbaBarCount).fill(0),
    ripples: [],
    // Gameplay layout state: two hypsometer nodes (0-100m) & network pulse
    nodeElevations: { A: 38, B: 66 },
    displayElevations: { A: 38, B: 66 },
    targetElevation: 52,
    draggingStation: null,
    hoveredStation: null,
    hoveredNode: null,
    networkPulse: 0,
    networkPulses: [],
    // Mallet striker animations & last triggered pitch index
    malletStrikes: { A: 0, B: 0 },
    lastPitchIndex: { A: -1, B: -1 },
    // Interactive barometric boiler state (heat 0-100%, pressure kPa)
    boilerHeat: { A: 28, B: 34 },
    boilerPressure: { A: 98.4, B: 99.1 },
    hoveredBoiler: null,
    activeBoilingId: null,
    boilerBubbles: { A: [], B: [] },
    // Level 1 introductory challenge configuration
    level: 1,
    dampenersEnabled: false,
    sentriesEnabled: false,
    tutorialSteps: {
      movedStation: false,
      playedMallet: false,
      boiledTube: false,
      measuredDelta: false,
    },
    levelComplete: false,
    // Main hypsometer measurement challenge state
    round: 1,
    score: 0,
    targetDelta: 24,
    measuredDelta: 0,
    lockProgress: 0,
    checkFlash: 0,
    checkResult: null, // "correct" | "incorrect" | null
    hubHovered: false,
    // Rhythm-based timing system (96 BPM environmental percussion pulse)
    bpm: 96,
    beatPhase: 0,
    beatIndex: 0,
    beatCount: 0,
    beatFlash: 0,
    streak: 0,
    lastTimingGrade: null, // "PERFECT" | "GOOD" | "OFF BEAT"
    timingFlash: 0,
    // Collision detection state
    playerInSentryCone: false,
    nearInteractiveId: null,
    // Particle & HUD toast notification effects
    particles: [],
    hudNotice: null, // { text, color, life }
    wasBoiling: { A: false, B: false },
    // Off-beat acoustic dampener hazard state
    dampenerState: "safe", // "safe" | "warning" | "active"
    dampenerClampFlash: 0,
    dampenerTarget: "both", // "both" | "A" | "B" (unpredictable per measure in Level 2)
    // Sound-sensitive sentry AI state
    gameOver: false,
    soundLevel: 0, // 0-100
    alertMeter: 0, // 0-100
    lastNoiseX: 0,
    lastNoiseY: 0,
    sentries: [
      { id: 1, t: 0.25, dir: 1, lane: -0.36, speed: 0.12, aiState: "patrol", investigateTimer: 0, scanPhase: 0 },
      { id: 2, t: 0.72, dir: -1, lane: 0.36, speed: 0.1, aiState: "patrol", investigateTimer: 0, scanPhase: 2.1 },
      { id: 3, t: 0.5, dir: 1, lane: 0.0, speed: 0.14, aiState: "patrol", investigateTimer: 0, scanPhase: 4.0 },
    ],
    // Player interaction system: 0 = Mallet A / Node A, 1 = Center Marimba, 2 = Mallet B / Node B
    activeStationIndex: 1,
    playerX: 0,
    playerY: 0,
    playerInitialized: false,
    playerBob: 0,
    interactFlash: 0,
    feedbacks: [],
  };

  function getStationAnchor(L, idx) {
    if (idx === 0) {
      const st = L.malletStations[0];
      return { x: st.x, y: st.bottomY + 46 * L.scale, label: "NODE A / MALLET A", nodeId: "A" };
    }
    if (idx === 2) {
      const st = L.malletStations[1];
      return { x: st.x, y: st.bottomY + 46 * L.scale, label: "NODE B / MALLET B", nodeId: "B" };
    }
    return { x: L.interactionArea.cx, y: L.interactionArea.y + L.interactionArea.h + 38 * L.scale, label: "CENTER MARIMBA", nodeId: null };
  }

  function addFeedback(x, y, text, color = "#ffe09a") {
    state.feedbacks.push({ x, y, text, color, life: 1 });
  }

  function activateMallet(L, id) {
    const elev = state.nodeElevations[id];
    const pitch = getPitchForElevation(elev);
    const node = id === "A" ? L.nodes[0] : L.nodes[1];
    const st = id === "A" ? L.malletStations[0] : L.malletStations[1];
    const ny = getNodeY(node, elev);
    const hy = getStationHandleY(st, elev);
    const timing = evaluateTimingWindow();

    state.malletStrikes[id] = 1;
    state.lastPitchIndex[id] = pitch.index;
    const barIdx = getBarIndexForPitch(pitch.index);
    state.barEnergies[barIdx] = Math.max(state.barEnergies[barIdx], 0.9);
    state.score += timing.bonus;
    if (timing.lockBoost > 0 && Math.abs(state.measuredDelta - state.targetDelta) <= 8) {
      state.lockProgress = Math.min(1, state.lockProgress + timing.lockBoost);
    }

    const targeted = state.dampenerTarget === "both" || state.dampenerTarget === id;
    if (state.dampenerState === "active" && targeted) {
      state.dampenerClampFlash = 1;
      state.lockProgress = Math.max(0, state.lockProgress - 0.25);
      state.nodeElevations[id] = Math.max(0, Math.min(100, elev + (Math.random() > 0.5 ? 5 : -5)));
      addSoundNoise(32, node.stationX, ny);
      playMarimbaTone(140.0, 0.25, 0.22);
      spawnParticles(node.stationX, ny, 14, "#f87171", 110, 120);
      showHudNotice("⚠ DAMPENED! Strike on the green SAFE beat", "#f87171");
      addFeedback(st.x, hy - 22 * L.scale, "⚠ DAMPENED!", "#f87171");
      state.malletStrikes[id] = 0.55;
      return;
    }

    addSoundNoise(timing.grade === "PERFECT" ? 10 : timing.grade === "GOOD" ? 18 : 26, st.x, hy);
    playMarimbaTone(pitch.freq, id === "A" ? 0.85 : 1.15, 0.24);
    emitNetworkPulse(id);
    spawnParticles(st.x, hy, 12, pitch.color, 95, 110);
    spawnParticles(node.stationX, ny, 10, pitch.color, 80, 40);
    state.ripples.push({ x: st.x, y: hy, life: 1, isBar: true });
    state.ripples.push({ x: node.stationX, y: ny, life: 1, isBar: true });
    addFeedback(st.x, hy - 22 * L.scale, `♪ ${pitch.note} · ${timing.grade}`, timing.color);
  }

  function triggerStationInteraction(L, idx) {
    state.interactFlash = 1;
    state.tutorialSteps.playedMallet = true;
    const anchor = getStationAnchor(L, idx);
    if (idx === 0) {
      activateMallet(L, "A");
    } else if (idx === 2) {
      activateMallet(L, "B");
    } else {
      activateMallet(L, "A");
      setTimeout(() => {
        if (state.running && !state.paused && layout) {
          activateMallet(layout, "B");
        }
      }, 95);
      state.ripples.push({ x: L.interactionArea.cx, y: L.interactionArea.cy, life: 1, isBar: true });
      const synced = Math.abs(state.nodeElevations.A - state.nodeElevations.B) <= 4;
      addFeedback(
        anchor.x,
        L.interactionArea.y - 12 * L.scale,
        synced ? "HARMONIC SYNC!" : "DUAL CHORD PULSE",
        synced ? "#6ee7b7" : "#f1cf8a"
      );
    }
  }

  function getNodeY(node, elev) {
    const t = Math.max(0, Math.min(1, elev / 100));
    return node.railBottom - t * (node.railBottom - node.railTop);
  }

  function getStationHandleY(station, elev) {
    const t = Math.max(0, Math.min(1, elev / 100));
    return station.bottomY - t * (station.bottomY - station.topY);
  }

  function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
    const v0x = cx - ax;
    const v0y = cy - ay;
    const v1x = bx - ax;
    const v1y = by - ay;
    const v2x = px - ax;
    const v2y = py - ay;
    const dot00 = v0x * v0x + v0y * v0y;
    const dot01 = v0x * v1x + v0y * v1y;
    const dot02 = v0x * v2x + v0y * v2y;
    const dot11 = v1x * v1x + v1y * v1y;
    const dot12 = v1x * v2x + v1y * v2y;
    const denom = dot00 * dot11 - dot01 * dot01;
    if (Math.abs(denom) < 1e-6) return false;
    const inv = 1 / denom;
    const u = (dot11 * dot02 - dot01 * dot12) * inv;
    const v = (dot00 * dot12 - dot01 * dot02) * inv;
    return u >= 0 && v >= 0 && u + v <= 1;
  }

  function resolveCollisions(L, dt) {
    const r = 12 * L.scale;

    // 1. Clamp player inside the solid wooden stage platform bounds
    const minX = L.cx - L.stageWidth * 0.46 + r;
    const maxX = L.cx + L.stageWidth * 0.46 - r;
    const minY = L.stageTopY + r;
    const maxY = L.stageFrontY + 62 * L.scale - r;
    state.playerX = Math.max(minX, Math.min(maxX, state.playerX));
    state.playerY = Math.max(minY, Math.min(maxY, state.playerY));

    // 2. Prevent clipping through solid vertical measurement shaft bases
    for (const shaft of L.shafts) {
      if (shaft.tier !== "inner") continue;
      const sx1 = shaft.x - r;
      const sx2 = shaft.x + shaft.w + r;
      const sy1 = shaft.y;
      const sy2 = shaft.y + shaft.h + r;
      if (state.playerX > sx1 && state.playerX < sx2 && state.playerY > sy1 && state.playerY < sy2) {
        const pushLeft = state.playerX - sx1;
        const pushRight = sx2 - state.playerX;
        state.playerX = pushLeft < pushRight ? sx1 : sx2;
      }
    }

    // 3. Detect nearest interactive object within reach
    state.nearInteractiveId = null;
    let bestDist = 72 * L.scale;
    for (const st of L.malletStations) {
      const hy = getStationHandleY(st, state.displayElevations[st.id]);
      const d = Math.hypot(state.playerX - st.x, state.playerY - hy);
      if (d < bestDist) {
        bestDist = d;
        state.nearInteractiveId = `MALLET ${st.id}`;
      }
    }

    // 4. Sentry detection-cone collision check
    state.playerInSentryCone = false;
    for (const s of state.sentries) {
      const p = Math.pow(s.t, 1.32);
      const y = L.walkwayTopY + (L.walkwayBottomY - L.walkwayTopY) * p;
      const hw = L.walkwayTopHalf + (L.walkwayBottomHalf - L.walkwayTopHalf) * p;
      const x = L.cx + s.lane * hw;
      const gs = (0.72 + p * 0.56) * L.scale;
      const sweep = Math.sin(s.scanPhase) * 18 * gs;

      if (
        pointInTriangle(
          state.playerX,
          state.playerY,
          x,
          y - 28 * gs,
          x - 36 * gs + sweep,
          y - 92 * gs,
          x + 36 * gs + sweep,
          y - 92 * gs
        )
      ) {
        state.playerInSentryCone = true;
        s.aiState = "alert";
        s.investigateTimer = 2.6;
        state.alertMeter = Math.min(100, state.alertMeter + dt * 24);
      }
    }
  }

  function addSoundNoise(amount, x, y) {
    state.soundLevel = Math.min(100, state.soundLevel + amount);
    state.lastNoiseX = x;
    state.lastNoiseY = y;
    if (state.soundLevel >= 45) {
      for (const s of state.sentries) {
        if (s.aiState === "patrol") {
          s.aiState = "suspicious";
          s.investigateTimer = 2.8;
        }
      }
    }
    if (state.soundLevel >= 78) {
      for (const s of state.sentries) {
        s.aiState = "alert";
        s.investigateTimer = 3.2;
      }
      showHudNotice("⚠ SENTRIES ALERTED! Lower noise level", "#f87171");
    }
  }

  function startLevel2() {
    state.level = 2;
    state.levelComplete = false;
    state.dampenersEnabled = true;
    state.sentriesEnabled = true;
    state.round = 1;
    state.lockProgress = 0;
    state.soundLevel = 0;
    state.alertMeter = 0;
    state.targetDelta = 28;
    state.sentries[0].t = 0.25;
    state.sentries[0].aiState = "patrol";
    state.sentries[1].t = 0.72;
    state.sentries[1].aiState = "patrol";
    if (state.sentries[2]) {
      state.sentries[2].t = 0.5;
      state.sentries[2].aiState = "patrol";
    }
    showHudNotice("LEVEL 2 · Dampeners & 3 Sentries Online!", "#fbbf24");
  }

  function resetGame() {
    state.gameOver = false;
    state.paused = false;
    state.levelComplete = false;
    state.round = 1;
    state.score = 0;
    state.streak = 0;
    state.bpm = 96;
    state.dampenerTarget = "both";
    state.dampenerState = "safe";
    state.lockProgress = 0;
    state.soundLevel = 0;
    state.alertMeter = 0;
    state.nodeElevations = { A: 38, B: 66 };
    state.displayElevations = { A: 38, B: 66 };
    state.boilerHeat = { A: 28, B: 34 };
    state.boilerPressure = { A: 98.4, B: 99.1 };
    state.sentries[0].t = 0.25;
    state.sentries[0].aiState = "patrol";
    state.sentries[1].t = 0.72;
    state.sentries[1].aiState = "patrol";
    if (state.sentries[2]) {
      state.sentries[2].t = 0.5;
      state.sentries[2].aiState = "patrol";
    }
    state.particles.length = 0;
    state.ripples.length = 0;
    state.networkPulses.length = 0;
    showHudNotice("RESET · Stay quiet and sync with the beat", "#f1cf8a");
  }

  function emitNetworkPulse(fromId) {
    state.networkPulse = 1;
    state.networkPulses.push({
      from: fromId,
      progress: 0,
      speed: 0.95,
    });
  }

  function playPercussionBeat(isDownbeat) {
    if (state.muted) return;
    const ac = ensureAudioContext();
    if (!ac) return;
    const now = ac.currentTime;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(isDownbeat ? 0.14 : 0.06, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isDownbeat ? 0.18 : 0.08));
    g.connect(ac.destination);

    const osc = ac.createOscillator();
    osc.type = isDownbeat ? "sine" : "triangle";
    osc.frequency.setValueAtTime(isDownbeat ? 110 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(isDownbeat ? 62 : 180, now + 0.09);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  function evaluateTimingWindow() {
    const dist = Math.min(state.beatPhase, 1 - state.beatPhase);
    if (dist <= 0.14) {
      state.streak += 1;
      state.lastTimingGrade = "PERFECT";
      state.timingFlash = 1;
      return { grade: "PERFECT", color: "#6ee7b7", bonus: 50, lockBoost: 0.35 };
    }
    if (dist <= 0.28) {
      state.streak += 1;
      state.lastTimingGrade = "GOOD";
      state.timingFlash = 0.85;
      return { grade: "GOOD", color: "#f1cf8a", bonus: 20, lockBoost: 0.18 };
    }
    state.streak = 0;
    state.lastTimingGrade = "OFF BEAT";
    state.timingFlash = 0.7;
    return { grade: "OFF BEAT", color: "#f87171", bonus: 0, lockBoost: 0 };
  }

  function advanceRound() {
    state.round += 1;
    state.lockProgress = 0;
    if (state.level >= 2) {
      state.bpm = Math.min(120, 96 + (state.round - 1) * 6);
    }
    const targets = [16, 20, 24, 28, 32, 36, 42, 48];
    let next = targets[Math.floor(Math.random() * targets.length)];
    if (next === state.targetDelta) {
      next = targets[(targets.indexOf(next) + 2) % targets.length];
    }
    state.targetDelta = next;
  }

  function spawnParticles(x, y, count, color, speed = 95, gravity = 120) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.75);
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        r: 1.8 + Math.random() * 2.8,
        color,
        gravity,
        life: 1,
        decay: 1.15 + Math.random() * 0.8,
      });
    }
  }

  function showHudNotice(text, color = "#f1cf8a") {
    state.hudNotice = { text, color, life: 1 };
  }

  function playPressureCue(rising = true) {
    if (state.muted) return;
    const ac = ensureAudioContext();
    if (!ac) return;
    const now = ac.currentTime;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    g.connect(ac.destination);

    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(rising ? 320 : 260, now);
    osc.frequency.exponentialRampToValueAtTime(rising ? 520 : 180, now + 0.2);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function playSuccessFanfare() {
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      setTimeout(() => playMarimbaTone(freq, 1.25, 0.22), idx * 85);
    });
  }

  function submitMeasurementCheck() {
    const err = state.measuredDelta - state.targetDelta;
    const absErr = Math.abs(err);
    if (absErr <= 4) {
      state.score += 100;
      state.checkResult = "correct";
      state.checkFlash = 1;
      emitNetworkPulse("A");
      emitNetworkPulse("B");
      playSuccessFanfare();
      if (layout) {
        addFeedback(layout.hub.x, layout.hub.y - 42 * layout.scale, `✓ EXACT! +100`, "#6ee7b7");
        spawnParticles(layout.hub.x, layout.hub.y, 26, "#6ee7b7", 145, 90);
        spawnParticles(layout.hub.x, layout.hub.y, 14, "#ffe09a", 110, 60);
        state.ripples.push({ x: layout.hub.x, y: layout.hub.y, life: 1, isBar: true });
      }
      showHudNotice(`✓ MEASUREMENT LOCKED · ROUND ${state.round} COMPLETE (+100)`, "#6ee7b7");
      if (state.level === 1 && !state.levelComplete) {
        state.tutorialSteps.measuredDelta = true;
        state.levelComplete = true;
        playSuccessFanfare();
        if (layout) {
          spawnParticles(layout.cx, layout.h * 0.45, 34, "#6ee7b7", 170, 80);
          spawnParticles(layout.cx, layout.h * 0.45, 24, "#ffe09a", 150, 70);
        }
        showHudNotice("★ LEVEL 1 COMPLETE! Click Continue for Level 2", "#6ee7b7");
      } else {
        advanceRound();
      }
    } else {
      state.checkResult = "incorrect";
      state.checkFlash = 1;
      playMarimbaTone(196.0, 0.5, 0.22);
      const hint = err > 0 ? `TOO HIGH (+${absErr}m)` : `TOO LOW (-${absErr}m)`;
      if (state.sentriesEnabled) {
        addSoundNoise(28, layout ? layout.hub.x : 0, layout ? layout.hub.y : 0);
      }
      if (layout) {
        addFeedback(layout.hub.x, layout.hub.y - 42 * layout.scale, `✗ ${hint}`, "#f87171");
        spawnParticles(layout.hub.x, layout.hub.y, 12, "#f87171", 90, 140);
      }
      showHudNotice(`✗ ADJUST PRESSURE · ${hint}`, "#f87171");
    }
  }

  // ---------------------------------------------------------------------------
  // Update & Dynamic Rendering
  // ---------------------------------------------------------------------------
  function update(dt) {
    if (input.keyboard.wasPressed("KeyP") || input.keyboard.wasPressed("Escape")) {
      state.paused = !state.paused;
    }
    if (input.keyboard.wasPressed("KeyH")) {
      state.showDiagnostics = !state.showDiagnostics;
    }
    if (input.keyboard.wasPressed("KeyM")) {
      state.muted = !state.muted;
    }

    // Optional top-center HUD notification toast
    if (state.hudNotice) {
      ctx.save();
      const alpha = Math.min(1, state.hudNotice.life * 2.2);
      ctx.globalAlpha = alpha;
      ctx.font = `700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      const tw = Math.min(w - pad * 2, ctx.measureText(state.hudNotice.text).width + 28);
      const th = 30;
      const tx = w * 0.5 - tw * 0.5;
      const ty = pad + (1 - alpha) * -8;
      ctx.fillStyle = "rgba(10, 12, 18, 0.9)";
      ctx.strokeStyle = state.hudNotice.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = state.hudNotice.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.hudNotice.text, w * 0.5, ty + th * 0.5, tw - 16);
      ctx.restore();
    }

    if (state.inMenu) {
      if (input.keyboard.wasPressed("Enter") || input.keyboard.wasPressed("Space")) {
        state.inMenu = false;
        showHudNotice("LEVEL 1 · Calibrate both hypsometer nodes", "#6ee7b7");
      } else if (input.mouse.wasPressed(0)) {
        const bw = 200;
        const bh = 46;
        const bx = viewport.width * 0.5 - bw * 0.5;
        const by = viewport.height * 0.54;
        if (input.mouse.x >= bx && input.mouse.x <= bx + bw && input.mouse.y >= by && input.mouse.y <= by + bh) {
          state.inMenu = false;
          showHudNotice("LEVEL 1 · Calibrate both hypsometer nodes", "#6ee7b7");
        }
      }
      return;
    }

    if (state.levelComplete && !state.gameOver) {
      if (input.keyboard.wasPressed("Enter") || input.keyboard.wasPressed("Space")) {
        startLevel2();
      } else if (input.mouse.wasPressed(0)) {
        const bw = 220;
        const bh = 42;
        const bx = viewport.width * 0.5 - bw * 0.5;
        const by = viewport.height * 0.56;
        if (input.mouse.x >= bx && input.mouse.x <= bx + bw && input.mouse.y >= by && input.mouse.y <= by + bh) {
          startLevel2();
        }
      }
      return;
    }

    if (state.gameOver) {
      if (input.keyboard.wasPressed("KeyR") || input.keyboard.wasPressed("Enter") || input.mouse.wasPressed(0)) {
        resetGame();
      }
      return;
    }

    if (state.paused) {
      return;
    }

    state.elapsed += dt;

    // Sound decay & Sentry AI patrol / investigate / alert loop (disabled in Level 1)
    state.soundLevel = Math.max(0, state.soundLevel - dt * 16);
    if (state.sentriesEnabled) {
      let anyAlert = false;
      let anySuspicious = false;
      for (const s of state.sentries) {
        s.scanPhase += dt * (s.aiState === "alert" ? 4.2 : s.aiState === "suspicious" ? 2.6 : 1.2);
        if (s.aiState === "patrol") {
          s.t += s.dir * s.speed * dt;
          if (s.t >= 0.86) {
            s.t = 0.86;
            s.dir = -1;
          } else if (s.t <= 0.16) {
            s.t = 0.16;
            s.dir = 1;
          }
        } else if (s.aiState === "suspicious") {
          anySuspicious = true;
          s.t += (0.18 - s.t) * Math.min(1, dt * 1.4);
          s.investigateTimer -= dt;
          if (s.investigateTimer <= 0 && state.soundLevel < 40) {
            s.aiState = "patrol";
          }
        } else if (s.aiState === "alert") {
          anyAlert = true;
          s.t += (0.14 - s.t) * Math.min(1, dt * 2.4);
          s.investigateTimer -= dt;
          if (s.investigateTimer <= 0 && state.soundLevel < 45) {
            s.aiState = "suspicious";
            s.investigateTimer = 2.0;
          }
        }
      }

      if (anyAlert) {
        state.alertMeter = Math.min(100, state.alertMeter + dt * 28);
      } else if (anySuspicious) {
        state.alertMeter = Math.min(100, state.alertMeter + dt * 8);
      } else {
        state.alertMeter = Math.max(0, state.alertMeter - dt * 14);
      }

      if (state.alertMeter >= 100 && !state.gameOver) {
        state.gameOver = true;
        playMarimbaTone(130.81, 0.2, 0.28);
        showHudNotice("DETECTED BY SENTRY! Press R or Enter to retry", "#f87171");
      }
    } else {
      state.alertMeter = 0;
    }

    // Advance environmental percussion rhythm (BPM beat cycle)
    const prevBeat = Math.floor(state.elapsed * (state.bpm / 60) - dt * (state.bpm / 60));
    const currBeatFloat = state.elapsed * (state.bpm / 60);
    const currBeat = Math.floor(currBeatFloat);
    state.beatPhase = currBeatFloat - currBeat;
    if (currBeat > prevBeat) {
      state.beatCount = currBeat;
      state.beatIndex = currBeat % 4;
      state.beatFlash = 1;
      if (state.level >= 2 && state.beatIndex === 0) {
        const patterns = ["both", "A", "B", "A", "both", "B"];
        state.dampenerTarget = patterns[Math.floor(Math.random() * patterns.length)];
      } else if (state.level < 2) {
        state.dampenerTarget = "both";
      }
      playPercussionBeat(state.beatIndex === 0);
    }
    state.beatFlash = Math.max(0, state.beatFlash - dt * 3.5);
    state.timingFlash = Math.max(0, state.timingFlash - dt * 2.2);
    state.dampenerClampFlash = Math.max(0, state.dampenerClampFlash - dt * 2.8);

    // Update off-beat acoustic dampener hazard state (disabled in Level 1)
    if (!state.dampenersEnabled) {
      state.dampenerState = "safe";
    } else if (state.beatPhase >= 0.34 && state.beatPhase <= 0.66) {
      state.dampenerState = "active";
    } else if (state.beatPhase >= 0.24 && state.beatPhase <= 0.76) {
      state.dampenerState = "warning";
    } else {
      state.dampenerState = "safe";
    }

    // Smoothly initialize & move player avatar between stations
    if (layout) {
      const targetAnchor = getStationAnchor(layout, state.activeStationIndex);
      if (!state.playerInitialized) {
        state.playerX = targetAnchor.x;
        state.playerY = targetAnchor.y;
        state.playerInitialized = true;
      }

      // Keyboard navigation between stations (A/D or Left/Right)
      if (input.keyboard.wasPressed("KeyA") || input.keyboard.wasPressed("ArrowLeft")) {
        state.activeStationIndex = Math.max(0, state.activeStationIndex - 1);
        state.playerBob = 1;
        state.tutorialSteps.movedStation = true;
      }
      if (input.keyboard.wasPressed("KeyD") || input.keyboard.wasPressed("ArrowRight")) {
        state.activeStationIndex = Math.min(2, state.activeStationIndex + 1);
        state.playerBob = 1;
        state.tutorialSteps.movedStation = true;
      }

      const activeAnchor = getStationAnchor(layout, state.activeStationIndex);
      const followRate = 1 - Math.exp(-10 * dt);
      state.playerX += (activeAnchor.x - state.playerX) * followRate;
      state.playerY += (activeAnchor.y - state.playerY) * followRate;
      resolveCollisions(layout, dt);

      // Keyboard elevation adjustment for the active station
      const adjustSpeed = 42;
      if (state.activeStationIndex === 0) {
        if (input.keyboard.isDown("KeyW") || input.keyboard.isDown("ArrowUp")) {
          state.nodeElevations.A = Math.min(100, state.nodeElevations.A + adjustSpeed * dt);
        }
        if (input.keyboard.isDown("KeyS") || input.keyboard.isDown("ArrowDown")) {
          state.nodeElevations.A = Math.max(0, state.nodeElevations.A - adjustSpeed * dt);
        }
      } else if (state.activeStationIndex === 2) {
        if (input.keyboard.isDown("KeyW") || input.keyboard.isDown("ArrowUp")) {
          state.nodeElevations.B = Math.min(100, state.nodeElevations.B + adjustSpeed * dt);
        }
        if (input.keyboard.isDown("KeyS") || input.keyboard.isDown("ArrowDown")) {
          state.nodeElevations.B = Math.max(0, state.nodeElevations.B - adjustSpeed * dt);
        }
      } else {
        // At center station, W/S still tune Node A and ArrowUp/ArrowDown tune Node B
        if (input.keyboard.isDown("KeyW")) {
          state.nodeElevations.A = Math.min(100, state.nodeElevations.A + adjustSpeed * dt);
        }
        if (input.keyboard.isDown("KeyS")) {
          state.nodeElevations.A = Math.max(0, state.nodeElevations.A - adjustSpeed * dt);
        }
        if (input.keyboard.isDown("ArrowUp")) {
          state.nodeElevations.B = Math.min(100, state.nodeElevations.B + adjustSpeed * dt);
        }
        if (input.keyboard.isDown("ArrowDown")) {
          state.nodeElevations.B = Math.max(0, state.nodeElevations.B - adjustSpeed * dt);
        }
      }

      // Keyboard interaction (E, Enter, or Space)
      if (
        input.keyboard.wasPressed("Space") ||
        input.keyboard.wasPressed("KeyE") ||
        input.keyboard.wasPressed("Enter")
      ) {
        triggerStationInteraction(layout, state.activeStationIndex);
      }
    }

    // Smooth visual interpolation for node elevations
    const elevEase = 1 - Math.exp(-12 * dt);
    state.displayElevations.A += (state.nodeElevations.A - state.displayElevations.A) * elevEase;
    state.displayElevations.B += (state.nodeElevations.B - state.displayElevations.B) * elevEase;
    state.playerBob = Math.max(0, state.playerBob - dt * 4);
    state.interactFlash = Math.max(0, state.interactFlash - dt * 2.5);

    // Hover detection for hypsometer nodes
    state.hoveredNode = null;
    if (layout && input.mouse.inside) {
      for (const node of layout.nodes) {
        const ny = getNodeY(node, state.displayElevations[node.id]);
        const dx = input.mouse.x - node.stationX;
        const dy = input.mouse.y - ny;
        if (Math.hypot(dx, dy) <= 28 * layout.scale) {
          state.hoveredNode = node.id;
          break;
        }
      }
    }

    // Hover detection for interactive barometric boiler tubes
    state.hoveredBoiler = null;
    if (layout && input.mouse.inside && layout.boilers) {
      for (const b of layout.boilers) {
        const t = b.tube;
        const pad = 16 * layout.scale;
        if (
          input.mouse.x >= t.x - t.w * 0.5 - pad &&
          input.mouse.x <= t.x + t.w * 0.5 + pad &&
          input.mouse.y >= t.topY &&
          input.mouse.y <= t.bottomY + 12 * layout.scale
        ) {
          state.hoveredBoiler = b.id;
          break;
        }
      }
    }

    // Boil & cool barometric tubes (hold Q/R, hold B at node, or hold mouse on tube)
    const heatA =
      input.keyboard.isDown("KeyQ") ||
      (input.keyboard.isDown("KeyB") && state.activeStationIndex === 0) ||
      (input.mouse.isDown(0) && state.hoveredBoiler === "A");
    const heatB =
      input.keyboard.isDown("KeyR") ||
      (input.keyboard.isDown("KeyB") && state.activeStationIndex === 2) ||
      (input.mouse.isDown(0) && state.hoveredBoiler === "B");

    state.activeBoilingId = heatA ? "A" : heatB ? "B" : null;

    for (const [id, heating] of [["A", heatA], ["B", heatB]]) {
      const rate = heating ? 44 : -14;
      state.boilerHeat[id] = Math.max(0, Math.min(100, state.boilerHeat[id] + rate * dt));
      // Map heat (0-100) + node elevation offset to live barometric pressure (90-108 kPa)
      const elevOffset = (100 - state.nodeElevations[id]) * 0.04;
      const targetPressure = 91.5 + (state.boilerHeat[id] / 100) * 14.2 + elevOffset;
      state.boilerPressure[id] += (targetPressure - state.boilerPressure[id]) * (1 - Math.exp(-3.2 * dt));

      // Gently nudge connected elevation reading while actively boiling
      if (heating && state.boilerHeat[id] > 55) {
        const boost = (state.boilerHeat[id] - 55) * 0.12 * dt;
        state.nodeElevations[id] = Math.min(100, state.nodeElevations[id] + boost);
      }

    if (state.level === 1 && !state.tutorialSteps.boiledTube && state.boilerHeat[id] > 42) {
      state.tutorialSteps.boiledTube = true;
    }
      const nowBoiling = state.boilerHeat[id] > 48;
      if (nowBoiling && !state.wasBoiling[id]) {
        playPressureCue(true);
        showHudNotice(`BOILER ${id} PRESSURIZING · ${state.boilerPressure[id].toFixed(1)} kPa`, id === "A" ? "#68d6e0" : "#f4ad52");
        if (layout && layout.boilers) {
          const b = layout.boilers.find((item) => item.id === id);
          if (b) spawnParticles(b.tube.x, b.tube.topY - 6 * layout.scale, 10, "#e2f5ff", 55, -70);
        }
      }
      state.wasBoiling[id] = nowBoiling;

      // Spawn rising boil bubbles when hot
      const bubbles = state.boilerBubbles[id];
      if (state.boilerHeat[id] > 32 && Math.random() < (state.boilerHeat[id] / 100) * 0.55) {
        bubbles.push({
          xOff: (Math.random() - 0.5) * 0.65,
          progress: 0,
          speed: 0.45 + Math.random() * 0.65,
          r: 1.4 + Math.random() * 2.2,
        });
      }
      for (let i = bubbles.length - 1; i >= 0; i--) {
        bubbles[i].progress += bubbles[i].speed * dt;
        if (bubbles[i].progress >= 1) {
          bubbles.splice(i, 1);
        }
      }
    }

    // Compute live hypsometric elevation difference from connected node pressures
    const pressureDiff = Math.abs(state.boilerPressure.A - state.boilerPressure.B);
    state.measuredDelta = Math.round(pressureDiff * 8.5);
    const inTargetBand = Math.abs(state.measuredDelta - state.targetDelta) <= 4;

    if (inTargetBand) {
      state.lockProgress = Math.min(1, state.lockProgress + dt * 0.55);
      if (state.lockProgress >= 1) {
        submitMeasurementCheck();
      }
    } else {
      state.lockProgress = Math.max(0, state.lockProgress - dt * 0.35);
    }

    state.checkFlash = Math.max(0, state.checkFlash - dt * 1.6);

    // Hub hover & C key instant check
    state.hubHovered = false;
    if (layout && input.mouse.inside) {
      const hw = 92 * layout.scale;
      const hh = 34 * layout.scale;
      if (
        input.mouse.x >= layout.hub.x - hw &&
        input.mouse.x <= layout.hub.x + hw &&
        input.mouse.y >= layout.hub.y - hh &&
        input.mouse.y <= layout.hub.y + hh
      ) {
        state.hubHovered = true;
      }
    }
    if (input.keyboard.wasPressed("KeyC") || (input.mouse.wasPressed(0) && state.hubHovered)) {
      submitMeasurementCheck();
    }

    // Hover & drag detection for adjustable mallet stations
    state.hoveredStation = null;
    if (layout && input.mouse.inside) {
      for (const st of layout.malletStations) {
        const hitPad = 24 * layout.scale;
        if (
          input.mouse.x >= st.x - hitPad &&
          input.mouse.x <= st.x + hitPad &&
          input.mouse.y >= st.topY - hitPad * 0.6 &&
          input.mouse.y <= st.bottomY + hitPad * 0.6
        ) {
          state.hoveredStation = st.id;
          break;
        }
      }
    }

    if (input.mouse.wasPressed(0) && state.hoveredStation && layout) {
      state.draggingStation = state.hoveredStation;
      state.activeStationIndex = state.hoveredStation === "A" ? 0 : 2;
      state.interactFlash = 0.6;
    } else if (input.mouse.wasPressed(0) && state.hoveredNode && layout) {
      const idx = state.hoveredNode === "A" ? 0 : 2;
      state.activeStationIndex = idx;
      triggerStationInteraction(layout, idx);
    }
    if (!input.mouse.isDown(0)) {
      state.draggingStation = null;
    }

    if (state.draggingStation && layout) {
      const st = layout.malletStations.find((s) => s.id === state.draggingStation);
      if (st) {
        const t = (st.bottomY - input.mouse.y) / Math.max(1, st.bottomY - st.topY);
        state.nodeElevations[st.id] = Math.round(Math.max(0, Math.min(100, t * 100)) * 10) / 10;
        const p = getPitchForElevation(state.nodeElevations[st.id]);
        if (state.lastPitchIndex[st.id] !== p.index) {
          state.lastPitchIndex[st.id] = p.index;
          state.malletStrikes[st.id] = 0.7;
          playMarimbaTone(p.freq, st.id === "A" ? 0.85 : 1.1, 0.14);
        }
      }
    }

    // Detect marimba bar hover for tactile visual response
    state.hoveredBarIndex = -1;
    if (input.mouse.inside && layout && !state.draggingStation) {
      for (const bar of layout.marimba.bars) {
        if (
          input.mouse.x >= bar.x - 2 &&
          input.mouse.x <= bar.x + bar.w + 2 &&
          input.mouse.y >= bar.y - 6 &&
          input.mouse.y <= bar.y + bar.h + 10
        ) {
          state.hoveredBarIndex = bar.index;
          break;
        }
      }
    }

    // Decay bar resonance energies, mallet striker swings, network pulse & floating feedback
    for (let i = 0; i < state.barEnergies.length; i++) {
      state.barEnergies[i] = Math.max(0, state.barEnergies[i] - dt * 2.1);
    }
    state.malletStrikes.A = Math.max(0, state.malletStrikes.A - dt * 3.8);
    state.malletStrikes.B = Math.max(0, state.malletStrikes.B - dt * 3.8);
    state.networkPulse = Math.max(0, state.networkPulse - dt * 1.4);

    for (let i = state.networkPulses.length - 1; i >= 0; i--) {
      state.networkPulses[i].progress += state.networkPulses[i].speed * dt;
      if (state.networkPulses[i].progress >= 1) {
        state.networkPulses.splice(i, 1);
      }
    }

    for (let i = state.feedbacks.length - 1; i >= 0; i--) {
      state.feedbacks[i].life -= dt * 0.95;
      state.feedbacks[i].y -= 24 * dt;
      if (state.feedbacks[i].life <= 0) {
        state.feedbacks.splice(i, 1);
      }
    }

    // Update FX particles & HUD toast notification
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= p.decay * dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.985;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      }
    }

    if (state.hudNotice) {
      state.hudNotice.life -= dt * 0.45;
      if (state.hudNotice.life <= 0) {
        state.hudNotice = null;
      }
    }

    // Acoustic ripple on click
    if (input.mouse.wasPressed(0) && !state.draggingStation && !state.hoveredNode) {
      if (state.hoveredBarIndex >= 0 && layout) {
        state.barEnergies[state.hoveredBarIndex] = 1;
        state.activeStationIndex = 1;
        const barFreq = MARIMBA_BAR_FREQS[state.hoveredBarIndex] || 392;
        playMarimbaTone(barFreq, 1.0, 0.24);
        emitNetworkPulse(state.hoveredBarIndex < CONFIG.marimbaBarCount / 2 ? "A" : "B");
        addFeedback(
          input.mouse.x,
          input.mouse.y - 18 * layout.scale,
          `♪ ${Math.round(barFreq)} Hz`,
          "#ffe09a"
        );
      }
      state.ripples.push({
        x: input.mouse.x,
        y: input.mouse.y,
        life: 1,
        isBar: state.hoveredBarIndex >= 0,
      });
    }

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      state.ripples[i].life -= dt * 1.45;
      if (state.ripples[i].life <= 0) {
        state.ripples.splice(i, 1);
      }
    }

    // Drift atmospheric dust motes upward through overhead light cone
    const w = viewport.width;
    const h = viewport.height;
    for (const m of motes) {
      m.x += (m.vx + Math.sin(state.elapsed * 0.6 + m.phase) * 5) * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = h * 0.86;
        m.x = Math.random() * w;
      }
      if (m.x < -10) m.x = w + 10;
      if (m.x > w + 10) m.x = -10;
    }
  }

  function drawDynamicBackAtmosphere(L) {
    const { cx, scale } = L;
    const t = state.elapsed;

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    // 1. Soft flickering warm halos on amphitheater sconces
    for (const sc of L.sconces) {
      const flicker = 0.88 + Math.sin(t * 3.1 + sc.phase) * 0.08 + Math.sin(t * 7.3 + sc.phase) * 0.04;
      const r = sc.r * (2.6 + flicker * 0.5);
      const grad = ctx.createRadialGradient(sc.x, sc.y, 1, sc.x, sc.y, r);
      grad.addColorStop(0, `rgba(255, 204, 128, ${0.42 * flicker})`);
      grad.addColorStop(0.42, `rgba(222, 134, 62, ${0.14 * flicker})`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Volumetric overhead moonlight/stage light shafts
    const sway = Math.sin(t * 0.25) * 14 * scale;
    const beamGrad = ctx.createLinearGradient(cx, 0, cx, L.stageFrontY + 40 * scale);
    beamGrad.addColorStop(0, "rgba(155, 198, 245, 0.14)");
    beamGrad.addColorStop(0.55, "rgba(220, 186, 136, 0.07)");
    beamGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 110 * scale, 0);
    ctx.lineTo(cx + 110 * scale, 0);
    ctx.lineTo(cx + L.stageWidth * 0.48 + sway, L.stageFrontY + 35 * scale);
    ctx.lineTo(cx - L.stageWidth * 0.48 + sway, L.stageFrontY + 35 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawDynamicFrontAtmosphere(L) {
    const { cx, scale } = L;
    const t = state.elapsed;

    // Warm golden uplight wash onto marimba stage & subtle gong shimmer
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const stageGlow = ctx.createRadialGradient(
      cx,
      L.stageCenterY - 22 * scale,
      10,
      cx,
      L.stageCenterY - 12 * scale,
      L.stageWidth * 0.42
    );
    stageGlow.addColorStop(0, "rgba(248, 184, 98, 0.14)");
    stageGlow.addColorStop(0.58, "rgba(218, 138, 66, 0.05)");
    stageGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = stageGlow;
    ctx.beginPath();
    ctx.arc(cx, L.stageCenterY - 16 * scale, L.stageWidth * 0.42, 0, Math.PI * 2);
    ctx.fill();

    const g = L.instruments.gong;
    const gongPulse = 0.08 + 0.07 * Math.sin(t * 1.4);
    const gongGlow = ctx.createRadialGradient(g.x, g.y - 60 * g.s, 4, g.x, g.y - 60 * g.s, 54 * g.s);
    gongGlow.addColorStop(0, `rgba(255, 212, 132, ${gongPulse})`);
    gongGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gongGlow;
    ctx.beginPath();
    ctx.arc(g.x, g.y - 60 * g.s, 54 * g.s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Drifting acoustic dust motes illuminated across the amphitheater
    for (const m of motes) {
      const distFromCenter = Math.abs(m.x - cx) / (L.w * 0.52);
      const visibility = Math.max(0.12, 1 - distFromCenter * 0.72);
      const twinkle = 0.7 + 0.3 * Math.sin(t * 1.8 + m.phase);
      ctx.fillStyle = m.warm
        ? `rgba(245, 206, 138, ${m.alpha * visibility * twinkle})`
        : `rgba(176, 214, 248, ${m.alpha * visibility * twinkle})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawDynamicBarometricTubes(L) {
    const t = state.elapsed;
    const { scale } = L;
    const mouseFactor = input.mouse.inside ? (1 - input.mouse.y / Math.max(1, L.h)) - 0.5 : 0;

    for (const tube of L.tubes) {
      const h = tube.bottomY - tube.topY;
      const glassW = tube.w * 0.46;
      const glassX = tube.x - glassW * 0.5;
      const glassTop = tube.topY + h * 0.14;
      const glassH = h * 0.72;

      const isCyan = tube.fluid === "cyan";
      const boilerMatch = L.boilers && L.boilers.find((b) => b.tube === tube);
      const heatRatio = boilerMatch ? state.boilerHeat[boilerMatch.id] / 100 : null;
      const level = Math.max(
        0.16,
        Math.min(
          0.92,
          heatRatio !== null
            ? 0.22 + heatRatio * 0.66 + Math.sin(t * (2.5 + heatRatio * 6) + tube.phase) * (0.015 + heatRatio * 0.02)
            : 0.5 + Math.sin(t * 0.9 + tube.phase) * 0.22 + Math.sin(t * 1.9 + tube.phase * 0.7) * 0.06 + mouseFactor * 0.22
        )
      );
      const fluidH = glassH * level;
      const fluidY = glassTop + glassH - fluidH;

      const fGrad = ctx.createLinearGradient(0, fluidY, 0, glassTop + glassH);
      if (isCyan) {
        fGrad.addColorStop(0, "#b8f8ff");
        fGrad.addColorStop(0.28, "#4ecad6");
        fGrad.addColorStop(1, "#184f5c");
      } else {
        fGrad.addColorStop(0, "#ffe8a3");
        fGrad.addColorStop(0.28, "#e69e42");
        fGrad.addColorStop(1, "#6c3312");
      }

      ctx.save();
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.roundRect(glassX + 1, fluidY, Math.max(2, glassW - 2), fluidH, glassW * 0.45);
      ctx.fill();

      // Glowing meniscus bead
      ctx.fillStyle = isCyan ? "rgba(148, 246, 255, 0.85)" : "rgba(255, 224, 146, 0.85)";
      ctx.beginPath();
      ctx.ellipse(tube.x, fluidY + 1, glassW * 0.46, 2.2 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animated pressure dial needle if gauge exists
      if (tube.hasGauge) {
        const gr = Math.max(7, 10 * scale);
        const gy = tube.topY + h * 0.52;
        const ang = -Math.PI * 0.5 + (level - 0.5) * 2.1;
        ctx.strokeStyle = "#8a2216";
        ctx.lineWidth = Math.max(1, 1.3 * scale);
        ctx.beginPath();
        ctx.moveTo(tube.x, gy);
        ctx.lineTo(tube.x + Math.cos(ang) * gr * 0.65, gy + Math.sin(ang) * gr * 0.65);
        ctx.stroke();
        ctx.fillStyle = "#2b1d12";
        ctx.beginPath();
        ctx.arc(tube.x, gy, 1.8 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawDynamicMeasurementShafts(L) {
    const t = state.elapsed;
    const { scale } = L;

    for (const shaft of L.shafts) {
      const pad = Math.max(4, shaft.w * 0.14);
      const ix = shaft.x + pad;
      const iw = shaft.w - pad * 2;
      const iy = shaft.y + 16 * scale;
      const ih = shaft.h - 32 * scale;

      let level;
      if (shaft.tier === "inner") {
        const nodeId = shaft.side < 0 ? "A" : "B";
        level = Math.max(0, Math.min(1, state.nodeElevations[nodeId] / 100));
      } else {
        level = Math.max(0.12, Math.min(0.88, 0.52 + Math.sin(t * 0.72 + shaft.basePhase) * 0.14));
      }
      const needleY = iy + ih * (1 - level);
      const isCyan = shaft.color === "cyan";

      ctx.save();
      // Subtle luminous column beneath the sliding indicator
      const colGrad = ctx.createLinearGradient(0, needleY, 0, iy + ih);
      if (isCyan) {
        colGrad.addColorStop(0, "rgba(110, 224, 234, 0.42)");
        colGrad.addColorStop(1, "rgba(38, 118, 138, 0.06)");
      } else {
        colGrad.addColorStop(0, "rgba(244, 186, 98, 0.4)");
        colGrad.addColorStop(1, "rgba(156, 88, 36, 0.05)");
      }
      ctx.fillStyle = colGrad;
      ctx.fillRect(ix + iw * 0.25, needleY, iw * 0.5, iy + ih - needleY);

      // Target elevation bracket on the inner gameplay shafts
      if (shaft.tier === "inner") {
        const targetY = iy + ih * (1 - state.targetElevation / 100);
        ctx.strokeStyle = "rgba(128, 240, 178, 0.7)";
        ctx.lineWidth = 1.6 * scale;
        ctx.beginPath();
        ctx.moveTo(shaft.x - 6 * scale, targetY);
        ctx.lineTo(shaft.x + shaft.w + 6 * scale, targetY);
        ctx.stroke();
      }

      // Sliding brass indicator crossbar & glowing plumb bob
      ctx.fillStyle = isCyan ? "#9beff7" : "#f5cf84";
      ctx.fillRect(ix + 1, needleY - 1.5 * scale, iw - 2, 3 * scale);

      // Side pointer triangles
      ctx.fillStyle = PALETTE.brassLight;
      ctx.beginPath();
      ctx.moveTo(shaft.x - 4 * scale, needleY - 4 * scale);
      ctx.lineTo(shaft.x + 5 * scale, needleY);
      ctx.lineTo(shaft.x - 4 * scale, needleY + 4 * scale);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(shaft.x + shaft.w + 4 * scale, needleY - 4 * scale);
      ctx.lineTo(shaft.x + shaft.w - 5 * scale, needleY);
      ctx.lineTo(shaft.x + shaft.w + 4 * scale, needleY + 4 * scale);
      ctx.closePath();
      ctx.fill();

      // Tiny luminous aura on the indicator bob
      ctx.globalCompositeOperation = "screen";
      const glow = ctx.createRadialGradient(shaft.x + shaft.w * 0.5, needleY, 1, shaft.x + shaft.w * 0.5, needleY, 22 * scale);
      glow.addColorStop(0, isCyan ? "rgba(104, 214, 224, 0.55)" : "rgba(244, 173, 82, 0.55)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(shaft.x + shaft.w * 0.5, needleY, 22 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Single-Screen Gameplay Layout Overlays (Network, Nodes, Mallet Stations, Zone)
  // ---------------------------------------------------------------------------
  function drawInteractiveBoilers(L) {
    if (!L.boilers) return;
    const { scale } = L;
    const t = state.elapsed;

    for (const b of L.boilers) {
      const tube = b.tube;
      const heat = state.boilerHeat[b.id];
      const pressure = state.boilerPressure[b.id];
      const boiling = heat > 48;
      const isHovered = state.hoveredBoiler === b.id;
      const h = tube.bottomY - tube.topY;
      const glassW = tube.w * 0.46;
      const glassTop = tube.topY + h * 0.14;
      const glassH = h * 0.72;
      const heatRatio = heat / 100;
      const level = Math.max(0.22, Math.min(0.92, 0.22 + heatRatio * 0.66));
      const fluidY = glassTop + glassH * (1 - level);

      ctx.save();

      // Luminous connector line linking boiler pressure reading to its hypsometer node
      const nodeY = getNodeY(b.node, state.displayElevations[b.id]);
      ctx.strokeStyle = boiling ? `${b.color}cc` : `${b.color}55`;
      ctx.lineWidth = (boiling ? 2.2 : 1.3) * scale;
      ctx.setLineDash([4 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(tube.x, fluidY);
      ctx.lineTo(b.node.stationX, nodeY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Rising boiling bubbles inside the glass column
      for (const bub of state.boilerBubbles[b.id]) {
        const bx = tube.x + bub.xOff * glassW;
        const by = glassTop + glassH - bub.progress * (glassTop + glassH - fluidY);
        ctx.fillStyle = `rgba(255, 250, 232, ${0.75 * (1 - bub.progress * 0.5)})`;
        ctx.beginPath();
        ctx.arc(bx, by, bub.r * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Burner flame glow beneath tube when heated
      if (heat > 12) {
        const flameR = (10 + heatRatio * 18 + Math.sin(t * 14 + (b.id === "A" ? 0 : 2)) * 3) * scale;
        const flameY = tube.bottomY - 6 * scale;
        ctx.globalCompositeOperation = "screen";
        const fGrad = ctx.createRadialGradient(tube.x, flameY, 1, tube.x, flameY, flameR);
        fGrad.addColorStop(0, boiling ? "rgba(130, 238, 255, 0.9)" : "rgba(255, 204, 112, 0.8)");
        fGrad.addColorStop(0.45, "rgba(244, 128, 48, 0.5)");
        fGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(tube.x, flameY, flameR, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }

      // Crisp boiler readout badge above the tube cap
      const badgeW = 84 * scale;
      const badgeH = 38 * scale;
      const bx = tube.x - badgeW * 0.5;
      const by = tube.topY - badgeH - 18 * scale;

      ctx.fillStyle = "rgba(10, 12, 18, 0.88)";
      ctx.strokeStyle = isHovered || boiling ? b.color : "rgba(217, 164, 91, 0.45)";
      ctx.lineWidth = (isHovered || boiling ? 1.8 : 1.2) * scale;
      ctx.beginPath();
      ctx.roundRect(bx, by, badgeW, badgeH, 6 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = boiling ? "#9ff3fa" : b.color;
      ctx.font = `700 ${Math.max(8, Math.round(9.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(boiling ? `${b.label} · BOIL` : `${b.label} (${b.keyHint})`, tube.x, by + 11 * scale);
      ctx.fillStyle = "#f3ece2";
      ctx.font = `600 ${Math.max(9, Math.round(10.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(`${pressure.toFixed(1)} kPa`, tube.x, by + 26 * scale);

      ctx.restore();
    }
  }

  function drawMeasurementNetworkAndNodes(L) {
    const { scale, nodes, hub } = L;
    const nodeA = nodes[0];
    const nodeB = nodes[1];
    const elevA = state.nodeElevations.A;
    const elevB = state.nodeElevations.B;
    const ay = getNodeY(nodeA, elevA);
    const by = getNodeY(nodeB, elevB);
    const delta = Math.abs(elevA - elevB);
    const synced = delta <= 4;
    const linkColor = synced ? "#6ee7b7" : "#d9a45b";
    const t = state.elapsed;

    ctx.save();

    // Soft dashed horizontal sightlines projecting from each node for visual comparison
    ctx.setLineDash([5 * scale, 6 * scale]);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "rgba(104, 214, 224, 0.36)";
    ctx.beginPath();
    ctx.moveTo(nodeA.stationX + 18 * scale, ay);
    ctx.lineTo(hub.x - 16 * scale, ay);
    ctx.stroke();

    ctx.strokeStyle = "rgba(244, 173, 82, 0.36)";
    ctx.beginPath();
    ctx.moveTo(nodeB.stationX - 18 * scale, by);
    ctx.lineTo(hub.x + 16 * scale, by);
    ctx.stroke();
    ctx.setLineDash([]);

    // Curved measurement network conduits linking Node A <-> Central Hub <-> Node B
    const drawConduit = (x0, y0, cx1, cy1, x1, y1) => {
      ctx.strokeStyle = synced ? "rgba(110, 231, 183, 0.25)" : "rgba(217, 164, 91, 0.22)";
      ctx.lineWidth = 6 * scale;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx1, cy1, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = linkColor;
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx1, cy1, x1, y1);
      ctx.stroke();
    };

    const aCtrlX = (nodeA.stationX + hub.x) * 0.5;
    const aCtrlY = Math.min(ay, hub.y) - 34 * scale;
    const bCtrlX = (nodeB.stationX + hub.x) * 0.5;
    const bCtrlY = Math.min(by, hub.y) - 34 * scale;

    drawConduit(nodeA.stationX, ay, aCtrlX, aCtrlY, hub.x, hub.y);
    drawConduit(nodeB.stationX, by, bCtrlX, bCtrlY, hub.x, hub.y);

    // Ambient flowing signal beads along the network
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.32 + i / 3) % 1;
      const evalQuad = (x0, y0, cx1, cy1, x1, y1, u) => {
        const inv = 1 - u;
        return {
          x: inv * inv * x0 + 2 * inv * u * cx1 + u * u * x1,
          y: inv * inv * y0 + 2 * inv * u * cy1 + u * u * y1,
        };
      };
      const pa = evalQuad(nodeA.stationX, ay, aCtrlX, aCtrlY, hub.x, hub.y, p);
      const pb = evalQuad(nodeB.stationX, by, bCtrlX, bCtrlY, hub.x, hub.y, p);
      ctx.fillStyle = linkColor;
      ctx.beginPath();
      ctx.arc(pa.x, pa.y, 2.6 * scale, 0, Math.PI * 2);
      ctx.arc(pb.x, pb.y, 2.6 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active click/Spacebar calibration pulses traveling to the hub
    for (const pulse of state.networkPulses) {
      const u = pulse.progress;
      const isA = pulse.from === "A";
      const sx = isA ? nodeA.stationX : nodeB.stationX;
      const sy = isA ? ay : by;
      const cx1 = isA ? aCtrlX : bCtrlX;
      const cy1 = isA ? aCtrlY : bCtrlY;
      const inv = 1 - u;
      const px = inv * inv * sx + 2 * inv * u * cx1 + u * u * hub.x;
      const py = inv * inv * sy + 2 * inv * u * cy1 + u * u * hub.y;

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px, py, 4.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Central network comparator hub with hypsometer measurement progress
    const inBand = Math.abs(state.measuredDelta - state.targetDelta) <= 4;
    const hubW = 196 * scale;
    const hubH = 68 * scale;
    const shakeX =
      state.checkResult === "incorrect" && state.checkFlash > 0
        ? Math.sin(state.elapsed * 55) * state.checkFlash * 5 * scale
        : 0;
    const hx = hub.x + shakeX;

    ctx.fillStyle = "rgba(10, 12, 18, 0.9)";
    ctx.strokeStyle =
      state.checkResult === "incorrect" && state.checkFlash > 0.15
        ? "#f87171"
        : inBand || (state.checkResult === "correct" && state.checkFlash > 0.15)
        ? "#6ee7b7"
        : state.hubHovered
        ? "#ffe09a"
        : "rgba(217, 164, 91, 0.65)";
    ctx.lineWidth = (inBand || state.hubHovered ? 2.2 : 1.6) * scale;
    ctx.beginPath();
    ctx.roundRect(hx - hubW * 0.5, hub.y - hubH * 0.5, hubW, hubH, 10 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = inBand ? "#86efac" : "#f1cf8a";
    ctx.font = `700 ${Math.max(9.5, Math.round(11 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillText(
      `Δ ${state.measuredDelta} m / TARGET ${state.targetDelta} m`,
      hx,
      hub.y - 18 * scale
    );
    ctx.fillStyle = "rgba(243, 236, 226, 0.78)";
    ctx.font = `500 ${Math.max(8.5, Math.round(9.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillText(
      `RND ${state.round}  ·  SCORE ${state.score}  ·  [C: CHECK]`,
      hx,
      hub.y - 1 * scale
    );

    // Measurement lock-in progress bar
    const barW = hubW - 28 * scale;
    const barH = 8 * scale;
    const barX = hx - barW * 0.5;
    const barY = hub.y + 14 * scale;
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4 * scale);
    ctx.fill();

    const accuracy = Math.max(0, 1 - Math.abs(state.measuredDelta - state.targetDelta) / 40);
    const fillRatio = inBand ? Math.max(accuracy, state.lockProgress) : accuracy;
    ctx.fillStyle = inBand ? "#6ee7b7" : "#d9a45b";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW * fillRatio, barH, 4 * scale);
    ctx.fill();

    // Compact environmental rhythm bar & timing window indicator below hub
    const rW = 196 * scale;
    const rH = 26 * scale;
    const rx = hx - rW * 0.5;
    const ry = hub.y + hubH * 0.5 + 8 * scale;
    const distToBeat = Math.min(state.beatPhase, 1 - state.beatPhase);
    const inPerfect = distToBeat <= 0.14;

    ctx.fillStyle = "rgba(10, 12, 18, 0.84)";
    ctx.strokeStyle = inPerfect ? "rgba(110, 231, 183, 0.85)" : "rgba(217, 164, 91, 0.4)";
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rW, rH, 7 * scale);
    ctx.fill();
    ctx.stroke();

    // 4 beat pulse dots
    for (let i = 0; i < 4; i++) {
      const bx = rx + 20 * scale + i * 16 * scale;
      const by = ry + rH * 0.5;
      const active = i === state.beatIndex;
      const r = (active ? 4.8 + state.beatFlash * 2 : 3.2) * scale;
      ctx.fillStyle = active
        ? i === 0
          ? "#6ee7b7"
          : "#ffe09a"
        : "rgba(243, 236, 226, 0.22)";
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sweeping timing needle + center sweet spot
    const trackX = rx + 88 * scale;
    const trackW = rW - 142 * scale;
    const trackY = ry + rH * 0.5;
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(trackX, trackY);
    ctx.lineTo(trackX + trackW, trackY);
    ctx.stroke();

    // Center timing sweet-spot zone (SAFE) + flanking UNSAFE dampener zones
    ctx.fillStyle = "rgba(248, 113, 113, 0.35)";
    ctx.fillRect(trackX, trackY - 5 * scale, trackW * 0.32, 10 * scale);
    ctx.fillRect(trackX + trackW * 0.68, trackY - 5 * scale, trackW * 0.32, 10 * scale);
    ctx.fillStyle = inPerfect ? "rgba(110, 231, 183, 0.65)" : "rgba(110, 231, 183, 0.3)";
    ctx.fillRect(trackX + trackW * 0.34, trackY - 5 * scale, trackW * 0.32, 10 * scale);

    // Beat marker gliding toward sweet spot
    const normPhase = ((state.beatPhase + 0.5) % 1);
    const markerX = trackX + normPhase * trackW;
    ctx.fillStyle =
      state.dampenerState === "active"
        ? "#f87171"
        : state.dampenerState === "warning"
        ? "#fbbf24"
        : "#6ee7b7";
    ctx.beginPath();
    ctx.arc(markerX, trackY, 3.8 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Streak & safe/unsafe indicator readout
    ctx.textAlign = "right";
    ctx.fillStyle =
      state.dampenerState === "active"
        ? "#f87171"
        : state.dampenerState === "warning"
        ? "#fbbf24"
        : "#86efac";
    ctx.font = `700 ${Math.max(8, Math.round(8.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillText(
      state.dampenerState === "active" ? "UNSAFE" : `SAFE x${state.streak}`,
      rx + rW - 10 * scale,
      trackY + 0.5
    );

    // Draw the two hypsometer node cores & elevation indicator tags
    for (const node of nodes) {
      const elev = state.nodeElevations[node.id];
      const ny = node.id === "A" ? ay : by;
      const pulseR = (17 + Math.sin(t * 2.6 + (node.id === "A" ? 0 : 1.4)) * 2 + state.networkPulse * 5) * scale;

      // Outer luminous ring + off-beat acoustic dampener hazard ring
      ctx.strokeStyle = synced ? "rgba(110, 231, 183, 0.55)" : `${node.color}88`;
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.arc(node.stationX, ny, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      const nodeTargeted = state.dampenerTarget === "both" || state.dampenerTarget === node.id;
      if (nodeTargeted && (state.dampenerState === "warning" || state.dampenerState === "active")) {
        const isAct = state.dampenerState === "active";
        const dr = (isAct ? 25 + state.dampenerClampFlash * 6 : 29 + Math.sin(t * 20) * 2) * scale;
        ctx.save();
        ctx.strokeStyle = isAct ? "rgba(248, 113, 113, 0.92)" : "rgba(251, 191, 36, 0.85)";
        ctx.lineWidth = (isAct ? 3.2 : 2) * scale;
        ctx.setLineDash(isAct ? [] : [6 * scale, 5 * scale]);
        ctx.beginPath();
        ctx.arc(node.stationX, ny, dr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (isAct) {
          ctx.fillStyle = "rgba(248, 113, 113, 0.16)";
          ctx.beginPath();
          ctx.arc(node.stationX, ny, dr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Solid brass node housing
      ctx.fillStyle = "#14131a";
      ctx.strokeStyle = node.accent;
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.arc(node.stationX, ny, 12 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = synced ? "#6ee7b7" : node.color;
      ctx.beginPath();
      ctx.arc(node.stationX, ny, 5 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Node letter inside / beside badge
      const isLeft = node.id === "A";
      const badgeW = 74 * scale;
      const badgeH = 34 * scale;
      const bx = isLeft
        ? node.stationX - 24 * scale - badgeW
        : node.stationX + 24 * scale;
      const byBadge = ny - badgeH * 0.5;

      ctx.fillStyle = "rgba(10, 12, 18, 0.82)";
      ctx.strokeStyle = `${node.color}99`;
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      ctx.roundRect(bx, byBadge, badgeW, badgeH, 6 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = node.accent;
      ctx.font = `700 ${Math.max(8, Math.round(9.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(node.label, bx + badgeW * 0.5, byBadge + 11 * scale);
      ctx.fillStyle = "#f3ece2";
      ctx.font = `600 ${Math.max(9, Math.round(11 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(`${Math.round(elev)} m`, bx + badgeW * 0.5, byBadge + 24 * scale);
    }

    ctx.restore();
  }

  function drawPlayerInteractionArea(L) {
    const { scale, interactionArea: ia } = L;
    const t = state.elapsed;
    const corner = 16 * scale;
    const glowAlpha = 0.42 + Math.sin(t * 2.1) * 0.1 + state.networkPulse * 0.3;

    ctx.save();

    // Subtle highlighted perimeter glow
    ctx.strokeStyle = `rgba(217, 164, 91, ${glowAlpha * 0.42})`;
    ctx.lineWidth = 1.2 * scale;
    ctx.setLineDash([7 * scale, 6 * scale]);
    ctx.beginPath();
    ctx.roundRect(ia.x, ia.y, ia.w, ia.h, 10 * scale);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp brass corner brackets
    ctx.strokeStyle = `rgba(241, 207, 138, ${Math.min(1, glowAlpha + 0.25)})`;
    ctx.lineWidth = 2.4 * scale;
    const corners = [
      [ia.x, ia.y, 1, 1],
      [ia.x + ia.w, ia.y, -1, 1],
      [ia.x, ia.y + ia.h, 1, -1],
      [ia.x + ia.w, ia.y + ia.h, -1, -1],
    ];
    for (const [cx0, cy0, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx0 + dx * corner, cy0);
      ctx.lineTo(cx0, cy0);
      ctx.lineTo(cx0, cy0 + dy * corner);
      ctx.stroke();
    }

    // Small crisp zone caption beneath the interaction frame
    const capText = "PLAYER INTERACTION AREA  ·  CLICK BARS OR PRESS SPACE";
    ctx.font = `600 ${Math.max(8, Math.round(9.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    const capW = ctx.measureText(capText).width + 18 * scale;
    const capH = 18 * scale;
    const capX = ia.cx - capW * 0.5;
    const capY = ia.y + ia.h + 6 * scale;

    ctx.fillStyle = "rgba(10, 12, 18, 0.78)";
    ctx.strokeStyle = "rgba(217, 164, 91, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(capX, capY, capW, capH, 4 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f1cf8a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(capText, ia.cx, capY + capH * 0.5);

    ctx.restore();
  }

  function drawMalletStations(L) {
    const { scale, malletStations } = L;

    for (const st of malletStations) {
      const elev = state.nodeElevations[st.id];
      const hy = getStationHandleY(st, elev);
      const pitch = getPitchForElevation(elev);
      const strike = state.malletStrikes[st.id] || 0;
      const isHovered = state.hoveredStation === st.id;
      const isDragging = state.draggingStation === st.id;
      const active = isHovered || isDragging;

      ctx.save();

      // Station housing rail
      ctx.fillStyle = "rgba(12, 11, 16, 0.86)";
      ctx.strokeStyle = active || strike > 0.1 ? pitch.color : "rgba(217, 164, 91, 0.45)";
      ctx.lineWidth = (active || strike > 0.1 ? 2 : 1.4) * scale;
      ctx.beginPath();
      ctx.roundRect(st.x - 10 * scale, st.topY - 10 * scale, 20 * scale, st.bottomY - st.topY + 20 * scale, 10 * scale);
      ctx.fill();
      ctx.stroke();

      // Pitch-stop notches along the rail
      const outDir = st.id === "A" ? -1 : 1;
      for (let i = 0; i < PITCH_STOPS.length; i++) {
        const stopT = i / (PITCH_STOPS.length - 1);
        const sy = st.bottomY - stopT * (st.bottomY - st.topY);
        const isCurrent = i === pitch.index;
        ctx.strokeStyle = isCurrent ? PITCH_STOPS[i].color : "rgba(243, 236, 226, 0.22)";
        ctx.lineWidth = (isCurrent ? 2.2 : 1) * scale;
        ctx.beginPath();
        ctx.moveTo(st.x + outDir * 11 * scale, sy);
        ctx.lineTo(st.x + outDir * (isCurrent ? 19 : 15) * scale, sy);
        ctx.stroke();

        if (isCurrent) {
          ctx.fillStyle = PITCH_STOPS[i].color;
          ctx.font = `700 ${Math.max(8, Math.round(9.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
          ctx.textAlign = outDir < 0 ? "right" : "left";
          ctx.textBaseline = "middle";
          ctx.fillText(PITCH_STOPS[i].note, st.x + outDir * 23 * scale, sy);
        }
      }

      // Center slide track
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.moveTo(st.x, st.topY);
      ctx.lineTo(st.x, st.bottomY);
      ctx.stroke();

      // Active filled portion from bottom to mallet handle
      ctx.strokeStyle = pitch.color;
      ctx.lineWidth = 3.5 * scale;
      ctx.beginPath();
      ctx.moveTo(st.x, st.bottomY);
      ctx.lineTo(st.x, hy);
      ctx.stroke();

      // Adjustable mallet handle carriage
      ctx.fillStyle = active || strike > 0.2 ? "#fff0c2" : pitch.color;
      ctx.strokeStyle = "#14100d";
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.roundRect(st.x - 15 * scale, hy - 7 * scale, 30 * scale, 14 * scale, 6 * scale);
      ctx.fill();
      ctx.stroke();

      // Animated mallet striker arm swinging inward when activated
      const dir = st.id === "A" ? 1 : -1;
      const swingAngle = strike * 0.42 * dir;
      ctx.save();
      ctx.translate(st.x + dir * 15 * scale, hy);
      ctx.rotate(swingAngle);
      ctx.strokeStyle = "#d9c2a0";
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(dir * 12 * scale, -10 * scale);
      ctx.stroke();

      if (strike > 0.05) {
        ctx.fillStyle = `${pitch.color}88`;
        ctx.beginPath();
        ctx.arc(dir * 13 * scale, -11 * scale, (7 + strike * 9) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = pitch.color;
      ctx.beginPath();
      ctx.arc(dir * 13 * scale, -11 * scale, 4.6 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Station label & keyboard hint below rail
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = active ? "#ffe29f" : "rgba(243, 236, 226, 0.85)";
      ctx.font = `700 ${Math.max(8, Math.round(9.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(st.label, st.x, st.bottomY + 14 * scale);
      ctx.fillStyle = "rgba(185, 170, 151, 0.78)";
      ctx.font = `500 ${Math.max(7, Math.round(8.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(st.keysHint, st.x, st.bottomY + 26 * scale);

      ctx.restore();
    }
  }

  function drawDynamicMarimbaBars(L) {
    const { scale, marimba } = L;
    const t = state.elapsed;

    for (const bar of marimba.bars) {
      const energy = state.barEnergies[bar.index] || 0;
      const isHovered = state.hoveredBarIndex === bar.index;
      const vibration = energy > 0 ? Math.sin(t * 58) * energy * 1.8 * scale : 0;
      const lift = isHovered ? -3.5 * scale : 0;
      const by = bar.y + lift + vibration;

      ctx.save();
      // Drop shadow onto deck rail
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.beginPath();
      ctx.roundRect(bar.x + 1, bar.y + 4 * scale, bar.w, bar.h, 4 * scale);
      ctx.fill();

      // Rosewood tone bar body
      const bGrad = ctx.createLinearGradient(bar.x, by, bar.x, by + bar.h);
      bGrad.addColorStop(0, isHovered || energy > 0.1 ? "#f0b974" : bar.color);
      bGrad.addColorStop(0.5, bar.color);
      bGrad.addColorStop(1, "#2f150f");
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.roundRect(bar.x, by, bar.w, bar.h, 4 * scale);
      ctx.fill();

      // Glossy top bevel edge
      ctx.strokeStyle = isHovered || energy > 0.15
        ? "rgba(255, 232, 184, 0.9)"
        : "rgba(248, 214, 174, 0.28)";
      ctx.lineWidth = isHovered ? 1.8 : 1;
      ctx.stroke();

      // Subtle cord node pins
      ctx.fillStyle = "rgba(22, 12, 8, 0.65)";
      ctx.beginPath();
      ctx.arc(bar.x + bar.w * 0.5, by + bar.h * 0.24, 1.5 * scale, 0, Math.PI * 2);
      ctx.arc(bar.x + bar.w * 0.5, by + bar.h * 0.76, 1.5 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Glow when struck
      if (energy > 0.02) {
        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = `rgba(255, 204, 120, ${energy * 0.45})`;
        ctx.beginPath();
        ctx.roundRect(bar.x - 2, by - 2, bar.w + 4, bar.h + 4, 6 * scale);
        ctx.fill();
      }
      ctx.restore();
    }

    // Two resting rosewood/yarn mallets angled cleanly on the right end of the marimba
    const lastBar = marimba.bars[marimba.bars.length - 2];
    if (lastBar) {
      ctx.save();
      ctx.translate(lastBar.x + lastBar.w * 0.6, lastBar.y + lastBar.h * 0.45);
      for (const ang of [-0.52, -0.3]) {
        ctx.save();
        ctx.rotate(ang);
        ctx.strokeStyle = "#d9c2a0";
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.moveTo(0, 26 * scale);
        ctx.lineTo(0, -14 * scale);
        ctx.stroke();
        ctx.fillStyle = "#c95b3b";
        ctx.beginPath();
        ctx.ellipse(0, -16 * scale, 5.2 * scale, 6.2 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawDynamicLanternGlows(L) {
    const t = state.elapsed;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const ln of L.lanterns) {
      const flicker = 0.9 + Math.sin(t * 4.2 + ln.phase) * 0.07 + Math.sin(t * 9.1 + ln.phase) * 0.03;
      const gx = ln.x;
      const gy = ln.y - 42 * ln.scale;
      const gr = 74 * ln.scale * flicker;

      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
      grad.addColorStop(0, `rgba(255, 206, 126, ${0.52 * flicker})`);
      grad.addColorStop(0.35, `rgba(232, 146, 62, ${0.2 * flicker})`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();

      // Warm pool spilled onto the stone walkway edges
      const pool = ctx.createRadialGradient(ln.x - ln.side * 16 * ln.scale, ln.y + 2, 2, ln.x - ln.side * 14 * ln.scale, ln.y + 4, 62 * ln.scale);
      pool.addColorStop(0, `rgba(244, 174, 88, ${0.18 * flicker})`);
      pool.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(ln.x - ln.side * 14 * ln.scale, ln.y + 4, 62 * ln.scale, 18 * ln.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayerAvatarAndFeedback(L) {
    const { scale } = L;
    const anchor = getStationAnchor(L, state.activeStationIndex);
    const bobOffset = Math.sin(state.playerBob * Math.PI) * -6 * scale + Math.sin(state.elapsed * 3.2) * 2 * scale;
    const px = state.playerX;
    const py = state.playerY + bobOffset;

    ctx.save();

    // Grounded active-station glow
    ctx.globalCompositeOperation = "screen";
    const glowR = (30 + state.interactFlash * 16) * scale;
    const glow = ctx.createRadialGradient(px, state.playerY + 4 * scale, 2, px, state.playerY + 4 * scale, glowR);
    glow.addColorStop(0, `rgba(255, 224, 148, ${0.42 + state.interactFlash * 0.35})`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(px, state.playerY + 4 * scale, glowR, glowR * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Diamond brass player focus indicator
    ctx.save();
    ctx.translate(px, py);
    const r = (9 + state.interactFlash * 3) * scale;
    ctx.fillStyle = state.playerInSentryCone
      ? "#f87171"
      : state.interactFlash > 0.2
      ? "#fff4cf"
      : "#f1cf8a";
    ctx.strokeStyle = "#18120e";
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.78, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.78, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Floating interaction feedback labels
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${Math.max(10, Math.round(11.5 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    for (const fb of state.feedbacks) {
      ctx.globalAlpha = Math.max(0, Math.min(1, fb.life));
      ctx.fillStyle = fb.color;
      ctx.fillText(fb.text, fb.x, fb.y);
    }
    ctx.restore();

    // Bottom-center compact control prompt for active station
    ctx.save();
    const prompt = `${anchor.label}  ·  A/D: Switch Station  ·  W/S: Adjust  ·  E / Space: Interact`;
    ctx.font = `500 ${Math.max(9, Math.round(11 * scale))}px ui-monospace, SFMono-Regular, monospace`;
    const pw = Math.min(L.w - 32, ctx.measureText(prompt).width + 24);
    const ph = 26;
    const bx = L.cx - pw * 0.5;
    const by = L.h - ph - 14;
    ctx.fillStyle = "rgba(10, 12, 18, 0.78)";
    ctx.strokeStyle = "rgba(217, 164, 91, 0.42)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, pw, ph, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(243, 236, 226, 0.88)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(prompt, L.cx, by + ph * 0.5, pw - 16);
    ctx.restore();
  }

  function drawLevel2AdvancedNetwork(L) {
    if (state.level < 2 || !L.outerNodes) return;
    const { scale, nodes, outerNodes, cx, walkwayTopY, walkwayBottomY, walkwayTopHalf, walkwayBottomHalf } = L;
    const t = state.elapsed;

    ctx.save();
    // Extended walkway perspective chevrons for deeper central aisle feel
    for (let i = 1; i <= 5; i++) {
      const p = Math.pow(i / 5.5, 1.32);
      const y = walkwayTopY + (walkwayBottomY - walkwayTopY) * p;
      const hw = (walkwayTopHalf + (walkwayBottomHalf - walkwayTopHalf) * p) * 0.28;
      ctx.strokeStyle = `rgba(241, 207, 138, ${0.14 + (1 - p) * 0.14})`;
      ctx.lineWidth = 1.4 * scale;
      ctx.beginPath();
      ctx.moveTo(cx - hw, y + 6 * scale);
      ctx.lineTo(cx, y - 4 * scale);
      ctx.lineTo(cx + hw, y + 6 * scale);
      ctx.stroke();
    }

    // Connected outer hypsometer nodes (C -> A, D -> B) on the additional vertical shafts
    const pairs = [
      { outer: outerNodes[0], inner: nodes[0], innerElev: state.displayElevations.A, phase: 0.4 },
      { outer: outerNodes[1], inner: nodes[1], innerElev: state.displayElevations.B, phase: 2.2 },
    ];
    for (const pair of pairs) {
      const o = pair.outer;
      const iNode = pair.inner;
      const outerElev = Math.max(12, Math.min(92, pair.innerElev + Math.sin(t * 0.72 + pair.phase) * 14));
      const oy = getNodeY(o, outerElev);
      const iy = getNodeY(iNode, pair.innerElev);

      // Telemetry arc linking outer shaft node to inner shaft node
      ctx.strokeStyle = `${o.color}66`;
      ctx.lineWidth = 1.8 * scale;
      ctx.setLineDash([4 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(o.stationX, oy);
      ctx.quadraticCurveTo((o.stationX + iNode.stationX) * 0.5, Math.min(oy, iy) - 24 * scale, iNode.stationX, iy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Outer node core housing
      ctx.fillStyle = "#14131a";
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.arc(o.stationX, oy, 10 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.arc(o.stationX, oy, 4 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Compact outer node label
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = o.accent;
      ctx.font = `700 ${Math.max(8, Math.round(9 * scale))}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(`${o.label} ${Math.round(outerElev)}m`, o.stationX, oy - 14 * scale);
    }
    ctx.restore();
  }

  function drawSentriesOnWalkway(L) {
    const { cx, scale, walkwayTopY, walkwayBottomY, walkwayTopHalf, walkwayBottomHalf } = L;

    for (const s of state.sentries) {
      const p = Math.pow(s.t, 1.32);
      const y = walkwayTopY + (walkwayBottomY - walkwayTopY) * p;
      const hw = walkwayTopHalf + (walkwayBottomHalf - walkwayTopHalf) * p;
      const x = cx + s.lane * hw;
      const gs = (0.72 + p * 0.56) * scale;
      const sweep = Math.sin(s.scanPhase) * 18 * gs;

      const isAlert = s.aiState === "alert";
      const isSusp = s.aiState === "suspicious";
      const coneColor = isAlert
        ? "rgba(248, 113, 113, 0.34)"
        : isSusp
        ? "rgba(251, 191, 36, 0.28)"
        : "rgba(241, 207, 138, 0.18)";

      ctx.save();
      ctx.fillStyle = coneColor;
      ctx.beginPath();
      ctx.moveTo(x, y - 28 * gs);
      ctx.lineTo(x - 36 * gs + sweep, y - 92 * gs);
      ctx.lineTo(x + 36 * gs + sweep, y - 92 * gs);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      ctx.beginPath();
      ctx.ellipse(x, y + 2 * gs, 14 * gs, 5 * gs, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isAlert ? "#5c1f24" : "#222430";
      ctx.beginPath();
      ctx.roundRect(x - 10 * gs, y - 34 * gs, 20 * gs, 34 * gs, [6 * gs, 6 * gs, 3 * gs, 3 * gs]);
      ctx.fill();
      ctx.strokeStyle = isAlert ? "#f87171" : isSusp ? "#fbbf24" : "#b98442";
      ctx.lineWidth = 1.4 * gs;
      ctx.stroke();

      ctx.fillStyle = isAlert ? "#f87171" : isSusp ? "#fbbf24" : "#d9a45b";
      ctx.beginPath();
      ctx.arc(x, y - 40 * gs, 7 * gs, 0, Math.PI * 2);
      ctx.fill();

      if (isAlert || isSusp) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isAlert ? "#f87171" : "#fbbf24";
        ctx.font = `800 ${Math.round(15 * gs)}px ui-monospace, SFMono-Regular, monospace`;
        ctx.fillText(isAlert ? "!" : "?", x, y - 58 * gs);
      }
      ctx.restore();
    }
  }

  function drawRipplesAndReticle() {
    // Glowing effect particles (sparks, steam, celebration bursts)
    ctx.save();
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const r of state.ripples) {
      const radius = 10 + (1 - r.life) * (r.isBar ? 78 : 52);
      ctx.strokeStyle = r.isBar
        ? `rgba(255, 214, 134, ${r.life * 0.85})`
        : `rgba(217, 164, 91, ${r.life * 0.65})`;
      ctx.lineWidth = r.isBar ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (!input.mouse.inside) {
      return;
    }

    const { x, y } = input.mouse;
    const arm = 9;
    ctx.strokeStyle = state.hoveredBarIndex >= 0 ? "#ffe0a0" : "rgba(217, 164, 91, 0.72)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, input.mouse.isDown(0) ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.moveTo(x - arm, y);
    ctx.lineTo(x - 5.5, y);
    ctx.moveTo(x + 5.5, y);
    ctx.lineTo(x + arm, y);
    ctx.moveTo(x, y - arm);
    ctx.lineTo(x, y - 5.5);
    ctx.moveTo(x, y + 5.5);
    ctx.lineTo(x, y + arm);
    ctx.stroke();
  }

  function drawHud(w, h) {
    const pad = 16;

    // Refined atmospheric title crest in top-left
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(243, 236, 226, 0.88)";
    ctx.font = `600 14px system-ui, -apple-system, sans-serif`;
    ctx.fillText(CONFIG.title, pad, pad);

    const activeNodeName =
      state.activeStationIndex === 0 ? "NODE A" : state.activeStationIndex === 2 ? "NODE B" : "MARIMBA";
    ctx.fillStyle = "rgba(217, 164, 91, 0.72)";
    ctx.font = `500 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillText(
      state.paused
        ? "PAUSED  ·  P / Esc to resume"
        : `LVL ${state.level}  ·  ${activeNodeName}  ·  P: Pause  ·  M: ${state.muted ? "Muted" : "Sound"}`,
      pad,
      pad + 19
    );

    // Optional top-center HUD notification toast
    if (state.hudNotice) {
      ctx.save();
      const alpha = Math.min(1, state.hudNotice.life * 2.2);
      ctx.globalAlpha = alpha;
      ctx.font = `700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      const tw = Math.min(w - pad * 2, ctx.measureText(state.hudNotice.text).width + 28);
      const th = 30;
      const tx = w * 0.5 - tw * 0.5;
      const ty = pad + (1 - alpha) * -8;
      ctx.fillStyle = "rgba(10, 12, 18, 0.9)";
      ctx.strokeStyle = state.hudNotice.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = state.hudNotice.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.hudNotice.text, w * 0.5, ty + th * 0.5, tw - 16);
      ctx.restore();
    }

    // Level 1 on-screen instructional checklist card
    if (state.level === 1 && !state.gameOver && !state.paused) {
      const gx = pad;
      const gy = pad + 44;
      const gw = 236;
      const gh = 96;
      ctx.fillStyle = "rgba(10, 12, 18, 0.84)";
      ctx.strokeStyle = "rgba(217, 164, 91, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(gx, gy, gw, gh, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f1cf8a";
      ctx.font = `700 10.5px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText("LEVEL 1 · INTRODUCTORY GUIDE", gx + 12, gy + 14);

      const steps = [
        { done: state.tutorialSteps.movedStation, text: "A/D: Switch mallet stations" },
        { done: state.tutorialSteps.playedMallet, text: "W/S + Space: Pitch & strike" },
        { done: state.tutorialSteps.boiledTube, text: "Hold Q/R: Boil barometric tube" },
        { done: state.tutorialSteps.measuredDelta, text: "C / Click hub: Lock target Δ" },
      ];
      ctx.font = `500 10px ui-monospace, SFMono-Regular, monospace`;
      steps.forEach((st, i) => {
        ctx.fillStyle = st.done ? "#6ee7b7" : "rgba(243, 236, 226, 0.82)";
        ctx.fillText(`${st.done ? "✓" : "○"} ${st.text}`, gx + 12, gy + 34 + i * 16);
      });
    }

    // Top-right sound level & sentry alert meter (or Level 1 calm status pill)
    const meterW = 148;
    const meterX = w - meterW - pad;
    const meterY = pad;
    ctx.fillStyle = "rgba(10, 12, 18, 0.82)";
    ctx.strokeStyle = state.alertMeter > 60 ? "#f87171" : "rgba(217, 164, 91, 0.4)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, meterW, 44, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `700 9.5px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillStyle = state.soundLevel > 75 ? "#f87171" : "#f1cf8a";
    ctx.fillText(`SOUND ${Math.round(state.soundLevel)}%`, meterX + 10, meterY + 11);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(meterX + 76, meterY + 8, 62, 6);
    ctx.fillStyle = state.soundLevel > 75 ? "#f87171" : state.soundLevel > 45 ? "#fbbf24" : "#6ee7b7";
    ctx.fillRect(meterX + 76, meterY + 8, 62 * (state.soundLevel / 100), 6);

    ctx.fillStyle = state.alertMeter > 60 ? "#f87171" : "rgba(243, 236, 226, 0.78)";
    ctx.fillText(`ALERT ${Math.round(state.alertMeter)}%`, meterX + 10, meterY + 30);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(meterX + 76, meterY + 27, 62, 6);
    ctx.fillStyle = state.alertMeter > 60 ? "#f87171" : state.alertMeter > 25 ? "#fbbf24" : "#6ee7b7";
    ctx.fillRect(meterX + 76, meterY + 27, 62 * (state.alertMeter / 100), 6);

    if (state.inMenu) {
      ctx.fillStyle = "rgba(6, 8, 14, 0.62)";
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = PALETTE.cream;
      ctx.font = `800 42px system-ui, -apple-system, sans-serif`;
      ctx.fillText("MARIMBA HYPSOMETER", w * 0.5, h * 0.39);
      ctx.fillStyle = "#d9a45b";
      ctx.font = `500 14px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText("Calibrate barometric nodes · Sync with the rhythm · Evade sentries", w * 0.5, h * 0.46);

      const bw = 200;
      const bh = 46;
      const bx = w * 0.5 - bw * 0.5;
      const by = h * 0.54;
      ctx.fillStyle = "#2b1d12";
      ctx.strokeStyle = "#f1cf8a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff4cf";
      ctx.font = `700 16px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText("PLAY →", w * 0.5, by + bh * 0.5);
    } else if (state.levelComplete && !state.gameOver) {
      ctx.fillStyle = "rgba(8, 16, 16, 0.78)";
      ctx.fillRect(0, 0, w, h);
      const pulse = 1 + Math.sin(state.elapsed * 4) * 0.04;
      ctx.save();
      ctx.translate(w * 0.5, h * 0.41);
      ctx.scale(pulse, pulse);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#6ee7b7";
      ctx.font = `800 36px system-ui, -apple-system, sans-serif`;
      ctx.fillText("LEVEL 1 COMPLETE!", 0, 0);
      ctx.restore();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = PALETTE.cream;
      ctx.font = `500 15px system-ui, -apple-system, sans-serif`;
      ctx.fillText(`Both hypsometer nodes calibrated  ·  Score: ${state.score}`, w * 0.5, h * 0.49);

      // Interactive Continue to Level 2 button
      const bw = 220;
      const bh = 42;
      const bx = w * 0.5 - bw * 0.5;
      const by = h * 0.56;
      ctx.fillStyle = "#144038";
      ctx.strokeStyle = "#6ee7b7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ecfdf5";
      ctx.font = `700 14px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText("CONTINUE TO LEVEL 2 →", w * 0.5, by + bh * 0.5);
    } else if (state.gameOver) {
      ctx.fillStyle = "rgba(18, 6, 8, 0.76)";
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f87171";
      ctx.font = `800 34px system-ui, -apple-system, sans-serif`;
      ctx.fillText("DETECTED BY SENTRY", w * 0.5, h * 0.44);
      ctx.fillStyle = PALETTE.cream;
      ctx.font = `600 16px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(`ROUND ${state.round}  ·  SCORE ${state.score}  ·  STREAK x${state.streak}`, w * 0.5, h * 0.51);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `500 14px system-ui, -apple-system, sans-serif`;
      ctx.fillText("Press R, Enter, or Click to Restart", w * 0.5, h * 0.57);
    } else if (state.paused) {
      ctx.fillStyle = "rgba(6, 7, 12, 0.42)";
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = PALETTE.cream;
      ctx.font = `700 28px system-ui, -apple-system, sans-serif`;
      ctx.fillText("PAUSED", w * 0.5, h * 0.48);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `400 14px system-ui, -apple-system, sans-serif`;
      ctx.fillText("Press P or Esc to resume", w * 0.5, h * 0.53);
    }

    // Optional live diagnostics strip toggled with H
    if (state.showDiagnostics) {
      ctx.font = `500 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.textBaseline = "middle";

      const statusText = `${Math.round(w)}×${Math.round(h)}  |  ${state.fps} FPS  |  ${
        state.paused ? "PAUSED" : "RUNNING"
      }`;
      const statusW = ctx.measureText(statusText).width + 24;
      ctx.fillStyle = PALETTE.panel;
      ctx.strokeStyle = "rgba(217, 164, 91, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(w - statusW - pad, pad, statusW, 30, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.cream;
      ctx.textAlign = "right";
      ctx.fillText(statusText, w - pad - 12, pad + 15);

      const activeKeys = Array.from(input.keyboard.down).join(", ") || "none";
      const mouseLabel = input.mouse.inside
        ? `${Math.round(input.mouse.x)}, ${Math.round(input.mouse.y)}`
        : "outside";
      const barLabel = state.hoveredBarIndex >= 0 ? `#${state.hoveredBarIndex + 1}` : "none";
      const inputText = `Mouse: ${mouseLabel}   Bar: ${barLabel}   Keys: ${activeKeys}`;
      const inputW = Math.min(w - pad * 2, ctx.measureText(inputText).width + 24);
      ctx.fillStyle = PALETTE.panel;
      ctx.beginPath();
      ctx.roundRect(pad, h - 46, inputW, 30, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.muted;
      ctx.textAlign = "left";
      ctx.fillText(inputText, pad + 12, h - 31, inputW - 24);
    }

    ctx.restore();
  }

  function render() {
    const w = viewport.width;
    const h = viewport.height;
    if (!layout) return;

    ctx.clearRect(0, 0, w, h);

    // 1. Cached back architecture (sky, tiered amphitheater, tube/shaft housings)
    ctx.drawImage(bgCanvas, 0, 0, w, h);

    // 2. Animated background instruments & upper atmosphere (strictly behind stage/wings)
    drawDynamicBarometricTubes(layout);
    drawDynamicMeasurementShafts(layout);
    drawInteractiveBoilers(layout);
    drawDynamicBackAtmosphere(layout);

    // 3. Cached foreground stage (walkway, wooden marimba platform, decorative percussion, lantern stands)
    ctx.drawImage(fgCanvas, 0, 0, w, h);

    // 4. Dynamic foreground polish (marimba bars, gameplay layout, glowing lanterns, motes, ripples & HUD)
    drawDynamicMarimbaBars(layout);
    drawPlayerInteractionArea(layout);
    drawMalletStations(layout);
    drawMeasurementNetworkAndNodes(layout);
    drawLevel2AdvancedNetwork(layout);
    if (state.sentriesEnabled) {
      drawSentriesOnWalkway(layout);
    }
    drawPlayerAvatarAndFeedback(layout);
    drawDynamicLanternGlows(layout);
    drawDynamicFrontAtmosphere(layout);
    drawRipplesAndReticle();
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
