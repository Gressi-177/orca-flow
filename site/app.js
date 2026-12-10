import { I18N } from "./i18n.js";
import { CLI_MODES, ADE_WORKTREES, PIPELINE_STAGES, STACKS, CATALOG } from "./data.js";
import {
  initHeroCanvas, initMotion, flipUpdate, animateAdeStream, animatePipeline,
  animateToastShow, animateToastHide, animateModalOpen,
  scrollToTarget, setModalScrollLock, refreshTriggers
} from "./motion.js";
import { initCinema, renderCinemaSteps } from "./cinema.js";
import { initSealLab, renderSealLab } from "./seal-lab.js";
import { initPlaybook, renderPlaybook } from "./playbook.js";

const CURSOR_SETS = {};
const state = {
  lang: "en", theme: "dark", cliMode: "audit", wtId: "stats", autoAde: false,
  activeAgents: ["claude", "codex", "antigravity"], stealth: false, withCi: false,
  signals: new Set(["auth"]), stack: "node-ts", cat: "all", query: "", expanded: true, cmdIdx: 0, cmdQuery: ""
};
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const t = (k) => (I18N[state.lang] && I18N[state.lang][k]) || k;
let toastTimer = null, autoTimer = null;

function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
const setAct = (sel, key, val) => $$(sel).forEach((b) => b.classList.toggle("active", b.dataset[key] === val));

function copyText(text) {
  navigator.clipboard?.writeText?.(text)?.catch(() => {});
  $("#toastCmd").textContent = text.replace(/\n/g, " ; ");
  const toast = $("#copyToast");
  animateToastShow(toast, $("#toastBar"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => animateToastHide(toast), 1750);
}

function renderStaticI18n() {
  document.documentElement.lang = state.lang;
  $$("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $("#dirSearch").placeholder = t("dir.searchPlaceholder");
  $("#cmdkInput").placeholder = t("cmdk.placeholder");
  $("#langEn").classList.toggle("active", state.lang === "en");
  $("#langVi").classList.toggle("active", state.lang === "vi");
  $("#adeAutoBtn").textContent = t(state.autoAde ? "ade.autoOn" : "ade.auto");
}

const renderCliMode = () => { setAct("[data-cli]", "cli", state.cliMode); $("#heroCliCode").textContent = CLI_MODES[state.cliMode]; };

function renderAde(animate = true) {
  const wt = ADE_WORKTREES.find((w) => w.id === state.wtId) || ADE_WORKTREES[0];
  const side = $("#adeSidebarList");
  side.replaceChildren();
  ADE_WORKTREES.forEach((item) => {
    const b = make("button", `wt-btn mono ${item.id === wt.id ? "active" : ""}`, item.branch);
    b.type = "button";
    b.onclick = () => { if (state.autoAde) toggleAutoAde(false); state.wtId = item.id; renderAde(true); };
    side.append(b);
  });

  $("#adeActiveBranch").textContent = wt.branch;
  const term = $("#adeTerminal"); term.replaceChildren();
  wt.lines.forEach(([kind, txt], i) => {
    const row = make("div", `term-line ${kind}`);
    row.append(make("span", "term-ln", String(i + 1)), make("span", "", txt));
    term.append(row);
  });
  $("#insCtx").textContent = wt.ctx;
  const ctxBar = $("#insCtxBar"); ctxBar.style.background = wt.ctxPct >= 75 ? "var(--amber)" : "var(--green)";
  $("#insGate").textContent = `${wt.status} · ${wt.risk}`; $("#insModel").textContent = wt.model;
  if (animate) animateAdeStream({ patchEl: $("#insPatch"), patchText: wt.patchId, ctxBarEl: ctxBar, ctxPct: wt.ctxPct });
  else { $("#insPatch").textContent = wt.patchId; ctxBar.style.transform = `scaleX(${wt.ctxPct / 100})`; }
}

function toggleAutoAde(force) {
  state.autoAde = typeof force === "boolean" ? force : !state.autoAde;
  clearInterval(autoTimer);
  $("#adeAutoBtn").classList.toggle("active", state.autoAde);
  $("#adeAutoBtn").textContent = t(state.autoAde ? "ade.autoOn" : "ade.auto");
  if (state.autoAde) {
    autoTimer = setInterval(() => {
      const i = ADE_WORKTREES.findIndex((w) => w.id === state.wtId);
      state.wtId = ADE_WORKTREES[(i + 1) % ADE_WORKTREES.length].id; renderAde(true);
    }, 3400);
  }
}

function renderPipeline(animate = false) {
  $$("[data-sig]").forEach((b) => b.classList.toggle("active", state.signals.has(b.dataset.sig)));
  const crit = state.signals.has("auth") || state.signals.has("billing") || state.signals.has("db");
  const std = !crit && state.signals.has("large"), solo = state.activeAgents.length === 1;
  setAct("[data-preset]", "preset", crit ? "crit" : std ? "std" : "fast");
  const laneEl = $("#pipeLaneOut"), gateEl = $("#pipeGateOut"), chkEl = $("#pipeChecklistOut");
  if (crit) {
    laneEl.textContent = state.lang === "vi" ? "LUỒNG TỐI TRỌNG (CRITICAL)" : "CRITICAL PATH LANE";
    laneEl.style.color = "var(--amber)";
    gateEl.textContent = solo
      ? (state.lang === "vi" ? "1x Review độc lập + Duyệt Tay" : "1x Fresh-Context Review + Human")
      : (state.lang === "vi" ? "1x Review chéo AI + Duyệt Tay" : "1x Cross-Vendor AI + Human");
  } else if (std) {
    laneEl.textContent = state.lang === "vi" ? "LUỒNG TIÊU CHUẨN" : "STANDARD FEATURE LANE";
    laneEl.style.color = "var(--cyan)";
    gateEl.textContent = solo
      ? (state.lang === "vi" ? "Gate cục bộ + 1x Review độc lập" : "Local Gate + 1x Fresh-Context")
      : (state.lang === "vi" ? "Gate cục bộ + 1x Review chéo AI" : "Local Gate + 1x Cross-Vendor");
  } else {
    laneEl.textContent = state.lang === "vi" ? "LUỒNG NHANH (FAST)" : "FAST LANE (DOCS ONLY)";
    laneEl.style.color = "var(--green)"; gateEl.textContent = state.lang === "vi" ? "Gate thay đổi + Tự mở PR" : "Changed Gate + Fast-Lane PR";
  }

  const hits = [];
  if (state.signals.has("auth") || state.signals.has("billing")) hits.push("security.md");
  if (state.signals.has("db")) hits.push("migrations.md");
  if (chkEl) {
    chkEl.textContent = crit
      ? `${hits.join(" + ")} · ${state.lang === "vi" ? "cấm --allow-skip" : "--allow-skip blocked"}`
      : std
        ? (state.lang === "vi" ? "patch-id seal bắt buộc · cho phép --allow-skip" : "patch-id seal required · standard checks")
        : (state.lang === "vi" ? "Bỏ qua AI review (0 token) · chỉ quét secret" : "0 LLM tokens · secret scan only");
  }

  const stepper = $("#pipeStepper"); stepper.replaceChildren();
  PIPELINE_STAGES.forEach((st, idx) => {
    const bypassed = !crit && !std && idx === 3, isHuman = crit && idx >= 3;
    const revSub = solo ? t("pipe.stSolo") : t("pipe.stPeer");
    const subTxt = bypassed ? t("pipe.stSkip") : idx === 3 ? revSub : isHuman ? t("pipe.stHuman") : t("pipe.stRun");
    const label = idx === 3 && !bypassed && solo ? (state.lang === "vi" ? "04 Độc lập" : "04 Fresh-Ctx") : st[state.lang];
    const node = make("div", `step-node mono ${isHuman ? "human" : bypassed ? "bypassed" : "active"}`);
    node.append(make("span", "", label), make("span", `badge-mono ${bypassed ? "rose" : isHuman ? "amber" : "green"} mono`, subTxt));
    stepper.append(node);
  });
  const ratio = crit ? 1 : std ? 0.85 : 0.62;
  if (animate) animatePipeline({ beamEl: $("#pipeBeam"), ratio }); else $("#pipeBeam").style.transform = `scaleX(${ratio})`;
}

function effectiveStackJson() {
  const cfg = STACKS[state.stack];
  const cloned = structuredClone(cfg.json);
  cloned.agents = { ...cloned.agents, defaultLead: state.activeAgents[0], allowedWorkers: [...state.activeAgents], reviewMode: state.activeAgents.length === 1 ? "independent" : "cross-vendor" };
  return cloned;
}

function compactJson(obj) {
  return JSON.stringify(obj, (_, v) => {
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) return `__INLINE__${JSON.stringify(v)}__INLINE__`;
    if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= 3 && Object.values(v).every((x) => typeof x !== "object")) {
      return `__INLINE__${JSON.stringify(v)}__INLINE__`;
    }
    return v;
  }, 2).replace(/"__INLINE__(.*?)__INLINE__"/g, (_, inner) => inner.replace(/\\"/g, '"').replace(/,/g, ", ").replace(/:/g, ": "));
}

function renderStack() {
  const cfg = STACKS[state.stack]; setAct("[data-stack]", "stack", state.stack);
  $$("[data-agent]").forEach((b) => b.classList.toggle("active", state.activeAgents.includes(b.dataset.agent)));
  $("#stealthToggle")?.classList.toggle("active", state.stealth);
  $("#withCiToggle")?.classList.toggle("active", state.withCi);
  const n = state.activeAgents.length;
  const topo = n === 1 ? "SOLO" : n === 2 ? "DUO" : "TRI";
  const modeLbl = n === 1 ? (state.lang === "vi" ? "ĐỘC LẬP" : "INDEPENDENT") : (state.lang === "vi" ? "REVIEW CHÉO" : "CROSS-VENDOR");
  const pill = $("#rosterModePill");
  if (pill) pill.textContent = `${topo} · ${modeLbl}`;
  const sumTxt = state.lang === "vi" ? cfg.summaryVi : cfg.summaryEn;
  const extra = state.stealth
    ? ` · ${state.lang === "vi" ? "Tàng hình (.git/orca-flow/config.json)" : "Stealth (.git/orca-flow/config.json)"}`
    : (state.withCi ? " · + .github/workflows/orca-flow.yml" : "");
  $("#stackSummary").textContent = `${sumTxt}${extra}`;
  const ed = $("#stackEditor"); ed.replaceChildren();
  compactJson(effectiveStackJson()).split("\n").forEach((ln, i) => {
    const row = make("div", "term-line"), code = make("span");
    row.append(make("span", "term-ln", String(i + 1)));
    const m = ln.match(/^(\s*)"([^"]+)":\s*(.+)$/);
    if (m) {
      code.append(document.createTextNode(m[1]), make("span", "json-k", `"${m[2]}"`), document.createTextNode(": "));
      const cls = m[3].startsWith('"') ? "json-s" : /^\d/.test(m[3]) ? "json-n" : "";
      code.append(cls ? make("span", cls, m[3]) : document.createTextNode(m[3]));
    } else code.textContent = ln;
    row.append(code); ed.append(row);
  });
}

function renderDirectory() {
  setAct("[data-cat]", "cat", state.cat);
  const q = state.query.trim().toLowerCase();
  const filtered = CATALOG.filter((it) => (state.cat === "all" || it.surface === state.cat) && (!q || `${it.id} ${it.cmd} ${it.en} ${it.vi}`.toLowerCase().includes(q)));
  const showAll = state.expanded || state.cat !== "all" || q.length > 0;
  const visible = showAll ? filtered : filtered.slice(0, 9);
  $("#dirCount").textContent = `${visible.length} / ${filtered.length}`;
  $("#dirExpandBtn").style.display = state.cat === "all" && !q ? "inline-flex" : "none";
  $("#dirExpandBtn").textContent = t(state.expanded ? "dir.compactView" : "dir.expandAll");
  $("#dirEmpty").classList.toggle("show", visible.length === 0);
  const body = $("#dirBody"), labels = { cli: "CLI", slash: "/SLASH", auto: "AUTO", check: "CHECK" };
  flipUpdate("#dirBody .dir-row", () => {
    body.replaceChildren();
    visible.forEach((item) => {
      const card = make("div", "dir-item dir-row"), left = make("div", "dir-item-l"), top = make("div", "dir-item-top");
      top.append(make("span", "dir-surf mono", labels[item.surface] || "CLI"), make("span", "dir-id mono", item.id));
      left.append(top, make("div", "dir-desc", item[state.lang]));
      const btn = make("button", "ctrl-box mono", t("hero.copyCmd")); btn.type = "button";
      btn.onclick = (e) => { e.stopPropagation(); copyText(item.cmd); };
      card.onclick = () => copyText(item.cmd);
      card.append(left, btn); body.append(card);
    });
  });
  refreshTriggers();
}

function getCmdkItems() {
  const acts = [
    ["01 · Tính năng Bento", "01 · Bento Features", "JUMP", () => scrollToTarget("#pillars")],
    ["02 · Mô phỏng Patch-ID", "02 · Patch-ID Lab", "JUMP", () => scrollToTarget("#seal-lab")],
    ["03 · Risk Router & Config", "03 · Agents & Config", "JUMP", () => scrollToTarget("#guardrails")],
    ["04 · Vòng đời & Kịch bản", "04 · Workflows", "JUMP", () => scrollToTarget("#playbook")],
    ["05 · Bảng tra cứu 38 mục", "05 · Reference (38 Items)", "JUMP", () => scrollToTarget("#directory")],
    ["Đổi Sáng / Tối", "Toggle Dark / Light Theme", "ACTION", toggleTheme],
    ["Switch Language: EN / VI", "Switch Language: EN / VI", "ACTION", () => setLang(state.lang === "en" ? "vi" : "en")]
  ].map(([vi, en, tag, fn]) => ({ label: state.lang === "vi" ? vi : en, tag, fn }));
  const all = [...acts, ...CATALOG.map((c) => ({ label: `${c.id} — ${c[state.lang]}`, tag: c.budget, fn: () => copyText(c.cmd) }))];
  const q = state.cmdQuery.trim().toLowerCase();
  return q ? all.filter((x) => x.label.toLowerCase().includes(q)).slice(0, 12) : all.slice(0, 10);
}

function renderCmdk() {
  const list = $("#cmdkList"), items = getCmdkItems();
  state.cmdIdx = Math.max(0, Math.min(state.cmdIdx, items.length - 1)); list.replaceChildren();
  items.forEach((it, idx) => {
    const b = make("button", `cmdk-item ${idx === state.cmdIdx ? "active" : ""}`); b.type = "button";
    b.append(make("span", "", it.label), make("span", "ver-tag mono", it.tag));
    b.onclick = () => { it.fn(); closeCmdk(); }; list.append(b);
  });
}

function openCmdk() { $("#cmdkModal").classList.add("open"); setModalScrollLock(true); state.cmdQuery = ""; state.cmdIdx = 0; $("#cmdkInput").value = ""; renderCmdk(); animateModalOpen($("#cmdkBox")); $("#cmdkInput").focus(); }
const closeCmdk = () => { $("#cmdkModal").classList.remove("open"); setModalScrollLock(false); };
function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", state.theme);
  $("#themeIcon").innerHTML = state.theme === "dark" ? '<circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />' : '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />';
}
function setLang(l) { state.lang = l; renderStaticI18n(); renderSealLab(l); renderCinemaSteps(l); renderPlaybook(l); renderAde(false); renderPipeline(false); renderStack(); renderDirectory(); }

function bindEvents() {
  $$("a.nav-link, a.hero-link").forEach((a) => {
    if (!a.getAttribute("href")?.startsWith("#")) return;
    a.onclick = (e) => { e.preventDefault(); scrollToTarget(a.getAttribute("href")); };
  });
  $("#langEn").onclick = () => setLang("en"); $("#langVi").onclick = () => setLang("vi"); $("#themeBtn").onclick = toggleTheme;
  $$("[data-cli]").forEach((b) => b.onclick = () => { state.cliMode = b.dataset.cli; renderCliMode(); });
  $("#heroCopyCmd").onclick = () => copyText(CLI_MODES[state.cliMode]);
  $("#ctaCopyBtn").onclick = () => copyText("npx orca-flow@latest stats");
  $("#adeReplayBtn").onclick = () => renderAde(true); $("#adeAutoBtn").onclick = () => toggleAutoAde();
  $$("[data-sig]").forEach((b) => b.onclick = () => {
    const s = b.dataset.sig;
    if (s === "docs") state.signals = new Set(["docs"]);
    else { state.signals.delete("docs"); state.signals.has(s) ? state.signals.delete(s) : state.signals.add(s); }
    if (!state.signals.size) state.signals.add("docs");
    renderPipeline(true);
  });
  $$("[data-preset]").forEach((b) => b.onclick = () => { state.signals = new Set(b.dataset.preset === "crit" ? ["auth"] : b.dataset.preset === "std" ? ["large"] : ["docs"]); renderPipeline(true); });
  $$("[data-stack]").forEach((b) => b.onclick = () => { state.stack = b.dataset.stack; renderStack(); });
  $$("[data-agent]").forEach((b) => b.onclick = () => {
    const id = b.dataset.agent, has = state.activeAgents.includes(id);
    if (has && state.activeAgents.length === 1) return;
    state.activeAgents = has ? state.activeAgents.filter((a) => a !== id) : ["claude", "codex", "antigravity"].filter((a) => a === id || state.activeAgents.includes(a));
    renderPipeline(true); renderStack();
  });
  $("#stealthToggle").onclick = () => { state.stealth = !state.stealth; if (state.stealth) state.withCi = false; renderStack(); };
  $("#withCiToggle").onclick = () => { state.withCi = !state.withCi; if (state.withCi) state.stealth = false; renderStack(); };
  $("#copyInitBtn").onclick = () => copyText(`oflow init --preset ${state.stack} --agents ${state.activeAgents.join(",")}${state.stealth ? " --stealth" : ""}${state.withCi ? " --with-ci" : ""}`);
  $("#copyJsonBtn").onclick = () => copyText(compactJson(effectiveStackJson()));
  $$("[data-cat]").forEach((b) => b.onclick = () => { state.cat = b.dataset.cat; if (state.cat === "all") state.expanded = true; renderDirectory(); });
  $("#dirExpandBtn").onclick = () => { state.expanded = !state.expanded; renderDirectory(); };
  $("#dirSearch").oninput = (e) => { state.query = e.target.value; renderDirectory(); };
  $("#dirResetBtn").onclick = () => { state.query = ""; state.cat = "all"; state.expanded = true; $("#dirSearch").value = ""; renderDirectory(); };
  $("#cmdkBtn").onclick = openCmdk; $("#cmdkModal").onclick = (e) => { if (e.target.id === "cmdkModal") closeCmdk(); };
  $("#cmdkInput").oninput = (e) => { state.cmdQuery = e.target.value; state.cmdIdx = 0; renderCmdk(); };
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCmdk(); }
    if (!$("#cmdkModal").classList.contains("open")) return;
    const items = getCmdkItems();
    if (e.key === "Escape") closeCmdk();
    else if (e.key === "ArrowDown") { e.preventDefault(); state.cmdIdx = (state.cmdIdx + 1) % Math.max(1, items.length); renderCmdk(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); state.cmdIdx = (state.cmdIdx - 1 + Math.max(1, items.length)) % Math.max(1, items.length); renderCmdk(); }
    else if (e.key === "Enter" && items[state.cmdIdx]) { e.preventDefault(); items[state.cmdIdx].fn(); closeCmdk(); }
  });
}

renderStaticI18n(); renderCliMode(); renderAde(false); renderPipeline(false); renderStack(); renderDirectory(); bindEvents();
initHeroCanvas($("#heroCanvas"));
initMotion({ onSectionEnter: (id) => $$(".nav-link").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${id}`)) });
initCinema();
initSealLab({ copyText });
initPlaybook({ copyText, onFilterCatalog: (cat) => { state.cat = cat; state.expanded = true; renderDirectory(); scrollToTarget("#directory"); } });
