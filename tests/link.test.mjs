import test from "node:test";
import assert from "node:assert/strict";
import { handleLink } from "./link.js";
import { state } from "herdr";

const file = new URL("./link.js", import.meta.url).pathname;
const source = { terminal: "t1", machine: null, cwd: "/x", pane: "p", tab: "tb", space: "sp-1" };
const inbox = () => state.shared["tode.inbox"] ?? [];

test("a file with a line is posted for the terminal's space", async () => {
  state.shared = {};
  assert.equal(await handleLink({ link: { kind: "file", raw: `${file}:7:3`, path: file, line: 7, column: 3 }, source }), "handled");
  const [request] = inbox();
  assert.deepEqual({ kind: request.kind, space: request.space, path: request.path, line: request.line, column: request.column }, { kind: "open", space: "sp-1", path: file, line: 7, column: 3 });
});

test("an OSC 8 file link keeps its #L anchor", async () => {
  state.shared = {};
  assert.equal(await handleLink({ link: { kind: "file", raw: `file://${file}#L12`, path: file }, source: { ...source, space: null } }), "handled");
  assert.equal(inbox()[0].line, 12);
  assert.equal(inbox()[0].space, "sp-active");
});

test("what tode shouldn't take is passed on", async () => {
  state.shared = {};
  assert.equal(await handleLink({ link: { kind: "url", raw: "https://x", url: "https://x" }, source }), "pass");
  assert.equal(await handleLink({ link: { kind: "file", raw: "/nope/missing.ts", path: "/nope/missing.ts" }, source }), "pass");
  assert.equal(await handleLink({ link: { kind: "file", raw: "/tmp", path: "/tmp" }, source }), "pass");
  assert.equal(await handleLink({ link: { kind: "file", raw: "x", path: null }, source }), "pass");
  assert.equal(await handleLink({ link: { kind: "file", raw: file, path: file }, source: { ...source, machine: "vps" } }), "pass");
  assert.equal(await handleLink({ link: { kind: "file", raw: "/a/b.pdf", path: "/a/b.pdf" }, source }), "pass");
  state.layout = { id: "root", children: [] };
  assert.equal(await handleLink({ link: { kind: "file", raw: file, path: file }, source }), "pass");
  assert.equal(inbox().length, 0);
});
