export const CLI_MODES = {
  audit: "npx orca-flow@latest stats",
  stealth: "npx orca-flow@latest init --stealth && npx orca-flow@latest hook install",
  guard: "npx orca-flow@latest init --preset auto --with-ci && npx orca-flow@latest guard install",
  global: "npm i -g orca-flow && oflow install --agents auto && oflow guard install --global"
};

export const CINEMA_PHASES = [
  {
    id: "worktree",
    num: "01",
    titleEn: "Isolated Worktree Checkout",
    titleVi: "Mở Worktree Cô Lập",
    descEn: "Creates a sibling git worktree (standalone or Orca) with an isolated VERIFY_PORT and clean status.",
    descVi: "Tạo thư mục git worktree riêng (chạy độc lập hoặc qua Orca) kèm VERIFY_PORT tách biệt.",
    engine: "git worktree + Touches:",
    patch: "worktree-ok",
    ctx: "24k / 150k",
    verdict: "ISOLATED",
    tone: "violet",
    nodes: ["nodeWorktree", "nodeGuard"],
    beams: [0],
    cmd: "$ oflow worker .scratch/auth/01.md --mode standalone"
  },
  {
    id: "guard",
    num: "02",
    titleEn: "PreToolUse Guard + Line Ratchet",
    titleVi: "Khóa PreToolUse + Line Ratchet",
    descEn: "Blocks cross-worktree writes and .env leaks at tool execution (exit 2), then enforces <= 300 code lines.",
    descVi: "Chặn ghi chéo worktree & rò rỉ .env ngay lúc gọi tool (exit 2), rồi khóa giới hạn 300 dòng code.",
    engine: "oflow guard + oflow gate",
    patch: "e4f9a2b81c",
    ctx: "58k / 150k",
    verdict: "GUARDED",
    tone: "amber",
    nodes: ["nodeWorktree", "nodeGuard", "nodeReview"],
    beams: [0, 1],
    cmd: "$ oflow guard check && oflow gate --auto-shrink"
  },
  {
    id: "review",
    num: "03",
    titleEn: "Independent or Cross-Vendor Review",
    titleVi: "Review Độc Lập / Chéo Hãng",
    descEn: "Scans diff for secrets first, dispatches Codex/Claude/AGY in read-only sandbox, and records Patch-ID.",
    descVi: "Quét lộ secret trước, gọi AI khác hãng (hoặc fresh-context) review chỉ đọc và ghi nhận Patch-ID.",
    engine: "Claude <-> Codex Sandbox",
    patch: "e4f9a2b81c",
    ctx: "84k / 150k",
    verdict: "CLEAN SEAL",
    tone: "cyan",
    nodes: ["nodeGuard", "nodeReview", "nodeCi"],
    beams: [0, 1, 2],
    cmd: "$ oflow review run --author claude"
  },
  {
    id: "ci",
    num: "04",
    titleEn: "Rebase-Safe GitHub CI Verification",
    titleVi: "Xác Minh Seal trên GitHub CI",
    descEn: "Clean rebases preserve Patch-ID; --mode advisory allows unsealed manual PRs after secret scan while catching edited AI seals.",
    descVi: "Rebase sạch vẫn giữ Patch-ID; --mode advisory cho qua PR tay chưa seal sau khi quét secret và chặn PR AI sửa lén.",
    engine: "verify-ci [--mode advisory]",
    patch: "e4f9a2b81c",
    ctx: "84k / 150k",
    verdict: "CI VERIFIED",
    tone: "green",
    nodes: ["nodeWorktree", "nodeGuard", "nodeReview", "nodeCi"],
    beams: [0, 1, 2],
    cmd: "$ oflow pr && oflow review verify-ci --mode advisory"
  }
];

export const ADE_WORKTREES = [
  {
    id: "stats",
    branch: "01 · stats",
    status: "0-SETUP",
    tone: "green",
    model: "SLSA v1 Provenance · npm",
    patchId: "Zero External Deps",
    ctx: "105k avg / 150k",
    ctxPct: 70,
    risk: "HOST AUDIT PASS",
    lines: [
      ["cmd", "$ npx orca-flow@latest stats"],
      ["meta", "Host Audit (last 30d · 1272 session(s), 242 breach(es))"],
      ["info", "Vendor      | Sess | Avg   | Max   | Input   | Cache | OK"],
      ["ok", "antigravity | 262  | 75k   | 536k  | 155.8M  | 56%   | 86%"],
      ["ok", "claude      | 381  | 105k  | 707k  | 3956.4M | 78%   | 75%"],
      ["ok", "codex       | 629  | 82k   | 612k  | 2213.1M | 31%   | 83%"],
      ["meta", "Top skills: grilling (29), domain-modeling (24), pr (20)"]
    ]
  },
  {
    id: "guard",
    branch: "02 · guard",
    status: "EXIT 2 BLOCK",
    tone: "rose",
    model: "PreToolUse Hook · Claude",
    patchId: "Zero External Deps",
    ctx: "44k / 150k",
    ctxPct: 29,
    risk: "BOUNDARY LOCKED",
    lines: [
      ["cmd", "$ oflow guard install"],
      ["ok", "claude-guard=installed scope=project path=.claude/settings.json"],
      ["meta", "Claude calls Write(file_path=\"../main-repo/src/auth.ts\") from worktree:"],
      ["err", "[orca-flow guard] Blocked cross-worktree write: \"../main-repo/src/auth.ts\" is outside active worktree."],
      ["meta", "Claude calls Bash(\"git push --force origin main\"):"],
      ["err", "[orca-flow guard] Blocked dangerous git command (force-push to main/master)."],
      ["ok", "✓ exit code 2 returned to Claude stderr -> agent corrects course safely"]
    ]
  },
  {
    id: "seal",
    branch: "03 · patch-id",
    status: "CI VERIFIED",
    tone: "cyan",
    model: "git patch-id --stable",
    patchId: "e4f9a2b81c",
    ctx: "62k / 150k",
    ctxPct: 41,
    risk: "VERIFIED SEAL",
    lines: [
      ["cmd", "$ git rebase origin/main && oflow gate --auto-shrink"],
      ["ok", "✓ ratchet auto-shrunk (1 file(s) below limit) · pass (cached)"],
      ["cmd", "$ oflow review run --author claude"],
      ["ok", "✓ secret scan CLEAN -> Codex read-only review -> VERDICT: clean"],
      ["cmd", "$ oflow pr"],
      ["info", "Embedded: <!-- orca-flow-verdict: lane=standard patch-id=e4f9a2b81c by=agent:codex -->"],
      ["cmd", "$ oflow review verify-ci"],
      ["ok", "verify-ci=verified by=agent:codex patch-id=e4f9a2b81c"]
    ]
  },
  {
    id: "wave",
    branch: "04 · worktrees",
    status: "ISOLATED",
    tone: "amber",
    model: "git worktree add · Auto",
    patchId: "Zero External Deps",
    ctx: "32k / 150k",
    ctxPct: 21,
    risk: "3 WORKTREES READY",
    lines: [
      ["cmd", "$ oflow worker --ready --mode standalone"],
      ["ok", "worktree=created mode=standalone branch=feat/auth-01 dir=../app-worktrees/auth-01"],
      ["info", "next: cd \"../app-worktrees/auth-01\" && VERIFY_PORT=8801 claude --model sonnet ..."],
      ["warn", "deferred: 02-session.md (touches-conflict: src/auth/session.js <-> src/auth/**)"],
      ["ok", "worktree=created mode=standalone branch=feat/billing-01 dir=../app-worktrees/billing-01"],
      ["info", "next: cd \"../app-worktrees/billing-01\" && VERIFY_PORT=8802 codex ..."]
    ]
  },
  {
    id: "stealth",
    branch: "05 · stealth + CI",
    status: "0 GIT DIRT",
    tone: "cyan",
    model: ".git/orca-flow · Advisory CI",
    patchId: "git status: clean",
    ctx: "28k / 150k",
    ctxPct: 19,
    risk: "TEAM-SAFE STEALTH",
    lines: [
      ["cmd", "$ oflow init --stealth && oflow doctor"],
      ["ok", "oflow init (node-ts, stealth) -> git status remains 100% clean (.git/orca-flow/)"],
      ["info", "[OK] lockfile=pnpm baseBranch=origin/dev AGENTS.md (38 lines <= 60, stealth)"],
      ["cmd", "$ oflow review verify-ci --mode advisory"],
      ["ok", "✓ teammate human PR (no seal): secret-scan CLEAN -> advisory-unsealed PASS"],
      ["warn", "✓ AI PR with modified code after review: patch-id mismatch -> BLOCKED (exit 3)"],
      ["cmd", "$ oflow init --promote --with-ci   # 1-command upgrade + GitHub CI"]
    ]
  }
];

export const PIPELINE_STAGES = [
  { id: "spec", en: "01 Spec", vi: "01 Spec" },
  { id: "worktree", en: "02 Worktree", vi: "02 Worktree" },
  { id: "gate", en: "03 Gate", vi: "03 Gate" },
  { id: "review", en: "04 Review", vi: "04 Review" },
  { id: "merge", en: "05 CI Seal", vi: "05 CI Seal" }
];

export const STACKS = {
  "node-ts": {
    summaryEn: "node-ts · 300 code / 400 UI ratchet · oxlint + tsc + auth paths",
    summaryVi: "node-ts · Khóa 300 dòng code / 400 UI · oxlint + tsc + Critical Auth",
    json: {
      version: 1,
      agents: { allowedWorkers: ["claude", "codex", "antigravity"], tokenBudget: 150000 },
      commands: { gate: "oflow gate", fullCheck: "npm test" },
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
      commands: { gate: "oflow gate", fullCheck: "pytest -q" },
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
      commands: { gate: "oflow gate", fullCheck: "go test ./..." },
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
  { type: "cli", surface: "cli", id: "oflow stats", budget: "TERMINAL", cmd: "npx orca-flow@latest stats", en: "Zero-setup audit of ~/.claude, ~/.codex & AGY logs (last 30d)", vi: "Quét thẳng log ~/.claude, ~/.codex & AGY (30 ngày gần nhất)" },
  { type: "cli", surface: "cli", id: "oflow stats --dir", budget: "TERMINAL", cmd: "oflow stats --dir .logs --compare", en: "Compare vendor ROI (cache hit, 1st-pass gate) on any log directory", vi: "So sánh hiệu quả AI (cache hit, pass gate lần đầu) theo thư mục" },
  { type: "cli", surface: "cli", id: "oflow guard install", budget: "TERMINAL", cmd: "oflow guard install --global", en: "Install portable PreToolUse hook globally or per repo (anti-bleed, .env, git)", vi: "Cài hook PreToolUse toàn máy hoặc theo repo (khóa worktree, .env & git)" },
  { type: "cli", surface: "cli", id: "oflow guard status", budget: "TERMINAL", cmd: "oflow guard status", en: "Inspect whether Claude PreToolUse guard is active (project/global)", vi: "Kiểm tra trạng thái hook PreToolUse theo dự án hoặc toàn cục" },
  { type: "cli", surface: "cli", id: "oflow install", budget: "TERMINAL", cmd: "npx orca-flow@latest install --agents auto", en: "Install 11 surgical skills cleanly to Claude, Codex & AGY", vi: "Cài 11 skill gọn nhẹ sang Claude, Codex & AGY (có --dry-run)" },
  { type: "cli", surface: "cli", id: "oflow init", budget: "TERMINAL", cmd: "oflow init --preset auto", en: "Auto-detect pnpm/bun/yarn & origin/HEAD; scaffold config + AGENTS.md", vi: "Tự nhận pnpm/bun/yarn & origin/HEAD; tạo .orca-flow.json + AGENTS.md" },
  { type: "cli", surface: "cli", id: "oflow init --stealth", budget: "TERMINAL", cmd: "oflow init --stealth", en: "Zero-footprint setup inside .git/orca-flow/ (promote later via --promote)", vi: "Cài ẩn hoàn toàn trong .git/orca-flow/ (nâng cấp lên team bằng --promote)" },
  { type: "cli", surface: "cli", id: "oflow init --with-ci", budget: "TERMINAL", cmd: "oflow init --preset auto --with-ci", en: "Scaffold .github/workflows/orca-flow.yml (fetch-depth: 0 + advisory/strict CI seal)", vi: "Tự sinh .github/workflows/orca-flow.yml (fetch-depth: 0 + kiểm tra seal trên CI)" },
  { type: "cli", surface: "cli", id: "oflow agents", budget: "TERMINAL", cmd: "oflow agents set claude,codex", en: "Switch 1, 2, or 3 active agents (solo / duo / tri) & review routing", vi: "Bật 1, 2 hoặc 3 AI (solo / duo / tri) & luồng review tương ứng" },
  { type: "cli", surface: "cli", id: "oflow doctor", budget: "TERMINAL", cmd: "oflow doctor", en: "Diagnose Node >= 20.12, npm version, git, skills, guard, stealth & orca-setup", vi: "Kiểm tra Node >= 20.12, bản mới trên npm, git, skills, guard & orca-setup" },
  { type: "cli", surface: "cli", id: "oflow upgrade", budget: "TERMINAL", cmd: "oflow upgrade", en: "Update global CLI + skills to latest release (or --local repo lockfile)", vi: "Cập nhật CLI + 11 skill lên bản mới nhất (hoặc dùng --local cho repo)" },
  { type: "cli", surface: "cli", id: "oflow status", budget: "TERMINAL", cmd: "oflow status", en: "Inspect branch, verdict, checkpoints & effort ticket DAG readiness", vi: "Xem nhanh nhánh, verdict, checkpoint & DAG ticket sẵn sàng chạy" },
  { type: "cli", surface: "cli", id: "oflow slice", budget: "TERMINAL", cmd: "oflow slice --sync-github --dry-run", en: "Sync .scratch vertical slices to GitHub Issues with #N blockers", vi: "Đồng bộ danh sách slice từ .scratch lên GitHub Issues kèm phụ thuộc #N" },
  { type: "cli", surface: "cli", id: "oflow worker", budget: "TERMINAL", cmd: "oflow worker T-01 --mode standalone", en: "Spawn isolated git worktree (standalone or Orca) + agent launch command", vi: "Mở git worktree cô lập (độc lập hoặc qua Orca) kèm lệnh chạy AI" },
  { type: "cli", surface: "cli", id: "oflow worker --ready", budget: "TERMINAL", cmd: "oflow worker --ready --dry-run", en: "Launch conflict-free wave of unblocked tickets avoiding Touches: overlap", vi: "Phóng đợt ticket sẵn sàng song song, tự né xung đột file Touches:" },
  { type: "cli", surface: "cli", id: "oflow gate", budget: "TERMINAL", cmd: "oflow gate", en: "Run 300-line ratchet check, syntax/lint & cached Patch-ID seal", vi: "Chạy kiểm tra giới hạn 300 dòng, lint & lưu dấu cache Patch-ID" },
  { type: "cli", surface: "cli", id: "oflow gate --auto-shrink", budget: "TERMINAL", cmd: "oflow gate --auto-shrink", en: "Automatically shrink legacy ratchet baseline once files are refactored", vi: "Tự động thu gọn file baseline khi file cũ đã refactor dưới 300 dòng" },
  { type: "cli", surface: "cli", id: "oflow hook", budget: "TERMINAL", cmd: "oflow hook install", en: "Install portable non-destructive pre-push hook (gate + secret scan)", vi: "Cài git hook pre-push di động (chạy gate + quét lộ secret)" },
  { type: "cli", surface: "cli", id: "oflow review", budget: "TERMINAL", cmd: "oflow review run", en: "Launch read-only peer/independent review & seal merge-base Patch-ID", vi: "Chạy review chỉ đọc & khóa dấu merge-base Patch-ID" },
  { type: "cli", surface: "cli", id: "oflow review verify-ci", budget: "TERMINAL", cmd: "oflow review verify-ci", en: "Strict mode: require valid patch-id seal & secret-free PR diff in CI", vi: "Chế độ Strict: bắt buộc mọi PR có dấu patch-id hợp lệ trong GitHub CI" },
  { type: "cli", surface: "cli", id: "verify-ci --mode advisory", budget: "TERMINAL", cmd: "oflow review verify-ci --mode advisory", en: "Mixed-team CI: pass unsealed manual PRs; strictly verify sealed AI PRs", vi: "CI cho team hỗn hợp: cho qua PR tay chưa seal; kiểm chặt PR AI có seal" },
  { type: "cli", surface: "cli", id: "oflow pr", budget: "TERMINAL", cmd: "oflow pr", en: "Secret scan, verdict seal, auto --base branch & risk-labeled GitHub PR", vi: "Quét secret, khóa seal, tự nhận --base & mở GitHub PR theo rủi ro" },
  { type: "cli", surface: "cli", id: "oflow checkpoint", budget: "TERMINAL", cmd: "oflow checkpoint handoff", en: "Snapshot state & secret-checked handoff packet for 429 quota swap", vi: "Lưu snapshot & gói bàn giao chống lộ secret khi đổi AI lúc 429" },
  { type: "slash", surface: "slash", id: "/setup-project", budget: "AI CHAT", cmd: "/setup-project Configure critical paths and doctor checks for this repo", en: "Tailor repo criticalPaths & glossary after oflow init", vi: "Tinh chỉnh criticalPaths & glossary ngay sau oflow init" },
  { type: "slash", surface: "slash", id: "/grill-spec", budget: "AI CHAT", cmd: "/grill-spec Stress-test edge cases before creating tickets", en: "Interview & poke holes in feature spec before coding", vi: "Chất vấn spec tìm lỗ hổng thiết kế trước khi viết code" },
  { type: "slash", surface: "slash", id: "/slice-tickets", budget: "AI CHAT", cmd: "/slice-tickets Split spec into non-overlapping vertical slices", en: "Break spec into parallel non-conflicting worktree tickets", vi: "Chia nhỏ spec thành các ticket song song không đụng file" },
  { type: "slash", surface: "slash", id: "/lead-effort", budget: "AI CHAT", cmd: "/lead-effort Orchestrate active worktrees without self-coding", en: "Coordinate workers & dependencies from Lead AI chat", vi: "Điều phối nhiều worker trong worktree từ cửa sổ Lead AI" },
  { type: "slash", surface: "slash", id: "/proto-spike", budget: "AI CHAT", cmd: "/proto-spike Build minimal throwaway spike to test risky state", en: "Validate tricky UI or state logic before committing", vi: "Làm spike kiểm chứng luồng logic khó trước khi code thật" },
  { type: "slash", surface: "slash", id: "/resume", budget: "AI CHAT", cmd: "/resume Continue from latest .orca-flow handoff packet", en: "Pick up seamlessly after 429 quota hit or 150k compact", vi: "Tiếp tục mượt mà từ gói handoff khi hết quota hoặc 150k" },
  { type: "slash", surface: "slash", id: "/retro-guardrail", budget: "AI CHAT", cmd: "/retro-guardrail Turn repeated mistake into deterministic gate check", en: "Promote a human bug/fix into permanent lint/ratchet rule", vi: "Biến lỗi hay lặp lại thành luật kiểm tra tự động" },
  { type: "auto", surface: "auto", id: "architecture", budget: "AI AUTO", cmd: "Auto-triggered before structural edits", en: "AI automatically verifies deep module boundaries first", vi: "AI tự kiểm tra ranh giới module sâu trước khi sửa cấu trúc" },
  { type: "auto", surface: "auto", id: "build-ticket", budget: "AI AUTO", cmd: "Auto-triggered inside worker T-xx execution", en: "AI runs Red-Green-Refactor TDD + 300-line ratchet", vi: "AI tự áp dụng TDD Đỏ-Xanh-Tối ưu + giới hạn 300 dòng" },
  { type: "auto", surface: "auto", id: "debug", budget: "AI AUTO", cmd: "Auto-triggered on error/failure report", en: "AI captures failing trace & root cause before patching", vi: "AI bắt log lỗi & truy nguyên gốc rễ trước khi sửa code" },
  { type: "auto", surface: "auto", id: "verify-app", budget: "AI AUTO", cmd: "Auto-triggered on UI / browser verification", en: "AI runs real-app checks on isolated VERIFY_PORT before claiming done", vi: "AI tự kiểm tra app thật trên VERIFY_PORT cô lập trước khi báo xong" },
  { type: "check", surface: "check", id: "security.md", budget: "CHECKLIST", cmd: "cat references/checklists/security.md", en: "Pre-merge rules for OAuth, webhooks, secrets & keys", vi: "Checklist bảo mật OAuth, webhook, secret trước merge" },
  { type: "check", surface: "check", id: "migrations.md", budget: "CHECKLIST", cmd: "cat references/checklists/migrations.md", en: "Reversible SQL, table locks & dual-write rollout checks", vi: "Kiểm tra migration hoàn tác, khóa bảng & dual-write" },
  { type: "check", surface: "check", id: "performance.md", budget: "CHECKLIST", cmd: "cat references/checklists/performance.md", en: "N+1 queries, hot-path latency & bundle budgets", vi: "Kiểm tra N+1 query, hot-path & kích thước tải" },
  { type: "check", surface: "check", id: "ui-a11y.md", budget: "CHECKLIST", cmd: "cat references/checklists/ui-a11y.md", en: "Keyboard focus, WCAG contrast & mobile 390px layout", vi: "Kiểm tra phím tab, độ tương phản & mobile 390px" }
];
