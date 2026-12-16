import { VirtualListScrollHandle } from "gpui-base";
import { shared } from "herdr";
import { REVEAL_KEY } from "./links.js";
import { parentDirs } from "./links-core.js";

const entryKey = (root, rel) => `${root}\0${rel}`;

// A path link was opened (links.js, tools/hv): expand its folders in the Explorer, select the file
// and scroll it into view, like VS Code's "Reveal in Explorer".
export const revealMethods = {
  initReveal() {
    this.bodyScroll = VirtualListScrollHandle.new();
    this.revealSeen = shared(REVEAL_KEY)?.at ?? 0;
  },

  followReveal(cx) {
    const reveal = shared(REVEAL_KEY);
    if (!reveal || reveal.at === this.revealSeen) {
      return;
    }
    const root = (this.ws?.roots ?? []).filter((candidate) => reveal.abs.startsWith(`${candidate.path.replace(/\/$/, "")}/`))
      .sort((a, b) => b.path.length - a.path.length)[0];
    if (!root) {
      return;
    }
    this.revealSeen = reveal.at;
    const rel = reveal.abs.slice(root.path.replace(/\/$/, "").length + 1);
    const dirs = ["", ...parentDirs(rel)];
    dirs.forEach((dir) => this.open.add(entryKey(root.path, dir)));
    this.selected = entryKey(root.path, rel);
    this.revealKey = this.selected;
    cx.spawn(async (cx) => {
      for (const dir of dirs) {
        if (!this.entries.has(entryKey(root.path, dir))) {
          await this.loadDir(root.path, dir).catch(() => {});
        }
      }
      cx.notify();
    });
  },

  // Scrolls the revealed row into view once it is listed (its folders may still be loading).
  revealRow(rows) {
    const at = this.revealKey ? rows.findIndex((row) => row.key === this.revealKey) : -1;
    if (at >= 0) {
      this.bodyScroll.scroll_to_item(at);
      this.revealKey = null;
    }
  },
};
