# orca-flow Roadmap (`v1.0` -> `v3.0`)

> **Mục tiêu / Direction:** Sau khi hoàn thành trọn vẹn chuỗi **`v1.0 → v1.6`** (multi-topology, `npx`, hooks, CI seal, wave dispatch, GitHub tracker, stats telemetry, `PreToolUse` guard, `--stealth` / `--promote`, `verify-ci --mode advisory`, `oflow upgrade`), `orca-flow` bước sang chu kỳ mới **`v2.0 → v3.0`** tập trung vào **remote compute đa máy, Linear/Jira & smart routing, sandbox proof-sealed PR, và guardrail kiến trúc cơ học** — giữ vững 4 bất biến: **0 dependencies, <= 300 dòng code/module, tối đa 11 skills, parity 1/2/3+ AI**.

## Architectural Guardrails (Permanent Non-Goals)

- **Zero external npm dependencies**: Chỉ dùng Node.js `>= 20.12` built-ins (`node:*`), chạy tức thì qua `npx`, không xung đột dependency.
- **<= 300 code lines per module**: Mọi file trong `src/`, `bin/`, `site/*.js` chịu kiểm soát nghiêm ngặt bởi `oflow gate` ratchet.
- **Fixed 11-skill ceiling**: Tính năng mới đóng gói thành subcommand cơ học trong `oflow` thay vì đẻ thêm skill làm loãng context window.
- **1 / 2 / 3+ agent parity (`Solo` / `Duo` / `Tri`)**: Mọi tính năng mới hoạt động trọn vẹn từ 1 AI đơn lẻ tới đội hình đa hãng.

## Milestone Overview

| Version | Theme | Key CLI / Modules | Status | Effort |
|---|---|---|---|---|
| **v1.0.0 – v1.6.0** | Core, Guard, Standalone, Stealth, Team CI & Upgrade | `agents`, `doctor`, `guard`, `hook`, `verify-ci --mode advisory`, `--stealth/--promote`, `wave`, `upgrade` | **Done** | Shipped |
| **v2.0.0** | Multi-Host Orca Compute & Pluggable Vendors | `oflow worker --on <server>`, `cursor` / `opencode` in `VENDORS` | **Next (P0)** | 3–4 days |
| **v2.1.0** | Linear / Jira Native Trackers & Smart Router | `src/tracker-linear.mjs`, `Agent: smart` ROI-driven vendor routing | **Planned (P1)** | 2–3 days |
| **v2.2.0** | Ephemeral Preview Sandboxes & Proof-Sealed PRs | `oflow verify --preview`, `verify-manifest.json` sealed in PR & CI | **Planned (P1)** | 3–4 days |
| **v3.0.0** | Cross-Repo Waves & Architectural Guardrail Compiler | `Blocked by: repo:api#42`, `layeringRules` import-boundary check in `oflow gate` | **Planned (P2)** | 4–5 days |

---

## Shipped Foundation (`v1.0.0` – `v1.6.0` · `Done`)

- **`v1.0.0` Multi-Topology Core**: 1/2/3-agent topologies (`oflow agents`, `agy` alias, `--agents auto`), read-only `oflow doctor`, `oflow status` DAG cycle detector, 3-lane `oflow pr`, pre-LLM secret shield, `oflow gate --update-baseline`.
- **`v1.1.0` Distribution, Hooks & CI Seal**: 1-line `npx` packaging + `.github/workflows/release.yml`, non-destructive `oflow hook` (`pre-push` chaining), and server-side `oflow review verify-ci` verifying PR body `patch-id` seals.
- **`v1.2.0` Conflict-Free Wave Dispatch**: `Touches:` glob parser & symmetric `src/wave.mjs` overlap detector, `active` ticket protection, and `oflow worker --ready` parallel wave launcher with collision-free `VERIFY_PORT`.
- **`v1.3.0` GitHub Tracker & ROI Benchmark**: `oflow worker #42` / `gh:42`, `oflow slice --sync-github`, auto `Closes #N` in `oflow pr`, and `oflow stats --dir --compare` comparing vendor cache hit & 1st-pass gate rates.
- **`v1.4.0` `PreToolUse` Guard, Host Telemetry & Standalone Worktrees**: Claude `PreToolUse` exit-2 lock (`oflow guard`), zero-arg `oflow stats`, standalone `git worktree` waves (`oflow worker --mode standalone`), `oflow gate --auto-shrink`, Node `>= 20.12`.
- **`v1.5.0` Zero-Footprint Stealth & Incremental Team Adoption**: `oflow init --stealth` / `--promote` (`.git/orca-flow/`), `oflow review verify-ci --mode advisory`, smart `pnpm`/`bun`/`yarn` + linked-worktree + `origin/HEAD` detection, portable hooks, auto `--base` in `oflow pr`, and `orca-setup` diagnostics in `oflow doctor`.
- **`v1.6.0` Self-Serve Updates & Reviewer Failover**: Fixed `agy` CLI flags & automatic `oflow review run` failover (`v1.5.1`), added 12h-cached TTY update reminder, `oflow doctor` version freshness check, and 1-command `oflow upgrade [--local]` (`src/upgrade.mjs`).

---

## `v2.0.0` — Multi-Host Orca Compute & Pluggable Vendor Matrix (`Next · P0 · 3–4 ngày`)

Giải phóng laptop cá nhân bằng cách đẩy các worker nặng sang máy build từ xa (Mac Mini / Linux server qua Orca pairing) và mở rộng danh mục AI hỗ trợ.

1. **Remote Server Offloading (`oflow worker --on <server>` & `agents.remoteHost`)**
   - Bọc cờ `orca orchestration worker-start --on <saved-environment>` cho ticket build nặng (Rust, Go, iOS/Android emulator), giữ Lead điều phối trên laptop và duyệt merge qua Orca Mobile.
2. **Pluggable Vendor Matrix (`src/agents.mjs`)**
   - Mở rộng `VENDORS` sang `cursor` và `opencode` bên cạnh `claude`, `codex`, `antigravity` — thống nhất từ `oflow install`, `oflow init`, `oflow agents` đến `oflow review`.

**Definition of done (`v2.0.0`):** `oflow worker --on <env> --dry-run` xuất đúng tham số remote và `cursor`/`opencode` hoạt động trơn tru qua `oflow agents`.

---

## `v2.1.0` — Linear / Jira Trackers & Smart Quota Router (`P1 · 2–3 ngày`)

Hỗ trợ đội nhóm doanh nghiệp dùng Linear/Jira và tự chọn AI tối ưu theo lịch sử chạy thực tế trên repo.

1. **Zero-Dependency Linear & Jira Adapter (`src/tracker-linear.mjs`)**
   - Dùng `fetch` built-in của Node `>= 22` đọc issue (`oflow worker ENG-123`) theo `LINEAR_API_KEY` / `JIRA_TOKEN`, đồng bộ trạng thái & gắn issue ref vào PR.
2. **Data-Driven `Agent: smart` Router (`src/agents.mjs` + `src/stats.mjs`)**
   - Khi ticket ghi `Agent: smart`, hệ thống tự đọc bảng điểm `oflow stats --dir` gần nhất (ưu tiên vendor có `firstPassGatePct` cao + `budgetPassPct` ổn định và đang còn quota).

**Definition of done (`v2.1.0`):** Mock HTTP adapter pass full test `ENG-123`, và `Agent: smart` chọn đúng vendor thắng điểm trên dữ liệu telemetry mẫu.

---

## `v2.2.0` — Ephemeral Preview Sandboxes & Proof-Sealed PRs (`P1 · 3–4 ngày`)

Đảm bảo mọi PR UI/API đều có **bằng chứng chạy app thật được đóng dấu mật mã** ngang hàng với review `patch-id`.

1. **Isolated Preview Runner (`oflow verify --preview`)**
   - Khởi động server/DB cô lập theo `VERIFY_PORT` + `VERIFY_DATABASE_URL`, chạy smoke verification command trong `.orca-flow.json`, chụp log/screenshot hash và dọn sạch container/process khi xong.
2. **Proof-of-Verify Seal in PR & CI (`src/seal.mjs`)**
   - Đóng dấu `verify-digest=<sha256>` vào `<!-- orca-flow-verdict: ... -->` để `oflow review verify-ci` xác minh PR không chỉ có code review mà đã chạy `verify-app` trên chính commit đó.

**Definition of done (`v2.2.0`):** `oflow verify --preview` chạy sạch vòng đời start → check → cleanup trên ephemeral port và CI reject khi `verify-digest` thiếu trên Critical Path PR.

---

## `v3.0.0` — Cross-Repo Waves & Architectural Guardrail Compiler (`P2 · 4–5 ngày`)

Đưa `orca-flow` lên tầm hệ thống multi-repo và kiểm soát ranh giới kiến trúc bằng máy 100%.

1. **Cross-Repo Dependency Waves (`Blocked by: repo:api#42`)**
   - Cho phép ticket Frontend/Mobile khai báo phụ thuộc trực tiếp vào Issue/PR ở repo Backend anh em qua Orca workspace registry, tự mở khóa wave ngay khi upstream merge.
2. **Mechanical Layering Guardrail Compiler (`layeringRules` in `oflow gate`)**
   - Khai báo luật phụ thuộc module trong `.orca-flow.json` (ví dụ `src/agents.mjs` không được import `src/cli-ui`), kiểm tra import AST/regex trong `oflow gate` với tốc độ dưới 50ms.

**Definition of done (`v3.0.0`):** `oflow gate` bắt lỗi vi phạm `layeringRules` ngay trên diff chưa commit và `oflow status` hiển thị dependency đa repo chính xác.
