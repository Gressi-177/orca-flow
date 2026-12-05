export const PLAYBOOK_RECIPES = [
  {
    id: "setup",
    enTab: "01 · 5s Audit & Guard Setup",
    viTab: "01 · Quét 5s & Khóa Hook",
    steps: [
      {
        surf: "cli", badgeEn: "$ TERMINAL (ZERO-INSTALL)", badgeVi: "$ TERMINAL (KHÔNG CẦN CÀI)", copyable: true,
        cmd: "npx orca-flow@latest stats",
        enOut: "Read-only scan of ~/.claude, ~/.codex & Antigravity logs: prints peak tokens, cache hit %, and top skills.",
        viOut: "Đọc log ~/.claude, ~/.codex & Antigravity không sửa file: in đỉnh token, tỷ lệ cache hit & top skill."
      },
      {
        surf: "cli", badgeEn: "$ PROJECT TERMINAL", badgeVi: "$ TERMINAL DỰ ÁN", copyable: true,
        cmd: "cd your-app && npx orca-flow@latest init --preset auto && npx orca-flow@latest guard install",
        enOut: "Scaffolds .orca-flow.json + AGENTS.md and installs Claude Code PreToolUse boundary lock into .claude/settings.json.",
        viOut: "Tạo .orca-flow.json + AGENTS.md và cài hook PreToolUse khóa lệch worktree & .env vào .claude/settings.json."
      },
      {
        surf: "cli", badgeEn: "$ OPTIONAL SKILLS + HOOK", badgeVi: "$ TÙY CHỌN SKILL + HOOK", copyable: true,
        cmd: "npm install -g orca-flow && oflow install --agents auto && oflow hook install",
        enOut: "Installs global oflow binary, links 11 surgical skills, and enables non-destructive pre-push secret scanning.",
        viOut: "Cài lệnh oflow toàn máy, đồng bộ 11 skill và bật git pre-push chặn lộ secret."
      }
    ]
  },
  {
    id: "feature",
    enTab: "02 · Standalone Wave",
    viTab: "02 · Chạy Wave Độc Lập",
    steps: [
      {
        surf: "slash", badgeEn: "/ LEAD AI CHAT", badgeVi: "/ CHAT LEAD AI", copyable: true,
        cmd: "/grill-spec Add Google OAuth PKCE login with session rotation. Ask edge cases first.",
        enOut: "AI interviews you to expose blind spots before writing code.",
        viOut: "AI hỏi xoáy để bịt sạch lỗ hổng spec trước khi viết dòng code đầu tiên."
      },
      {
        surf: "slash", badgeEn: "/ LEAD AI CHAT", badgeVi: "/ CHAT LEAD AI", copyable: true,
        cmd: "/slice-tickets Split approved spec into parallel non-overlapping slices in .scratch/",
        enOut: "Breaks work into conflict-free vertical tickets with Blocked by order and Touches: globs.",
        viOut: "Cắt spec thành các ticket dọc chạy song song với thứ tự Blocked by và vùng Touches:."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL (STANDALONE OR ORCA)", badgeVi: "$ TERMINAL (ĐỘC LẬP HOẶC ORCA)", copyable: true,
        cmd: "oflow worker --ready --mode standalone",
        enOut: "Spawns isolated sibling git worktrees (with VERIFY_PORT) avoiding Touches: collisions — zero Orca required.",
        viOut: "Tạo các git worktree cô lập (kèm VERIFY_PORT) né xung đột file Touches: — không cần cài Orca."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL + CI", badgeVi: "$ TERMINAL + CI", copyable: true,
        cmd: "oflow gate --auto-shrink && oflow review run && oflow pr",
        enOut: "Seals merge-base Patch-ID, shrinks legacy baseline if refactored, and opens PR verified by oflow review verify-ci.",
        viOut: "Khóa dấu Patch-ID, thu gọn baseline nếu file đã nhỏ lại và mở PR có seal cho CI kiểm tra."
      }
    ]
  },
  {
    id: "bug",
    enTab: "03 · Root-Cause Fix",
    viTab: "03 · Sửa Bug Khó",
    steps: [
      {
        surf: "cli", badgeEn: "$ TERMINAL", badgeVi: "$ TERMINAL", copyable: true,
        cmd: "oflow worker fix-race --type fix --mode standalone",
        enOut: "Opens a clean bugfix worktree so trial fixes never dirty main.",
        viOut: "Mở worktree sửa bug cô lập, thử nghiệm thoải mái không làm bẩn main."
      },
      {
        surf: "auto", badgeEn: "AI AUTO", badgeVi: "AI TỰ CHẠY", copyable: true,
        cmd: "Fix flaky 401 refresh race in auth tests (keep root-cause proof before editing)",
        enOut: "Paste bug report in Worker Chat -> auto-triggers debug & verify-app.",
        viOut: "Dán lỗi vào Chat Worker -> AI tự kích hoạt skill debug & verify-app."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL", badgeVi: "$ TERMINAL", copyable: true,
        cmd: "oflow gate && oflow review run && oflow pr",
        enOut: "Verifies 300-line ratchet + regression test + Patch-ID seal before opening PR.",
        viOut: "Kiểm tra lại file dưới 300 dòng, unit test và dấu Patch-ID rồi mở PR."
      }
    ]
  },
  {
    id: "failover",
    enTab: "04 · 429 Failover",
    viTab: "04 · Đảo AI Lúc 429",
    steps: [
      {
        surf: "cli", badgeEn: "$ TERMINAL", badgeVi: "$ TERMINAL", copyable: true,
        cmd: "oflow checkpoint save auth-429 && oflow checkpoint handoff auth-429 --out /tmp/handoff.md",
        enOut: "Saves atomic O_EXCL snapshot + secret-checked handoff packet outside the repo when hitting 429 or 150k tokens.",
        viOut: "Lưu snapshot an toàn + gói bàn giao đã quét secret ra ngoài repo khi chạm 429 hoặc 150k token."
      },
      {
        surf: "slash", badgeEn: "/ NEXT AI CHAT", badgeVi: "/ CHAT AI MỚI", copyable: true,
        cmd: "/resume Continue from /tmp/handoff.md and finish remaining checks.",
        enOut: "Paste in Codex, AGY, or fresh Claude session -> continues seamlessly on the same git HEAD.",
        viOut: "Dán vào cửa sổ Codex, AGY hoặc Claude mới -> tiếp tục mượt mà trên đúng commit HEAD cũ."
      },
      {
        surf: "cli", badgeEn: "$ GITHUB ACTIONS CI", badgeVi: "$ GITHUB ACTIONS CI", copyable: true,
        cmd: "oflow review verify-ci",
        enOut: "Validates PR body Patch-ID seal and secret-free diff on every PR commit inside CI.",
        viOut: "Xác thực dấu Patch-ID trên PR body và quét secret ngay trong GitHub Actions."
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
      b.className = `tab-btn ${r.id === activeId ? "active" : ""}`;
      b.textContent = curLang === "vi" ? r.viTab : r.enTab;
      b.onclick = () => selectPlaybookStep(r.id);
      tabsBox.appendChild(b);
    });
  }

  const body = document.querySelector("#pbSteps");
  if (!body) return;
  body.replaceChildren();
  const toneMap = { cli: "cyan", slash: "violet", auto: "green" };

  recipe.steps.forEach((st, idx) => {
    const row = document.createElement("div");
    row.className = "pb-step";

    const top = document.createElement("div");
    top.className = "pb-step-top";
    const num = document.createElement("span");
    num.className = "mono pb-idx";
    num.textContent = `0${idx + 1}`;
    const pill = document.createElement("span");
    pill.className = `pill ${toneMap[st.surf] || "cyan"} mono`;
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
      btn.className = "copy-mini mono";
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
