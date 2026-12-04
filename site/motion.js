const prefersReduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

const g = () => (typeof window !== "undefined" ? window.gsap : null);

let motionReady = false;
let mm = null;
let lenis = null;

export function getLenis() { return lenis; }

export function setModalScrollLock(locked) {
  if (!lenis) return;
  if (locked) lenis.stop();
  else lenis.start();
}

export function initMotion({ onSectionEnter } = {}) {
  const gsap = g();
  if (!gsap) return;
  const plugins = [
    window.ScrollTrigger,
    window.Flip,
    window.ScrambleTextPlugin,
    window.ScrollToPlugin
  ].filter(Boolean);
  if (plugins.length) gsap.registerPlugin(...plugins);
  motionReady = true;

  if (typeof window.Lenis === "function" && !prefersReduced() && !lenis) {
    lenis = new window.Lenis({ duration: 1.05, smoothWheel: true });
    if (window.ScrollTrigger) lenis.on("scroll", window.ScrollTrigger.update);
    gsap.ticker.add((t) => lenis?.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  const topbar = document.querySelector(".topbar");
  const syncTopbar = () => topbar?.classList.toggle("scrolled", window.scrollY > 24);
  window.addEventListener("scroll", syncTopbar, { passive: true });
  syncTopbar();

  if (mm) mm.revert();
  mm = gsap.matchMedia();

  mm.add("(prefers-reduced-motion: no-preference)", () => {
    gsap.from(".hero-stagger", {
      y: 20,
      autoAlpha: 0,
      duration: 0.55,
      stagger: 0.06,
      ease: "power3.out",
      clearProps: "transform,opacity,visibility"
    });

    if (window.ScrollTrigger) {
      const bar = document.querySelector("#scrollProgress");
      if (bar) {
        gsap.to(bar, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: { trigger: ".page-rail", start: "top top", end: "bottom bottom", scrub: 0.12 }
        });
      }

      document.querySelectorAll("section[id]").forEach((sec) => {
        window.ScrollTrigger.create({
          trigger: sec,
          start: "top 46%",
          end: "bottom 46%",
          onEnter: () => onSectionEnter?.(sec.id),
          onEnterBack: () => onSectionEnter?.(sec.id)
        });
      });

      document.querySelectorAll(".ch").forEach((ch) => {
        gsap.from(ch, {
          rotation: "-90_cw",
          autoAlpha: 0.3,
          duration: 0.55,
          ease: "power2.out",
          clearProps: "transform,opacity,visibility",
          scrollTrigger: { trigger: ch, start: "top 92%", once: true }
        });
      });

      window.ScrollTrigger.batch(".reveal-item", {
        start: "top 94%",
        once: true,
        onEnter: (els) =>
          gsap.from(els, {
            y: 22,
            autoAlpha: 0,
            duration: 0.48,
            stagger: 0.06,
            ease: "power3.out",
            clearProps: "transform,opacity,visibility"
          })
      });
    }
  });

  mm.add("(min-width: 960px) and (prefers-reduced-motion: no-preference)", () => {
    const ade = document.querySelector("#adeWindow");
    if (!ade || !window.ScrollTrigger) return;
    gsap.fromTo(
      ade,
      { rotateX: 13, scale: 0.94, transformPerspective: 1400, transformOrigin: "center top" },
      {
        rotateX: 0,
        scale: 1,
        ease: "none",
        scrollTrigger: { trigger: ".ade-stage", start: "top 38%", end: "top 12%", scrub: 0.65 }
      }
    );
  });

  mm.add("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
    const rail = document.querySelector(".page-rail");
    const onRailMove = (e) => {
      const card = e.target.closest?.(".spot-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${Math.round(e.clientX - r.left)}px`);
      card.style.setProperty("--my", `${Math.round(e.clientY - r.top)}px`);
    };
    rail?.addEventListener("mousemove", onRailMove, { passive: true });
    return () => rail?.removeEventListener("mousemove", onRailMove);
  });
}

export function flipUpdate(targets, mutateDom) {
  const gsap = g();
  const Flip = typeof window !== "undefined" ? window.Flip : null;
  if (!motionReady || !gsap || !Flip || prefersReduced()) { mutateDom(); return; }
  const state = Flip.getState(targets);
  mutateDom();
  Flip.from(state, { duration: 0.24, ease: "power2.out", scale: true, nested: true });
}

export function animateAdeStream({ patchEl, patchText, ctxBarEl, ctxPct }) {
  const gsap = g();
  if (ctxBarEl) ctxBarEl.style.transformOrigin = "left center";
  if (!motionReady || !gsap || prefersReduced()) {
    if (patchEl) patchEl.textContent = patchText;
    if (ctxBarEl) ctxBarEl.style.transform = `scaleX(${ctxPct / 100})`;
    return;
  }
  gsap.fromTo("#adeTerminal .term-line", { x: -8, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.24, stagger: 0.03, ease: "power2.out", overwrite: "auto", clearProps: "transform,opacity,visibility" });
  if (patchEl && window.ScrambleTextPlugin) gsap.to(patchEl, { duration: 0.4, scrambleText: { text: patchText, chars: "0123456789abcdef", speed: 0.7 } });
  else if (patchEl) patchEl.textContent = patchText;
  if (ctxBarEl) gsap.to(ctxBarEl, { scaleX: ctxPct / 100, duration: 0.45, ease: "power3.out", overwrite: "auto" });
}

export function animatePipeline({ beamEl, ratio }) {
  const gsap = g();
  if (beamEl) beamEl.style.transformOrigin = "left center";
  if (!motionReady || !gsap || prefersReduced()) { if (beamEl) beamEl.style.transform = `scaleX(${ratio})`; return; }
  if (beamEl) gsap.to(beamEl, { scaleX: ratio, duration: 0.42, ease: "power3.out", overwrite: "auto" });
  gsap.fromTo(".step-node", { y: 6, autoAlpha: 0.7 }, { y: 0, autoAlpha: 1, duration: 0.24, stagger: 0.035, ease: "power2.out", overwrite: "auto", clearProps: "transform,opacity,visibility" });
}

export function animateToastShow(toastEl, barEl) {
  const gsap = g();
  toastEl.classList.add("show");
  if (barEl) barEl.style.transformOrigin = "left center";
  if (!motionReady || !gsap || prefersReduced()) { if (barEl) barEl.style.transform = "scaleX(1)"; return; }
  gsap.killTweensOf([toastEl, barEl]);
  gsap.fromTo(toastEl, { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.24, ease: "power3.out" });
  if (barEl) gsap.fromTo(barEl, { scaleX: 1 }, { scaleX: 0, duration: 1.75, ease: "none" });
}

export function animateToastHide(toastEl) {
  const gsap = g();
  if (!motionReady || !gsap || prefersReduced()) { toastEl.classList.remove("show"); return; }
  gsap.to(toastEl, { y: 10, autoAlpha: 0, duration: 0.2, ease: "power2.in", onComplete: () => toastEl.classList.remove("show") });
}

export function animateModalOpen(boxEl) {
  const gsap = g();
  if (!motionReady || !gsap || prefersReduced() || !boxEl) return;
  gsap.fromTo(boxEl, { y: 12, scale: 0.97, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.22, ease: "power3.out", clearProps: "transform,opacity,visibility" });
}

export function scrollToTarget(hash) {
  const el = typeof hash === "string" ? document.querySelector(hash) : null;
  if (!el) return;
  if (lenis && !prefersReduced()) { lenis.scrollTo(el, { offset: -58 }); return; }
  const gsap = g();
  if (motionReady && gsap && window.ScrollToPlugin && !prefersReduced()) gsap.to(window, { duration: 0.55, scrollTo: { y: hash, offsetY: 58 }, ease: "power3.out" });
  else el.scrollIntoView({ behavior: "auto" });
}

let refreshTimer = null;
export function refreshTriggers() {
  const ST = typeof window !== "undefined" ? window.ScrollTrigger : null;
  if (!ST) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => ST.refresh(), 80);
}
