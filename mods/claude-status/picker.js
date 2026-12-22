// The popup that a click on the strip's model or effort chip opens (props().picker:
// "model" or "effort"). A pick closes it at once and leaves the switch to the strip
// (SWITCH_KEY), which outlives the popup and shows the new value right away.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, closeOverlay, home, readTextFile, setShared } from "herdr";
import * as fs from "fs/promises";
import { mainModels, startEffort, EFFORT_LEVELS } from "./screen.js";

export const SWITCH_KEY = "claude-status.switch";

const WIDTH = 320;
const HEAD = 30;
const ROW = 30;
const FOOT = 40;
const PAD = 8;

// The picker's lineup from Claude Code's cached model catalog, [] when there is none.
export async function loadModels() {
  const dir = `${home()}/.claude/cache/model-catalog`;
  for (const name of (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith(".json"))) {
    try {
      const models = mainModels(JSON.parse((await readTextFile(`${dir}/${name}`)) ?? "null"));
      if (models.length) return models;
    } catch {}
  }
  return [];
}

// What the popup lists for `kind`, given the session's model id, the lineup and the
// effort to mark as the default.
function choices(kind, modelId, models, defaultEffort) {
  if (kind === "model") return models.map((m) => ({ key: m.id, label: m.name, detail: m.description, want: { model: m.name } }));
  const own = models.find((m) => m.id === modelId)?.levels;
  const levels = own?.length ? own : EFFORT_LEVELS;
  return levels.map((level) => ({
    key: level, label: level, detail: level === defaultEffort ? "default" : "", want: { effort: level, levels },
  }));
}

export const pickerSize = (kind, modelId, models) => ({ width: WIDTH, height: HEAD + choices(kind, modelId, models).length * ROW + FOOT + PAD * 2 });

export default class Picker {
  constructor(p) {
    this.kind = p.picker === "effort" ? "effort" : "model";
    this.terminal = p.terminal;
    this.modelId = p.modelId;
    this.effort = p.effort;
    this.models = p.models ?? [];
    this.overlay = p.overlay;
  }

  init(cx) {
    if (this.kind !== "effort") return;
    cx.spawn(async (cx) => {
      let settings = null;
      try {
        settings = JSON.parse((await readTextFile(`${home()}/.claude/settings.json`)) ?? "null");
      } catch {}
      this.defaultEffort = startEffort(settings, this.models.find((m) => m.id === this.modelId));
      cx.notify();
    });
  }

  isCurrent(choice) {
    return this.kind === "model" ? choice.key === this.modelId : choice.key === this.effort;
  }

  pick(choice) {
    if (!this.isCurrent(choice)) {
      const at = Date.now();
      setShared(SWITCH_KEY, { id: `${at}-${choice.key}`, at, terminal: this.terminal, field: this.kind, value: choice.label, want: choice.want });
    }
    closeOverlay(this.overlay);
  }

  render() {
    const t = theme();
    const list = choices(this.kind, this.modelId, this.models, this.defaultEffort);
    const row = (c) => {
      const current = this.isCurrent(c);
      return h_flex().id(`pick-${c.key}`).h(ROW).flex_none().px(8).gap(8).items_center().rounded(6)
        .when(!current, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
        .on_click(() => this.pick(c))
        .child(div().w(14).flex_none().text_color(t.accent).child(current ? "✓" : ""))
        .child(div().flex_none().text_color(current ? t.foreground : t.muted).font_medium().child(c.label))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(c.detail));
    };
    return v_flex().id("claude-picker").size_full().p(PAD).text_size(12.5).text_color(t.foreground)
      .child(h_flex().h(HEAD).flex_none().px(8).items_center().text_size(11.5).font_medium().text_color(t.dim)
        .child(this.kind === "model" ? "Model for this agent" : "Effort for this agent"))
      .children(list.map(row))
      .child(div().id("pick-foot").flex_1().min_h(0).px(8).pt(6).border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .child(list.length ? "Only this agent changes; new agents keep your default." : "No model list: Claude Code's model catalog cache isn't there yet."));
  }
}
