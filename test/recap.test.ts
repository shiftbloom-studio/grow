import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatUser, Env, Milestone, Recap } from "../src/types";

vi.mock("cloudflare:workers", () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));
const { ChannelRoom } = await import("../src/channel");

const HOUR = 3_600_000;

function room() {
  const db = new DatabaseSync(":memory:");
  const kv = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage = {
    sql: { exec: (q: string, ...args: (string | number | null)[]) => { const rows = db.prepare(q).all(...args); return { toArray: () => rows, one: () => rows[0] }; } },
    get: async (k: string) => kv.get(k), put: async (k: string, v: unknown) => void kv.set(k, v), delete: async (k: string) => kv.delete(k),
    setAlarm: async (at: number) => void (alarm = at),
  };
  const sent: { t: string; recap: Recap; recapLeft: number }[] = [];
  const socket = { send: (s: string) => sent.push(JSON.parse(s)), deserializeAttachment: () => ({ role: "admin" }) };
  let sockets: unknown[] = [socket];
  let ready: Promise<void> | undefined;
  const ctx = { storage, getWebSockets: () => sockets, blockConcurrencyWhile: (f: () => Promise<void>) => (ready = f()), id: "room" };
  const r = new ChannelRoom(ctx as unknown as DurableObjectState, {} as Env);
  let id = 0;
  return {
    say(name: string, text: string, role: ChatUser["roles"][number] = "everyone") {
      vi.advanceTimersByTime(2000); // past the cooldown
      return r.handleChat({ id: String(id++), text, user: { userId: `id-${name}`, login: name, displayName: name, color: "", roles: ["everyone", role] } });
    },
    ready,
    dashboard: (msg: object) => r.webSocketMessage(socket as unknown as WebSocket, JSON.stringify(msg)),
    milestones: () => sent.filter((m) => m.t === "milestone") as unknown as Milestone[],
    milestoneNames: () => (sent.filter((m) => (m.t as string) === "milestone-names").at(-1) as unknown as Milestone | undefined)?.names,
    last: () => sent.filter((m) => m.t === "recap").at(-1)!,
    disconnect: () => { sockets = []; },
    alarm: () => r.alarm(),
    alarmAt: () => alarm,
    stored: () => db.prepare("SELECT * FROM finished").all().length,
  };
}

beforeEach(() => void vi.useFakeTimers({ now: 1_800_000_000_000 }));
afterEach(() => void vi.useRealTimers());
const finish = (r: ReturnType<typeof room>, name: string, times: number) => { for (let i = 0; i < times; i++) { r.say(name, "!task x"); r.say(name, "!done"); } };

describe("recap", () => {

  it("counts per viewer and keeps the count when the list is cleared", async () => {
    const r = room();
    finish(r, "ann", 1); finish(r, "bob", 2);
    r.say("mia", "!cleardone", "moderator");
    finish(r, "ann", 2);
    r.say("mia", "!clearall", "moderator");
    await r.dashboard({ op: "clearAll" });
    expect(r.say("mia", "!recap", "moderator")).toBe("ok");
    expect(r.last()).toMatchObject({ recapLeft: 20_000, recap: { total: 5, people: 2, top: [{ name: "ann", n: 3 }, { name: "bob", n: 2 }] } });
  });

  it("can only be started by mods and the broadcaster", () => {
    const r = room();
    finish(r, "ann", 1);
    expect(r.say("ann", "!recap")).toBe("mods only");
    expect(r.say("ann", "!recap", "vip")).toBe("mods only");
    expect(r.last().recapLeft).toBe(0);
    expect(r.say("host", "!recap", "broadcaster")).toBe("ok");
    expect(r.say("ann", "!recap stop")).toBe("mods only");
    expect(r.last().recapLeft).toBeGreaterThan(0);
  });

  it("goes down when a task is reopened or removed, and never counts one twice", () => {
    const r = room();
    finish(r, "ann", 2);
    r.say("ann", "!done 1");
    expect(r.last().recap.total).toBe(2);
    r.say("ann", "!undo 1");
    expect(r.last().recap.total).toBe(1);
    r.say("ann", "!done 1");
    r.say("ann", "!remove 2");
    expect(r.last().recap.total).toBe(1);
  });

  it("takes a viewer off the closing screen with !clearuser, also after the list was cleared", () => {
    const r = room();
    finish(r, "troll", 1); finish(r, "ann", 1);
    r.say("mia", "!clearall", "moderator");
    r.say("mia", "!recap", "moderator");
    r.say("mia", "!clearuser @troll", "moderator");
    expect(r.last().recap.top).toEqual([{ name: "ann", n: 1 }]);
    expect(r.last().recapLeft).toBeGreaterThan(0);
  });

  it("starts a new count after 6 quiet hours", () => {
    const r = room();
    finish(r, "ann", 2);
    vi.advanceTimersByTime(5 * HOUR);
    finish(r, "bob", 1);
    expect(r.last().recap.total).toBe(3);
    vi.advanceTimersByTime(6 * HOUR);
    expect(r.say("mia", "!recap", "moderator")).toBe("no recap");
    finish(r, "bob", 1);
    expect(r.last().recap).toEqual({ total: 1, people: 1, top: [{ name: "bob", n: 1 }] });
  });

  it("deletes the names with nobody connected, at the latest after 24 hours", async () => {
    const r = room();
    finish(r, "ann", 1);
    r.disconnect();
    await r.alarm();
    vi.setSystemTime(r.alarmAt()!);
    expect(r.alarmAt()).toBe(1_800_000_000_000 + 4000 + 6 * HOUR);
    await r.alarm();
    expect(r.stored()).toBe(0);

    const marathon = room();
    finish(marathon, "ann", 1);
    for (let i = 0; i < 5; i++) { vi.advanceTimersByTime(5 * HOUR); finish(marathon, "bob", 1); }
    expect(marathon.last().recap.top.map((p) => p.name)).toEqual(["bob"]);
  });
});

describe("milestones", () => {
  it("celebrates each one once per stream, whatever is reopened or cleared", async () => {
    const r = room();
    finish(r, "ann", 9);
    expect(r.milestones()).toEqual([]);
    finish(r, "bob", 1);
    expect(r.milestones()).toMatchObject([{ n: 10, names: ["bob", "ann"] }]);
    r.say("bob", "!undo"); r.say("bob", "!done");
    r.say("mia", "!clearuser @ann", "moderator");
    expect(r.milestoneNames()).toEqual(["bob"]);
    finish(r, "cat", 9);
    expect(r.last().recap.total).toBe(10);
    expect(r.milestones()).toHaveLength(1);
    finish(r, "cat", 15);
    expect(r.milestones().map((m) => m.n)).toEqual([10, 25]);
  });

  it("starts over with the next stream and when the count is reset", async () => {
    const r = room();
    finish(r, "ann", 10);
    vi.advanceTimersByTime(6 * HOUR);
    finish(r, "ann", 10);
    expect(r.milestones()).toHaveLength(2);
    await r.dashboard({ op: "recap-reset" });
    finish(r, "ann", 10);
    expect(r.milestones()).toHaveLength(3);
  });

  it("stays quiet during the closing screen and when switched off", async () => {
    const r = room();
    await r.ready;
    finish(r, "ann", 9);
    r.say("ann", "!task x");
    r.say("mia", "!recap", "moderator");
    r.say("ann", "!done");
    vi.advanceTimersByTime(60_000);
    r.say("ann", "!undo"); r.say("ann", "!done");
    expect(r.milestones()).toEqual([]);
    await r.dashboard({ op: "settings", patch: { milestones: false } });
    finish(r, "ann", 15);
    expect(r.last().recap.total).toBe(25);
    expect(r.milestones()).toEqual([]);
  });
});
