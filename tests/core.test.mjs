import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../mods/tode/core.js";

test("spaceFolder prefers a real folder, else the first terminal's", () => {
  const panes = [{ tab: "b", terminal: "t2", cwd: "/home/u/Projects/x" }, { tab: "a", terminal: "t1", cwd: "/home/u/Projects" }];
  const space = { folder: "/home/u", tabs: [{ id: "a" }, { id: "b" }] };
  assert.equal(core.spaceFolder(space, core.panesOfSpace(space, panes), "/home/u"), "/home/u/Projects");
  assert.equal(core.spaceFolder({ folder: "/home/u/Projects/app" }, [], "/home/u"), "/home/u/Projects/app");
  assert.equal(core.spaceFolder({ folder: "" }, [], "/home/u"), "/home/u");
});

test("linkPosition", () => {
  assert.deepEqual(core.linkPosition({ line: 12 }), { line: 12, column: 1 });
  assert.deepEqual(core.linkPosition({ line: 12, column: 4 }), { line: 12, column: 4 });
  assert.deepEqual(core.linkPosition({ raw: "file:///a/b.ts#L33" }), { line: 33, column: 1 });
  assert.deepEqual(core.linkPosition({ raw: "file:///a/b.ts#L33-L40" }), { line: 33, column: 1 });
  assert.deepEqual(core.linkPosition({ raw: "file:///a/b.ts:7:2" }), { line: 7, column: 2 });
  assert.equal(core.linkPosition({ raw: "file:///a/b.ts" }), null);
});

test("tildePath", () => {
  assert.equal(core.tildePath("/home/u/Projects/app", "/home/u"), "~/Projects/app");
  assert.equal(core.tildePath("/home/u", "/home/u"), "~");
  assert.equal(core.tildePath("/home/user2/x", "/home/u"), "/home/user2/x");
  assert.equal(core.tildePath("/srv/app", "/home/u"), "/srv/app");
  assert.equal(core.tildePath(null, "/home/u"), "");
});

test("gotoArg", () => {
  assert.equal(core.gotoArg({ path: "/a/b.ts" }), "/a/b.ts");
  assert.equal(core.gotoArg({ path: "/a/b.ts", line: 3 }), "/a/b.ts:3:1");
  assert.equal(core.gotoArg({ path: "/a/b.ts", line: 3, column: 9 }), "/a/b.ts:3:9");
});

test("sockets", () => {
  const dir = "/s/ipc";
  const sockets = [`${dir}/w10-100.sock`, `${dir}/w20-200.sock`, `${dir}/w30-300.sock`, `${dir}/junk.sock`];
  assert.equal(core.newestUnclaimed(sockets, [`${dir}/w10-100.sock`], [`${dir}/w30-300.sock`]), `${dir}/w20-200.sock`);
  assert.equal(core.newestUnclaimed(sockets, sockets, []), null);
  assert.equal(core.onlyUnclaimedSince(sockets, [`${dir}/w10-100.sock`], 250), `${dir}/w30-300.sock`);
  assert.equal(core.onlyUnclaimedSince(sockets, [], 150), null);
});

test("inbox", () => {
  const now = 1_000_000;
  const inbox = core.withRequest([{ id: "old", at: now - 60_000 }, { id: "ok", at: now - 1000 }], { kind: "open", space: "s" }, now);
  assert.equal(inbox.length, 2);
  assert.equal(inbox[1].kind, "open");
  assert.equal(inbox[1].at, now);
  assert.deepEqual(core.freshRequests(null, now), []);
});

test("tabs", () => {
  const panes = [
    { tab: "anchor", mod: "tode", terminal: null },
    { tab: "empty", mod: "herdr-vscode-empty", terminal: null },
    { tab: "agent", terminal: "t1" },
    { tab: "viewer", mod: "herdr-vscode-files", terminal: null },
  ];
  assert.equal(core.isAnchorTab("anchor", panes), true);
  assert.equal(core.isAnchorTab("agent", panes), false);
  assert.equal(core.isAnchorTab("missing", panes), false);
  assert.equal(core.isIdleTab("anchor", panes), true);
  assert.equal(core.isIdleTab("empty", panes), true);
  assert.equal(core.isIdleTab("agent", panes), false);
  assert.equal(core.isIdleTab("viewer", panes), false);
});

test("liveBySpace", () => {
  const terminals = [
    { address: "t1", labels: { "herdr-tode.space": "a" }, state: "live", created_ms: 1 },
    { address: "t2", labels: { "herdr-tode.space": "a" }, state: "live", created_ms: 2 },
    { address: "t3", labels: { "herdr-tode.space": "b" }, state: "finished", created_ms: 3 },
    { address: "vps/t4", labels: { "herdr-tode.space": "c" }, state: "live" },
    { address: "t5", labels: {}, state: "live" },
    { address: "t6", labels: { "herdr-tode.space": "d" }, state: "live" },
  ];
  const live = core.liveBySpace(terminals, new Map([["t6", 1]]));
  assert.deepEqual([...live.keys()], ["a"]);
  assert.equal(live.get("a").address, "t2");
});

test("layout helpers", () => {
  const tree = { id: "root", children: [{ id: "x", content: { mod: "tode", props: { part: "empty" } } }] };
  const next = core.withContent(tree, "x", { terminal: "t9" });
  assert.equal(core.findNode(next, "x").content.terminal, "t9");
  assert.equal(core.findNode(tree, "x").content.mod, "tode");
  assert.equal(core.sameContent({ props: { part: "empty" }, mod: "tode" }, { mod: "tode", props: { part: "empty" } }), true);
  assert.equal(core.sameContent({ terminal: "t1" }, { terminal: "t2" }), false);
  assert.equal(core.opensElsewhere("/a/b.PDF"), true);
  assert.equal(core.opensElsewhere("/a/b.go"), false);
});
