import { globToRegExp, matchesAnyGlob } from "./git.mjs";

const WILDCARD_RE = /[*?]/;

function normalizeTouchPattern(raw) {
  let clean = String(raw ?? "").trim().replace(/^[`"'()]+|[`"'()]+$/g, "");
  clean = clean.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean || /^(none|-|n\/a)$/i.test(clean)) return null;
  if (clean.endsWith("/")) clean += "**";
  return clean;
}

/**
 * Parse comma- or whitespace-separated file/glob patterns from a ticket's Touches: field.
 */
export function parseTouches(raw) {
  if (!raw || /^(none|-|n\/a)$/i.test(String(raw).trim())) return [];
  const out = [];
  for (const part of String(raw).split(/[,\s]+/)) {
    const norm = normalizeTouchPattern(part);
    if (norm && !out.includes(norm)) out.push(norm);
  }
  return out;
}

function segmentsCanOverlap(segA, segB) {
  const wildA = WILDCARD_RE.test(segA);
  const wildB = WILDCARD_RE.test(segB);
  if (!wildA && !wildB) return segA === segB;
  if (!wildA && wildB) return globToRegExp(segB).test(segA);
  if (wildA && !wildB) return globToRegExp(segA).test(segB);

  const firstA = segA.search(WILDCARD_RE);
  const firstB = segB.search(WILDCARD_RE);
  const lastA = Math.max(segA.lastIndexOf("*"), segA.lastIndexOf("?"));
  const lastB = Math.max(segB.lastIndexOf("*"), segB.lastIndexOf("?"));

  const prefixA = segA.slice(0, firstA);
  const prefixB = segB.slice(0, firstB);
  const suffixA = segA.slice(lastA + 1);
  const suffixB = segB.slice(lastB + 1);

  return (prefixA.startsWith(prefixB) || prefixB.startsWith(prefixA)) &&
    (suffixA.endsWith(suffixB) || suffixB.endsWith(suffixA));
}

function globSegmentsOverlap(segsA, segsB) {
  const memo = new Map();
  function match(i, j) {
    if (i === segsA.length && j === segsB.length) return true;
    const key = `${i}:${j}`;
    if (memo.has(key)) return memo.get(key);
    let res = false;
    if (segsA[i] === "**") {
      res = match(i + 1, j) || (j < segsB.length && match(i, j + 1));
    } else if (segsB[j] === "**") {
      res = match(i, j + 1) || (i < segsA.length && match(i + 1, j));
    } else if (i < segsA.length && j < segsB.length && segmentsCanOverlap(segsA[i], segsB[j])) {
      res = match(i + 1, j + 1);
    }
    memo.set(key, res);
    return res;
  }
  return match(0, 0);
}

/**
 * Determine whether two normalized path/glob patterns can match any common file path.
 */
export function patternsOverlap(patA, patB, trackedFiles = []) {
  const a = normalizeTouchPattern(patA);
  const b = normalizeTouchPattern(patB);
  if (!a || !b) return false;
  if (a === b || matchesAnyGlob(a, [b]) || matchesAnyGlob(b, [a])) return true;
  if (globSegmentsOverlap(a.split("/"), b.split("/"))) return true;
  if (trackedFiles.length > 0) {
    return trackedFiles.some((f) => matchesAnyGlob(f, [a]) && matchesAnyGlob(f, [b]));
  }
  return false;
}

/**
 * Return the first overlapping pair across two Touches arrays, or null when disjoint.
 */
export function findScopeOverlap(touchesA = [], touchesB = [], trackedFiles = []) {
  if (!touchesA.length || !touchesB.length) return null;
  for (const patternA of touchesA) {
    for (const patternB of touchesB) {
      if (patternsOverlap(patternA, patternB, trackedFiles)) {
        return { patternA, patternB };
      }
    }
  }
  return null;
}

/**
 * Select a non-overlapping batch of ready tickets up to maxSlots with collision-free VERIFY_PORTs.
 */
export function checkWaveConflicts(candidates, activeTickets = [], { maxSlots = 3, trackedFiles = [] } = {}) {
  const occupied = activeTickets.map((t) => ({
    file: t.file,
    id: t.id,
    touches: t.touches ?? [],
  }));
  const usedPorts = new Set(
    activeTickets.map((t) => 8800 + ((t.portOffset ?? (Number.parseInt(t.id, 10) || 1)) % 100)),
  );

  function allocatePort(preferred) {
    let port = preferred;
    while (usedPorts.has(port) && port < 8999) port++;
    usedPorts.add(port);
    return port;
  }

  const selected = [];
  const deferred = [];

  for (const cand of candidates) {
    let conflict = null;
    for (const occ of occupied) {
      const hit = findScopeOverlap(cand.touches ?? [], occ.touches, trackedFiles);
      if (hit) {
        conflict = { occ, hit };
        break;
      }
    }

    if (conflict) {
      deferred.push({
        ticket: cand,
        reason: "touches-conflict",
        conflictWith: conflict.occ.file,
        overlap: `${conflict.hit.patternA} <-> ${conflict.hit.patternB}`,
      });
      continue;
    }

    if (selected.length >= maxSlots) {
      deferred.push({
        ticket: cand,
        reason: "concurrency-cap",
        conflictWith: null,
        overlap: null,
      });
      continue;
    }

    const preferredPort = 8800 + ((cand.portOffset ?? (Number.parseInt(cand.id, 10) || 1)) % 100);
    const verifyPort = allocatePort(preferredPort);
    selected.push({ ticket: cand, verifyPort });
    occupied.push({ file: cand.file, id: cand.id, touches: cand.touches ?? [] });
  }

  return { maxSlots, selected, deferred };
}

/**
 * Format a planned wave into JSON or human-readable terminal summary.
 */
export function formatWaveReport(wave, { json = false } = {}) {
  if (json) {
    return JSON.stringify({
      slots: wave.slots,
      selected: wave.plans.map((p) => ({
        file: p.ticket.file,
        name: p.name,
        agent: p.ticket.agent,
        verifyPort: p.verifyPort,
        touches: p.ticket.touches,
        args: p.args,
      })),
      deferred: wave.deferred.map((d) => ({
        file: d.ticket.file,
        reason: d.reason,
        conflictWith: d.conflictWith,
        overlap: d.overlap,
      })),
    }, null, 2);
  }
  const lines = [`wave selected=${wave.plans.length} deferred=${wave.deferred.length} slots=${wave.slots}`];
  for (const p of wave.plans) {
    const scope = p.ticket.touches.length ? ` touches=${p.ticket.touches.join(",")}` : "";
    lines.push(`  dispatch ${p.name} agent=${p.ticket.agent} port=${p.verifyPort}${scope}`);
    lines.push(`    orca ${p.args.join(" ")}`);
  }
  for (const d of wave.deferred) {
    const detail = d.conflictWith ? ` with=${d.conflictWith} (${d.overlap})` : "";
    lines.push(`  defer    ${d.ticket.file} reason=${d.reason}${detail}`);
  }
  return lines.join("\n");
}
