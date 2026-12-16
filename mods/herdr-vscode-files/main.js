import { View } from "gpui-kit";
import { InputState } from "gpui-base";
import { props, checking, nextCommand, shared, setShared } from "herdr";
import { treeMethods } from "./tree.js";
import { previewMethods } from "./preview.js";
import { timelineMethods } from "./timeline.js";
import { loadIcons } from "./icons.js";
import { untitledMethods } from "./untitled.js";
import { fileMenuMethods } from "./file-menu.js";
import { editorTabsMethods } from "./editor-tabs.js";
import { STRIP_KEYBOARD_KEY, EDITOR_FOCUS_REQUEST_KEY } from "./tabs.js";
import SaveAsDialog from "./save-as-dialog.js";
import { whenSettings } from "./settings.js";

class HerdrVscodeFiles extends View {
  static FOLLOW_MS = 400;
  static REFRESH_MS = 10000;
  static MODE_VIEW = "view";
  static MODE_TIMELINE = "timeline";
  static MODE_TABS = "tabs";
  static STRIP_FOCUS_MS = 150;
  static FOCUS_REQUEST_MAX_AGE_MS = 2000;

  init(given, cx) {
    const initProps = props() ?? given ?? {};
    whenSettings(cx);
    if (initProps.fileMenu) {
      this.fileMenu = initProps.fileMenu;
      return;
    }
    if (initProps.menu) {
      this.menu = initProps.menu;
      return;
    }
    if (initProps.saveAs) {
      this.saveAs = new SaveAsDialog(initProps.saveAs, cx);
      return;
    }
    loadIcons(this, cx);
    if (initProps.section === HerdrVscodeFiles.MODE_TIMELINE) {
      this.initTimelineMode(initProps, cx);
      return;
    }
    if (initProps.mode === HerdrVscodeFiles.MODE_TABS) {
      this.mode = HerdrVscodeFiles.MODE_TABS;
      this.initStripFocus(cx);
      return;
    }
    if (initProps.mode === HerdrVscodeFiles.MODE_VIEW) {
      this.initViewMode(initProps, cx);
      return;
    }
    this.initTreeMode(cx);
  }

  initTimelineMode(initProps, cx) {
    this.mode = HerdrVscodeFiles.MODE_TIMELINE;
    if (!checking()) {
      this.initTimeline(initProps, cx);
    }
  }

  initViewMode(initProps, cx) {
    this.mode = HerdrVscodeFiles.MODE_VIEW;
    if (checking()) {
      return;
    }
    this.initPreview(initProps, cx);
    cx.spawn(async (cx) => {
      for (;;) {
        this.handleCommand(await nextCommand(), cx);
        cx.notify();
      }
    });
  }

  handleCommand(command, cx) {
    if (command === "save") {
      this.save(cx);
    }
    if (command === "edit") {
      this.toggleEdit(cx);
    }
  }

  initTreeMode(cx) {
    this.filterState = InputState.new({ placeholder: "Filter files" });
    this.initTree(cx);
    if (checking()) {
      return;
    }
    cx.timer.every(HerdrVscodeFiles.FOLLOW_MS, (cx) => this.followTree(cx));
    cx.timer.every(HerdrVscodeFiles.REFRESH_MS, (cx) => this.reload(cx));
  }

  // The strip holds the keyboard for the editor side, so keys.json's mod:herdr-vscode-files section (Ctrl+W,
  // Ctrl+Shift+T) answers after a click on the editor or an editor action, not the terminal that had it before.
  initStripFocus(cx) {
    this.stripFocus = cx.focus_handle();
    this.focusAskedAt = 0;
    if (checking()) {
      return;
    }
    cx.timer.every(HerdrVscodeFiles.STRIP_FOCUS_MS, () => {
      const asked = shared(EDITOR_FOCUS_REQUEST_KEY) ?? 0;
      if (asked > this.focusAskedAt) {
        this.focusAskedAt = asked;
        // A request from before this copy existed (the card was hidden) still counts if it's fresh.
        if (Date.now() - asked < HerdrVscodeFiles.FOCUS_REQUEST_MAX_AGE_MS) {
          this.stripFocus.focus();
        }
      }
      const focused = this.stripFocus.is_focused();
      if (Boolean(shared(STRIP_KEYBOARD_KEY)) !== focused) {
        setShared(STRIP_KEYBOARD_KEY, focused);
      }
    });
  }

  render() {
    if (this.saveAs) {
      return this.saveAs.render();
    }
    if (this.fileMenu) {
      return this.renderFileMenu();
    }
    if (this.menu) {
      return this.renderMenu();
    }
    if (this.mode === HerdrVscodeFiles.MODE_TABS) {
      return this.renderEditorTabs().track_focus(this.stripFocus).on_mouse_down("left", () => this.stripFocus.focus());
    }
    if (this.mode === HerdrVscodeFiles.MODE_VIEW) {
      return this.renderPreview();
    }
    if (this.mode === HerdrVscodeFiles.MODE_TIMELINE) {
      return this.renderTimeline();
    }
    return this.renderTree();
  }
}

Object.assign(HerdrVscodeFiles.prototype, treeMethods, previewMethods, timelineMethods, untitledMethods, fileMenuMethods, editorTabsMethods);
export default HerdrVscodeFiles;
