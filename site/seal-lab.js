export const CI_WORKFLOW_PREVIEW = `name: orca-flow Seal

on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

permissions:
  contents: read

jobs:
  verify-seal:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npx --yes orca-flow@latest gate --force
      - run: npx --yes orca-flow@latest review verify-ci --mode advisory`;

export const SEAL_SCENARIOS = [
  {
    id: "reviewed",
    tabEn: "01 · Reviewed & Sealed",
    tabVi: "01 · Đã Review & Dán Tem",
    branch: "feat/login",
    diffBadge: "+12 / -2 lines",
    sha: "a1b2c3d",
    shaState: "ok",
    shaNoteEn: "parent: M1 · time: 10:05",
    shaNoteVi: "parent: M1 · lúc 10:05",
    pid: "9f8e41c",
    pidState: "ok",
    pidNoteEn: "Hash of +/- diff vs M1",
    pidNoteVi: "Hash chỉ các dòng +/- so với M1",
    prBadge: "CI · VERIFIED",
    prTone: "green",
    trailer: "<!-- orca-flow-verdict: lane=standard patch-id=9f8e41c by=agent:codex base=main -->",
    cmd: "oflow review run && oflow pr",
    noteEn: "Local review stores patch-id 9f8e41c; oflow pr embeds the hidden seal in the PR body.",
    noteVi: "oflow review lưu dấu 9f8e41c; oflow pr dán tem ẩn vào cuối mô tả PR.",
    matrix: [
      { kEn: "Commit SHA Lock", kVi: "Khóa Commit SHA", badge: "PASS", tone: "green", dEn: "HEAD matches a1b2c3d", dVi: "HEAD khớp a1b2c3d" },
      { kEn: "Loose PR Label", kVi: "Gắn Cờ Lỏng", badge: "PASS", tone: "green", dEn: "Approved label present", dVi: "Có nhãn đã duyệt" },
      { kEn: "Local (No CI)", kVi: "Máy Local (Chưa CI)", badge: "CURRENT", tone: "green", dEn: "oflow pr verifies verdict=current", dVi: "oflow pr kiểm tra verdict=current" },
      { kEn: "GitHub CI Seal", kVi: "GitHub CI Seal", badge: "EXIT 0", tone: "green", dEn: "Live patch-id == 9f8e41c", dVi: "patch-id thực tế == 9f8e41c" }
    ]
  },
  {
    id: "rebase",
    tabEn: "02 · Clean Rebase",
    tabVi: "02 · Rebase Sạch",
    branch: "feat/login",
    diffBadge: "+12 / -2 (unchanged)",
    sha: "a1b2c3d -> c9d8f01",
    shaState: "bad",
    shaNoteEn: "CHANGED: parent moved M1 -> M2",
    shaNoteVi: "ĐỔI MÃ: parent đổi từ M1 -> M2",
    pid: "9f8e41c == 9f8e41c",
    pidState: "ok",
    pidNoteEn: "UNCHANGED: identical +/- diff",
    pidNoteVi: "GIỮ NGUYÊN: nội dung +/- không đổi",
    prBadge: "CI · VERIFIED",
    prTone: "green",
    trailer: "<!-- orca-flow-verdict: lane=standard patch-id=9f8e41c by=agent:codex base=main -->",
    cmd: "git rebase origin/main && git push --force-with-lease",
    noteEn: "Rebase changes parent commit & timestamp, invalidating Commit SHA. patch-id stays 9f8e41c — CI stays green with 0 re-review tokens.",
    noteVi: "Rebase làm đổi Commit SHA (do đổi parent M1->M2). Nhưng patch-id vẫn là 9f8e41c nên CI vẫn XANH — không tốn token review lại.",
    matrix: [
      { kEn: "Commit SHA Lock", kVi: "Khóa Commit SHA", badge: "STALE", tone: "rose", dEn: "Wastes AI tokens re-reviewing", dVi: "Mất dấu! Phải tốn token review lại" },
      { kEn: "Loose PR Label", kVi: "Gắn Cờ Lỏng", badge: "PASS", tone: "green", dEn: "No diff integrity check", dVi: "Cho qua nhưng không kiểm tra diff" },
      { kEn: "Local (No CI)", kVi: "Máy Local (Chưa CI)", badge: "CURRENT", tone: "green", dEn: "oflow pr still passes locally", dVi: "oflow pr vẫn nhận tem hợp lệ" },
      { kEn: "GitHub CI Seal", kVi: "GitHub CI Seal", badge: "EXIT 0", tone: "green", dEn: "Verified 9f8e41c == 9f8e41c", dVi: "Khớp 9f8e41c -> Đèn XANH luôn" }
    ]
  },
  {
    id: "tamper",
    tabEn: "03 · Post-Review Edit",
    tabVi: "03 · Sửa Sau Review",
    branch: "feat/login",
    diffBadge: "+13 / -2 (+1 line)",
    sha: "c9d8f01 -> f4e5d6a",
    shaState: "warn",
    shaNoteEn: "New commit pushed after review",
    shaNoteVi: "Có commit sửa code sau review",
    pid: "9f8e41c != 3a1c77b",
    pidState: "bad",
    pidNoteEn: "MISMATCH: diff changed after seal",
    pidNoteVi: "LỆCH MÃ: diff đã đổi sau dán tem",
    prBadge: "CI · BLOCKED (EXIT 3)",
    prTone: "rose",
    trailer: "<!-- orca-flow-verdict: lane=standard patch-id=9f8e41c by=agent:codex base=main -->",
    cmd: "oflow review run && oflow pr",
    noteEn: "Any 1-line edit or bad conflict resolution flips patch-id (exit 3). Run `oflow review run && oflow pr` to update the open PR seal in-place to 3a1c77b.",
    noteVi: "Chỉ cần sửa 1 dòng (hoặc giải conflict sai), patch-id lệch ngay (exit 3). Chạy `oflow review run && oflow pr` để dán tem mới 3a1c77b lên PR đang mở.",
    matrix: [
      { kEn: "Commit SHA Lock", kVi: "Khóa Commit SHA", badge: "BLOCKED", tone: "cyan", dEn: "Catches post-review change", dVi: "Chặn được sửa hậu-review" },
      { kEn: "Loose PR Label", kVi: "Gắn Cờ Lỏng", badge: "LEAKED!", tone: "rose", dEn: "Danger: merges unreviewed code", dVi: "Nguy hiểm: lọt code chưa review" },
      { kEn: "Local (No CI)", kVi: "Máy Local (Chưa CI)", badge: "BLOCKED", tone: "amber", dEn: "oflow pr stops (verdict=stale)", dVi: "oflow pr chặn lại (verdict=stale)" },
      { kEn: "GitHub CI Seal", kVi: "GitHub CI Seal", badge: "EXIT 3", tone: "rose", dEn: "patch-id-mismatch -> re-seal", dVi: "Báo ĐỎ -> review lại & update tem" }
    ]
  },
  {
    id: "advisory",
    tabEn: "04 · Teammate Manual PR",
    tabVi: "04 · PR Tay Đồng Nghiệp",
    branch: "fix/typo-ui",
    diffBadge: "+4 / -1 (no seal)",
    sha: "77bc109",
    shaState: "warn",
    shaNoteEn: "Manual commit by teammate",
    shaNoteVi: "Commit thủ công không dùng oflow",
    pid: "unsealed (secrets clean)",
    pidState: "ok",
    pidNoteEn: "No seal comment in PR body",
    pidNoteVi: "PR chưa có tem orca-flow-verdict",
    prBadge: "CI · ADVISORY PASS",
    prTone: "green",
    trailer: "(no orca-flow-verdict comment — manual teammate PR)",
    cmd: "oflow init --with-ci --ci-mode advisory",
    noteEn: "Advisory CI lets teammates without oflow pass after secret scanning, while AI PRs with tampered seals are still rejected.",
    noteVi: "CI chế độ advisory cho qua PR tay của đồng đội sau khi quét secret, nhưng PR AI có tem bị sửa lén vẫn bị chặn.",
    matrix: [
      { kEn: "Strict CI Seal", kVi: "CI Strict", badge: "EXIT 3", tone: "amber", dEn: "Requires seal on all code PRs", dVi: "Ép mọi PR code đều phải có tem" },
      { kEn: "Loose PR Label", kVi: "Gắn Cờ Lỏng", badge: "UNSAFE", tone: "rose", dEn: "No secret scan on diff", dVi: "Không tự quét lộ secret" },
      { kEn: "Local (No CI)", kVi: "Máy Local (Chưa CI)", badge: "0 FRICTION", tone: "green", dEn: "Stealth mode leaves 0 repo traces", dVi: "Chế độ stealth sạch 100% git" },
      { kEn: "Advisory CI Seal", kVi: "CI Advisory", badge: "EXIT 0", tone: "green", dEn: "advisory-unsealed PASS (secrets ok)", dVi: "Cho qua sau khi quét sạch secret" }
    ]
  }
];

let activeId = "reviewed";
let curLang = "en";
let autoTimer = null;
let onCopy = () => {};

function svgEl(tag, attrs = {}, text) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

function drawPillNode(svg, x, y, sha, sub, stroke, fill = "var(--surface)", dashed = false) {
  svg.append(
    svgEl("rect", { x: x - 34, y: y - 14, width: 68, height: 28, rx: 3, fill, stroke, "stroke-width": 1.6, ...(dashed ? { "stroke-dasharray": "3 3" } : {}) }),
    svgEl("text", { x, y: y + 4, "text-anchor": "middle", fill: dashed ? "var(--fg-muted)" : "var(--fg-primary)", "font-family": "IBM Plex Mono, monospace", "font-size": 10.5, "font-weight": 600 }, sha),
  );
  if (sub) svg.append(svgEl("text", { x, y: y + 25, "text-anchor": "middle", fill: "var(--fg-muted)", "font-family": "IBM Plex Mono, monospace", "font-size": 9 }, sub));
}

function renderGraph(id, diffBadge) {
  const svg = document.querySelector("#sealGraphSvg");
  if (!svg) return;
  svg.replaceChildren();
  const mono = { "font-family": "IBM Plex Mono, monospace", "font-size": 9.5 };

  svg.append(svgEl("text", { x: 14, y: 40, fill: "var(--fg-muted)", ...mono }, "main"));
  svg.append(svgEl("text", {
    x: 446, y: 17, "text-anchor": "end",
    fill: id === "tamper" ? "var(--rose)" : "var(--green)", ...mono, "font-weight": 600,
  }, `diff: ${diffBadge}`));

  if (id === "reviewed") {
    drawPillNode(svg, 94, 36, "M1", "", "var(--border-strong)", "var(--bg-plane)");
    svg.append(svgEl("path", { d: "M 94 50 C 94 82, 134 90, 174 90", fill: "none", stroke: "var(--cyan)", "stroke-width": 1.8 }));
    drawPillNode(svg, 212, 90, "a1b2c3d", "feat/login", "var(--green)", "var(--green-bg)");
  } else if (id === "rebase") {
    svg.append(svgEl("line", { x1: 128, y1: 36, x2: 204, y2: 36, stroke: "var(--cyan)", "stroke-width": 1.8 }));
    drawPillNode(svg, 94, 36, "M1", "", "var(--border-strong)", "var(--bg-plane)");
    drawPillNode(svg, 238, 36, "M2", "", "var(--cyan)", "var(--cyan-bg)");
    svg.append(svgEl("path", { d: "M 94 50 C 94 80, 108 90, 130 90", fill: "none", stroke: "var(--fg-muted)", "stroke-dasharray": "4 4", "stroke-width": 1.3 }));
    drawPillNode(svg, 164, 90, "a1b2c3d", "before", "var(--fg-muted)", "var(--bg-inset)", true);
    svg.append(svgEl("path", { d: "M 198 90 L 300 90", fill: "none", stroke: "var(--green)", "stroke-dasharray": "4 3", "stroke-width": 1.6 }));
    svg.append(svgEl("text", { x: 249, y: 84, "text-anchor": "middle", fill: "var(--green)", ...mono }, "rebase"));
    svg.append(svgEl("path", { d: "M 238 50 C 238 74, 272 90, 300 90", fill: "none", stroke: "var(--cyan)", "stroke-width": 1.8 }));
    drawPillNode(svg, 338, 90, "c9d8f01", "SHA changed", "var(--green)", "var(--green-bg)");
  } else if (id === "tamper") {
    svg.append(svgEl("line", { x1: 128, y1: 36, x2: 184, y2: 36, stroke: "var(--border-strong)", "stroke-width": 1.8 }));
    drawPillNode(svg, 94, 36, "M1", "", "var(--border-strong)", "var(--bg-plane)");
    drawPillNode(svg, 218, 36, "M2", "", "var(--border-strong)", "var(--bg-plane)");
    svg.append(svgEl("path", { d: "M 218 50 C 218 82, 236 90, 250 90", fill: "none", stroke: "var(--cyan)", "stroke-width": 1.8 }));
    drawPillNode(svg, 284, 90, "c9d8f01", "sealed", "var(--cyan)", "var(--bg-plane)");
    svg.append(svgEl("line", { x1: 318, y1: 90, x2: 344, y2: 90, stroke: "var(--rose)", "stroke-width": 2 }));
    drawPillNode(svg, 380, 90, "f4e5d6a", "+1 edit", "var(--rose)", "var(--rose-bg)");
  } else {
    svg.append(svgEl("line", { x1: 128, y1: 36, x2: 184, y2: 36, stroke: "var(--border-strong)", "stroke-width": 1.8 }));
    drawPillNode(svg, 94, 36, "M1", "", "var(--border-strong)", "var(--bg-plane)");
    drawPillNode(svg, 218, 36, "M2", "", "var(--border-strong)", "var(--bg-plane)");
    svg.append(svgEl("path", { d: "M 218 50 C 218 82, 248 90, 286 90", fill: "none", stroke: "var(--border-strong)", "stroke-width": 1.8 }));
    drawPillNode(svg, 320, 90, "77bc109", "fix/typo-ui", "var(--border-strong)", "var(--bg-plane)");
  }
}

function renderLab() {
  const sc = SEAL_SCENARIOS.find((s) => s.id === activeId) || SEAL_SCENARIOS[0], vi = curLang === "vi";
  const tabs = document.querySelector("#sealTabs");
  if (tabs) {
    tabs.replaceChildren(...SEAL_SCENARIOS.map((item) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: `tab-chip mono ${item.id === sc.id ? "active" : ""}`, textContent: vi ? item.tabVi : item.tabEn });
      b.onclick = () => { stopAuto(); activeId = item.id; renderLab(); };
      return b;
    }));
  }
  renderGraph(sc.id, sc.diffBadge);
  const setHash = (sel, txt, state) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.className = `hash-val mono ${state}`;
    const dot = document.createElement("span");
    dot.className = `status-dot ${state === "ok" ? "green" : state === "bad" ? "rose" : "amber"}`;
    el.replaceChildren(dot, document.createTextNode(txt));
  };
  const setText = (sel, txt, cls) => { const el = document.querySelector(sel); if (el) { el.textContent = txt; if (cls) el.className = cls; } };
  setHash("#sealShaVal", sc.sha, sc.shaState);
  setHash("#sealPidVal", sc.pid, sc.pidState);
  setText("#sealShaNote", vi ? sc.shaNoteVi : sc.shaNoteEn);
  setText("#sealPidNote", vi ? sc.pidNoteVi : sc.pidNoteEn);
  setText("#sealPrBranch", sc.branch);
  setText("#sealPrBadge", sc.prBadge, `badge-mono ${sc.prTone} mono`);
  setText("#sealTrailerCode", sc.trailer);
  setText("#sealActionCmd", sc.cmd);
  setText("#sealActionDesc", vi ? sc.noteVi : sc.noteEn);

  const matrix = document.querySelector("#sealMatrix");
  if (matrix) {
    matrix.replaceChildren(...sc.matrix.map((cell) => {
      const row = Object.assign(document.createElement("div"), { className: "seal-row" });
      const left = Object.assign(document.createElement("div"), { className: "seal-row-l" });
      left.append(
        Object.assign(document.createElement("div"), { className: "seal-row-k", textContent: vi ? cell.kVi : cell.kEn }),
        Object.assign(document.createElement("div"), { className: "seal-row-d", textContent: vi ? cell.dVi : cell.dEn }),
      );
      row.append(left, Object.assign(document.createElement("span"), { className: `badge-mono ${cell.tone} mono`, textContent: cell.badge }));
      return row;
    }));
  }
  const autoBtn = document.querySelector("#sealAutoBtn");
  if (autoBtn) { autoBtn.textContent = vi ? (autoTimer ? "Tự chạy: BẬT" : "Tự chạy") : (autoTimer ? "Auto: ON" : "Auto Demo"); autoBtn.classList.toggle("active", Boolean(autoTimer)); }
}

const stopAuto = () => { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } };
export function renderSealLab(lang = curLang) { curLang = lang; renderLab(); }

export function initSealLab({ copyText } = {}) {
  if (copyText) onCopy = copyText;
  const yamlEl = document.querySelector("#sealCiYaml");
  if (yamlEl) yamlEl.textContent = CI_WORKFLOW_PREVIEW;
  document.querySelector("#sealCopyAction")?.addEventListener("click", () => onCopy((SEAL_SCENARIOS.find((s) => s.id === activeId) || SEAL_SCENARIOS[0]).cmd));
  document.querySelector("#sealCopyYaml")?.addEventListener("click", () => onCopy(CI_WORKFLOW_PREVIEW));
  document.querySelector("#sealCopyInitCi")?.addEventListener("click", () => onCopy("oflow init --with-ci"));
  document.querySelector("#sealYamlToggle")?.addEventListener("click", (e) => {
    const open = document.querySelector("#sealYamlDrawer")?.classList.toggle("open");
    e.currentTarget.classList.toggle("active", Boolean(open));
  });
  document.querySelector("#sealAutoBtn")?.addEventListener("click", () => {
    if (autoTimer) { stopAuto(); renderLab(); return; }
    autoTimer = setInterval(() => {
      const i = SEAL_SCENARIOS.findIndex((s) => s.id === activeId);
      activeId = SEAL_SCENARIOS[(i + 1) % SEAL_SCENARIOS.length].id;
      renderLab();
    }, 3200);
    renderLab();
  });
  renderLab();
}
