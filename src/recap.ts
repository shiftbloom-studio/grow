// SPDX-License-Identifier: MIT
// Copyright (C) 2026 shiftbloom studio and contributors
import type { Milestone, Recap, Task } from "./types";

const HOUR = 3_600_000;
/** A stream is over once chat hasn't finished a task for this long. The next finished task starts a new count. */
export const STREAM_GAP = 6 * HOUR;
/** No entry gets older than this, so a stream that never pauses shows its last 24 hours. */
export const MAX_AGE = 24 * HOUR;
const TOP = 5;
/** The overlay celebrates when chat has finished this many tasks in one stream. */
const MILESTONES = [10, 25, 50, 100];
const LAST = 3;

/**
 * What chat finished during the current stream. It lives next to the task list, not in it, because clearing
 * the list deletes the tasks. An entry holds who finished a task and when, never the task's text.
 */
export class RecapCount {
  constructor(private sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS finished (
      task_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, login TEXT NOT NULL, display_name TEXT NOT NULL, at INTEGER NOT NULL)`);
    // one row per milestone already reached this stream
    sql.exec("CREATE TABLE IF NOT EXISTS reached (n INTEGER PRIMARY KEY, at INTEGER NOT NULL)");
  }

  add(task: Task, now: number) {
    this.prune(now);
    this.sql.exec("INSERT OR REPLACE INTO finished (task_id,user_id,login,display_name,at) VALUES (?,?,?,?,?)", task.id, task.userId, task.login, task.displayName, now);
  }
  remove(taskId: string) { this.sql.exec("DELETE FROM finished WHERE task_id=?", taskId); }
  removeUser(login: string) { this.sql.exec("DELETE FROM finished WHERE login=?", login); }
  reset() {
    this.sql.exec("DELETE FROM finished");
    this.sql.exec("DELETE FROM reached");
  }

  /**
   * Call after add(). Returns the milestone this task reached, at most once per stream: the count can fall and
   * rise again through !undo and !done, so what was reached is kept apart from it.
   */
  milestone(now: number): Milestone | null {
    const { total } = this.sql.exec<{ total: number }>("SELECT COUNT(*) AS total FROM finished").one();
    // only the exact number counts, so a room that is already at 30 isn't told about 25
    if (!MILESTONES.includes(total)) return null;
    if (this.sql.exec("SELECT n FROM reached WHERE n >= ?", total).toArray().length) return null;
    this.sql.exec("INSERT INTO reached (n,at) VALUES (?,?)", total, now);
    return { n: total, names: this.lastNames() };
  }

  /** Who finished something last, latest first. */
  lastNames(): string[] {
    return this.sql
      .exec<{ name: string }>("SELECT display_name AS name, MAX(at) AS last FROM finished GROUP BY user_id ORDER BY last DESC LIMIT ?", LAST)
      .toArray().map(({ name }) => name);
  }

  /** Delete what belongs to an earlier stream. */
  prune(now: number) {
    // before the entries go, because they tell when the stream ended; if all of them were reopened, the milestone does
    this.sql.exec("DELETE FROM reached WHERE COALESCE((SELECT MAX(at) FROM finished), (SELECT MAX(at) FROM reached)) <= ?", now - STREAM_GAP);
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
