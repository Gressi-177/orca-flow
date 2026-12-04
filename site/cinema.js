import { CINEMA_PHASES } from "./data.js";
import { getLenis } from "./motion.js";

const g = () => (typeof window !== "undefined" ? window.gsap : null);
const prefersReduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

let activeIdx = -1;
let currentLang = "en";
let cinemaST = null;
let cinemaMm = null;

function setPhase(idx, progress = null, scramble = true) {
  const clamped = Math.max(0, Math.min(CINEMA_PHASES.length - 1, idx));
  const phase = CINEMA_PHASES[clamped];

  const rail = document.querySelector("#cinemaRailFill");
  if (rail) {
    const pct = progress !== null ? progress : (clamped + 1) / CINEMA_PHASES.length;
    rail.style.transform = `scaleY(${Math.max(0.08, Math.min(1, pct))})`;
  }

  if (clamped === activeIdx) return;
  activeIdx = clamped;

  document.querySelectorAll(".cin-step").forEach((el, i) => {
    el.classList.toggle("active", i === clamped);
  });

  ["nodeWorktree", "nodeClaude", "nodeCodex", "nodeVault", "nodePhone"].forEach((id) => {
    document.getElementById(id)?.classList.toggle("lit", phase.nodes.includes(id));
  });
  document.querySelectorAll(".cin-beam").forEach((el, i) => {
    el.classList.toggle("lit", phase.beams.includes(i));
  });

  const engineEl = document.querySelector("#cinEngine");
  const patchEl = document.querySelector("#cinPatch");
  const ctxEl = document.querySelector("#cinCtx");
  const gateEl = document.querySelector("#cinGate");
  const cmdEl = document.querySelector("#cinCmd");

  if (ctxEl) ctxEl.textContent = phase.ctx;
  if (gateEl) {
    gateEl.textContent = phase.verdict;
    gateEl.className = `pill ${phase.tone} mono`;
  }
  if (cmdEl) cmdEl.textContent = phase.cmd;

  const gsap = g();
  if (scramble && gsap && window.ScrambleTextPlugin && !prefersReduced()) {
    if (engineEl) gsap.to(engineEl, { duration: 0.34, scrambleText: { text: phase.engine, chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-", speed: 0.7 } });
    if (patchEl) gsap.to(patchEl, { duration: 0.38, scrambleText: { text: phase.patch, chars: "0123456789abcdef", speed: 0.7 } });
  } else {
    if (engineEl) engineEl.textContent = phase.engine;
    if (patchEl) patchEl.textContent = phase.patch;
  }
}

function seekPhase(idx) {
  if (cinemaST) {
    const targetProgress = (idx + 0.15) / CINEMA_PHASES.length;
    const y = cinemaST.start + (cinemaST.end - cinemaST.start) * targetProgress;
    const lenis = getLenis();
    if (lenis && !prefersReduced()) lenis.scrollTo(y);
    else window.scrollTo(0, y);
  }
  setPhase(idx, (idx + 1) / CINEMA_PHASES.length, true);
}

export function renderCinemaSteps(lang = currentLang) {
  currentLang = lang;
  const list = document.querySelector("#cinemaSteps");
  if (!list) return;
  list.replaceChildren();
  const isVi = lang === "vi";
  CINEMA_PHASES.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cin-step spot-card ${idx === Math.max(0, activeIdx) ? "active" : ""}`;
    btn.dataset.phaseIdx = String(idx);
    const num = document.createElement("span");
    num.className = "cin-num mono";
    num.textContent = p.num;
    const body = document.createElement("div");
    const h = document.createElement("strong");
    h.className = "cin-step-title";
    h.textContent = isVi ? p.titleVi : p.titleEn;
    const d = document.createElement("p");
    d.className = "cin-step-desc";
    d.textContent = isVi ? p.descVi : p.descEn;
    body.append(h, d);
    btn.append(num, body);
    btn.onclick = () => seekPhase(idx);
    list.append(btn);
  });
}

export function initCinema() {
  renderCinemaSteps(currentLang);
  setPhase(0, 0.25, false);

  const gsap = g();
  const ST = typeof window !== "undefined" ? window.ScrollTrigger : null;
  if (!gsap || !ST) return;

  if (cinemaMm) cinemaMm.revert();
  cinemaMm = gsap.matchMedia();

  cinemaMm.add("(min-width: 960px) and (prefers-reduced-motion: no-preference)", () => {
    cinemaST = ST.create({
      trigger: "#cinema",
      start: "top 64px",
      end: "+=190%",
      pin: true,
      scrub: 0.55,
      onUpdate: (self) => {
        const idx = Math.min(CINEMA_PHASES.length - 1, Math.floor(self.progress * CINEMA_PHASES.length));
        setPhase(idx, self.progress, true);
      }
    });
    return () => { cinemaST = null; };
  });
}
