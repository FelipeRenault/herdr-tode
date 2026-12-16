// The limits and the shown tab's Claude Code session in two short lines, for a wide
// and low block such as the foot of herdr-vscode's terminals card: who and where on
// the first line, the meters on the second. Limits and Session only keep the data
// here (their timers and reads); this file draws it.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, home, theme, run, openOverlay, shared, notify } from "herdr";
import Limits from "./limits.js";
import Session from "./session.js";
import { loadModels, pickerSize, SWITCH_KEY } from "./picker.js";
import { switchSession } from "./switch.js";
import { WINDOWS, DAYS, clock, span, tokens, money, badges, shortPath, safeId, windowState } from "./data.js";

const LINE = 20; // px per line; the layout block is sized for two of them
const USAGE_URL = "https://claude.ai/settings/usage";
const MODELS_EVERY = 10 * 60 * 1000; // ms; Claude Code refreshes its model catalog rarely
const WATCH_EVERY = 100; // ms between looks for a pick from the popup
const STALE = 5000; // ms; shared state persists, so an older pick is from before a restart
const SHOW_PICK = 10000; // ms the pick is shown before the status line reports it

const tone = (t, s) => (s.used >= 90 || s.pace >= 100 ? t.ansi1 : s.used >= 70 || s.pace >= 85 ? t.ansi3 : t.accent);
const contextTone = (t, pct) => (pct === null ? t.dim : pct >= 80 ? t.ansi1 : pct >= 60 ? t.ansi3 : t.accent);

function limitTip(s) {
  if (s.reset) return `${s.name}: the window has reset. New numbers come with the next Claude Code response.`;
  const lines = [`${s.name}: ${s.used.toFixed(0)}% used`];
  if (s.usd !== undefined && s.limit !== undefined) lines.push(`$${s.usd} of $${s.limit}`);
  const d = new Date(s.at * 1000);
  lines.push(`Resets ${s.left > 86400 ? `${DAYS[d.getDay()]} ` : ""}${clock(d)} (in ${span(s.left)})`);
  if (s.pace !== null) lines.push(`At this pace: ${Math.round(s.pace)}% by the reset`);
  return lines.join("\n");
}

function resetText(s) {
  if (s.reset) return "reset";
  if (s.left > 86400) {
    const d = new Date(s.at * 1000);
    return `${DAYS[d.getDay()]} ${clock(d)}`;
  }
  return span(s.left);
}

export default class Strip {
  init(cx) {
    this.limits = new Limits();
    this.session = new Session({});
    this.limits.init(cx);
    this.session.init(cx);
    this.models = [];
    const load = (cx) => cx.spawn(async () => { this.models = await loadModels(); });
    load(cx);
    cx.timer.every(MODELS_EVERY, load);
    this.handled = shared(SWITCH_KEY)?.id ?? null;
    this.busy = null; // the pick being switched
    this.shown = null; // the pick, until the status line reports it
    cx.timer.every(WATCH_EVERY, (cx) => this.watch(cx));
  }

  watch(cx) {
    const pick = shared(SWITCH_KEY);
    if (pick?.id && pick.id !== this.handled && !this.busy && Date.now() - pick.at < STALE) {
      this.handled = pick.id;
      this.switch(pick, cx);
    }
    if (this.shown && (Date.now() > this.shown.until || this.reported(this.shown))) {
      this.shown = null;
      cx.notify();
    }
  }

  switch(pick, cx) {
    this.busy = pick;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await switchSession(cx, pick.terminal, pick.want);
        this.shown = { ...pick, until: Date.now() + SHOW_PICK };
      } catch (e) {
        notify({ title: `Claude: couldn't switch to ${pick.value}`, body: String(e?.message ?? e), level: "error" });
      }
      this.busy = null;
      cx.notify();
    });
  }

  reported(pick) {
    const s = this.session.pane?.terminal === pick.terminal ? this.session.data?.input : null;
    return (pick.field === "model" ? s?.model?.display_name : s?.effort?.level) === pick.value;
  }

  // The chip text for `field`: a pick in progress (with …) or just made, else what the status line says.
  chipText(pane, field, reported) {
    const pick = [this.busy, this.shown].find((p) => p?.terminal === pane.terminal && p.field === field);
    return !pick ? reported : pick === this.busy ? `${pick.value} …` : pick.value;
  }

  render() {
    const t = theme();
    const now = Date.now() / 1000;
    const pane = this.session.pane;
    const s = pane && safeId(pane.terminal) && !this.session.error ? this.session.data?.input : null;
    // No background: the block sits at the bottom of a card with rounded corners,
    // and a fill would paint over them.
    return v_flex().id("claude-strip").size_full().min_h(0).px(12).gap(4).justify_center().overflow_hidden()
      .border_t(1).border_color(t.border).text_size(12).text_color(t.foreground)
      .child(this.who(t, now, pane, s))
      .child(this.meters(t, now, s));
  }

  chip(t, text, color, id) {
    return div().id(id).flex_none().h(18).px(6).rounded(5).flex().items_center().text_size(11)
      .bg((color ?? t.dim) + "22").text_color(color ?? t.muted).child(text);
  }

  // A chip that opens the model or effort list for this pane's agent alone.
  menuChip(t, text, color, id, kind, pane, s) {
    return this.chip(t, `${text} ▾`, color, id).cursor_pointer().hover((st) => st.bg((color ?? t.dim) + "44"))
      .on_click(() => {
        const props = { picker: kind, terminal: pane.terminal, modelId: s.model?.id, effort: s.effort?.level, models: this.models };
        openOverlay({ mod: "claude-status", kind: "popup", ...pickerSize(kind, props.modelId, this.models), props });
      });
  }

  // First line: the Claude Code pane (click focuses it), model, effort, the session's
  // name and place, its pull request, status-line badges and the prompt cache.
  who(t, now, pane, s) {
    const note = (text, color = t.dim) => div().id("cs-note").flex_1().min_w(0).truncate().text_color(color).child(text).tooltip(text);
    const at = this.limits.data?.at;
    const age = !at ? null : now - at < 60 ? "now" : `${span(now - at)} ago`;
    const ageEl = !age ? null : div().id("cs-age").flex_none().text_size(11).text_color(t.dim)
      .child(`limits ${age}`).tooltip("When a Claude Code status line last reported the limits");
    const line = (...kids) => h_flex().h(LINE).flex_none().gap(8).items_center().min_w(0).children([...kids, ageEl].filter(Boolean));

    if (!pane) return line(note("No Claude Code in this tab"));

    const icon = pane.program?.icon
      ? (pane.program.tint ? svg(pane.program.icon).size(14).flex_none().text_color(t.muted) : image(pane.program.icon).size(14).flex_none())
      : null;
    const focus = h_flex().id("cs-focus").flex_none().gap(6).items_center().cursor_pointer()
      .on_click(() => run("pane.focus", { terminal: pane.terminal })).tooltip("Focus this Claude Code pane")
      .when(Boolean(icon), (el) => el.child(icon))
      .when(!icon || !s, (el) => el.child(div().font_semibold().child("Claude Code")));
    const fast = s?.fast_mode ? this.chip(t, "fast", t.ansi3, "cs-fast") : null;
    const model = !s?.model?.display_name ? null
      : this.menuChip(t, this.chipText(pane, "model", s.model.display_name), t.accent, "cs-model", "model", pane, s).tooltip("Change this agent's model");
    const effort = !s?.effort?.level ? null
      : this.menuChip(t, this.chipText(pane, "effort", s.effort.level), null, "cs-effort", "effort", pane, s).tooltip("Change this agent's reasoning effort");

    if (!safeId(pane.terminal)) return line(focus, note("Session details are only kept for agents on this computer."));
    if (this.session.error) return line(focus, note(this.session.error, t.ansi1));
    if (!s) return line(focus, note(this.session.data === null
      ? "Waiting for the first response of this session. Connect the Claude Code status line to statusline.sh in the claude-status mod folder if nothing comes."
      : "Loading session…"));

    const where = [shortPath(s.workspace?.current_dir ?? s.cwd, home()), s.workspace?.git_worktree ? `worktree ${s.workspace.git_worktree}` : pane.branch]
      .filter(Boolean).join(" · ");
    const pr = s.pr?.number ? `PR #${s.pr.number}${s.pr.review_state ? ` · ${s.pr.review_state.replace("_", " ")}` : ""}` : null;
    const extra = [
      ...badges(this.session.line).map((b) => ({ text: b.text, color: b.color })),
      s.output_style?.name && s.output_style.name !== "default" ? { text: s.output_style.name } : null,
      s.vim?.mode ? { text: s.vim.mode } : null,
      s.agent?.name ? { text: s.agent.name } : null,
    ].filter(Boolean);

    // Prompt cache: warm until expires_at; cold means the next request writes the cache again.
    const pc = s.prompt_cache;
    const warm = pc?.warm && typeof pc.expires_at === "number" && pc.expires_at > now;
    const hits = typeof pc?.hit_ratio === "number" ? `${Math.round(pc.hit_ratio * 100)}% hits` : null;
    const cache = !pc?.caching_observed ? null : h_flex().id("cs-cache").flex_none().gap(5).items_center().text_size(11).text_color(t.dim)
      .child(div().size(6).flex_none().rounded(3).bg(warm ? t.ansi2 : t.ansi3))
      .child(div().child(warm ? `cache ${span(pc.expires_at - now)}${hits ? ` · ${hits}` : ""}` : `cache cold · ${tokens(pc.recache_tokens_if_cold)}`))
      .tooltip([
        warm ? `Cache warm · ${span(pc.expires_at - now)} left${hits ? ` · ${hits}` : ""}` : `Cache cold · next request writes ${tokens(pc.recache_tokens_if_cold)}`,
        `Requests ${pc.requests ?? 0}, misses ${pc.misses ?? 0}, TTL ${pc.ttl ?? "–"}`,
      ].join("\n"));

    const whereEl = h_flex().id("cs-where").flex_1().min_w(0).gap(6).items_center()
      .tooltip([s.session_name, where].filter(Boolean).join("\n") || "–")
      .when(Boolean(s.session_name), (el) => el.child(div().min_w(0).max_w(280).truncate().child(s.session_name)))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(where || "–"));
    const prEl = !pr ? null : div().flex_none().text_size(11.5).text_color(s.pr.review_state === "approved" ? t.ansi2 : t.dim).child(pr);
    return line(focus, fast, model, effort, whereEl, prEl, ...extra.map((b, i) => this.chip(t, b.text, b.color, `cs-badge-${i}`)), cache);
  }

  // Second line: context window, each limit window (with the mark for how much of
  // the window has passed), then cost, time and lines.
  meters(t, now, s) {
    const kids = [];
    const meter = (id, label, pct, color, value, valueColor, extra, mark) =>
      h_flex().id(id).flex_1().min_w(0).gap(6).items_center()
        .child(div().flex_none().text_size(11).text_color(t.dim).child(label))
        .child(div().flex_1().min_w(24).h(6).rounded(3).bg(t.border).relative()
          .child(div().h_full().w(`${Math.min(100, pct)}%`).rounded(3).bg(color))
          .when(mark !== null, (el) => el.child(
            div().absolute().top(-3).h(12).w(2).rounded(1).bg(t.foreground).opacity(0.55).left(`${mark * 100}%`))))
        .child(div().flex_none().font_semibold().text_color(valueColor).child(value))
        .when(Boolean(extra), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(extra)));

    if (s) {
      const cw = s.context_window ?? {};
      const pct = typeof cw.used_percentage === "number" ? cw.used_percentage : null;
      const color = contextTone(t, pct);
      const known = typeof cw.context_window_size === "number" && typeof cw.total_input_tokens === "number";
      kids.push(meter("cs-context", "Context", pct ?? 0, color, pct === null ? "–" : `${Math.round(pct)}%`,
        pct === null ? t.dim : pct >= 60 ? color : t.foreground, `${tokens(cw.total_input_tokens)}/${tokens(cw.context_window_size)}`, null)
        .tooltip(`${tokens(cw.total_input_tokens)} / ${tokens(cw.context_window_size)} tokens${known
          ? ` · ${tokens(Math.max(0, cw.context_window_size - cw.total_input_tokens))} left` : ""}`));
    }

    const shown = WINDOWS.map((w) => windowState(w, this.limits.data?.input?.rate_limits, now)).filter(Boolean);
    const open = () => exec("open", [USAGE_URL]).catch(() => {});
    for (const w of shown) {
      const color = w.reset ? t.dim : tone(t, w);
      kids.push(meter(`cl-${w.key}`, w.label, w.used, color, `${Math.round(w.used)}%`,
        w.reset ? t.dim : color === t.accent ? t.foreground : color, resetText(w), w.passed)
        .cursor_pointer().on_click(open).tooltip(limitTip(w)));
    }
    const limitsNote = this.limits.error
      ? { text: this.limits.error, color: t.ansi1 }
      : this.limits.data === null
        ? { text: "No usage yet. Connect the Claude Code status line to statusline.sh in this mod's folder." }
        : this.limits.data && shown.length === 0
          ? { text: "No limits in the last report. They come after the first response of a subscription session." }
          : null;
    if (limitsNote) {
      kids.push(div().id("cl-note").flex_1().min_w(0).truncate().text_size(11).text_color(limitsNote.color ?? t.dim)
        .child(limitsNote.text).tooltip(limitsNote.text));
    }

    if (s) {
      const c = s.cost ?? {};
      const stat = (id, label, value) => h_flex().id(id).flex_none().gap(4).items_center()
        .child(div().text_size(11).text_color(t.dim).child(label))
        .child(div().font_semibold().child(value));
      kids.push(h_flex().flex_none().gap(10).items_center()
        .child(stat("cs-cost", "Cost", money(c.total_cost_usd)).tooltip("Estimated at list price by Claude Code"))
        .child(stat("cs-time", "Time", typeof c.total_duration_ms === "number" ? span(c.total_duration_ms / 1000) : "–")
          .tooltip(typeof c.total_api_duration_ms === "number" ? `Waiting for the API: ${span(c.total_api_duration_ms / 1000)}` : "Session time"))
        .child(h_flex().id("cs-lines").flex_none().gap(4).font_semibold().tooltip("Lines added and removed")
          .child(div().text_color(t.ansi2).child(`+${c.total_lines_added ?? 0}`))
          .child(div().text_color(t.ansi1).child(`−${c.total_lines_removed ?? 0}`))));
    }
    return h_flex().h(LINE).flex_none().gap(14).items_center().min_w(0).children(kids);
  }
}
