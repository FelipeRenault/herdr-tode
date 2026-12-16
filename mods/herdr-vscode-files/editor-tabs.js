// The editor card's tab strip: the files, diffs and graphs open in the shown space's editor (kept by tabs.js).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, spaces, openOverlay, settings } from "herdr";
import { editorState, activateEditorTab, closeEditorTab, keepEditorTab, editorTabDirty } from "./tabs.js";
import { Icon, FileIcon } from "./ui.js";
import { toast } from "./log.js";

const MOD = "herdr-vscode-files";
const CHANGES_MOD = "herdr-vscode-changes";
const ICON_SIZE = 14;

function tabIcon(view, tab) {
  if (tab.mod === MOD) {
    return FileIcon(view.icons, `${tab.value.root}/${tab.value.rel}`, { size: ICON_SIZE });
  }
  if (tab.mod === CHANGES_MOD) {
    return FileIcon(view.icons, tab.value.path, { size: ICON_SIZE });
  }
  return Icon("git-commit", ICON_SIZE);
}

function tabContext(tab) {
  if (tab.mod === CHANGES_MOD) {
    return "diff";
  }
  const rel = tab.mod === MOD ? tab.value.rel ?? "" : "";
  return rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
}

// on_size_change and wheel deltas come in window pixels; ml() and the widths kept here are px at zoom 1.
function unzoomed(px) {
  return px / (Number(settings().zoom) || 1);
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export const editorTabsMethods = {
  // A file with unsaved edits closes on a second click, as Close Others does in the terminals' tab bar.
  closeEditorTabClicked(spaceId, tab) {
    if (editorTabDirty(tab) && this.discardArmed !== tab.id) {
      this.discardArmed = tab.id;
      toast(MOD, { title: `${tab.name} has unsaved changes`, body: "Click × again to close it without saving.", level: "warning" });
      return;
    }
    this.discardArmed = null;
    closeEditorTab(spaceId, tab.id);
  },

  hoverEditorTab(tabId, hovering, cx) {
    if (hovering) {
      this.hoveredTab = tabId;
    } else if (this.hoveredTab === tabId) {
      this.hoveredTab = null;
    }
    cx.notify();
  },

  editorTabTrailing(t, spaceId, tab, showClose, dirty, stop) {
    if (showClose) {
      return div().id(`et-close-${tab.id}`).size(18).flex().items_center().justify_center().rounded(4).text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_event, cx) => {
          cx.stop_propagation();
          this.closeEditorTabClicked(spaceId, tab);
        })
        .child(Icon("x", 12));
    }
    return dirty ? div().size(8).rounded(4).bg(t.foreground) : div();
  },

  editorTabEl(t, spaceId, tab, active, stop) {
    const dirty = editorTabDirty(tab);
    const showClose = this.hoveredTab === tab.id || (active && !dirty);
    const context = tabContext(tab);
    return h_flex().id(`et-${tab.id}`).flex_none().h_full().items_center().gap(6).pl(10).pr(6).border_r(1).border_color(t.border)
      .text_size(12.8).bg(active ? t.background : t.chrome).text_color(active ? t.foreground : t.muted)
      .when(!active, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(tab.mod === MOD ? `${tab.value.root}/${tab.value.rel}` : tab.name)
      .on_hover((hovering, cx) => this.hoverEditorTab(tab.id, hovering, cx))
      // The middle button acts as the ×; like a click, press and release have to land on the same tab.
      .on_mouse_down("middle", (_event, cx) => {
        cx.stop_propagation();
        this.middlePressedTab = tab.id;
      })
      .on_mouse_up("middle", (_event, cx) => {
        cx.stop_propagation();
        const pressedHere = this.middlePressedTab === tab.id;
        this.middlePressedTab = null;
        if (pressedHere) {
          this.closeEditorTabClicked(spaceId, tab);
        }
      })
      .on_click((event) => {
        if (event.click_count === 2) {
          keepEditorTab(spaceId, tab.key);
        }
        activateEditorTab(spaceId, tab);
      })
      .child(tabIcon(this, tab))
      // Herdr's bundled Geist has no italic face, so italic() draws upright without this mod's fonts/Geist-Italic.ttf.
      .child(div().max_w(170).truncate().when(Boolean(tab.preview), (el) => el.italic()).child(tab.name))
      .when(Boolean(context), (el) => el.child(div().max_w(140).truncate().text_size(11.5).text_color(t.dim).child(context)))
      .child(div().w(18).flex_none().flex().items_center().justify_center()
        .child(this.editorTabTrailing(t, spaceId, tab, showClose, dirty, stop)));
  },

  editorStripResized(size, cx) {
    this.etView = unzoomed(size.width);
    this.etReveal = true;
    cx.notify();
  },

  editorTabResized(tabId, beforeActive, size, cx) {
    this.etWidths.set(tabId, unzoomed(size.width));
    this.etReveal ||= beforeActive;
    cx.notify();
  },

  // The strip keeps its own offset: a native overflow_x scroll area didn't follow a vertical mouse wheel,
  // and a ScrollHandle can only reveal a child, not move by pixels.
  wheelEditorTabs(event, cx) {
    const { x, y } = event.delta;
    const delta = unzoomed(Math.abs(x) > Math.abs(y) ? x : y);
    const offset = Math.min(Math.max(this.etOffset - delta, 0), this.etMax);
    if (offset !== this.etOffset) {
      this.etOffset = offset;
      cx.notify();
    }
  },

  // Reveals the active tab with the least movement, like ScrollHandle.scroll_to_item; a tab wider than
  // the strip shows its start.
  editorStripOffset(tabs, activeIndex) {
    const widths = tabs.map((tab) => this.etWidths.get(tab.id) ?? 0);
    const view = this.etView ?? 0;
    this.etMax = Math.max(0, sum(widths) - view);
    let offset = this.etOffset ?? 0;
    if (this.etReveal && view > 0 && activeIndex >= 0) {
      const start = sum(widths.slice(0, activeIndex));
      offset = Math.min(start, Math.max(offset, start + widths[activeIndex] - view));
      this.etReveal = false;
    }
    this.etOffset = Math.min(Math.max(offset, 0), this.etMax);
    return this.etOffset;
  },

  renderEditorTabs() {
    const t = theme();
    const space = spaces().find((candidate) => candidate.active);
    const state = space ? editorState(space.id) : { tabs: [], active: null };
    const stop = (_event, cx) => cx.stop_propagation();
    const activeIndex = state.tabs.findIndex((tab) => tab.id === state.active);
    this.etWidths ??= new Map();
    if (state.active !== this.etActive) {
      this.etActive = state.active;
      this.etReveal = true;
    }
    const offset = this.editorStripOffset(state.tabs, activeIndex);
    return h_flex().size_full().min_w(0).items_center().bg(t.chrome).rounded_t(11).border_b(1).border_color(t.border).pr(6)
      .child(h_flex().id("et-scroll").flex_1().min_w(0).h_full().overflow_hidden()
        .on_size_change((size, cx) => this.editorStripResized(size, cx))
        .on_scroll_wheel((event, cx) => this.wheelEditorTabs(event, cx))
        .child(h_flex().flex_none().h_full().items_center().ml(-offset)
          .children(state.tabs.map((tab, index) => this.editorTabEl(t, space.id, tab, tab.id === state.active, stop)
            .on_size_change((size, cx) => this.editorTabResized(tab.id, index <= activeIndex, size, cx))))))
      .child(div().id("et-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
        .tooltip("New terminal or agent")
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))
        .child(Icon("plus", ICON_SIZE)));
  },
};
