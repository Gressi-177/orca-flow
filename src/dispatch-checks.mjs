import { hasOrcaCli } from "./worktree-runner.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { VENDORS, hasExecutable } from "./agents.mjs";
import { git } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";
import { scanEfforts } from "./status.mjs";

export function availableWorker(requested, allowed, pathEnv, pinned) {
  const candidates = pinned ? [requested] : [requested, ...allowed];
  const chosen = candidates.find(agent => allowed.includes(agent) && hasExecutable(VENDORS[agent].bin, pathEnv));
  if (!chosen) throw new Error("No enabled worker executable available for " + requested);
  return chosen;
}

export function syncMerged(root, config, identity, run, effort) {
  const tickets = scanEfforts(root, config.tracker)
    .filter(item => !effort || item.effort === effort)
    .flatMap(item => item.tickets).filter(ticket => !ticket.done);
  if (!tickets.length) return;
  const remote = git(root, ["remote", "get-url", "origin"], { allowFail: true })?.trim();
  if (!remote || !/github\.com[:/]/i.test(remote)) return;
  const gh = run || (args => execFileSync("gh", args, { cwd: root, encoding: "utf8", timeout: 15000 }));
  const base = config.baseBranch.replace(/^origin\//, "");
  const fields = "url,headRefName,baseRefName,state,isCrossRepository";
  const list = ["pr", "list", "--state", "merged", "--base", base, "--json", fields];
  const merged = JSON.parse(gh([...list, "--limit", "100"]));
  for (const ticket of tickets) {
    const file = resolve(root, ticket.file);
    const text = readFileSync(file, "utf8");
    const url = text.match(/^PR:\s*(https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+)\s*$/m)?.[1];
    const name = identity(ticket.file).name;
    let candidates = merged;
    if (merged.length === 100) {
      if (url) {
        const number = url.split("/").at(-1);
        candidates = [JSON.parse(gh(["pr", "view", number, "--json", fields]))];
      } else {
        candidates = JSON.parse(gh([...list, "--search", "head:" + name]));
      }
    }
    const match = candidates.find(pr => {
      if (pr.state !== "MERGED" || pr.baseRefName !== base) return false;
      if (url) return pr.url === url;
      return !pr.isCrossRepository && ["feat", "fix", "chore", "docs"].some(type => pr.headRefName === type + "/" + name);
    });
    if (!match) continue;
    const updated = text.replace(/^(?:\*\*)?Status:(?:\*\*)?[^\n]*/m, "Status: done");
    if (updated === text) throw new Error("Missing Status field on merged ticket " + file);
    writeAtomic(file, url ? updated : updated.trimEnd() + "\n\nPR: " + match.url + "\n");
    console.error("Merged ticket reconciled: " + ticket.file);
  }
}

export function getActiveWorkerCount() {
  let count = 0;
  let cursor;
  do {
    const args = ["orchestration", "worker-list", "--terminal-state", "active", "--json"];
    if (cursor) args.push("--cursor", cursor);
    const raw = execFileSync("orca", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const { ok, result } = JSON.parse(raw);
    if (!ok || !Array.isArray(result?.workers)) {
      throw new Error("Could not determine active Orca worker count.");
    }
    count += result.workers.length;
    cursor = result.nextCursor;
  } while (cursor);
  return count;
}

export function resolveWorkerMode(rawMode = "auto", pathEnv = process.env.PATH ?? "") {
  if (!["auto", "standalone", "orca"].includes(rawMode)) {
    throw new Error(`--mode must be auto, standalone, or orca; got "${rawMode}".`);
  }
  if (rawMode === "standalone" || rawMode === "orca") return rawMode;
  return hasOrcaCli(pathEnv) ? "orca" : "standalone";
}
