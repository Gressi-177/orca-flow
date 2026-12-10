import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeAgent } from "./agents.mjs";
import { loadConfig } from "./config.mjs";
import { computePatchId, git, matchesAnyGlob, mergeBase, resolveCommit, scanSecrets } from "./git.mjs";

const SEAL_RE = /<!--\s*orca-flow-verdict:\s*([^\n>]+?)\s*-->/i;

/**
 * Format an HTML comment trailer sealing the review verdict and patch-id inside a PR body.
 */
export function formatVerdictSeal({ lane = "standard", base = "main", patchId = null, by = null, skipped = false } = {}) {
  if (lane === "fast") return `<!-- orca-flow-verdict: lane=fast base=${base} -->`;
  if (skipped) return `<!-- orca-flow-verdict: lane=${lane} skipped=true base=${base} -->`;
  return `<!-- orca-flow-verdict: lane=${lane} patch-id=${patchId} by=${by} base=${base} -->`;
}

/**
 * Append an orca-flow-verdict seal comment to a PR body unless one is already present.
 */
export function appendVerdictSeal(body, sealParams) {
  const text = String(body || "").trimEnd();
  if (SEAL_RE.test(text)) return String(body);
  const seal = formatVerdictSeal(sealParams);
  return text ? `${text}\n\n${seal}` : seal;
}

/**
 * Insert or replace an orca-flow-verdict seal comment in a PR body.
 */
export function upsertVerdictSeal(body, sealParams) {
  const text = String(body || "").trimEnd();
  const seal = formatVerdictSeal(sealParams);
  if (SEAL_RE.test(text)) return text.replace(SEAL_RE, seal);
  return text ? `${text}\n\n${seal}` : seal;
}

/**
 * Parse an orca-flow-verdict seal comment from a PR body.
 */
export function parseVerdictSeal(text) {
  const match = String(text || "").match(SEAL_RE);
  if (!match) return null;
  const kv = {};
  for (const token of match[1].trim().split(/\s+/)) {
    const eq = token.indexOf("=");
    if (eq > 0) kv[token.slice(0, eq)] = token.slice(eq + 1);
  }
  return {
    lane: kv.lane ?? null,
    patchId: kv["patch-id"] ?? null,
    by: kv.by ?? null,
    base: kv.base ?? null,
    skipped: kv.skipped === "true",
  };
}

function validateSealReviewer(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  const m = value.match(/^(agent|bot|human):(.+)$/);
  if (!m) throw new Error(`Seal reviewer must be agent:<id>, bot:<id>, or human:<id>; got "${value}"`);
  let id = m[2].trim();
  if (!id || /^(self|author)$/i.test(id)) {
    throw new Error("A review verdict must come from an independent reviewer (never self/author).");
  }
  if (m[1] === "agent") {
    const indep = id.match(/^(.+)-independent$/i);
    const baseId = indep ? indep[1] : id;
    try {
      const canonical = normalizeAgent(baseId);
      id = indep ? `${canonical}-independent` : canonical;
    } catch {
      // Allow custom non-built-in agent IDs.
    }
  }
  return `${m[1]}:${id}`;
}

function resolveCiBase(root, explicitBase, eventBaseRef, sealBase, configBase) {
  if (explicitBase) return explicitBase;
  if (eventBaseRef) {
    try {
      resolveCommit(root, `origin/${eventBaseRef}`);
      return `origin/${eventBaseRef}`;
    } catch {
      return eventBaseRef;
    }
  }
  return sealBase || configBase;
}

/**
 * Verify a PR's verdict seal against the live merge-base diff, secret scanner, and patch-id.
 */
export function verifyCiVerdict({ cwd = process.cwd(), body, bodyFile, eventPath, base, head, allowSkip = false, mode = "strict" } = {}) {
  if (!["strict", "advisory"].includes(mode)) {
    throw new Error(`Invalid verify-ci mode "${mode}". Use strict or advisory.`);
  }
  const { root, config } = loadConfig(cwd);
  let prBody = body !== undefined ? String(body) : undefined;
  let eventBaseRef = null;
  let eventHeadSha = null;

  if (prBody === undefined && bodyFile) {
    prBody = readFileSync(resolve(cwd, bodyFile), "utf8");
  } else if (prBody === undefined) {
    const ep = eventPath || process.env.GITHUB_EVENT_PATH;
    if (ep && existsSync(ep)) {
      const payload = JSON.parse(readFileSync(ep, "utf8"));
      if (!payload?.pull_request) {
        return { ok: true, exitCode: 0, state: "skipped-non-pr", detail: "non-pull_request CI event" };
      }
      prBody = payload.pull_request.body ?? "";
      eventBaseRef = payload.pull_request.base?.ref ?? null;
      eventHeadSha = payload.pull_request.head?.sha ?? null;
    } else {
      return { ok: false, exitCode: 2, state: "no-input", detail: "Pass --body, --body-file, or GITHUB_EVENT_PATH" };
    }
  }

  const seal = parseVerdictSeal(prBody);
  const baseRef = resolveCiBase(root, base, eventBaseRef, seal?.base, config.baseBranch);
  let headRef = head || "HEAD";
  if (!head && eventHeadSha) {
    try {
      resolveCommit(root, eventHeadSha);
      headRef = eventHeadSha;
    } catch {
      headRef = "HEAD";
    }
  }

  const headSha = resolveCommit(root, headRef);
  const mb = mergeBase(root, baseRef, headSha);
  if (mb === headSha) {
    return { ok: true, exitCode: 0, state: "empty-diff", base: baseRef };
  }

  const diff = git(root, ["-c", "core.pager=cat", "diff", "--no-color", "--no-ext-diff", "--no-textconv", `${mb}...${headSha}`]);
  const secrets = scanSecrets(diff);
  if (secrets.length > 0) {
    return {
      ok: false,
      exitCode: 4,
      state: "secret-detected",
      secrets,
      detail: `diff contains potential secret (${secrets.join(", ")})`,
    };
  }

  const rawFiles = git(root, ["diff", "--name-only", "--no-renames", "-z", mb, headSha, "--"]) ?? "";
  const files = [...new Set(rawFiles.split("\0").filter(Boolean))].sort();
  const codeFiles = files.filter((f) => !matchesAnyGlob(f, config.gate.ignorePaths));
  const criticalHits = files.filter((f) => matchesAnyGlob(f, config.criticalPaths));
  const lane = criticalHits.length > 0
    ? "critical"
    : (files.length > 0 && codeFiles.length === 0 ? "fast" : "standard");

  if (lane === "fast") {
    return { ok: true, exitCode: 0, state: "fast-lane", lane, base: baseRef };
  }
  if (!seal) {
    if (mode === "advisory") {
      return {
        ok: true,
        exitCode: 0,
        state: "advisory-unsealed",
        lane,
        base: baseRef,
        detail: "no orca-flow-verdict seal (allowed in advisory mode)",
      };
    }
    return {
      ok: false,
      exitCode: 3,
      state: "missing-seal",
      lane,
      detail: 'PR body is missing orca-flow-verdict seal; run "oflow review" and "oflow pr"',
    };
  }
  if (seal.skipped) {
    if (allowSkip && lane !== "critical") {
      return { ok: true, exitCode: 0, state: "skipped-allowed", lane, base: baseRef };
    }
    return {
      ok: false,
      exitCode: 3,
      state: "unreviewed-skip",
      lane,
      detail: "Skipped review seal is not permitted on this lane",
    };
  }

  let validBy;
  try {
    validBy = validateSealReviewer(seal.by);
  } catch (err) {
    return { ok: false, exitCode: 3, state: "invalid-reviewer", lane, detail: err.message };
  }

  const computed = computePatchId(root, baseRef, headSha);
  if (!seal.patchId || computed.patchId !== seal.patchId) {
    return {
      ok: false,
      exitCode: 3,
      state: "patch-id-mismatch",
      lane,
      expected: seal.patchId ?? null,
      actual: computed.patchId,
      detail: `patch-id mismatch (sealed ${seal.patchId?.slice(0, 12) ?? "none"}, live ${computed.patchId.slice(0, 12)})`,
    };
  }

  return {
    ok: true,
    exitCode: 0,
    state: "verified",
    lane,
    by: validBy,
    patchId: computed.patchId,
    base: baseRef,
  };
}
