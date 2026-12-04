import { flipUpdate } from "./motion.js";

const g = () => (typeof window !== "undefined" ? window.gsap : null);
const prefersReduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

export const PLAYBOOK_RECIPES = [
  {
    id: "setup",
    enTab: "01 · First Setup (5m)",
    viTab: "01 · Cài Lần Đầu (5p)",
    steps: [
      {
        surf: "cli", badgeEn: "$ TERMINAL (MAC / LINUX)", badgeVi: "$ TERMINAL (MAC / LINUX)", copyable: true,
        cmd: "git clone https://github.com/Gressi-177/orca-flow ~/.orca-flow\nnpm --prefix ~/.orca-flow link && oflow install",
        enOut: "Installs global oflow CLI + links 11 skills across Claude, Codex & AGY.",
        viOut: "Cài lệnh oflow toàn máy + symlink 11 skill sang Claude, Codex & AGY."
      },
      {
        surf: "cli", badgeEn: "$ POWERSHELL (WINDOWS)", badgeVi: "$ POWERSHELL (WINDOWS)", copyable: true,
        cmd: "git clone https://github.com/Gressi-177/orca-flow \"$HOME\\.orca-flow\"\nnpm --prefix \"$HOME\\.orca-flow\" link; oflow install",
        enOut: "Windows setup: links oflow globally and registers 11 skills safely.",
        viOut: "Cho Windows: cài oflow toàn máy và đồng bộ 11 skill an toàn."
      },
      {
        surf: "cli", badgeEn: "$ ANY PROJECT", badgeVi: "$ DỰ ÁN BẤT KỲ", copyable: true,
        cmd: "cd your-app && oflow init --preset auto",
        enOut: "Generates .orca-flow.json, AGENTS.md, CLAUDE.md symlink & .scratch/.",
        viOut: "Sinh .orca-flow.json, AGENTS.md ngắn gọn, symlink CLAUDE.md & .scratch/."
      }
    ]
  },
  {
    id: "feature",
    enTab: "02 · Build Feature",
    viTab: "02 · Làm Feature Mới",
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
        enOut: "Breaks work into conflict-free vertical tickets with Blocked by order.",
        viOut: "Cắt spec thành các ticket dọc chạy song song không đụng file nhau."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL + AUTO", badgeVi: "$ TERMINAL + AUTO", copyable: true,
        cmd: "oflow worker T-01 --type feat",
        enOut: "Spawns isolated Orca worktree; worker AI auto-runs architecture + TDD + verify-app.",
        viOut: "Mở Orca worktree riêng; worker AI tự chạy architecture + TDD + verify-app."
      },
      {
        surf: "cli", badgeEn: "$ TERMINAL", badgeVi: "$ TERMINAL", copyable: true,
        cmd: "oflow gate && oflow review run && oflow pr",
        enOut: "Seals merge-base Patch-ID, runs peer AI review & opens risk-labeled PR.",
        viOut: "Khóa dấu Patch-ID, review chéo AI khác hãng & tạo GitHub PR."
      }
    ]
  },
  {
    id: "bug",
    enTab: "03 · Fix Bug",
    viTab: "03 · Sửa Bug Khó",
    steps: [
      {
        surf: "cli", badgeEn: "$ TERMINAL", badgeVi: "$ TERMINAL", copyable: true,
        cmd: "oflow worker fix-race --type fix",
        enOut: "Opens clean bugfix worktree so trial fixes never dirty main.",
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
        cmd: "oflow gate && oflow pr",
        enOut: "Verifies 300-line ratchet + regression test pass before PR.",
        viOut: "Kiểm tra lại file dưới 300 dòng & unit test chống tái phát rồi mở PR."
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
        cmd: "oflow checkpoint handoff",
        enOut: "Triggered when Claude/Codex hits 429 or 150k context ceiling -> packs 3-item summary.",
        viOut: "Chạy khi chạm 429 hoặc ngưỡng 150k token -> đóng gói bàn giao 3 ý."
      },
      {
        surf: "slash", badgeEn: "/ NEXT AI CHAT", badgeVi: "/ CHAT AI MỚI", copyable: true,
        cmd: "/resume Continue from latest .orca-flow handoff packet and finish remaining checks.",
        enOut: "Paste in Codex / AGY / Claude session -> continues seamlessly with zero lost diff.",
        viOut: "Dán vào cửa sổ AI hãng mới -> tiếp tục mượt mà trên đúng diff cũ."
      },
      {
        surf: "phone", badgeEn: "IPHONE ORCA", badgeVi: "ĐIỆN THOẠI", copyable: false,
        cmd: "Orca Mobile Push -> Tap Approve Merge",
        enOut: "Receive Push alert when gate & cross-vendor review pass; approve away from desk.",
        viOut: "Nhận thông báo khi Gate & Review chéo xong; bấm duyệt ngay từ điện thoại."
      }
    ]
  }
];

let activeId = "setup";
let curLang = "en";
let onCopy = () => {};
let onSurfaceJump = () => {};

function renderRecipe(animate = false) {
  const recipe = PLAYBOOK_RECIPES.find((r) => r.id === activeId) || PLAYBOOK_RECIPES[0];
  const tabsBox = document.querySelector("#pbTabs");
  if (tabsBox) {
    const drawTabs = () => {
      tabsBox.replaceChildren();
      PLAYBOOK_RECIPES.forEach((r) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.flipId = `pb-${r.id}`;
        b.className = `tab-btn ${r.id === activeId ? "active" : ""}`;
        b.textContent = curLang === "vi" ? r.viTab : r.enTab;
        b.onclick = () => selectPlaybookStep(r.id, true);
        tabsBox.appendChild(b);
      });
    };
    if (animate) flipUpdate("#pbTabs .tab-btn", drawTabs);
    else drawTabs();
  }

  const body = document.querySelector("#pbSteps");
  if (!body) return;
  body.replaceChildren();
  const toneMap = { cli: "cyan", slash: "violet", auto: "green", phone: "amber" };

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

  const gsap = g();
  if (animate && gsap && !prefersReduced()) {
    gsap.fromTo(
      "#pbSteps .pb-step",
      { y: 10, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, duration: 0.28, stagger: 0.05, ease: "power2.out", clearProps: "transform,opacity,visibility" }
    );
  }
}

export function selectPlaybookStep(idOrIdx, animate = true) {
  if (typeof idOrIdx === "number") {
    const item = PLAYBOOK_RECIPES[Math.max(0, Math.min(PLAYBOOK_RECIPES.length - 1, idOrIdx))];
    activeId = item.id;
  } else {
    activeId = idOrIdx;
  }
  renderRecipe(animate);
}

export function renderPlaybook(lang = curLang) {
  curLang = lang;
  renderRecipe(false);
}

export function initPlaybook({ copyText, onFilterCatalog } = {}) {
  if (copyText) onCopy = copyText;
  if (onFilterCatalog) onSurfaceJump = onFilterCatalog;
  document.querySelector("#pbNextBtn")?.addEventListener("click", () => {
    const i = PLAYBOOK_RECIPES.findIndex((r) => r.id === activeId);
    selectPlaybookStep((i + 1) % PLAYBOOK_RECIPES.length, true);
  });
  document.querySelectorAll("[data-surf-jump]").forEach((btn) => {
    btn.addEventListener("click", () => onSurfaceJump(btn.dataset.surfJump));
  });
  renderRecipe(false);
}
