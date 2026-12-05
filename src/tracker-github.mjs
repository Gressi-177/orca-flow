import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { gitCommonDir } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";
import { scanEfforts } from "./status.mjs";

function extractField(text, name) {
  const m = text.match(new RegExp(`^(?:\\*\\*)?${name}:(?:\\*\\*)?(.*)$`, "m"));
  return m ? m[1].trim() : null;
}

/**
 * Parse a GitHub issue token (#42, gh:42, issue:42) into a positive integer or null.
 */
export function parseGithubIssueRef(raw) {
  const m = String(raw || "").trim().match(/^(?:#|gh:|issue:)(\d+)$/i);
  if (!m) return null;
  const num = Number.parseInt(m[1], 10);
  return num > 0 ? num : null;
}

export function defaultGhRunner(args, { cwd = process.cwd() } = {}) {
  return execFileSync("gh", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function fetchGithubIssue(issueNumber, { cwd = process.cwd(), ghRunner = defaultGhRunner } = {}) {
  const raw = ghRunner(
    ["issue", "view", String(issueNumber), "--json", "number,title,body,state,labels,url"],
    { cwd },
  );
  return JSON.parse(raw);
}

function parseIssueBlockers(raw) {
  if (!raw || /^(none|-|n\/a)$/i.test(raw)) return [];
  const nums = [];
  for (const tok of raw.split(/[\s,]+/)) {
    const m = tok.trim().match(/^(?:#|gh:|issue:)?(\d+)$/i);
    if (m) nums.push(Number.parseInt(m[1], 10));
  }
  return [...new Set(nums)];
}

/**
 * Fetch a GitHub issue, enforce blockers/open state, and materialize a ticket under .git/orca-flow/.
 */
export function materializeGithubIssue(issueNumber, { cwd = process.cwd(), force = false, ghRunner = defaultGhRunner } = {}) {
  const { root } = loadConfig(cwd);
  const issue = fetchGithubIssue(issueNumber, { cwd: root, ghRunner });
  const state = String(issue.state || "OPEN").toUpperCase();
  if (!force && state === "CLOSED") {
    throw new Error(`GitHub issue #${issue.number} is already CLOSED (pass --force to dispatch anyway).`);
  }

  const body = String(issue.body ?? "");
  const labelAgent = (issue.labels ?? [])
    .map((l) => (typeof l === "string" ? l : l?.name ?? ""))
    .find((n) => /^agent:/i.test(n))
    ?.slice(6)
    ?.trim();
  const agent = extractField(body, "Agent") || labelAgent || "auto";
  const model = extractField(body, "Model");
  const touches = extractField(body, "Touches");

  const blockerNums = parseIssueBlockers(extractField(body, "Blocked by"));
  if (!force && blockerNums.length > 0) {
    const openBlockers = [];
    for (const depNum of blockerNums) {
      const dep = fetchGithubIssue(depNum, { cwd: root, ghRunner });
      const depState = String(dep.state || "OPEN").toUpperCase();
      if (depState !== "CLOSED") openBlockers.push(`#${depNum} (${depState})`);
    }
    if (openBlockers.length > 0) {
      throw new Error(`GitHub issue #${issue.number} is blocked by open issue(s): ${openBlockers.join(", ")}.`);
    }
  }

  const lines = [
    `# #${issue.number}: ${issue.title || `Issue ${issue.number}`}`,
    "",
    `Agent: ${agent}`,
    ...(model ? [`Model: ${model}`] : []),
    ...(touches ? [`Touches: ${touches}`] : []),
    "Blocked by: none",
    "Status: open",
    ...(issue.url ? [`URL: ${issue.url}`] : []),
    "",
    body.trim(),
    "",
  ];
  const ticketPath = join(gitCommonDir(root), "orca-flow", "github-issues", `issue-${issue.number}.md`);
  writeAtomic(ticketPath, lines.join("\n"));

  return {
    issue,
    ticketPath,
    name: `issue-${issue.number}`,
    portOffset: (issue.number % 100) || 1,
  };
}

function rewriteBodyForGithub(text, resolvedBlockers, idToGhNum) {
  if (!resolvedBlockers.length) return text;
  const mapped = resolvedBlockers.map((file) => idToGhNum.get(file)).filter(Boolean);
  if (!mapped.length) return text;
  const line = `Blocked by: ${mapped.map((n) => `#${n}`).join(", ")}`;
  if (/^(?:\*\*)?Blocked by:(?:\*\*)?.*$/m.test(text)) {
    return text.replace(/^(?:\*\*)?Blocked by:(?:\*\*)?.*$/m, line);
  }
  return `${text.trimEnd()}\n\n${line}\n`;
}

function stampGithubField(text, issueNum) {
  const tag = `GitHub: #${issueNum}`;
  if (/^GitHub:\s*#?\d+/m.test(text)) return text.replace(/^GitHub:\s*#?\d+.*$/m, tag);
  if (/^#\s+.*$/m.test(text)) return text.replace(/^(#\s+.*)$/m, `$1\n\n${tag}`);
  return `${tag}\n${text}`;
}

/**
 * Idempotently sync .scratch/<effort>/issues/*.md vertical slices to GitHub Issues.
 */
export function syncSlicesToGithub({ cwd = process.cwd(), effort, dryRun = false, ghRunner = defaultGhRunner } = {}) {
  const { root, config } = loadConfig(cwd);
  let efforts = scanEfforts(root, config.tracker);
  if (effort) {
    efforts = efforts.filter((e) => e.effort === effort);
  }
  if (!efforts.length) {
    throw new Error(`No matching efforts found under ${config.tracker.dir || ".scratch"}.`);
  }

  const items = [];
  for (const e of efforts) {
    const idToGhNum = new Map();
    for (const t of e.tickets) {
      const absPath = join(root, t.file);
      const text = readFileSync(absPath, "utf8");
      const existing = extractField(text, "GitHub")?.match(/#?(\d+)/);
      if (existing) {
        const issueNumber = Number.parseInt(existing[1], 10);
        idToGhNum.set(t.fileName, issueNumber);
        items.push({ file: t.file, status: "already-synced", issueNumber });
        continue;
      }

      const heading = text.match(/^#\s+(.+)$/m)?.[1]?.trim() || `${e.effort}/${t.id}`;
      const syncedBody = rewriteBodyForGithub(text, t.resolvedBlockers, idToGhNum);
      const ghArgs = ["issue", "create", "--title", `[${e.effort}/${t.id}] ${heading}`, "--body", syncedBody];
      if (dryRun) {
        items.push({ file: t.file, status: "planned", ghArgs });
        continue;
      }

      const out = ghRunner(ghArgs, { cwd: root }).trim();
      const createdMatch = out.match(/(?:\/issues\/|#)(\d+)\b/);
      if (!createdMatch) {
        throw new Error(`Unable to parse created GitHub issue number from output: "${out}"`);
      }
      const issueNumber = Number.parseInt(createdMatch[1], 10);
      idToGhNum.set(t.fileName, issueNumber);
      writeAtomic(absPath, stampGithubField(text, issueNumber));
      items.push({ file: t.file, status: "created", issueNumber, url: out });
    }
  }

  return { root, dryRun, items };
}

export async function runSlice(argv = [], { cwd = process.cwd(), ghRunner = defaultGhRunner } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "sync-github": { type: "boolean", default: false },
      effort: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });
  if (!values["sync-github"]) {
    throw new Error("Usage: oflow slice --sync-github [--effort <name>] [--dry-run] [--json]");
  }
  const res = syncSlicesToGithub({ cwd, effort: values.effort, dryRun: values["dry-run"], ghRunner });
  if (values.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const item of res.items) {
      const ref = item.issueNumber ? ` -> #${item.issueNumber}` : "";
      console.log(`  ${item.status.padEnd(15)} ${item.file}${ref}`);
    }
  }
  return 0;
}
