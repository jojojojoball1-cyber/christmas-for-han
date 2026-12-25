/**
 * ============================================================
 * 《江海冬夜》3D 星尘冷杉与水面镜影渲染引擎（Canvas 2D）
 * ============================================================
 * 特性：
 * - 自适应 DPR（上限 2），全屏丝滑 60fps
 * - 分层雪松轮廓粒子 + 双螺旋流光星尘 + 内部烛光暖核
 * - 树顶几何八芒星 + 23 颗 3D 玻璃挂饰球（按 Z 深度精确命中检测）
 * - 树底「江海夜水」镜面倒影 + 极光幕帘（aurora 主题） + 景深飘雪
 * - 心愿流光飞星轨迹与可点击专属白金心愿星
 */
(function () {
  "use strict";

  const THEMES = {
    pine: {
      skyTop: "#050d0f",
      skyMid: "#0a1c1f",
      skyBottom: "#061114",
      waterTop: "#071417",
      waterBottom: "#03090b",
      needleColors: ["#1e4d46", "#2c6b5d", "#3d8270", "#549b82", "#88b39a"],
      ribbonColors: ["#f3dba6", "#e8c988", "#cfa057", "#fff1cf"],
      starCore: "#fff5dc",
      starGlow: "rgba(232, 201, 136, 0.48)",
      coreGlow: "rgba(220, 178, 102, 0.16)",
      reflectTint: "rgba(232, 201, 136, 0.22)",
      snowColor: "235, 240, 236",
      aurora: false,
      ornamentPalettes: {
        gold: { light: "#fff3d1", mid: "#dfb86f", dark: "#7d5620", rim: "rgba(255,232,175,0.65)" },
        pearl: { light: "#ffffff", mid: "#ddd7c9", dark: "#787a7c", rim: "rgba(244,240,230,0.62)" },
        crimson: { light: "#f2a7b0", mid: "#a63144", dark: "#4b101a", rim: "rgba(235,140,152,0.58)" }
      }
    },
    aurora: {
      skyTop: "#040a14",
      skyMid: "#081728",
      skyBottom: "#05101d",
      waterTop: "#061322",
      waterBottom: "#030811",
      needleColors: ["#1f5266", "#2c7a82", "#3da39a", "#65c2b6", "#a8dfd9"],
      ribbonColors: ["#e6f3f2", "#a8e6dc", "#84c9e8", "#f3ebd4"],
      starCore: "#f5fcff",
      starGlow: "rgba(154, 224, 230, 0.52)",
      coreGlow: "rgba(92, 198, 186, 0.16)",
      reflectTint: "rgba(130, 215, 210, 0.22)",
      snowColor: "225, 242, 250",
      aurora: true,
      ornamentPalettes: {
        gold: { light: "#fdf6e3", mid: "#d7c99e", dark: "#6c6143", rim: "rgba(242,232,196,0.65)" },
        pearl: { light: "#ffffff", mid: "#c7e2ea", dark: "#4e6d7d", rim: "rgba(210,238,248,0.65)" },
        crimson: { light: "#e8b4c8", mid: "#8f4a6b", dark: "#3f1c30", rim: "rgba(220,160,185,0.55)" }
      }
    },
    candle: {
      skyTop: "#0e0807",
      skyMid: "#1e120e",
      skyBottom: "#120b08",
      waterTop: "#140c09",
      waterBottom: "#090504",
      needleColors: ["#2d3e2f", "#3e523a", "#5c5938", "#8f7141", "#c59d5e"],
      ribbonColors: ["#ffe5b5", "#f0b96b", "#d98945", "#fff4dc"],
      starCore: "#fff2d4",
      starGlow: "rgba(240, 185, 107, 0.56)",
      coreGlow: "rgba(232, 152, 74, 0.20)",
      reflectTint: "rgba(240, 178, 100, 0.24)",
      snowColor: "248, 232, 210",
      aurora: false,
      ornamentPalettes: {
        gold: { light: "#fff5da", mid: "#eab25e", dark: "#854e16", rim: "rgba(255,220,152,0.7)" },
        pearl: { light: "#fffdf8", mid: "#e2d1be", dark: "#7a6655", rim: "rgba(248,232,212,0.62)" },
        crimson: { light: "#f39e9e", mid: "#ad323f", dark: "#4e1118", rim: "rgba(240,138,142,0.6)" }
      }
    }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  // 稳定伪随机，让粒子构图每次一致而精致
  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  class TreeEngine {
    constructor(canvas, options) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.options = options || {};
      this.ornamentData = this.options.ornaments || [];
      this.onSelectOrnament = this.options.onSelectOrnament || function () {};
      this.onSelectWish = this.options.onSelectWish || function () {};
      this.onHoverChange = this.options.onHoverChange || function () {};

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.themeId = "pine";
      this.theme = THEMES.pine;

      this.reducedMotion =
        window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // 摄像机与交互状态
      this.angle = 0.25;
      this.velAngle = 0;
      this.zoom = 1.0;
      this.targetZoom = 1.0;
      this.isDragging = false;
      this.dragMoved = 0;
      this.lastX = 0;
      this.lastY = 0;
      this.downX = 0;
      this.downY = 0;
      this.pointerX = -999;
      this.pointerY = -999;
      this.pointerInside = false;

      // 点亮进度（0 = 序幕暗夜微光，1 = 完整点亮）
      this.ignited = false;
      this.igniteStart = 0;
      this.igniteProgress = 0;

      // 已点亮（打开阅读过）的挂饰 ID 集合
      this.openedIds = new Set(this.options.openedIds || []);
      this.activeOrnamentId = null;

      // 用户许愿星
      this.wishes = [];
      this.flyingWishes = [];

      // 粒子与交互对象
      this.bgStars = [];
      this.needles = [];
      this.ribbon = [];
      this.ornaments = [];
      this.snow = [];
      this.sparkles = [];
      this.trail = [];
      this.projectedHitTargets = [];
      this.hoveredTarget = null;

      this.time = 0;
      this.lastFrame = 0;
      this.rafId = null;
      this.isCompact = this.width < 720;

      this._initScene();
      this._initWishes(this.options.initialWishes || []);
      this._handleResize();
      this._bindEvents();
      this._startLoop();
    }

    _initScene() {
      const rng = createRng(20261225);

      // 背景微星
      this.bgStars = [];
      for (let i = 0; i < 120; i++) {
        this.bgStars.push({
          x: rng(),
          y: rng() * 0.72,
          r: 0.45 + rng() * 1.15,
          phase: rng() * Math.PI * 2,
          speed: 0.4 + rng() * 1.1,
          alpha: 0.16 + rng() * 0.55
        });
      }

      // 分层雪松树体松针粒子（920 颗）
      // 树局部坐标系：y = 0 为树顶，y = 1 为树底
      this.needles = [];
      const tiers = 7;
      for (let i = 0; i < 920; i++) {
        const u = Math.pow(rng(), 0.74); // 越往下粒子越多
        const y = u;
        const tierWave = Math.sin(u * tiers * Math.PI * 2 - Math.PI * 0.4) * 0.042 * (0.25 + u * 0.75);
        const maxR = (0.018 + Math.pow(u, 0.92) * 0.42 + tierWave) * (0.88 + rng() * 0.2);
        const shell = 0.55 + Math.pow(rng(), 0.55) * 0.45;
        const r = maxR * shell;
        const theta = rng() * Math.PI * 2;
        this.needles.push({
          y,
          r,
          theta,
          size: 0.8 + rng() * 1.75,
          colorIdx: Math.floor(rng() * 5),
          twinklePhase: rng() * Math.PI * 2,
          twinkleSpeed: 0.7 + rng() * 1.8,
          isWarmTip: rng() < 0.08
        });
      }

      // 双螺旋流光丝带粒子（620 颗）
      this.ribbon = [];
      const turns = 6.2;
      for (let i = 0; i < 620; i++) {
        const strand = i % 2;
        const t = i / 620;
        const y = 0.03 + t * 0.93;
        const tierWave = Math.sin(y * tiers * Math.PI * 2 - Math.PI * 0.4) * 0.035 * y;
        const baseR = 0.028 + Math.pow(y, 0.94) * 0.41 + tierWave;
        const jitterR = (rng() - 0.5) * 0.028;
        const jitterY = (rng() - 0.5) * 0.016;
        const theta = t * Math.PI * 2 * turns + strand * Math.PI + (rng() - 0.5) * 0.14;
        this.ribbon.push({
          y: clamp(y + jitterY, 0.02, 0.98),
          r: Math.max(0.01, baseR + jitterR),
          theta,
          t,
          size: 0.95 + rng() * 2.1,
          colorIdx: Math.floor(rng() * 4),
          phase: rng() * Math.PI * 2,
          speed: 1.2 + rng() * 2.4
        });
      }

      // 23 颗可交互玻璃挂饰球 —— 按黄金角均匀螺旋分布，错落自然
      this.ornaments = [];
      const goldenAngle = 2.399963229728653;
      const count = this.ornamentData.length;
      for (let i = 0; i < count; i++) {
        const item = this.ornamentData[i];
        const frac = count > 1 ? i / (count - 1) : 0.5;
        const y = 0.14 + frac * 0.76;
        const tierWave = Math.sin(y * tiers * Math.PI * 2 - Math.PI * 0.4) * 0.036 * y;
        const r = 0.032 + Math.pow(y, 0.92) * 0.41 + tierWave + 0.024;
        const theta = i * goldenAngle + 0.35;
        this.ornaments.push({
          kind: "ornament",
          data: item,
          y,
          r,
          theta,
          bobPhase: i * 0.7,
          baseRadius: 7.4 + (i % 3) * 0.85
        });
      }

      // 景深飘雪
      this.snow = [];
      for (let i = 0; i < 68; i++) {
        const depth = 0.35 + rng() * 0.9;
        this.snow.push({
          x: rng(),
          y: rng(),
          depth,
          r: 0.7 + depth * 1.65,
          speedY: 0.012 + depth * 0.028,
          driftAmp: 0.008 + rng() * 0.018,
          driftPhase: rng() * Math.PI * 2,
          alpha: 0.16 + depth * 0.38
        });
      }
    }

    _initWishes(list) {
      this.wishes = [];
      if (!Array.isArray(list)) return;
      list.forEach((w, idx) => {
        const pos = this._wishPosition(idx);
        this.wishes.push({
          kind: "wish",
          data: w,
          y: pos.y,
          r: pos.r,
          theta: pos.theta,
          phase: idx * 1.3
        });
      });
    }

    _wishPosition(index) {
      const goldenAngle = 2.399963229728653;
      const y = 0.18 + ((index * 0.17) % 0.68);
      const r = 0.038 + Math.pow(y, 0.92) * 0.43 + 0.052;
      const theta = index * goldenAngle + 1.55;
      return { y, r, theta };
    }

    _bindEvents() {
      this._onResize = () => this._handleResize();
      this._onPointerDown = (e) => this._handlePointerDown(e);
      this._onPointerMove = (e) => this._handlePointerMove(e);
      this._onPointerUp = (e) => this._handlePointerUp(e);
      this._onPointerLeave = () => {
        this.pointerInside = false;
        this.hoveredTarget = null;
        this.canvas.style.cursor = "grab";
        this.onHoverChange(null, 0, 0);
      };
      this._onWheel = (e) => this._handleWheel(e);

      window.addEventListener("resize", this._onResize);
      this.canvas.addEventListener("pointerdown", this._onPointerDown);
      window.addEventListener("pointermove", this._onPointerMove);
      window.addEventListener("pointerup", this._onPointerUp);
      window.addEventListener("pointercancel", this._onPointerUp);
      this.canvas.addEventListener("pointerleave", this._onPointerLeave);
      this.canvas.addEventListener("wheel", this._onWheel, { passive: true });
    }

    destroy() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      window.removeEventListener("resize", this._onResize);
      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      window.removeEventListener("pointermove", this._onPointerMove);
      window.removeEventListener("pointerup", this._onPointerUp);
      window.removeEventListener("pointercancel", this._onPointerUp);
      this.canvas.removeEventListener("pointerleave", this._onPointerLeave);
      this.canvas.removeEventListener("wheel", this._onWheel);
    }

    _handleResize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.isCompact = this.width < 720;

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = this.width + "px";
      this.canvas.style.height = this.height + "px";

      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    _getTreeMetrics() {
      const compact = this.width < 720;
      const topPad = compact ? 0.12 : 0.115;
      const bottomPad = compact ? 0.255 : 0.235;
      const availH = this.height * (1 - topPad - bottomPad);
      const treeH = clamp(availH, 290, 620) * this.zoom;
      const treeTopY = this.height * topPad + (availH - treeH / this.zoom) * 0.5;
      const horizonY = treeTopY + treeH + (compact ? 14 : 18);
      const maxWidthByViewport = Math.min(this.width * (compact ? 0.78 : 0.56), treeH * 0.92);
      const scaleX = (maxWidthByViewport / 0.88);
      const centerX = this.width * 0.5;
      const fov = treeH * 2.4;

      return { centerX, treeTopY, treeH, horizonY, scaleX, fov };
    }

    _project(yNorm, rNorm, theta, m) {
      const ang = theta + this.angle;
      const wx = Math.cos(ang) * rNorm * m.scaleX;
      const wz = Math.sin(ang) * rNorm * m.scaleX;
      const wy = m.treeTopY + yNorm * m.treeH;
      const persp = m.fov / (m.fov - wz);
      const sx = m.centerX + wx * persp;
      const sy = m.treeTopY + (wy - m.treeTopY) * (0.985 + (persp - 1) * 0.24);
      return { sx, sy, wz, persp };
    }

    _handlePointerDown(e) {
      this.isDragging = true;
      this.dragMoved = 0;
      this.downX = e.clientX;
      this.downY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
      this.canvas.style.cursor = "grabbing";
    }

    _handlePointerMove(e) {
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
      this.pointerInside = true;

      if (this.isDragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.dragMoved += Math.hypot(dx, dy);
        this.angle += dx * 0.0068;
        this.velAngle = dx * 0.0068;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.hoveredTarget = null;
        this.onHoverChange(null, 0, 0);
        return;
      }

      // 非拖拽时生成柔和鼠标微光尾迹
      if (this.ignited && !this.reducedMotion && Math.random() < 0.45) {
        this.trail.push({
          x: e.clientX + (Math.random() - 0.5) * 6,
          y: e.clientY + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 0.3,
          vy: -0.25 - Math.random() * 0.35,
          life: 1,
          size: 0.9 + Math.random() * 1.4
        });
      }

      if (this.igniteProgress > 0.65) {
        const hit = this._hitTest(e.clientX, e.clientY, false);
        if (hit !== this.hoveredTarget) {
          this.hoveredTarget = hit;
          this.canvas.style.cursor = hit ? "pointer" : "grab";
          if (hit) {
            this.onHoverChange(hit, hit.sx, hit.sy);
          } else {
            this.onHoverChange(null, 0, 0);
          }
        } else if (hit) {
          this.onHoverChange(hit, hit.sx, hit.sy);
        }
      }
    }

    _handlePointerUp(e) {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.canvas.style.cursor = this.hoveredTarget ? "pointer" : "grab";

      const totalDist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (totalDist < 9 && this.dragMoved < 12 && this.igniteProgress > 0.55) {
        const hit = this._hitTest(e.clientX, e.clientY, e.pointerType === "touch");
        if (hit) {
          if (hit.kind === "ornament") {
            this.onSelectOrnament(hit.data);
          } else if (hit.kind === "wish") {
            this.onSelectWish(hit.data);
          }
        }
      }
    }

    _handleWheel(e) {
      if (!this.ignited) return;
      this.targetZoom = clamp(this.targetZoom - e.deltaY * 0.00055, 0.86, 1.18);
    }

    _hitTest(px, py, isTouch) {
      const extraPad = isTouch ? 18 : 11;
      let best = null;
      let bestScore = Infinity;

      // projectedHitTargets 已按 Z 从远到近排序，倒序检测优先选中前景球体
      for (let i = this.projectedHitTargets.length - 1; i >= 0; i--) {
        const t = this.projectedHitTargets[i];
        const dist = Math.hypot(px - t.sx, py - t.sy);
        const radius = t.hitRadius + extraPad;
        if (dist <= radius) {
          if (dist < bestScore) {
            bestScore = dist;
            best = t;
            // 若在正前方球心内则立即返回
            if (dist < t.hitRadius + 4 && t.wz > 0) return t;
          }
        }
      }
      return best;
    }

    // ============ 对外控制 API ============

    ignite() {
      if (this.ignited) return;
      this.ignited = true;
      this.igniteStart = performance.now();
      this._burstSparkles(this.width * 0.5, this.height * 0.44, 54, 1.3);
    }

    setTheme(themeId) {
      if (!THEMES[themeId]) return;
      this.themeId = themeId;
      this.theme = THEMES[themeId];
    }

    setOpenedIds(ids) {
      this.openedIds = new Set(ids || []);
    }

    setActiveOrnament(id) {
      this.activeOrnamentId = id;
    }

    resetView() {
      this.velAngle = 0;
      this.targetZoom = 1.0;
      this.angle = 0.25;
      this._burstSparkles(this.width * 0.5, this.height * 0.25, 22, 0.9);
    }

    releaseStardust() {
      const m = this._getTreeMetrics();
      this._burstSparkles(m.centerX, m.treeTopY + m.treeH * 0.08, 42, 1.25);
      this._burstSparkles(m.centerX - m.scaleX * 0.18, m.treeTopY + m.treeH * 0.46, 20, 0.85);
      this._burstSparkles(m.centerX + m.scaleX * 0.18, m.treeTopY + m.treeH * 0.52, 20, 0.85);
    }

    addWish(wish) {
      const pos = this._wishPosition(this.wishes.length + this.flyingWishes.length);
      const startX = this.width * 0.5;
      const startY = this.height * 0.88;
      this.flyingWishes.push({
        wish,
        pos,
        startX,
        startY,
        startTime: performance.now(),
        duration: 1450,
        trail: []
      });
    }

    getOrnamentScreenPositions() {
      return this.projectedHitTargets.map((t) => ({
        kind: t.kind,
        id: t.data.id,
        x: Math.round(t.sx),
        y: Math.round(t.sy),
        wz: Math.round(t.wz)
      }));
    }

    _burstSparkles(x, y, count, power) {
      if (this.reducedMotion) return;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (0.55 + Math.random() * 2.15) * (power || 1);
        this.sparkles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 0.6,
          life: 1,
          decay: 0.009 + Math.random() * 0.012,
          size: 1.0 + Math.random() * 2.2,
          gold: Math.random() < 0.72
        });
      }
    }

    // ============ 主循环与绘制 ============

    _startLoop() {
      this.lastFrame = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
        this.lastFrame = now;
        this._update(now, dt);
        this._render(now);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _update(now, dt) {
      this.time += dt;

      // 点亮动画曲线（约 2.7 秒自下而上螺旋亮起）
      if (this.ignited && this.igniteProgress < 1) {
        if (this.reducedMotion) {
          this.igniteProgress = 1;
        } else {
          const elapsed = (now - this.igniteStart) / 2700;
          this.igniteProgress = easeOutCubic(clamp(elapsed, 0, 1));
        }
      }

      // 缩放平滑插值
      this.zoom += (this.targetZoom - this.zoom) * 0.08;

      // 自动温柔旋转 + 惯性阻尼
      if (!this.isDragging) {
        if (Math.abs(this.velAngle) > 0.0002) {
          this.angle += this.velAngle;
          this.velAngle *= 0.94;
        } else if (!this.reducedMotion) {
          this.angle += dt * (this.ignited ? 0.145 : 0.07);
        }
      }

      // 更新飞星许愿动画
      const m = this._getTreeMetrics();
      for (let i = this.flyingWishes.length - 1; i >= 0; i--) {
        const fw = this.flyingWishes[i];
        const t = clamp((now - fw.startTime) / fw.duration, 0, 1);
        const eased = easeOutCubic(t);
        const target = this._project(fw.pos.y, fw.pos.r, fw.pos.theta, m);
        const arcX = Math.sin(t * Math.PI) * 95 * (fw.pos.theta % 2 > 1 ? 1 : -1);
        const arcY = -Math.sin(t * Math.PI) * 110;
        const cx = fw.startX + (target.sx - fw.startX) * eased + arcX;
        const cy = fw.startY + (target.sy - fw.startY) * eased + arcY;
        fw.cx = cx;
        fw.cy = cy;
        fw.trail.push({ x: cx, y: cy, life: 1 });
        if (fw.trail.length > 26) fw.trail.shift();
        fw.trail.forEach((p) => { p.life -= 0.04; });

        if (t >= 1) {
          this.wishes.push({
            kind: "wish",
            data: fw.wish,
            y: fw.pos.y,
            r: fw.pos.r,
            theta: fw.pos.theta,
            phase: this.wishes.length * 1.3
          });
          this._burstSparkles(target.sx, target.sy, 26, 1.0);
          this.flyingWishes.splice(i, 1);
        }
      }

      // 飘雪
      if (!this.reducedMotion) {
        for (let i = 0; i < this.snow.length; i++) {
          const s = this.snow[i];
          s.y += s.speedY * dt;
          if (s.y > 1.05) {
            s.y = -0.05;
            s.x = (s.x + 0.37) % 1;
          }
        }
      }

      // 星屑爆炸
      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const sp = this.sparkles[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.025;
        sp.vx *= 0.985;
        sp.life -= sp.decay;
        if (sp.life <= 0) this.sparkles.splice(i, 1);
      }

      // 鼠标尾迹
      for (let i = this.trail.length - 1; i >= 0; i--) {
        const tr = this.trail[i];
        tr.x += tr.vx;
        tr.y += tr.vy;
        tr.life -= 0.028;
        if (tr.life <= 0) this.trail.splice(i, 1);
      }
    }

    _render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const theme = this.theme;
      const m = this._getTreeMetrics();

      // 1. 夜空渐变底
      const sky = ctx.createLinearGradient(0, 0, 0, m.horizonY);
      sky.addColorStop(0, theme.skyTop);
      sky.addColorStop(0.58, theme.skyMid);
      sky.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, m.horizonY + 2);

      // 2. 极光幕帘（aurora 模式）
      if (theme.aurora) {
        this._drawAurora(ctx, w, m.horizonY);
      }

      // 3. 背景遥远星子
      this._drawBgStars(ctx, w, h);

      // 4. 树身内部柔光核心
      const ignite = this.igniteProgress;
      const ambientAlpha = 0.08 + ignite * 0.92;
      const coreGrad = ctx.createRadialGradient(
        m.centerX,
        m.treeTopY + m.treeH * 0.52,
        m.treeH * 0.02,
        m.centerX,
        m.treeTopY + m.treeH * 0.52,
        m.treeH * 0.58
      );
      coreGrad.addColorStop(0, theme.coreGlow);
      coreGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save();
      ctx.globalAlpha = 0.35 + ignite * 0.65;
      ctx.fillStyle = coreGrad;
      ctx.fillRect(0, 0, w, m.horizonY + 40);
      ctx.restore();

      // 5. 树底「江海夜水」镜面底与倒影
      this._drawWaterAndReflection(ctx, w, h, m, ignite);

      // 6. 收集树体可绘制元素并按 Z 深度排序（远 -> 近）
      const drawList = [];
      const litCutY = 1.0 - ignite * 1.18; // 自下而上扫亮

      // 底层松针
      for (let i = 0; i < this.needles.length; i++) {
        const n = this.needles[i];
        const p = this._project(n.y, n.r, n.theta, m);
        const lit = this.ignited ? clamp((n.y - litCutY) / 0.24, 0, 1) : 0.16;
        drawList.push({ type: "needle", n, p, lit });
      }

      // 双螺旋星尘
      for (let i = 0; i < this.ribbon.length; i++) {
        const rb = this.ribbon[i];
        const p = this._project(rb.y, rb.r, rb.theta, m);
        const lit = this.ignited ? clamp((rb.y - litCutY) / 0.2, 0, 1) : 0.22;
        drawList.push({ type: "ribbon", rb, p, lit });
      }

      // 23 颗挂饰球
      this.projectedHitTargets = [];
      for (let i = 0; i < this.ornaments.length; i++) {
        const o = this.ornaments[i];
        const bob = Math.sin(this.time * 1.4 + o.bobPhase) * 0.004;
        const p = this._project(o.y + bob, o.r, o.theta, m);
        const lit = this.ignited ? clamp((o.y - litCutY - 0.04) / 0.18, 0, 1) : 0.08;
        drawList.push({ type: "ornament", o, p, lit });
      }

      // 专属许愿星
      for (let i = 0; i < this.wishes.length; i++) {
        const ws = this.wishes[i];
        const bob = Math.sin(this.time * 1.8 + ws.phase) * 0.006;
        const p = this._project(ws.y + bob, ws.r, ws.theta, m);
        drawList.push({ type: "wish", ws, p, lit: 1 });
      }

      drawList.sort((a, b) => a.p.wz - b.p.wz);

      // 7. 逐层渲染
      for (let i = 0; i < drawList.length; i++) {
        const item = drawList[i];
        if (item.type === "needle") {
          const { n, p, lit } = item;
          const depthFactor = clamp((p.wz / (m.scaleX * 0.45) + 1) * 0.5, 0, 1);
          const twinkle = 0.72 + 0.28 * Math.sin(this.time * n.twinkleSpeed + n.twinklePhase);
          const alpha = (0.14 + depthFactor * 0.56) * lit * twinkle;
          if (alpha < 0.02) continue;
          ctx.fillStyle = n.isWarmTip && this.ignited
            ? theme.ribbonColors[1]
            : theme.needleColors[n.colorIdx];
          ctx.globalAlpha = alpha;
          const rad = n.size * p.persp * (0.72 + depthFactor * 0.42);
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.type === "ribbon") {
          const { rb, p, lit } = item;
          const depthFactor = clamp((p.wz / (m.scaleX * 0.45) + 1) * 0.5, 0, 1);
          const pulse = 0.6 + 0.4 * Math.sin(this.time * rb.speed + rb.phase);
          const flow = 0.8 + 0.2 * Math.sin(this.time * 2.2 - rb.t * 18);
          const alpha = (0.16 + depthFactor * 0.78) * lit * pulse * flow;
          if (alpha < 0.025) continue;
          ctx.fillStyle = theme.ribbonColors[rb.colorIdx];
          ctx.globalAlpha = alpha;
          const rad = rb.size * p.persp * (0.68 + depthFactor * 0.5);
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
          ctx.fill();

          // 前景亮点微光十字
          if (depthFactor > 0.76 && rb.size > 2.35 && lit > 0.7 && pulse > 0.84) {
            ctx.globalAlpha = alpha * 0.38;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, rad * 3.1, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (item.type === "ornament") {
          const { o, p, lit } = item;
          if (lit <= 0.05) continue;
          const radius = this._drawOrnament(ctx, o, p, lit, m);
          if (this.igniteProgress > 0.5) {
            this.projectedHitTargets.push({
              kind: "ornament",
              data: o.data,
              sx: p.sx,
              sy: p.sy,
              wz: p.wz,
              hitRadius: radius
            });
          }
        } else if (item.type === "wish") {
          const { ws, p } = item;
          const radius = this._drawWishStar(ctx, ws, p, m);
          this.projectedHitTargets.push({
            kind: "wish",
            data: ws.data,
            sx: p.sx,
            sy: p.sy,
            wz: p.wz,
            hitRadius: radius
          });
        }
      }
      ctx.globalAlpha = 1;

      // 8. 树顶八芒星
      this._drawTopStar(ctx, m, ignite, ambientAlpha);

      // 9. 飞星许愿轨迹
      this._drawFlyingWishes(ctx);

      // 10. 景深飘雪
      this._drawSnow(ctx, w, h, theme);

      // 11. 星屑与鼠标微光尾迹
      this._drawSparkles(ctx);

      // 12. 柔和电影暗角
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.46,
        Math.min(w, h) * 0.25,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78
      );
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.46)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    _drawAurora(ctx, w, horizonY) {
      ctx.save();
      const bands = [
        { y: 0.22, h: 150, color: "rgba(54, 181, 160, 0.14)", speed: 0.22, amp: 26 },
        { y: 0.30, h: 120, color: "rgba(120, 199, 231, 0.11)", speed: 0.17, amp: 32 },
        { y: 0.16, h: 110, color: "rgba(86, 190, 178, 0.08)", speed: 0.28, amp: 20 }
      ];
      bands.forEach((b, idx) => {
        ctx.beginPath();
        const baseY = horizonY * b.y;
        ctx.moveTo(0, baseY);
        const step = Math.max(40, w / 16);
        for (let x = 0; x <= w + step; x += step) {
          const wave =
            Math.sin(x * 0.003 + this.time * b.speed + idx * 1.9) * b.amp +
            Math.cos(x * 0.006 - this.time * b.speed * 0.7) * (b.amp * 0.45);
          ctx.lineTo(x, baseY + wave);
        }
        ctx.lineTo(w, baseY + b.h);
        ctx.lineTo(0, baseY + b.h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, baseY - b.amp, 0, baseY + b.h);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.45, b.color);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.fill();
      });
      ctx.restore();
    }

    _drawBgStars(ctx, w, h) {
      ctx.save();
      for (let i = 0; i < this.bgStars.length; i++) {
        const st = this.bgStars[i];
        const tw = 0.55 + 0.45 * Math.sin(this.time * st.speed + st.phase);
        ctx.globalAlpha = st.alpha * tw;
        ctx.fillStyle = "#f4efe4";
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawWaterAndReflection(ctx, w, h, m, ignite) {
      const theme = this.theme;
      const waterGrad = ctx.createLinearGradient(0, m.horizonY, 0, h);
      waterGrad.addColorStop(0, theme.waterTop);
      waterGrad.addColorStop(1, theme.waterBottom);
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, m.horizonY, w, h - m.horizonY);

      // 细微地平线水面高光
      const lineGrad = ctx.createLinearGradient(m.centerX - 240, 0, m.centerX + 240, 0);
      lineGrad.addColorStop(0, "rgba(255,255,255,0)");
      lineGrad.addColorStop(0.5, "rgba(232,201,136,0.22)");
      lineGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = lineGrad;
      ctx.globalAlpha = 0.35 + ignite * 0.65;
      ctx.fillRect(m.centerX - 240, m.horizonY, 480, 1);

      // 圣诞树底部柔光水面倒影（水平波纹切片）
      const reflectH = Math.min(h - m.horizonY, m.treeH * 0.42);
      const baseW = m.scaleX * 0.46;
      const rows = 26;
      ctx.save();
      for (let i = 0; i < rows; i++) {
        const frac = i / rows;
        const ry = m.horizonY + 4 + frac * reflectH;
        const sway = Math.sin(this.time * 1.4 + frac * 11) * (4 + frac * 9);
        const rw = baseW * (1 - frac * 0.68) * (0.75 + 0.25 * Math.sin(this.time * 2.1 + i));
        const alpha = (1 - frac) * (0.04 + ignite * 0.14);
        ctx.fillStyle = theme.reflectTint;
        ctx.globalAlpha = alpha;
        ctx.fillRect(m.centerX - rw + sway, ry, rw * 2, 2.2);
      }

      // 树基处的柔和椭圆光池
      const poolGrad = ctx.createRadialGradient(
        m.centerX,
        m.horizonY + 6,
        6,
        m.centerX,
        m.horizonY + 6,
        m.scaleX * 0.56
      );
      poolGrad.addColorStop(0, theme.starGlow);
      poolGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.12 + ignite * 0.26;
      ctx.fillStyle = poolGrad;
      ctx.beginPath();
      ctx.ellipse(m.centerX, m.horizonY + 6, m.scaleX * 0.56, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawOrnament(ctx, o, p, lit, m) {
      const id = o.data.id;
      const isOpened = this.openedIds.has(id);
      const isHovered = this.hoveredTarget && this.hoveredTarget.kind === "ornament" && this.hoveredTarget.data.id === id;
      const isActive = this.activeOrnamentId === id;
      const depthFactor = clamp((p.wz / (m.scaleX * 0.48) + 1) * 0.5, 0, 1);

      const scaleBase = this.isCompact ? 0.96 : 1.0;
      const hoverBoost = isHovered || isActive ? 1.38 : 1.0;
      const radius = o.baseRadius * scaleBase * (0.64 + depthFactor * 0.44) * p.persp * hoverBoost * (0.5 + 0.5 * lit);

      const pal = this.theme.ornamentPalettes[o.data.color] || this.theme.ornamentPalettes.gold;

      ctx.save();
      ctx.globalAlpha = clamp((0.36 + depthFactor * 0.64) * lit, 0, 1);

      // 悬浮/选中时的外圈呼吸微光
      if (isHovered || isActive) {
        const aura = ctx.createRadialGradient(p.sx, p.sy, radius * 0.5, p.sx, p.sy, radius * 2.9);
        aura.addColorStop(0, pal.rim);
        aura.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, radius * 2.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 常态柔和光晕
        const glow = ctx.createRadialGradient(p.sx, p.sy, radius * 0.3, p.sx, p.sy, radius * 2.1);
        glow.addColorStop(0, isOpened ? "rgba(232,201,136,0.34)" : "rgba(255,244,218,0.22)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // 玻璃球本体径向渐变
      const bodyGrad = ctx.createRadialGradient(
        p.sx - radius * 0.32,
        p.sy - radius * 0.34,
        radius * 0.08,
        p.sx,
        p.sy,
        radius
      );
      bodyGrad.addColorStop(0, pal.light);
      bodyGrad.addColorStop(0.55, pal.mid);
      bodyGrad.addColorStop(1, pal.dark);

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
      ctx.fill();

      // 左上角镜面高光
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.beginPath();
      ctx.ellipse(
        p.sx - radius * 0.3,
        p.sy - radius * 0.32,
        radius * 0.25,
        radius * 0.14,
        -Math.PI / 4,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // 已点亮拆阅的挂饰：外绕一圈纤细金环作记忆标记
      if (isOpened || isHovered || isActive) {
        ctx.strokeStyle = isActive ? "#fff5dc" : "rgba(232,201,136,0.82)";
        ctx.lineWidth = isActive ? 1.5 : 1.0;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, radius + 3.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 极小金属挂扣点
      ctx.fillStyle = "rgba(232,201,136,0.85)";
      ctx.fillRect(p.sx - 1.5, p.sy - radius - 2.2, 3, 2.2);

      ctx.restore();
      return radius;
    }

    _drawWishStar(ctx, ws, p, m) {
      const isHovered =
        this.hoveredTarget && this.hoveredTarget.kind === "wish" && this.hoveredTarget.data.id === ws.data.id;
      const depthFactor = clamp((p.wz / (m.scaleX * 0.48) + 1) * 0.5, 0, 1);
      const pulse = 0.85 + 0.15 * Math.sin(this.time * 2.6 + ws.phase);
      const r = (isHovered ? 12 : 8.8) * (0.72 + depthFactor * 0.38) * p.persp * pulse;

      ctx.save();
      ctx.globalAlpha = 0.55 + depthFactor * 0.45;
      const aura = ctx.createRadialGradient(p.sx, p.sy, 1, p.sx, p.sy, r * 2.6);
      aura.addColorStop(0, "rgba(255,248,220,0.82)");
      aura.addColorStop(1, "rgba(255,248,220,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r * 2.6, 0, Math.PI * 2);
      ctx.fill();

      // 纤细四芒星
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + this.time * 0.25;
        const len = i % 2 === 0 ? r : r * 0.28;
        const x = p.sx + Math.cos(ang) * len;
        const y = p.sy + Math.sin(ang) * len;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return r + 3;
    }

    _drawTopStar(ctx, m, ignite) {
      const x = m.centerX;
      const y = m.treeTopY - 8;
      const starLit = this.ignited ? clamp((ignite - 0.58) / 0.42, 0, 1) : 0.28;
      const breath = 0.92 + 0.08 * Math.sin(this.time * 2.0);
      const outer = (this.isCompact ? 17 : 21) * (0.65 + starLit * 0.35) * breath;
      const inner = outer * 0.32;

      ctx.save();
      ctx.translate(x, y);

      // 柔和星晕
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, outer * 3.6);
      glow.addColorStop(0, this.theme.starGlow);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.45 + starLit * 0.55;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, outer * 3.6, 0, Math.PI * 2);
      ctx.fill();

      // 十字长芒
      ctx.globalAlpha = 0.28 + starLit * 0.62;
      ctx.strokeStyle = this.theme.starCore;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-outer * 2.1, 0);
      ctx.lineTo(outer * 2.1, 0);
      ctx.moveTo(0, -outer * 2.1);
      ctx.lineTo(0, outer * 2.1);
      ctx.stroke();

      // 旋转八芒几何星
      ctx.rotate(this.time * 0.16);
      ctx.globalAlpha = 0.45 + starLit * 0.55;
      ctx.fillStyle = this.theme.starCore;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const ang = (i * Math.PI) / 8;
        const rad = i % 2 === 0 ? (i % 4 === 0 ? outer : outer * 0.62) : inner;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    _drawFlyingWishes(ctx) {
      for (let i = 0; i < this.flyingWishes.length; i++) {
        const fw = this.flyingWishes[i];
        ctx.save();
        fw.trail.forEach((p, idx) => {
          if (p.life <= 0) return;
          ctx.globalAlpha = p.life * 0.65;
          ctx.fillStyle = "#fff1cc";
          const sz = 0.8 + (idx / fw.trail.length) * 3.0;
          ctx.beginPath();
          ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
          ctx.fill();
        });
        if (typeof fw.cx === "number") {
          const g = ctx.createRadialGradient(fw.cx, fw.cy, 1, fw.cx, fw.cy, 18);
          g.addColorStop(0, "rgba(255,250,230,0.95)");
          g.addColorStop(1, "rgba(255,240,190,0)");
          ctx.globalAlpha = 1;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(fw.cx, fw.cy, 18, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawSnow(ctx, w, h, theme) {
      ctx.save();
      for (let i = 0; i < this.snow.length; i++) {
        const s = this.snow[i];
        const drift = this.reducedMotion ? 0 : Math.sin(this.time * 0.55 + s.driftPhase) * s.driftAmp;
        const sx = ((s.x + drift + 1) % 1) * w;
        const sy = s.y * h;
        ctx.fillStyle = `rgba(${theme.snowColor}, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawSparkles(ctx) {
      ctx.save();
      for (let i = 0; i < this.sparkles.length; i++) {
        const sp = this.sparkles[i];
        ctx.globalAlpha = clamp(sp.life, 0, 1);
        ctx.fillStyle = sp.gold ? "#f6dca2" : "#fff9ee";
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * sp.life, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < this.trail.length; i++) {
        const tr = this.trail[i];
        ctx.globalAlpha = clamp(tr.life * 0.48, 0, 1);
        ctx.fillStyle = "#f2dfb0";
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.size * tr.life, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  window.TreeEngine = TreeEngine;
})();
