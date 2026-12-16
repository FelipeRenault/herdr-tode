// Switches one Claude Code agent's model or effort for its own session only, by
// driving that agent's model picker over herdr-core. Alt+P opens the picker without
// touching a draft in the prompt, and `s` applies the pick to this session only. A
// typed `/model sonnet` or `/effort high` would save it as the default for every
// new session, and typing would land in the person's draft. The picker shows in
// the agent's pane while this runs, so every wait is short.
import { hc } from "herdr";
import { readPicker, readConfirm, modelKeys, effortKeys, EFFORT_LEVELS } from "./screen.js";

const STEP = 40; // ms between screen reads
const WAIT = 3000; // ms for the picker to open, move or close

async function core(args) {
  const r = await hc(args);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || `hc ${args[0]} failed`).trim());
  return r.stdout;
}

const press = (terminal, keys) => (keys.length ? core(["keys", terminal, ...keys]) : null);

// Reads the screen until `test` returns something, or null after WAIT.
async function until(cx, terminal, test) {
  const end = Date.now() + WAIT;
  for (;;) {
    const found = test(await core(["read", terminal]));
    if (found || Date.now() > end) return found ?? null;
    await cx.sleep(STEP);
  }
}

// `want`: { model: a picker row label } or { effort: a level, levels: that model's levels }.
export async function switchSession(cx, terminal, want) {
  const info = JSON.parse(await core(["get", terminal, "--json"]));
  // Blocked means a question is open in that pane; keys would answer it.
  if (info.status?.state === "blocked") throw new Error("Claude is waiting for your answer in that pane. Answer it first.");

  try {
    await press(terminal, ["alt+p"]);
    let picker = await until(cx, terminal, readPicker);
    if (!picker) throw new Error("The model picker didn't open. Close any dialog open in that pane and try again.");

    if (want.model) {
      const keys = modelKeys(picker, want.model);
      if (!keys) throw new Error(`${want.model} isn't in that agent's model picker.`);
      await press(terminal, keys);
      picker = await until(cx, terminal, (s) => {
        const p = readPicker(s);
        return p?.rows[p.cursor]?.label === want.model ? p : null;
      });
      if (!picker) throw new Error(`The picker didn't reach ${want.model}.`);
    }
    if (want.effort) {
      const keys = effortKeys(picker.effort, want.effort, want.levels ?? EFFORT_LEVELS);
      if (!keys) throw new Error(`The picker shows effort "${picker.effort ?? "none"}", which can't step to ${want.effort}.`);
      await press(terminal, keys);
      picker = await until(cx, terminal, (s) => (readPicker(s)?.effort === want.effort ? readPicker(s) : null));
      if (!picker) throw new Error(`The picker didn't reach ${want.effort} effort.`);
    }

    await press(terminal, ["s"]);
    let end = await until(cx, terminal, (s) => (readConfirm(s) ? "confirm" : readPicker(s) ? null : "done"));
    if (end === "confirm") {
      // The person already chose this in the popup.
      await press(terminal, ["enter"]);
      end = await until(cx, terminal, (s) => (readConfirm(s) || readPicker(s) ? null : "done"));
    }
    if (end !== "done") throw new Error("Claude Code didn't take the switch.");
  } catch (e) {
    // Leave the agent as it was: close what this opened, and nothing else (Esc
    // anywhere else would interrupt a working agent).
    const s = await core(["read", terminal]).catch(() => "");
    if (readPicker(s) || readConfirm(s)) await press(terminal, ["esc"]).catch(() => {});
    throw e;
  }
}
