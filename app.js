/**
 * ============================================================
 * 《江海冬夜》主控交互逻辑
 * 串联文案数据（CHRISTMAS_DATA）、八音盒（MusicBox）与 3D 圣诞树引擎（TreeEngine）
 * ============================================================
 */
(function () {
  "use strict";

  const STORAGE_OPENED = "xmas_2026_han_opened";
  const STORAGE_WISHES = "xmas_2026_han_wishes";

  const data = window.CHRISTMAS_DATA;
  if (!data) return;

  function loadJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // 隐私模式或空间受限时静默忽略
    }
  }

  function pad2(num) {
    return String(num).padStart(2, "0");
  }

  // DOM 节点
  const htmlEl = document.documentElement;
  const bodyEl = document.body;
  const canvas = document.getElementById("sceneCanvas");
  const hoverChip = document.getElementById("hoverChip");
  const progressReadout = document.getElementById("progressReadout");
  const musicBtn = document.getElementById("musicBtn");
  const musicLabel = document.getElementById("musicLabel");
  const igniteBtn = document.getElementById("igniteBtn");
  const ambientHint = document.getElementById("ambientHint");
  const themeBtn = document.getElementById("themeBtn");
  const themeLabel = document.getElementById("themeLabel");
  const wishBtn = document.getElementById("wishBtn");
  const letterBtn = document.getElementById("letterBtn");
  const stardustBtn = document.getElementById("stardustBtn");

  // 暗夜信签
  const noteDrawer = document.getElementById("noteDrawer");
  const noteIndex = document.getElementById("noteIndex");
  const noteTitle = document.getElementById("noteTitle");
  const noteBody = document.getElementById("noteBody");
  const noteTag = document.getElementById("noteTag");
  const noteNav = document.getElementById("noteNav");
  const noteCloseBtn = document.getElementById("noteCloseBtn");
  const prevNoteBtn = document.getElementById("prevNoteBtn");
  const nextNoteBtn = document.getElementById("nextNoteBtn");

  // 许愿弹层
  const wishModal = document.getElementById("wishModal");
  const wishForm = document.getElementById("wishForm");
  const wishInput = document.getElementById("wishInput");
  const wishError = document.getElementById("wishError");
  const wishCount = document.getElementById("wishCount");
  const wishCloseBtn = document.getElementById("wishCloseBtn");
  const wishCancelBtn = document.getElementById("wishCancelBtn");
  const wishList = document.getElementById("wishList");
  const wishListItems = document.getElementById("wishListItems");

  // 火漆情书
  const letterModal = document.getElementById("letterModal");
  const letterStage = document.getElementById("letterStage");
  const envelopeCloseBtn = document.getElementById("envelopeCloseBtn");
  const waxSealBtn = document.getElementById("waxSealBtn");
  const letterCloseBtn = document.getElementById("letterCloseBtn");

  const toastEl = document.getElementById("toast");

  // 状态
  const openedIds = new Set(loadJson(STORAGE_OPENED, []));
  const wishes = loadJson(STORAGE_WISHES, []);
  let currentThemeIdx = 0;
  let currentOrnamentIdx = -1;
  let toastTimer = null;
  let hintTimer = null;

  // 注入文案
  function hydrateCopy() {
    document.title = data.meta.siteTitle;
    document.getElementById("brandNames").textContent = `${data.meta.from} · ${data.meta.to}`;
    document.getElementById("brandDate").textContent = data.meta.dateDisplay.replace(/年|月/g, ".").replace("日", "");
    document.getElementById("prologueTitle").textContent = data.meta.prologueHeading;
    document.getElementById("prologueSub").textContent = data.meta.prologueSub;
    document.getElementById("igniteBtnText").textContent = data.meta.prologueButton;
    document.getElementById("envelopeTo").textContent = `${data.meta.to} · 亲启`;
    waxSealBtn.textContent = data.meta.monogram;

    document.getElementById("letterSalutation").textContent = data.letter.salutation;
    const letterBody = document.getElementById("letterBody");
    letterBody.innerHTML = "";
    data.letter.paragraphs.forEach((text) => {
      const p = document.createElement("p");
      p.textContent = text;
      letterBody.appendChild(p);
    });
    document.getElementById("letterClosing").textContent = data.letter.closing;
    document.getElementById("letterSignature").textContent = data.letter.signature;
    document.getElementById("letterDate").textContent = data.letter.dateLine;
  }

  function updateProgress() {
    const total = data.ornaments.length;
    progressReadout.innerHTML = `已点亮 <strong>${openedIds.size} / ${total}</strong>`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("visible");
    }, 2400);
  }

  function syncMusicBtn(playing) {
    musicBtn.setAttribute("aria-pressed", playing ? "true" : "false");
    musicLabel.textContent = playing ? "静音" : "八音盒";
  }

  function renderWishList() {
    if (!wishes.length) {
      wishList.hidden = true;
      wishListItems.innerHTML = "";
      return;
    }
    wishList.hidden = false;
    wishListItems.innerHTML = "";
    wishes
      .slice()
      .reverse()
      .forEach((item) => {
        const row = document.createElement("div");
        row.className = "wish-list-item";
        const text = document.createElement("span");
        text.textContent = item.text;
        const dt = document.createElement("span");
        dt.className = "wish-list-date";
        dt.textContent = item.date;
        row.appendChild(text);
        row.appendChild(dt);
        wishListItems.appendChild(row);
      });
  }

  // 初始化渲染引擎
  hydrateCopy();
  updateProgress();
  renderWishList();

  const engine = new window.TreeEngine(canvas, {
    ornaments: data.ornaments,
    openedIds: Array.from(openedIds),
    initialWishes: wishes,
    onSelectOrnament: (orn) => openOrnament(orn),
    onSelectWish: (wish) => openWishNote(wish),
    onHoverChange: (target, x, y) => {
      if (!target) {
        hoverChip.classList.remove("visible");
        return;
      }
      hoverChip.textContent =
        target.kind === "ornament" ? target.data.title : "心愿星";
      hoverChip.style.left = `${x}px`;
      hoverChip.style.top = `${y}px`;
      hoverChip.classList.add("visible");
    }
  });

  // 供调试或无障碍快捷定位使用
  window.__xmasTree = engine;

  // ============ 交互动作 ============

  function handleIgnite() {
    if (bodyEl.classList.contains("app-ignited")) return;
    bodyEl.classList.add("app-ignited");
    engine.ignite();

    // 用户手势同步触发八音盒与点亮琶音
    if (window.MusicBox) {
      window.MusicBox.playIgnite();
      const started = window.MusicBox.start();
      syncMusicBtn(started);
    }

    ambientHint.classList.add("visible");
    hintTimer = window.setTimeout(() => {
      ambientHint.classList.remove("visible");
    }, 6800);
  }

  function openOrnament(orn) {
    const idx = data.ornaments.findIndex((o) => o.id === orn.id);
    if (idx === -1) return;
    currentOrnamentIdx = idx;

    const wasNew = !openedIds.has(orn.id);
    openedIds.add(orn.id);
    saveJson(STORAGE_OPENED, Array.from(openedIds));
    engine.setOpenedIds(Array.from(openedIds));
    engine.setActiveOrnament(orn.id);
    updateProgress();

    noteIndex.textContent = `No. ${pad2(orn.id)} / ${data.ornaments.length}`;
    noteTitle.textContent = orn.title;
    noteBody.textContent = orn.body;
    noteTag.textContent = orn.tag;
    noteNav.hidden = false;
    noteDrawer.classList.add("open");
    ambientHint.classList.remove("visible");

    if (window.MusicBox) window.MusicBox.playChime(idx);

    if (wasNew && openedIds.size === data.ornaments.length) {
      showToast("廿三颗光点已全部点亮，拆开那封圣诞信吧");
    }
  }

  function openWishNote(wish) {
    currentOrnamentIdx = -1;
    engine.setActiveOrnament(null);
    noteIndex.textContent = "专属心愿星";
    noteTitle.textContent = "挂在树梢的愿望";
    noteBody.textContent = wish.text;
    noteTag.textContent = wish.date || data.meta.dateDisplay;
    noteNav.hidden = true;
    noteDrawer.classList.add("open");
    if (window.MusicBox) window.MusicBox.playChime(4);
  }

  function closeNoteDrawer() {
    noteDrawer.classList.remove("open");
    engine.setActiveOrnament(null);
  }

  function stepOrnament(delta) {
    if (currentOrnamentIdx < 0) return;
    const total = data.ornaments.length;
    const nextIdx = (currentOrnamentIdx + delta + total) % total;
    openOrnament(data.ornaments[nextIdx]);
  }

  function cycleTheme() {
    currentThemeIdx = (currentThemeIdx + 1) % data.themes.length;
    const theme = data.themes[currentThemeIdx];
    htmlEl.setAttribute("data-theme", theme.id);
    themeLabel.textContent = theme.label;
    engine.setTheme(theme.id);
    showToast(`已切换为「${theme.label}」`);
  }

  function openWishModal() {
    closeNoteDrawer();
    wishError.textContent = "";
    wishModal.classList.add("open");
    window.setTimeout(() => wishInput.focus(), 120);
  }

  function closeWishModal() {
    wishModal.classList.remove("open");
  }

  function handleWishSubmit(e) {
    e.preventDefault();
    const text = wishInput.value.trim();
    if (!text) {
      wishError.textContent = "先写下一句小愿望，再放飞到树梢吧";
      wishInput.focus();
      return;
    }
    const now = new Date();
    const dateStr = `${now.getMonth() + 1}.${now.getDate()}`;
    const wish = {
      id: "w_" + Date.now(),
      text,
      date: dateStr
    };
    wishes.push(wish);
    saveJson(STORAGE_WISHES, wishes);
    renderWishList();

    wishInput.value = "";
    wishCount.textContent = "0 / 80";
    wishError.textContent = "";
    closeWishModal();

    engine.addWish(wish);
    if (window.MusicBox) window.MusicBox.playWish();
    showToast("心愿已化作白金星，飞向树梢");
  }

  function openLetterModal() {
    closeNoteDrawer();
    letterStage.classList.remove("opened");
    letterModal.classList.add("open");
  }

  function unsealLetter() {
    if (letterStage.classList.contains("opened")) return;
    letterStage.classList.add("opened");
    if (window.MusicBox) window.MusicBox.playSealOpen();
  }

  function closeLetterModal() {
    letterModal.classList.remove("open");
  }

  // ============ 事件绑定 ============

  igniteBtn.addEventListener("click", handleIgnite);

  musicBtn.addEventListener("click", () => {
    if (!window.MusicBox) return;
    const playing = window.MusicBox.toggle();
    syncMusicBtn(playing);
  });

  themeBtn.addEventListener("click", cycleTheme);
  wishBtn.addEventListener("click", openWishModal);
  letterBtn.addEventListener("click", openLetterModal);
  stardustBtn.addEventListener("click", () => {
    engine.releaseStardust();
    if (window.MusicBox) window.MusicBox.playChime(2);
    showToast("星尘落在冷杉上啦");
  });

  noteCloseBtn.addEventListener("click", closeNoteDrawer);
  prevNoteBtn.addEventListener("click", () => stepOrnament(-1));
  nextNoteBtn.addEventListener("click", () => stepOrnament(1));

  wishCloseBtn.addEventListener("click", closeWishModal);
  wishCancelBtn.addEventListener("click", closeWishModal);
  wishForm.addEventListener("submit", handleWishSubmit);
  wishInput.addEventListener("input", () => {
    wishCount.textContent = `${wishInput.value.length} / 80`;
    if (wishError.textContent && wishInput.value.trim()) {
      wishError.textContent = "";
    }
  });

  wishModal.addEventListener("click", (e) => {
    if (e.target === wishModal) closeWishModal();
  });

  waxSealBtn.addEventListener("click", unsealLetter);
  envelopeCloseBtn.addEventListener("click", closeLetterModal);
  letterCloseBtn.addEventListener("click", closeLetterModal);
  letterModal.addEventListener("click", (e) => {
    if (e.target === letterModal) closeLetterModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (letterModal.classList.contains("open")) {
        closeLetterModal();
      } else if (wishModal.classList.contains("open")) {
        closeWishModal();
      } else if (noteDrawer.classList.contains("open")) {
        closeNoteDrawer();
      }
    } else if (noteDrawer.classList.contains("open") && currentOrnamentIdx >= 0) {
      if (e.key === "ArrowLeft") stepOrnament(-1);
      if (e.key === "ArrowRight") stepOrnament(1);
    }
  });

  // 初始化主题文案
  themeLabel.textContent = data.themes[0].label;

  // 页面卸载清理
  window.addEventListener("beforeunload", () => {
    if (hintTimer) clearTimeout(hintTimer);
    if (toastTimer) clearTimeout(toastTimer);
    engine.destroy();
  });
})();
