// Brings Claude Code back into terminals herdr-core lost (reboot, logout, core crash).
// The core gives a lost terminal a plain shell at the same address and never reruns its
// command. This mod remembers which session each Claude Code terminal was running and,
// once that tab is shown, types `claude --resume <id>` into the replacement shell.
//
// It draws nothing: the layout gives it a 0px block, because a mod only runs while its
// block is in the shown layout.
import { View, div } from "gpui-kit";
import { terminals, spaces, panes, focused, shared, setShared, appHome, exec, notify, checking } from "herdr";
import * as fs from "fs/promises";

const KEY = "claude-resume.terminals";
const TICK_MS = 1000;
const READ_EVERY = 5;
const PRUNE_EVERY = 60;
const SHELL_SETTLE_MS = 1500;
// A terminal whose shell started this long after the terminal itself was given that shell by
// the core after a loss. Same shell process: Claude Code ended inside it, nothing was lost.
const LOST_GAP_MS = 10000;

const isLocalHerdr = (t) => typeof t.address === "string" && !t.address.includes("/") && Boolean(t.labels?.["herdr.space"]);
const isClaude = (t) => t.program?.key === "claude" || t.foreground?.name === "claude";
const isShell = (t) => t.program?.shell === true;
const quote = (text) => `'${String(text).replaceAll("'", `'\\''`)}'`;
const sessionFile = (address) => `${appHome()}/claude-status/sessions/${address}.json`;

// What claude-status/statusline.sh last saw in this terminal, or null.
async function readStatus(address) {
  try {
    const input = JSON.parse(await fs.readFile(sessionFile(address), "utf8"))?.input;
    if (!input?.session_id) return null;
    return {
      session: input.session_id,
      dir: input.workspace?.project_dir ?? input.cwd ?? null,
      transcript: input.transcript_path ?? null,
    };
  } catch {
    return null;
  }
}

// Registry entry per terminal address:
//   { created, pid, session, dir, transcript }  Claude Code ran there under shell `pid`.
//   { created, pid, ended: true }               it ended normally: never resume.
// `created` tells a lost terminal (same address and created_ms) from a new one reusing the address.
export default class ClaudeResume extends View {
  init(_props, cx) {
    if (checking()) return;
    this.ticks = 0;
    this.busy = false;
    this.shellSince = new Map();
    this.probed = new Set();
    this.sent = new Set();
    this.missing = new Set();
    cx.timer.every(TICK_MS, (cx) => {
      if (this.busy) return;
      this.busy = true;
      cx.spawn(async () => {
        try {
          await this.step();
        } catch (error) {
          notify({ title: "Claude resume failed", body: String(error?.message ?? error), level: "error" });
        } finally {
          this.busy = false;
        }
      });
    });
  }

  async step() {
    this.ticks++;
    const live = terminals().filter(isLocalHerdr);
    // An empty list means the core isn't answering yet, not that every terminal closed.
    if (live.length === 0) return;
    const before = shared(KEY) ?? {};
    const reg = { ...before };
    const now = Date.now();

    for (const t of live) {
      let rec = reg[t.address];
      if (rec && rec.created !== t.created_ms) {
        delete reg[t.address];
        rec = undefined;
      }
      if (isClaude(t)) {
        if (!rec || rec.ended || rec.pid !== t.pid || this.ticks % READ_EVERY === 0) {
          const status = await readStatus(t.address);
          reg[t.address] = {
            created: t.created_ms,
            pid: t.pid,
            session: status?.session ?? null,
            dir: status?.dir ?? t.foreground?.cwd ?? t.cwd ?? null,
            transcript: status?.transcript ?? null,
          };
        }
        continue;
      }
      if (isShell(t)) {
        const key = `${t.address}:${t.pid}`;
        if (!this.shellSince.has(key)) this.shellSince.set(key, now);
      }
      if (!rec) {
        const adopted = isShell(t) ? await this.adopt(t, now) : null;
        if (adopted) reg[t.address] = adopted;
        continue;
      }
      if (!rec.ended && rec.pid === t.pid) {
        reg[t.address] = { created: rec.created, pid: rec.pid, ended: true };
      }
    }

    const shown = this.shownTerminals();
    for (const t of live) {
      const rec = reg[t.address];
      const key = `${t.address}:${t.pid}`;
      if (!rec || rec.ended || rec.pid === t.pid || !isShell(t) || !shown.has(t.address) || this.sent.has(key)) continue;
      if (now - (this.shellSince.get(key) ?? now) < SHELL_SETTLE_MS) continue;
      this.sent.add(key);
      // From here the shell is this Claude Code's: if it fails to start, the next step sees the
      // same pid without Claude Code and marks it ended instead of retrying forever.
      reg[t.address] = { ...rec, pid: t.pid };
      await this.resume(t, rec);
    }

    if (this.ticks % PRUNE_EVERY === 0) this.prune(reg, live);
    if (JSON.stringify(reg) !== JSON.stringify(before)) setShared(KEY, reg);
  }

  // A shell with no entry yet: terminals lost before this mod knew them (it was installed
  // later, or was not in the shown layout). claude-status's file says Claude Code ran there.
  async adopt(t, now) {
    const key = `${t.address}:${t.pid}`;
    if (this.probed.has(key)) return null;
    this.probed.add(key);
    const status = await readStatus(t.address);
    if (!status) return null;
    const ps = await exec("ps", ["-o", "etimes=", "-p", String(t.pid)]).catch(() => null);
    const age = Number.parseInt(ps?.stdout ?? "", 10);
    if (!Number.isFinite(age)) return null;
    const lost = now - age * 1000 - t.created_ms > LOST_GAP_MS;
    return lost
      ? { created: t.created_ms, pid: null, ...status }
      : { created: t.created_ms, pid: t.pid, ended: true };
  }

  // The terminals of the tab the shown space shows, plus the focused one (an agent block).
  shownTerminals() {
    const tab = spaces().find((space) => space.active)?.tabs.find((candidate) => candidate.active);
    const shown = new Set(panes().filter((pane) => pane.terminal && pane.tab === tab?.id).map((pane) => pane.terminal));
    const terminal = focused()?.terminal;
    if (terminal) shown.add(terminal);
    return shown;
  }

  async resume(t, rec) {
    // Claude Code writes the transcript only after the first message: an empty session can't be resumed.
    const resumable = rec.session && rec.transcript && await fs.exists(rec.transcript).catch(() => false);
    const command = resumable ? `claude --resume ${quote(rec.session)}` : "claude";
    const here = t.foreground?.cwd ?? t.cwd;
    const line = rec.dir && rec.dir !== here ? `cd -- ${quote(rec.dir)} && ${command}` : command;
    // Without HC_TERMINAL_ID, so hc doesn't wrap the text as a message from another agent.
    const result = await exec("env", ["-u", "HC_TERMINAL_ID", "hc", "send", t.address, line]).catch((error) => ({ code: -1, stderr: String(error) }));
    if (result.code !== 0) {
      notify({ title: "Couldn't resume Claude Code", body: `${t.address}: ${result.stderr?.trim() || `exit ${result.code}`}`, level: "error" });
    }
  }

  // Entries of terminals gone at two prunes in a row: one miss may be the core still loading.
  prune(reg, live) {
    const present = new Set(live.map((t) => t.address));
    const absent = new Set(Object.keys(reg).filter((address) => !present.has(address)));
    for (const address of absent) {
      if (this.missing.has(address)) delete reg[address];
    }
    this.missing = absent;
  }

  render() {
    return div().size_full();
  }
}
