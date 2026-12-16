// Changed from ozcberkay/herdr-coban (Apache-2.0): the "strip" part and its picker popup were added.
// Claude Code status, from the data that statusline.sh keeps. One mod, three parts,
// picked with props().part: "limits" (the subscription limits, for a sidebar),
// "session" (the Claude Code session in the shown tab, for a side panel) and
// "strip" (both in two short lines, for a wide and low block). A popup copy with
// props().picker is the strip's model or effort list.
import { View } from "gpui-kit";
import { props } from "herdr";
import Limits from "./limits.js";
import Session from "./session.js";
import Strip from "./strip.js";
import Picker from "./picker.js";

export default class ClaudeStatus extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.part = p.picker ? new Picker(p)
      : p.part === "session" ? new Session(p) : p.part === "strip" ? new Strip() : new Limits();
    this.part.init(cx);
  }

  render(cx) {
    return this.part.render(cx);
  }
}
