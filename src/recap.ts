// SPDX-License-Identifier: MIT
// Copyright (C) 2026 shiftbloom studio and contributors
import type { Recap, Task } from "./types";

const HOUR = 3_600_000;
/** A stream is over once chat hasn't finished a task for this long. The next finished task starts a new count. */
export const STREAM_GAP = 6 * HOUR;
/** No entry gets older than this, so a stream that never pauses shows its last 24 hours. */
export const MAX_AGE = 24 * HOUR;
const TOP = 5;

/**
 * What chat finished during the current stream. It lives next to the task list, not in it, because clearing
 * the list deletes the tasks. An entry holds who finished a task and when, never the task's text.
 */
export class RecapCount {
  constructor(private sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS finished (
      task_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, login TEXT NOT NULL, display_name TEXT NOT NULL, at INTEGER NOT NULL)`);
  }

  add(task: Task, now: number) {
    this.prune(now);
    this.sql.exec("INSERT OR REPLACE INTO finished (task_id,user_id,login,display_name,at) VALUES (?,?,?,?,?)", task.id, task.userId, task.login, task.displayName, now);
  }
  remove(taskId: string) { this.sql.exec("DELETE FROM finished WHERE task_id=?", taskId); }
  removeUser(login: string) { this.sql.exec("DELETE FROM finished WHERE login=?", login); }
  reset() { this.sql.exec("DELETE FROM finished"); }

  /** Delete what belongs to an earlier stream. */
  prune(now: number) {
    this.sql.exec("DELETE FROM finished WHERE at <= ? OR (SELECT MAX(at) FROM finished) <= ?", now - MAX_AGE, now - STREAM_GAP);
  }

  /** When the next entry has to be deleted, or null when there is none. */
  expiresAt(): number | null {
    const r = this.sql.exec<{ first: number | null; last: number | null }>("SELECT MIN(at) AS first, MAX(at) AS last FROM finished").one();
    return r.first === null || r.last === null ? null : Math.min(r.first + MAX_AGE, r.last + STREAM_GAP);
  }

  summary(now: number): Recap {
    this.prune(now);
    const { total, people } = this.sql.exec<{ total: number; people: number }>("SELECT COUNT(*) AS total, COUNT(DISTINCT user_id) AS people FROM finished").one();
    // on a tie, whoever got there first is listed first
    const top = this.sql
      .exec<{ name: string; n: number; last: number }>("SELECT display_name AS name, COUNT(*) AS n, MAX(at) AS last FROM finished GROUP BY user_id ORDER BY n DESC, last ASC LIMIT ?", TOP)
      .toArray().map(({ name, n }) => ({ name, n }));
    return { total, people, top };
  }
}
