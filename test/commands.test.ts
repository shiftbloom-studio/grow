// SPDX-License-Identifier: MIT
// Copyright (C) 2026 shiftbloom studio and contributors
import { describe, expect, it } from "vitest";
import { cleanText, makeTimer, numberTasks, parseCommand, parseIrcPrivmsg, hasRole, isServerReconnect } from "../src/commands";

const S = { prefix: "!" };

describe("makeTimer", () => {
  it("stores end times and refuses minutes out of range", () => {
    expect(makeTimer(25, 5, 1000)).toEqual({ focusMin: 25, breakMin: 5, focusEndsAt: 1_501_000, breakEndsAt: 1_801_000 });
    expect(makeTimer(50, 0, 0)).toMatchObject({ focusEndsAt: 3_000_000, breakEndsAt: 3_000_000 });
    for (const [f, b] of [[0, 5], [181, 0], [25, 61], [25, -1], [1.5, 0], [Number.NaN, 0]]) expect(makeTimer(f, b, 0)).toBeNull();
  });
});

describe("parseCommand", () => {
  it("parses add aliases", () => {
    expect(parseCommand("!task read chapter 3", S)).toEqual({ kind: "add", text: "read chapter 3" });
    expect(parseCommand("!TODO  spaced   out ", S)).toEqual({ kind: "add", text: "spaced out" });
    expect(parseCommand("!task", S)).toBeNull();
  });
  it("parses indices", () => {
    expect(parseCommand("!done", S)).toEqual({ kind: "done", index: null });
    expect(parseCommand("!done 2", S)).toEqual({ kind: "done", index: 2 });
    expect(parseCommand("!remove #3", S)).toEqual({ kind: "remove", index: 3 });
    expect(parseCommand("!edit 2 new text", S)).toEqual({ kind: "edit", index: 2, text: "new text" });
    expect(parseCommand("!edit 2024 goals", S)).toEqual({ kind: "edit", index: null, text: "2024 goals" });
  });
  it("respects prefix and ignores chatter", () => {
    expect(parseCommand("hello !task x", S)).toBeNull();
    expect(parseCommand("!dance", S)).toBeNull();
    expect(parseCommand("?task x", { prefix: "?" })).toEqual({ kind: "add", text: "x" });
  });
  it("parses clearuser", () => {
    expect(parseCommand("!clearuser @Viewer_One", S)).toEqual({ kind: "clearUser", login: "viewer_one" });
    expect(parseCommand("!clearuser", S)).toBeNull();
  });
  it("parses the recap and ignores talk about it", () => {
    expect(parseCommand("!recap", S)).toEqual({ kind: "recapShow" });
    expect(parseCommand("!recap stop", S)).toEqual({ kind: "recapStop" });
    expect(parseCommand("!recap of last week?", S)).toBeNull();
  });
  it("parses the focus timer", () => {
    expect(parseCommand("!timer 25 5", S)).toEqual({ kind: "timerStart", focusMin: 25, breakMin: 5 });
    expect(parseCommand("!timer 50", S)).toEqual({ kind: "timerStart", focusMin: 50, breakMin: 0 });
    expect(parseCommand("!timer 25 minutes", S)).toEqual({ kind: "timerStart", focusMin: 25, breakMin: 0 });
    expect(parseCommand("!timer STOP", S)).toEqual({ kind: "timerStop" });
    expect(parseCommand("!timer", S)).toBeNull();
    expect(parseCommand("!timer soon", S)).toBeNull();
  });
});

describe("numberTasks", () => {
  it("counts per viewer and keeps numbers when a task is finished", () => {
    const list = [{ userId: "a", done: false }, { userId: "b", done: false }, { userId: "a", done: false }];
    expect(numberTasks(list).map((t) => t.n)).toEqual([1, 1, 2]);
    list[0].done = true;
    expect(numberTasks(list).map((t) => t.n)).toEqual([1, 1, 2]);
  });
});

describe("cleanText", () => {
  it("strips control and zero-width chars and caps length", () => {
    expect(cleanText("a​b\u0007c")).toBe("abc");
    expect(cleanText("x".repeat(300)).length).toBe(140);
  });
});

describe("isServerReconnect", () => {
  it("recognises the server's own command and nothing else", () => {
    expect(isServerReconnect(":tmi.twitch.tv RECONNECT")).toBe(true);
    expect(isServerReconnect("RECONNECT")).toBe(true);
    expect(isServerReconnect("PING :tmi.twitch.tv")).toBe(false);
    expect(isServerReconnect(":tmi.twitch.tv 001 justinfan1 :Welcome")).toBe(false);
  });
  it("accepts a tagged server line and ignores viewers' messages", () => {
    const viewer = "@badges=;id=1 :bob!bob@bob.tmi.twitch.tv PRIVMSG #chan :";
    expect(isServerReconnect("@time=1 :tmi.twitch.tv RECONNECT")).toBe(true);
    expect(isServerReconnect(`${viewer}please RECONNECT now`)).toBe(false);
    expect(isServerReconnect(`${viewer}RECONNECT`)).toBe(false);
  });
});

describe("parseIrcPrivmsg", () => {
  it("parses tags and badges", () => {
    const line = "@badge-info=;badges=moderator/1,subscriber/12;color=#1E90FF;display-name=Viewer_One;id=abc-123;mod=1;user-id=42 :viewer_one!viewer_one@viewer_one.tmi.twitch.tv PRIVMSG #example_channel :!task read chapter 3";
    const m = parseIrcPrivmsg(line)!;
    expect(m.id).toBe("abc-123");
    expect(m.text).toBe("!task read chapter 3");
    expect(m.user).toMatchObject({ userId: "42", login: "viewer_one", displayName: "Viewer_One", color: "#1E90FF" });
    expect(hasRole(m.user, "moderator")).toBe(true);
    expect(hasRole(m.user, "broadcaster")).toBe(false);
  });
  it("ignores non-privmsg", () => {
    expect(parseIrcPrivmsg(":tmi.twitch.tv 001 justinfan1 :Welcome")).toBeNull();
  });
});
