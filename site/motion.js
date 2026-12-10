const prefersReduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

export function setModalScrollLock(locked) {
  if (typeof document !== "undefined") {
    document.body.style.overflow = locked ? "hidden" : "";
  }
}

export function initHeroCanvas(canvas) {
  if (!canvas || typeof window === "undefined") return;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let cells = [];
  let visible = true;
  let raf = 0;
  let lastDraw = 0;

  const rebuildGrid = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(320, Math.round(rect.width));
    height = Math.max(260, Math.round(rect.height));
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const step = 28;
    const cols = Math.ceil(width / step);
    const rows = Math.ceil(height / step);
    cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = Math.sin(c * 12.9898 + r * 78.233) * 43758.5453;
        const frac = seed - Math.floor(seed);
        const nx = c / Math.max(1, cols - 1);
        const ny = r / Math.max(1, rows - 1);
        const edgeDist = Math.abs(nx - 0.5) * 1.4 + ny * 0.25;
        if (frac > 0.83 && edgeDist > 0.34) {
          cells.push({ x: c * step + 3, y: r * step + 3, s: step - 6, phase: frac * 6.28, base: 0.04 + (frac - 0.83) * 0.55 });
        }
      }
    }
  };

  const drawFrame = (now) => {
    ctx.clearRect(0, 0, width, height);
    const t = now * 0.0012;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const pulse = prefersReduced() ? 1 : 0.72 + 0.28 * Math.sin(t + cell.phase);
      ctx.fillStyle = `rgba(255, 224, 198, ${(cell.base * pulse).toFixed(3)})`;
      ctx.fillRect(cell.x, cell.y, cell.s, cell.s);
    }
  };

  const tick = (now) => {
    raf = 0;
    if (!visible || prefersReduced()) return;
    if (now - lastDraw >= 45) {
      lastDraw = now;
      drawFrame(now);
    }
    raf = window.requestAnimationFrame(tick);
  };

  rebuildGrid();
  drawFrame(0);

  if (typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver((entries) => {
      visible = Boolean(entries[0]?.isIntersecting);
      if (visible && !prefersReduced() && !raf) raf = window.requestAnimationFrame(tick);
    });
    io.observe(canvas);
  }
  window.addEventListener("resize", () => {
    rebuildGrid();
    drawFrame(lastDraw);
  }, { passive: true });
  if (!prefersReduced()) raf = window.requestAnimationFrame(tick);
}

export function initMotion({ onSectionEnter } = {}) {
  const bar = document.querySelector("#scrollProgress");
  const syncProgress = () => {
    if (!bar) return;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    bar.style.transform = `scaleX(${Math.min(1, Math.max(0, window.scrollY / max))})`;
  };
  window.addEventListener("scroll", syncProgress, { passive: true });
  syncProgress();

  if (typeof IntersectionObserver === "function") {
    const navObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) onSectionEnter?.(entry.target.id);
        }
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );
    document.querySelectorAll("section[id]").forEach((sec) => navObserver.observe(sec));
  }
}

export function flipUpdate(_targets, mutateDom) {
  mutateDom();
}

export function animateAdeStream({ patchEl, patchText, ctxBarEl, ctxPct }) {
  if (patchEl) patchEl.textContent = patchText;
  if (ctxBarEl) ctxBarEl.style.transform = `scaleX(${ctxPct / 100})`;
}

export function animatePipeline({ beamEl, ratio }) {
  if (beamEl) beamEl.style.transform = `scaleX(${ratio})`;
}

export function animateToastShow(toastEl, barEl) {
  toastEl.classList.add("show");
  if (barEl) {
    barEl.style.transition = "none";
    barEl.style.transform = "scaleX(1)";
    if (!prefersReduced()) {
      void barEl.offsetWidth;
      barEl.style.transition = "transform 1.75s linear";
      barEl.style.transform = "scaleX(0)";
    }
  }
}

export function animateToastHide(toastEl) {
  toastEl.classList.remove("show");
}

export function animateModalOpen() {}

export function scrollToTarget(hash) {
  const el = typeof hash === "string" ? document.querySelector(hash) : null;
  if (!el) return;
  el.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "start" });
}

export function refreshTriggers() {}
