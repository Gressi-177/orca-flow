export const CLI_MODES = {
  npx: "npx orca-flow@latest install --agents auto",
  unix: "git clone https://github.com/Gressi-177/orca-flow ~/.orca-flow\nnpm --prefix ~/.orca-flow link && oflow install",
  win: "git clone https://github.com/Gressi-177/orca-flow \"$HOME\\.orca-flow\"\nnpm --prefix \"$HOME\\.orca-flow\" link; oflow install",
  init: "cd your-project\noflow init --preset auto && oflow gate"
};

export const CINEMA_PHASES = [
  {
    id: "worktree",
    num: "01",
    titleEn: "Spec -> Isolated Worktree",
    titleVi: "Spec -> Worktree Cô lập",
    descEn: "Lead slices feat/auth-01 in its own git worktree; oflow gate stamps baseline ratchets cleanly.",
    descVi: "Lead cắt feat/auth-01 sang worktree riêng; oflow gate kiểm tra ratchet và khóa mốc.",
    engine: "Claude Opus (Lead)",
    patch: "e4f9a2b81c",
    ctx: "38k / 150k",
    verdict: "ISOLATED",
    tone: "violet",
    nodes: ["nodeWorktree", "nodeClaude"],
    beams: [0],
    cmd: "$ oflow worker feat/auth-01 --type feat"
  },
  {
    id: "vault",
    num: "02",
    titleEn: "Rebase-Safe Patch-ID Vault",
    titleVi: "Hầm Patch-ID Chống Rebase",
    descEn: "Rebasing onto main shifts commit SHA, yet git diff --merge-base preserves the green cache seal.",
    descVi: "Rebase lên main làm đổi SHA commit, nhưng merge-base Patch-ID vẫn giữ gate xanh 0ms.",
    engine: "git patch-id --stable",
    patch: "e4f9a2b81c",
    ctx: "64k / 150k",
    verdict: "0MS CACHED",
    tone: "cyan",
    nodes: ["nodeClaude", "nodeVault"],
    beams: [0, 1],
    cmd: "$ git rebase main && oflow gate -> pass (cached)"
  },
  {
    id: "failover",
    num: "03",
    titleEn: "429 Quota -> Codex Failover",
    titleVi: "Hết Quota 429 -> Đảo Codex",
    descEn: "At 136k tokens Claude hits 429; oflow writes an atomic 3-item handoff packet for Codex 5.4.",
    descVi: "Chạm 136k token hoặc 429 quota, oflow lưu gói bàn giao 3 ý sang Codex 5.4 không mất ngữ cảnh.",
    engine: "Codex GPT-5.4",
    patch: "a108f3e922",
    ctx: "136k -> 24k",
    verdict: "HANDOFF OK",
    tone: "amber",
    nodes: ["nodeCodex", "nodeVault"],
    beams: [0, 1, 2],
    cmd: "$ oflow checkpoint handoff && codex resume"
  },
  {
    id: "phone",
    num: "04",
    titleEn: "Cross-Vendor Seal & Phone Merge",
    titleVi: "Review Chéo & Duyệt iPhone",
    descEn: "Peer AI verifies critical paths without self-review; Live Activity lets you approve from iPhone.",
    descVi: "AI hãng khác ký verdict CLEAN; thẻ Dynamic Island bật trên điện thoại để bạn bấm merge.",
    engine: "Codex + iPhone",
    patch: "a108f3e922",
    ctx: "48k / 150k",
    verdict: "MERGED",
    tone: "green",
    nodes: ["nodeCodex", "nodeVault", "nodePhone"],
    beams: [0, 1, 2, 3],
    cmd: "$ oflow review check && oflow pr --dry-run"
  }
];

export const ADE_WORKTREES = [
  {
    id: "auth",
    branch: "feat/auth-01",
    status: "PASS",
    tone: "green",
    model: "Claude Opus -> Codex 5.4",
    patchId: "e4f9a2b81c",
    ctx: "48k / 150k",
    ctxPct: 32,
    risk: "CRITICAL PATH",
    lines: [
      ["cmd", "$ oflow gate --base main"],
      ["meta", "merge-base patch-id: e4f9a2b81c (running checks)"],
      ["ok", "✓ ratchet: src/install.mjs (148 / 300 lines)"],
      ["ok", "✓ syntax & tests: test/install-and-init.test.mjs (pass)"],
      ["diffAdd", "+   const verified = await verifyOAuthState(req.state);"],
      ["diffDel", "-   const verified = Boolean(req.state);"],
      ["cmd", "$ oflow review check"],
      ["ok", "✓ verdict: CLEAN (author: claude, reviewer: codex)"],
      ["warn", "! Critical path touched -> queued for Human Phone Gate"]
    ]
  },
  {
    id: "ui",
    branch: "feat/ui-02",
    status: "CACHED",
    tone: "cyan",
    model: "AGY Gemini Pro",
    patchId: "7c3a19d04f",
    ctx: "29k / 150k",
    ctxPct: 19,
    risk: "STANDARD",
    lines: [
      ["cmd", "$ git rebase origin/main && oflow gate"],
      ["meta", "HEAD moved 9a18bc2 -> 4d02ef1; computing merge-base patch-id"],
      ["info", "git diff --merge-base main | git patch-id --stable"],
      ["ok", "✓ patch-id MATCH: 7c3a19d04f === .git/orca-flow/gate-stamp.json"],
      ["ok", "✓ pass (cached) — skipped redundant rerun cleanly"],
      ["cmd", "$ oflow pr --dry-run"],
      ["ok", "✓ secret scan CLEAN · ready for 1-click PR"]
    ]
  },
  {
    id: "api",
    branch: "feat/api-03",
    status: "FAILOVER",
    tone: "amber",
    model: "Codex 5.4 (from Claude 429)",
    patchId: "a108f3e922",
    ctx: "136k / 150k",
    ctxPct: 91,
    risk: "CHECKPOINT",
    lines: [
      ["warn", "! Claude hit 429 quota_exhausted at 136k tokens (ceiling: 150k)"],
      ["cmd", "$ oflow checkpoint save fail-429 && oflow checkpoint handoff"],
      ["ok", "✓ atomic O_EXCL snapshot + 3-item handoff saved cleanly"],
      ["cmd", "$ oflow worker ticket-api --type feat"],
      ["ok", "✓ resumed in Codex worktree with zero context rot"],
      ["info", "-> ratchet check: src/lock.mjs OK (112 / 300 lines)"]
    ]
  },
  {
    id: "docs",
    branch: "docs/flow-04",
    status: "FAST",
    tone: "violet",
    model: "Claude Sonnet",
    patchId: "f902c11d3a",
    ctx: "14k / 150k",
    ctxPct: 9,
    risk: "FAST LANE",
    lines: [
      ["cmd", "$ oflow gate"],
      ["ok", "✓ touched docs/workflow.md only (ignorePaths matched)"],
      ["ok", "✓ pass (no code changes) · Fast Lane solo PR allowed"],
      ["cmd", "$ oflow pr --dry-run"]
    ]
  }
];

export const PIPELINE_STAGES = [
  { id: "spec", en: "01 Spec", vi: "01 Spec" },
  { id: "worktree", en: "02 Worktree", vi: "02 Worktree" },
  { id: "gate", en: "03 Gate", vi: "03 Gate" },
  { id: "review", en: "04 Cross-Vendor", vi: "04 Review chéo" },
  { id: "merge", en: "05 Merge", vi: "05 Merge" }
];

export const STACKS = {
  "node-ts": {
    summaryEn: "node-ts · 300 code / 400 UI ratchet · oxlint + tsc + auth paths",
    summaryVi: "node-ts · Khóa 300 dòng code / 400 UI · oxlint + tsc + Critical Auth",
    json: {
      version: 1,
      agents: { allowedWorkers: ["claude", "codex", "antigravity"], tokenBudget: 150000 },
      commands: { gate: "node bin/oflow.mjs gate", fullCheck: "npm test" },
      gate: { preset: "node-ts", lineLimits: { code: 300, ui: 400, test: 800 } },
      criticalPaths: ["src/auth/**", "src/payments/**", "migrations/**"]
    }
  },
  python: {
    summaryEn: "python · py_compile + pytest · alembic & security paths locked",
    summaryVi: "python · py_compile + pytest · Khóa chặt migration & bảo mật",
    json: {
      version: 1,
      agents: { allowedWorkers: ["claude", "codex", "antigravity"], tokenBudget: 150000 },
      commands: { gate: "node bin/oflow.mjs gate", fullCheck: "pytest -q" },
      gate: { preset: "python", lineLimits: { code: 300, test: 800 } },
      criticalPaths: ["app/security/**", "alembic/versions/**", "app/billing/**"]
    }
  },
  go: {
    summaryEn: "go · go vet + test · 300 code lines · sql & token handlers",
    summaryVi: "go · go vet + test · Giới hạn 300 dòng · Khóa sql & token handler",
    json: {
      version: 1,
      agents: { allowedWorkers: ["claude", "codex", "antigravity"], tokenBudget: 150000 },
      commands: { gate: "node bin/oflow.mjs gate", fullCheck: "go test ./..." },
      gate: { preset: "go", lineLimits: { code: 300, test: 800 } },
      criticalPaths: ["internal/auth/**", "db/migrations/**"]
    }
  },
  custom: {
    summaryEn: "custom · repo self-config · ignorePaths + baseline ratchet",
    summaryVi: "custom · Cấu hình chuẩn repo · ignorePaths + ratchet baseline",
    json: {
      version: 1,
      agents: { defaultLead: "claude", maxConcurrentWorkers: 3, tokenBudget: 150000 },
      gate: { preset: "custom", ignorePaths: ["skills/**", "site/**"], lineLimits: { code: 300, ui: 400 } },
      criticalPaths: ["src/install.mjs", "src/lock.mjs", "src/git.mjs"]
    }
  }
};

export const CATALOG = [
  { type: "cli", surface: "cli", id: "oflow install", budget: "TERMINAL", cmd: "oflow install", en: "Install 11 skills cleanly to Claude, Codex & AGY", vi: "Cài 11 skill đồng bộ sang Claude, Codex & AGY" },
  { type: "cli", surface: "cli", id: "oflow init", budget: "TERMINAL", cmd: "oflow init --preset auto", en: "Attach kit to any repo (.orca-flow.json + AGENTS.md)", vi: "Gắn kit vào dự án bất kỳ (.orca-flow.json + AGENTS.md)" },
  { type: "cli", surface: "cli", id: "oflow agents", budget: "TERMINAL", cmd: "oflow agents set claude,agy", en: "Switch 1, 2, or 3 active agents (solo / duo / tri) & review routing", vi: "Bật 1, 2 hoặc 3 AI (solo / duo / tri) & luồng review tương ứng" },
  { type: "cli", surface: "cli", id: "oflow doctor", budget: "TERMINAL", cmd: "oflow doctor", en: "Diagnose Node >= 22, git, skill sync, active agents & baseBranch", vi: "Kiểm tra Node >= 22, git, đồng bộ skill, CLI hãng AI & baseBranch" },
  { type: "cli", surface: "cli", id: "oflow status", budget: "TERMINAL", cmd: "oflow status", en: "Inspect branch, verdict, checkpoints & effort ticket DAG readiness", vi: "Xem nhanh nhánh, verdict, checkpoint & DAG ticket sẵn sàng chạy" },
  { type: "cli", surface: "cli", id: "oflow slice", budget: "TERMINAL", cmd: "oflow slice --sync-github --dry-run", en: "Sync .scratch vertical slices to GitHub Issues with #N blockers", vi: "Đồng bộ danh sách slice từ .scratch lên GitHub Issues kèm phụ thuộc #N" },
  { type: "cli", surface: "cli", id: "oflow worker", budget: "TERMINAL", cmd: "oflow worker T-01 --type feat", en: "Spawn isolated Orca worktree & agent launch command", vi: "Mở Orca worktree độc lập kèm lệnh chạy AI worker" },
  { type: "cli", surface: "cli", id: "oflow worker --ready", budget: "TERMINAL", cmd: "oflow worker --ready --dry-run", en: "Launch conflict-free wave of unblocked tickets avoiding Touches: overlap", vi: "Phóng đợt ticket sẵn sàng song song, tự né xung đột file Touches:" },
  { type: "cli", surface: "cli", id: "oflow gate", budget: "TERMINAL", cmd: "oflow gate", en: "Run ratchet check, syntax/lint & cached Patch-ID seal", vi: "Chạy kiểm tra ratchet, lint & lưu dấu cache Patch-ID" },
  { type: "cli", surface: "cli", id: "oflow hook", budget: "TERMINAL", cmd: "oflow hook install", en: "Install non-destructive pre-push hook (gate + secret scan)", vi: "Cài git hook pre-push an toàn (chạy gate + quét secret)" },
  { type: "cli", surface: "cli", id: "oflow review", budget: "TERMINAL", cmd: "oflow review run", en: "Launch cross-vendor review & seal merge-base Patch-ID", vi: "Chạy review chéo AI khác hãng & khóa dấu Patch-ID" },
  { type: "cli", surface: "cli", id: "oflow review verify-ci", budget: "TERMINAL", cmd: "oflow review verify-ci", en: "Verify PR body patch-id seal & secret-free diff inside GitHub Actions", vi: "Xác thực dấu patch-id trên PR body & quét secret trong GitHub CI" },
  { type: "cli", surface: "cli", id: "oflow pr", budget: "TERMINAL", cmd: "oflow pr", en: "Secret scan, verdict check & risk-labeled GitHub PR", vi: "Quét secret, kiểm verdict & mở GitHub PR theo rủi ro" },
  { type: "cli", surface: "cli", id: "oflow checkpoint", budget: "TERMINAL", cmd: "oflow checkpoint handoff", en: "Snapshot state & 3-item handoff packet for 429 swap", vi: "Lưu snapshot & gói bàn giao 3 ý khi đổi hãng AI lúc 429" },
  { type: "cli", surface: "cli", id: "oflow stats", budget: "TERMINAL", cmd: "oflow stats <transcript.jsonl>", en: "Audit <150k token & repair-round budgets from logs", vi: "Kiểm toán ngưỡng 150k token & số vòng sửa lỗi" },
  { type: "cli", surface: "cli", id: "oflow stats --dir", budget: "TERMINAL", cmd: "oflow stats --dir .logs --compare", en: "Compare vendor ROI (cache hit, 1st-pass gate) across Claude, Codex & AGY", vi: "So sánh hiệu quả AI (cache hit, pass gate lần đầu) giữa Claude, Codex & AGY" },
  { type: "cli", surface: "cli", id: "oflow site", budget: "TERMINAL", cmd: "oflow site --port 4173", en: "Serve this interactive guide locally with zero build", vi: "Mở trang hướng dẫn & tương tác cục bộ không cần build" },
  { type: "slash", surface: "slash", id: "/setup-project", budget: "AI CHAT", cmd: "/setup-project Configure critical paths and doctor checks for this repo", en: "Tailor repo criticalPaths & glossary after oflow init", vi: "Tinh chỉnh criticalPaths & glossary ngay sau oflow init" },
  { type: "slash", surface: "slash", id: "/grill-spec", budget: "AI CHAT", cmd: "/grill-spec Stress-test edge cases before creating tickets", en: "Interview & poke holes in feature spec before coding", vi: "Chất vấn spec tìm lỗ hổng thiết kế trước khi viết code" },
  { type: "slash", surface: "slash", id: "/slice-tickets", budget: "AI CHAT", cmd: "/slice-tickets Split spec into non-overlapping vertical slices", en: "Break spec into parallel non-conflicting worktree tickets", vi: "Chia nhỏ spec thành các ticket song song không đụng file" },
  { type: "slash", surface: "slash", id: "/lead-effort", budget: "AI CHAT", cmd: "/lead-effort Orchestrate active Orca worktrees without self-coding", en: "Coordinate workers & dependencies from Lead AI chat", vi: "Điều phối nhiều worker trong Orca từ cửa sổ Lead AI" },
  { type: "slash", surface: "slash", id: "/proto-spike", budget: "AI CHAT", cmd: "/proto-spike Build minimal throwaway spike to test risky state", en: "Validate tricky UI or state logic before committing", vi: "Làm spike kiểm chứng luồng logic khó trước khi code thật" },
  { type: "slash", surface: "slash", id: "/resume", budget: "AI CHAT", cmd: "/resume Continue from latest .orca-flow handoff packet", en: "Pick up seamlessly after 429 quota hit or 150k compact", vi: "Tiếp tục mượt mà từ gói handoff khi hết quota hoặc 150k" },
  { type: "slash", surface: "slash", id: "/retro-guardrail", budget: "AI CHAT", cmd: "/retro-guardrail Turn repeated mistake into deterministic gate check", en: "Promote a human bug/fix into permanent lint/ratchet rule", vi: "Biến lỗi hay lặp lại thành luật kiểm tra tự động" },
  { type: "auto", surface: "auto", id: "architecture", budget: "AI AUTO", cmd: "Auto-triggered before structural edits", en: "AI automatically verifies deep module boundaries first", vi: "AI tự kiểm tra ranh giới module sâu trước khi sửa cấu trúc" },
  { type: "auto", surface: "auto", id: "build-ticket", budget: "AI AUTO", cmd: "Auto-triggered inside worker T-xx execution", en: "AI runs Red-Green-Refactor TDD + 300-line ratchet", vi: "AI tự áp dụng TDD Đỏ-Xanh-Tối ưu + giới hạn 300 dòng" },
  { type: "auto", surface: "auto", id: "debug", budget: "AI AUTO", cmd: "Auto-triggered on error/failure report", en: "AI captures failing trace & root cause before patching", vi: "AI bắt log lỗi & truy nguyên gốc rễ trước khi sửa code" },
  { type: "auto", surface: "auto", id: "verify-app", budget: "AI AUTO", cmd: "Auto-triggered on UI / browser verification", en: "AI spins clean Playwright checks before claiming done", vi: "AI tự chạy build & kiểm tra trình duyệt trước khi báo xong" },
  { type: "check", surface: "check", id: "security.md", budget: "CHECKLIST", cmd: "cat references/checklists/security.md", en: "Pre-merge rules for OAuth, webhooks, secrets & keys", vi: "Checklist bảo mật OAuth, webhook, secret trước merge" },
  { type: "check", surface: "check", id: "migrations.md", budget: "CHECKLIST", cmd: "cat references/checklists/migrations.md", en: "Reversible SQL, table locks & dual-write rollout checks", vi: "Kiểm tra migration hoàn tác, khóa bảng & dual-write" },
  { type: "check", surface: "check", id: "performance.md", budget: "CHECKLIST", cmd: "cat references/checklists/performance.md", en: "N+1 queries, hot-path latency & bundle budgets", vi: "Kiểm tra N+1 query, hot-path & kích thước tải" },
  { type: "check", surface: "check", id: "ui-a11y.md", budget: "CHECKLIST", cmd: "cat references/checklists/ui-a11y.md", en: "Keyboard focus, WCAG contrast & mobile 375px layout", vi: "Kiểm tra phím tab, độ tương phản & mobile 375px" }
];
