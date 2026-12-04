import { mkdirSync, openSync, closeSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/**
 * Write a file atomically via a PID-unique temp file and rename.
 */
export function writeAtomic(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  writeFileSync(tmp, content, "utf8");
  try {
    renameSync(tmp, filePath);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

function isStaleLock(lockPath, staleMs) {
  try {
    const raw = readFileSync(lockPath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.pid !== "number" || typeof parsed.createdAt !== "number") {
      return true;
    }
    if (Date.now() - parsed.createdAt > staleMs) return true;
    try {
      process.kill(parsed.pid, 0);
      return false;
    } catch (err) {
      return err.code === "ESRCH";
    }
  } catch {
    return true;
  }
}

/**
 * Acquire an exclusive O_EXCL lockfile around targetPath before running fn.
 */
export async function withLock(targetPath, fn, { timeoutMs = 5000, staleMs = 30000 } = {}) {
  const lockPath = `${targetPath}.lock`;
  mkdirSync(dirname(lockPath), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

  while (true) {
    try {
      const fd = openSync(lockPath, "wx");
      try {
        writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: Date.now(), token }), "utf8");
      } finally {
        closeSync(fd);
      }
      break;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      if (isStaleLock(lockPath, staleMs)) {
        rmSync(lockPath, { force: true });
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for lock: ${lockPath}`);
      }
      await delay(25);
    }
  }

  try {
    return await fn();
  } finally {
    try {
      const current = JSON.parse(readFileSync(lockPath, "utf8"));
      if (current?.token === token) rmSync(lockPath, { force: true });
    } catch {
      rmSync(lockPath, { force: true });
    }
  }
}
