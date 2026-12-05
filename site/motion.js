const prefersReduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

export function setModalScrollLock(locked) {
  if (typeof document !== "undefined") {
    document.body.style.overflow = locked ? "hidden" : "";
  }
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
