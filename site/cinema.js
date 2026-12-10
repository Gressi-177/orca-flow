import { CINEMA_PHASES } from "./data.js";

let activeIdx = 0;
let currentLang = "en";
let cycleTimer = null;

function setPhase(idx) {
  const clamped = Math.max(0, Math.min(CINEMA_PHASES.length - 1, idx));
  activeIdx = clamped;
  const phase = CINEMA_PHASES[clamped];

  document.querySelectorAll(".cin-step").forEach((el, i) => {
    el.classList.toggle("active", i === clamped);
  });

  ["nodeWorktree", "nodeGuard", "nodeReview", "nodeCi"].forEach((id) => {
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

  if (engineEl) engineEl.textContent = phase.engine;
  if (patchEl) patchEl.textContent = phase.patch;
  if (ctxEl) ctxEl.textContent = phase.ctx;
  if (gateEl) {
    gateEl.textContent = phase.verdict;
    gateEl.className = `badge-mono ${phase.tone} mono`;
  }
  if (cmdEl) cmdEl.textContent = phase.cmd;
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
    btn.className = `cin-step ${idx === activeIdx ? "active" : ""}`;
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
    btn.onclick = () => {
      stopCinemaCycle();
      setPhase(idx);
    };
    list.append(btn);
  });
  const btn = document.querySelector("#cinAutoBtn");
  if (btn) btn.textContent = isVi ? (cycleTimer ? "Tự chuyển: BẬT" : "Tự chuyển") : (cycleTimer ? "Cycle: ON" : "Auto Cycle");
}

function stopCinemaCycle() {
  if (!cycleTimer) return;
  clearInterval(cycleTimer);
  cycleTimer = null;
  const btn = document.querySelector("#cinAutoBtn");
  if (btn) {
    btn.classList.remove("active");
    btn.textContent = currentLang === "vi" ? "Tự chuyển" : "Auto Cycle";
  }
}

export function initCinema() {
  renderCinemaSteps(currentLang);
  setPhase(0);
  const autoBtn = document.querySelector("#cinAutoBtn");
  autoBtn?.addEventListener("click", () => {
    if (cycleTimer) {
      stopCinemaCycle();
      return;
    }
    autoBtn.classList.add("active");
    autoBtn.textContent = currentLang === "vi" ? "Tự chuyển: BẬT" : "Cycle: ON";
    cycleTimer = setInterval(() => setPhase((activeIdx + 1) % CINEMA_PHASES.length), 2600);
  });
}
