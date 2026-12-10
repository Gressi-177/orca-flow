export const PLAYBOOK_RECIPES = [
  {
    id: "setup",
    enTab: "01 · From Zero (Step 0 -> 4)",
    viTab: "01 · Từ Đầu (Bước 0 -> 4)",
    steps: [
      {
        numEn: "STEP 0", numVi: "BƯỚC 0", surf: "cli", badgeEn: "$ MACHINE SETUP (ONCE)", badgeVi: "$ CÀI TOÀN MÁY (1 LẦN)", copyable: true,
        cmd: "npm install -g orca-flow && oflow install --agents auto && oflow guard install --global",
        enOut: "One-time setup: installs oflow CLI, syncs 11 skills, and locks PreToolUse across all repos.",
        viOut: "Chạy 1 lần duy nhất: cài lệnh oflow, đồng bộ 11 skill và khóa PreToolUse toàn máy."
      },
      {
        numEn: "STEP 1", numVi: "BƯỚC 1", surf: "cli", badgeEn: "$ REPO INIT (STEALTH OR TEAM)", badgeVi: "$ GẮN REPO (TÀNG HÌNH / TEAM)", copyable: true,
        cmd: "cd your-app && oflow init --preset auto --with-ci && oflow hook install && oflow doctor",
        enOut: "Scaffolds config + .github/workflows/orca-flow.yml (fetch-depth: 0). Use --stealth instead for 0 git dirt.",
        viOut: "Tạo config + .github/workflows/orca-flow.yml (fetch-depth: 0). Hoặc dùng --stealth để giữ git status sạch."
      },
      {
        numEn: "STEP 2", numVi: "BƯỚC 2", surf: "slash", badgeEn: "/ LEAD AI CHAT · SPEC & SLICE", badgeVi: "/ CHAT LEAD AI · SPEC & SLICE", copyable: true,
        cmd: "/grill-spec ... && /slice-tickets ...",
        enOut: "Stress-test requirements, carve non-overlapping Touches: slices, then check DAG readiness via oflow status.",
        viOut: "Chất vấn spec kỹ lưỡng, cắt ticket theo vùng Touches: rồi kiểm tra bằng oflow status."
      },
      {
        numEn: "STEP 3", numVi: "BƯỚC 3", surf: "cli", badgeEn: "$ PARALLEL WAVE, GATE & PR", badgeVi: "$ CHẠY WAVE, GATE & MỞ PR", copyable: true,
        cmd: "oflow worker --ready && oflow gate --auto-shrink && oflow review run && oflow pr",
        enOut: "Launches isolated worktrees, checks 300-line ratchet, seals Patch-ID, and creates or updates the open PR seal in-place.",
        viOut: "Mở worktree cô lập, kiểm tra 300 dòng, khóa Patch-ID và tự tạo mới hoặc cập nhật tem trên PR đang mở."
      },
      {
        numEn: "STEP 4", numVi: "BƯỚC 4", surf: "cli", badgeEn: "$ CI SEAL & SESSION STATS", badgeVi: "$ CI SEAL & THỐNG KÊ", copyable: true,
        cmd: "oflow review verify-ci --mode advisory && oflow stats --days 7",
        enOut: "Verifies AI PR seals in GitHub CI without blocking manual teammate PRs, and audits token peaks locally.",
        viOut: "Kiểm tra seal PR AI trên CI mà không chặn PR tay của đồng đội, rồi soi đỉnh token."
      }
    ]
  },
  {
    id: "stealth",
    enTab: "02 · Stealth -> Team Adopt",
    viTab: "02 · Tàng hình -> Cả Team",
    steps: [
      {
        surf: "cli", badgeEn: "$ SOLO STEALTH (0 GIT DIRT)", badgeVi: "$ CÁ NHÂN TÀNG HÌNH (0 RÁC GIT)", copyable: true,
        cmd: "oflow init --stealth && oflow hook install",
        enOut: "Keeps config, AGENTS.md & .scratch inside .git/orca-flow/ (shared across worktrees) while git status stays empty.",
        viOut: "Cất config, AGENTS.md & ticket trong .git/orca-flow/ (dùng chung mọi worktree), git status vẫn sạch 100%."
      },
      {
        surf: "cli", badgeEn: "$ GRADUATE TO TEAM CONFIG", badgeVi: "$ NÂNG CẤP LÊN REPO CHUNG", copyable: true,
        cmd: "oflow init --promote --with-ci",
        enOut: "Moves .git/orca-flow/ config to root .orca-flow.json + AGENTS.md and scaffolds .github/workflows/orca-flow.yml in 1 command.",
        viOut: "Đưa cấu hình từ .git/orca-flow/ ra gốc repo và sinh sẵn .github/workflows/orca-flow.yml chỉ bằng 1 lệnh."
      },
      {
        surf: "cli", badgeEn: "$ MIXED-TEAM GITHUB ACTIONS", badgeVi: "$ GITHUB CI CHO TEAM HỖN HỢP", copyable: true,
        cmd: "npx orca-flow@latest review verify-ci --mode advisory",
        enOut: "Passes unsealed human PRs after secret scanning, while rejecting AI PRs tampered with after review. Drop --mode advisory for strict.",
        viOut: "Cho qua PR tay của dev khác sau quét secret; chặn mọi PR AI bị sửa sau review. Bỏ cờ --mode advisory để siết 100%."
      }
    ]
  },
  {
    id: "feature",
    enTab: "03 · Parallel Feature Wave",
    viTab: "03 · Chạy Wave Song Song",
    steps: [
      {
        surf: "slash", badgeEn: "/ LEAD AI CHAT", badgeVi: "/ CHAT LEAD AI", copyable: true,
        cmd: "/grill-spec Add Google OAuth PKCE login with session rotation. Ask edge cases first.",
        enOut: "AI interviews you to expose blind spots before writing code.",
        viOut: "AI hỏi xoáy để bịt sạch lỗ hổng spec trước khi viết dòng code đầu tiên."
      },
      {
        surf: "slash", badgeEn: "/ LEAD AI CHAT", badgeVi: "/ CHAT LEAD AI", copyable: true,
        cmd: "/slice-tickets Split approved spec into parallel non-overlapping slices.",
        enOut: "Breaks work into conflict-free vertical tickets with Blocked by order and Touches: globs.",
        viOut: "Cắt spec thành các ticket dọc chạy song song với thứ tự Blocked by và vùng Touches:."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL (STANDALONE OR ORCA)", badgeVi: "$ TERMINAL (ĐỘC LẬP HOẶC ORCA)", copyable: true,
        cmd: "oflow worker --ready",
        enOut: "Auto-uses Orca or sibling git worktrees (with isolated VERIFY_PORT) avoiding Touches: collisions.",
        viOut: "Tự chọn Orca hoặc git worktree cô lập (kèm VERIFY_PORT) né xung đột file Touches:."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL + CI", badgeVi: "$ TERMINAL + CI", copyable: true,
        cmd: "oflow gate --auto-shrink && oflow review run && oflow pr",
        enOut: "Seals merge-base Patch-ID, shrinks legacy baseline if refactored, and targets --base branch automatically.",
        viOut: "Khóa dấu Patch-ID, thu gọn baseline nếu file đã nhỏ lại và mở PR đúng nhánh base."
      }
    ]
  },
  {
    id: "failover",
    enTab: "04 · Bugfix & 429 Failover",
    viTab: "04 · Sửa Bug & Đảo AI 429",
    steps: [
      {
        surf: "cli", badgeEn: "$ TERMINAL", badgeVi: "$ TERMINAL", copyable: true,
        cmd: "oflow worker fix-race --type fix --mode standalone",
        enOut: "Opens a clean bugfix worktree where debug & verify-app trigger automatically on failure.",
        viOut: "Mở worktree sửa bug cô lập, tự kích hoạt skill debug & verify-app khi chẩn đoán lỗi."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL · 429 HANDOFF", badgeVi: "$ TERMINAL · BÀN GIAO 429", copyable: true,
        cmd: "oflow checkpoint save auth-429 && oflow checkpoint handoff auth-429 --out /tmp/handoff.md",
        enOut: "Saves atomic O_EXCL snapshot + secret-checked handoff packet outside the repo when hitting 429 or 150k tokens.",
        viOut: "Lưu snapshot an toàn + gói bàn giao đã quét secret ra ngoài repo khi chạm 429 hoặc 150k token."
      },
      {
        surf: "slash", badgeEn: "/ NEXT AI CHAT", badgeVi: "/ CHAT AI MỚI", copyable: true,
        cmd: "/resume Continue from /tmp/handoff.md and run oflow gate && oflow review run && oflow pr.",
        enOut: "Paste in Codex, AGY, or fresh Claude session -> finishes checks & opens Patch-ID sealed PR seamlessly.",
        viOut: "Dán vào cửa sổ Codex, AGY hoặc Claude mới -> hoàn tất kiểm tra & mở PR có seal mượt mà."
      }
    ]
  }
];

let activeId = "setup";
let curLang = "en";
let onCopy = () => {};
let onSurfaceJump = () => {};

function renderRecipe() {
  const recipe = PLAYBOOK_RECIPES.find((r) => r.id === activeId) || PLAYBOOK_RECIPES[0];
  const tabsBox = document.querySelector("#pbTabs");
  if (tabsBox) {
    tabsBox.replaceChildren();
    PLAYBOOK_RECIPES.forEach((r) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tab-chip mono ${r.id === activeId ? "active" : ""}`;
      b.textContent = curLang === "vi" ? r.viTab : r.enTab;
      b.onclick = () => selectPlaybookStep(r.id);
      tabsBox.appendChild(b);
    });
  }

  const body = document.querySelector("#pbSteps");
  if (!body) return;
  body.replaceChildren();
  const toneMap = { cli: "tag", slash: "tag", auto: "tag" };

  recipe.steps.forEach((st, idx) => {
    const row = document.createElement("div");
    row.className = "pb-step";

    const top = document.createElement("div");
    top.className = "pb-step-top";
    const num = document.createElement("span");
    num.className = "mono pb-idx";
    num.textContent = (curLang === "vi" ? st.numVi : st.numEn) || st.num || `0${idx + 1}`;
    const pill = document.createElement("span");
    pill.className = "ver-tag mono";
    pill.textContent = curLang === "vi" ? st.badgeVi : st.badgeEn;
    top.append(num, pill);

    const cmdWrap = document.createElement("div");
    cmdWrap.className = "pb-cmd-row";
    const code = document.createElement("code");
    code.className = "mono";
    code.textContent = st.cmd;
    cmdWrap.appendChild(code);

    if (st.copyable) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ctrl-box mono";
      btn.textContent = curLang === "vi" ? "Chép" : "Copy";
      btn.onclick = () => onCopy(st.cmd);
      cmdWrap.appendChild(btn);
    }

    const out = document.createElement("div");
    out.className = "pb-out";
    out.textContent = curLang === "vi" ? st.viOut : st.enOut;

    row.append(top, cmdWrap, out);
    body.appendChild(row);
  });
}

export function selectPlaybookStep(idOrIdx) {
  if (typeof idOrIdx === "number") {
    const item = PLAYBOOK_RECIPES[Math.max(0, Math.min(PLAYBOOK_RECIPES.length - 1, idOrIdx))];
    activeId = item.id;
  } else {
    activeId = idOrIdx;
  }
  renderRecipe();
}

export function renderPlaybook(lang = curLang) {
  curLang = lang;
  renderRecipe();
}

export function initPlaybook({ copyText, onFilterCatalog } = {}) {
  if (copyText) onCopy = copyText;
  if (onFilterCatalog) onSurfaceJump = onFilterCatalog;
  document.querySelector("#pbNextBtn")?.addEventListener("click", () => {
    const i = PLAYBOOK_RECIPES.findIndex((r) => r.id === activeId);
    selectPlaybookStep((i + 1) % PLAYBOOK_RECIPES.length);
  });
  document.querySelectorAll("[data-surf-jump]").forEach((btn) => {
    btn.addEventListener("click", () => onSurfaceJump(btn.dataset.surfJump));
  });
  renderRecipe();
}
