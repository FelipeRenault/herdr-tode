// Shows in Herdr the alerts that monitors running outside it (systemd units started by Claude Code)
// drop in data/claude-alerts/inbox/ as JSON: { title, body, level }.
//
// It draws nothing: the layout gives it a 0px block, because a mod only runs while its block is in
// the shown layout. The heartbeat file is how the monitors know someone is showing their alerts:
// when it goes stale (Herdr closed, or a layout without this block), they send them to notify-send.
import { View, div } from "gpui-kit";
import { appHome, notify, checking, exec } from "herdr";
import * as fs from "fs/promises";

const POLL_MS = 5000;
const HEARTBEAT_MS = 30000;
const LEVELS = new Set(["info", "success", "warning", "error"]);

const dir = () => `${appHome()}/data/claude-alerts`;

export default class ClaudeAlerts extends View {
  init(_props, cx) {
    if (checking()) return;
    this.busy = false;
    this.lastBeat = 0;
    cx.timer.every(POLL_MS, (cx) => {
      if (this.busy) return;
      this.busy = true;
      cx.spawn(async () => {
        try {
          await this.step();
        } finally {
          this.busy = false;
        }
      });
    });
  }

  async step() {
    if (Date.now() - this.lastBeat >= HEARTBEAT_MS) {
      await exec("touch", [`${dir()}/heartbeat`]).catch(() => {});
      this.lastBeat = Date.now();
    }
    const inbox = `${dir()}/inbox`;
    const names = (await fs.readdir(inbox).catch(() => [])).filter((n) => n.endsWith(".json")).sort();
    for (const name of names) {
      const path = `${inbox}/${name}`;
      let alert = null;
      try {
        alert = JSON.parse(await fs.readFile(path, "utf8"));
      } catch {}
      // Removed before showing: a toast shown twice is worse than one lost to a crash in between,
      // and the monitor keeps every alert in its own log anyway.
      await fs.unlink(path).catch(() => {});
      if (!alert?.title) continue;
      notify({
        title: String(alert.title),
        body: alert.body ? String(alert.body) : undefined,
        level: LEVELS.has(alert.level) ? alert.level : "info",
      });
    }
  }

  render() {
    return div().size_full();
  }
}
