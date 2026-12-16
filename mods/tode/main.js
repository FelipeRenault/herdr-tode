// tode (terminal-code, VS Code drawn in a terminal) as a space's editor, beside its agents.
//
// One copy per role, chosen by `props.part`:
//   (none)   the controller: a 0px block that starts, shows and ends each space's tode terminal
//   head     the bar on top of the tode card
//   empty    what the terminal block holds while its space has no tode
//   toggle   the button that opens tode, left of the agents' tab bar
//   anchor   the pane of the tab that keeps a space open while tode is all it has
// Every copy but the controller only draws and posts requests to shared(INBOX_KEY).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, layout, run, hc, exec, terminals, spaces, panes, focused, shared, setShared, nextCommand, checking, props, home, appHome, notify } from "herdr";
import {
  MOD, CARD, TERM_BLOCK, TOGGLE_BLOCK, TERMINALS_CARD, SPACE_LABEL, WINDOWS_KEY, INBOX_KEY,
  findNode, withContent, withChild, sameContent, spaceFolder, panesOfSpace, gotoArg, newestUnclaimed, onlyUnclaimedSince,
  freshRequests, withRequest, isAnchorTab, isIdleTab, liveBySpace, tildePath,
} from "./core.js";

const TICK_MS = 300;
const SOCKET_POLL_MS = 1000;
const SOCKET_WAIT_MS = 45000;
const IPC_TIMEOUT_MS = 8000;
const ANCHOR_RETRY_MS = 3000;
const LAYOUT_SET_RETRY_MS = 2000;
const REDRAW_AFTER_SHOW_MS = 400;
// A window is forgotten only after its terminal stays gone this many ticks: while the core
// reconnects, terminals() can miss terminals that are alive.
const GONE_AFTER_TICKS = 10;
const FAILURE_TAIL_LINES = 4;
// A terminal asked to end is ignored for this long; one still alive after it shows again.
const CLOSING_MS = 10000;
const HEAD_ICON_PX = 14;
const BUTTON_PX = 22;
const ANCHOR_NAME = "Welcome";
const EMPTY_CONTENT = { mod: MOD, props: { part: "empty" } };
const TERM_PADDING = [4, 4];
const KILL_WAIT_MS = 2000;
const AGENT_ARGV = ["claude"];
const ICON = (name) => `mods/herdr-vscode-icons/ui/${name}.svg`;

// Each running tode window listens on a socket named after its extension host; the dead ones
// are left behind by crashes.
const LIST_SOCKETS = 'd="${XDG_STATE_HOME:-$HOME/.local/state}/tode/ipc"; for f in "$d"/w*.sock; do [ -S "$f" ] || continue; b=${f##*/}; p=${b#w}; p=${p%%-*}; [ -d "/proc/$p" ] && printf "%s\\n" "$f"; done; exit 0';
// Without a socket at TODE_IPC, `tode -g` would try to open a second window right here.
const SEND_TO_WINDOW = '[ -S "$1" ] || exit 3; TODE_IPC="$1" exec "$2" -g "$3"';

// Keys that mean one thing to VS Code and another to Herdr. keys.json binds them to
// `tode.key-<id>` in this layout; tode gets the key while it has the keyboard, and otherwise
// Herdr does what the key does in the layout this one was made from.
const ROUTES = {
  "ctrl-p": { keys: "ctrl-p", opens: true },
  "ctrl-shift-e": { keys: "ctrl-shift-e", opens: true },
  "ctrl-shift-g": { keys: "ctrl-shift-g", opens: true },
  // Not ctrl-w: keybindings.py gives that to "delete word" in tode and moves "close tab" here.
  "ctrl-w": { keys: "ctrl-f4", otherwise: ["herdr-vscode-activity.closeTerminal"] },
  "ctrl-shift-t": { keys: "ctrl-shift-t", otherwise: ["herdr-vscode-activity.reopenTerminal"] },
  "ctrl-shift-o": { keys: "ctrl-shift-o", otherwise: ["pane.split", { direction: "right" }] },
  "ctrl-backslash": { keys: "ctrl-\\", otherwise: ["pane.split", { direction: "right" }] },
  "ctrl-shift-k": { keys: "ctrl-shift-k", otherwise: ["mod.open", { name: "picker" }] },
  "ctrl-pageup": { keys: "ctrl-pageup", otherwise: ["tab.prev"] },
  "ctrl-pagedown": { keys: "ctrl-pagedown", otherwise: ["tab.next"] },
  "alt-up": { keys: "alt-up", otherwise: ["agent.prev"] },
  "alt-down": { keys: "alt-down", otherwise: ["agent.next"] },
  "alt-left": { keys: "alt-left", otherwise: ["pane.go", { direction: "left" }] },
  "alt-right": { keys: "alt-right", otherwise: ["pane.go", { direction: "right" }] },
  "f2": { keys: "f2", otherwise: ["tab.rename"] },
};

const windows = () => shared(WINDOWS_KEY) ?? {};
const activeSpace = () => spaces().find((space) => space.active) ?? null;
const post = (request) => setShared(INBOX_KEY, withRequest(shared(INBOX_KEY), request, Date.now()));
const todeBin = () => `${home()}/.local/bin/tode`;

function saveWindows(next) {
  if (JSON.stringify(next) !== JSON.stringify(windows())) {
    setShared(WINDOWS_KEY, next);
  }
}

function patchWindow(spaceId, patch) {
  const all = windows();
  if (all[spaceId]) {
    saveWindows({ ...all, [spaceId]: { ...all[spaceId], ...patch } });
  }
}

export default class Tode extends View {
  init(given, cx) {
    this.part = (props() ?? given ?? {}).part ?? "controller";
    if (this.part !== "controller" || checking()) {
      return;
    }
    this.busy = false;
    this.launching = new Map();
    this.started = new Set();
    this.gone = new Map();
    this.closing = new Map();
    this.toKill = [];
    this.ended = [];
    this.anchorAsked = new Map();
    this.focusWanted = null;
    this.redraw = null;
    this.lastSet = null;
    this.socketsPolledAt = 0;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        this.command(await nextCommand());
        cx.notify();
      }
    });
  }

  tick(cx) {
    this.reconcile();
    this.sync();
    this.flushKills();
    if (this.busy) {
      return;
    }
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        await this.reapEnded();
        await this.discoverSockets();
        await this.redrawShown();
        await this.serveInbox();
      } catch (error) {
        notify({ title: "tode", body: String(error?.message ?? error), level: "error" });
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  liveWindow(spaceId) {
    const known = windows()[spaceId];
    return known && !this.closing.has(known.terminal) ? known : null;
  }

  // The labelled terminals are the truth; shared state only adds what they can't carry (the
  // socket). A terminal started before an app restart is taken back here.
  reconcile() {
    const all = terminals();
    if (!all.length) {
      return;
    }
    const now = Date.now();
    for (const [address, since] of [...this.closing]) {
      if (now - since > CLOSING_MS) {
        this.closing.delete(address);
      }
    }
    const live = liveBySpace(all, this.closing);
    const next = { ...windows() };
    for (const [spaceId, terminal] of live) {
      if (next[spaceId]?.terminal !== terminal.address) {
        next[spaceId] = { terminal: terminal.address, folder: terminal.cwd ?? null, socket: null, startedAt: terminal.created_ms ?? Date.now() };
      }
      this.gone.delete(spaceId);
    }
    for (const spaceId of Object.keys(next)) {
      if (live.has(spaceId)) {
        continue;
      }
      const ticks = (this.gone.get(spaceId) ?? 0) + 1;
      const closed = this.closing.has(next[spaceId].terminal);
      this.gone.set(spaceId, ticks);
      if (ticks >= GONE_AFTER_TICKS || closed) {
        this.ended.push({ ...next[spaceId], closed });
        this.launching.delete(spaceId);
        this.gone.delete(spaceId);
        delete next[spaceId];
      }
    }
    saveWindows(next);
  }

  // Herdr's show and hide are per layout, not per space, so each tick re-applies them for the
  // shown space: the tode card while it has a tode, the agents' card while something runs in it
  // (or there is no tode to fill the row).
  sync() {
    const tree = layout();
    const card = findNode(tree, CARD);
    const space = activeSpace();
    if (!card || !space) {
      return;
    }
    const all = panes();
    const win = this.liveWindow(space.id);
    const content = win && this.isLive(win.terminal) ? { terminal: win.terminal } : EMPTY_CONTENT;
    const block = findNode(tree, TERM_BLOCK);
    // Herdr takes a terminal block out of the layout when its terminal ends.
    if (!block) {
      this.setLayout(withChild(tree, CARD, { id: TERM_BLOCK, type: "block", content, padding: TERM_PADDING }), content);
      return;
    }
    if (!sameContent(block.content, content)) {
      this.setLayout(withContent(tree, TERM_BLOCK, content), content);
      return;
    }
    if (Boolean(card.hidden) === Boolean(win)) {
      run(win ? "layout.show" : "layout.hide", { id: CARD });
    }
    const running = (space.tabs ?? []).some((tab) => !isIdleTab(tab.id, all));
    const agentsShown = running || !win;
    const agentsCard = findNode(tree, TERMINALS_CARD);
    if (agentsCard && Boolean(agentsCard.hidden) === agentsShown) {
      run(agentsShown ? "layout.show" : "layout.hide", { id: TERMINALS_CARD });
    }
    const toggle = findNode(tree, TOGGLE_BLOCK);
    if (toggle && Boolean(toggle.hidden) !== Boolean(win)) {
      run(win ? "layout.hide" : "layout.show", { id: TOGGLE_BLOCK });
    }
    if (win && !card.hidden && this.focusWanted === win.terminal) {
      this.focusWanted = null;
      run("pane.focus", { terminal: win.terminal });
    }
    this.keepAnchors(all);
  }

  // terminals() can come up empty while the core reconnects: that says nothing about one terminal.
  isLive(address) {
    const all = terminals();
    return !all.length || all.some((terminal) => terminal.address === address && (!terminal.state || terminal.state === "live"));
  }

  // If Herdr ever hands the content back in a form sameContent doesn't recognise, this would
  // rewrite the layout file on every tick; one attempt per content and interval is enough.
  setLayout(next, content) {
    const key = JSON.stringify(content);
    const now = Date.now();
    if (this.lastSet?.key === key && now - this.lastSet.at < LAYOUT_SET_RETRY_MS) {
      return;
    }
    this.lastSet = { key, at: now };
    run("layout.set", { layout: next });
    if (content.terminal) {
      this.redraw = { terminal: content.terminal, at: now + REDRAW_AFTER_SHOW_MS };
    }
  }

  // Herdr closes a space with its last tab. A space with a tode keeps one settled tab of this
  // mod, so closing its last agent leaves the space open with tode across the whole row.
  keepAnchors(all) {
    const now = Date.now();
    for (const space of spaces()) {
      if (space.machine) {
        continue;
      }
      const tabs = space.tabs ?? [];
      const anchors = tabs.filter((tab) => isAnchorTab(tab.id, all));
      if (!this.liveWindow(space.id)) {
        // The last tab stays even without a tode: closing it would close the space.
        if (tabs.length > anchors.length) {
          anchors.forEach((tab) => run("tab.close", { id: tab.id }));
        }
        continue;
      }
      if (!anchors.length) {
        if (now - (this.anchorAsked.get(space.id) ?? 0) > ANCHOR_RETRY_MS) {
          this.anchorAsked.set(space.id, now);
          run("tab.new", { space: space.id, name: ANCHOR_NAME, mod: MOD, props: { part: "anchor" }, focus: false });
        }
        continue;
      }
      anchors.filter((tab) => !tab.active && !tab.settled).forEach((tab) => run("tab.settle", { id: tab.id }));
    }
  }

  async reapEnded() {
    while (this.ended.length) {
      const ended = this.ended.shift();
      // Started here, never got a socket, and nobody closed it: tode didn't come up. Its last
      // lines say why. (A window taken back after a reboot ended with the machine, not by itself.)
      if (this.started.delete(ended.terminal) && !ended.closed && !ended.socket) {
        const read = await hc(["read", ended.terminal, "--lines", "20"]).catch(() => null);
        const tail = (read?.stdout ?? "").split("\n").map((line) => line.trim()).filter(Boolean).slice(-FAILURE_TAIL_LINES).join("\n");
        notify({ title: "tode didn't start", body: tail || `Its terminal ${ended.terminal} ended.`, level: "error", timeout: 15000 });
      }
      await hc(["rm", ended.terminal]).catch(() => null);
    }
  }

  async sockets() {
    const result = await exec("sh", ["-c", LIST_SOCKETS]).catch(() => null);
    return (result?.stdout ?? "").split("\n").filter(Boolean);
  }

  claimedSockets(exceptSpace) {
    return Object.entries(windows()).filter(([spaceId, win]) => spaceId !== exceptSpace && win.socket).map(([, win]) => win.socket);
  }

  async discoverSockets() {
    const now = Date.now();
    if (!this.launching.size || now - this.socketsPolledAt < SOCKET_POLL_MS) {
      return;
    }
    this.socketsPolledAt = now;
    const current = await this.sockets();
    for (const [spaceId, launch] of [...this.launching]) {
      const win = windows()[spaceId];
      if (!win) {
        this.launching.delete(spaceId);
        continue;
      }
      const socket = newestUnclaimed(current, launch.before, this.claimedSockets(spaceId));
      if (socket) {
        this.launching.delete(spaceId);
        patchWindow(spaceId, { socket });
        for (const target of launch.queued) {
          await this.send(socket, target, win.folder);
        }
      } else if (now - launch.since > SOCKET_WAIT_MS) {
        this.launching.delete(spaceId);
      }
    }
  }

  // A view attached to a terminal that already drew its picture may come up blank: the picture
  // went out before the view existed. A resize signal makes tode draw the frame again.
  async redrawShown() {
    if (!this.redraw || Date.now() < this.redraw.at) {
      return;
    }
    const { terminal } = this.redraw;
    this.redraw = null;
    const pid = terminals().find((candidate) => candidate.address === terminal)?.pid;
    if (pid) {
      await exec("kill", ["-WINCH", String(pid)]).catch(() => null);
    }
  }

  async serveInbox() {
    const stored = shared(INBOX_KEY);
    const inbox = freshRequests(stored, Date.now());
    if (!inbox.length) {
      if (Array.isArray(stored) && stored.length) {
        setShared(INBOX_KEY, []);
      }
      return;
    }
    const [request] = inbox;
    // Taken out before it is served, so a request that fails is not tried forever.
    setShared(INBOX_KEY, freshRequests(shared(INBOX_KEY), Date.now()).filter((other) => other.id !== request.id));
    if (request.kind === "close") {
      this.close(request.space);
    } else if (request.kind === "open") {
      await this.open(request);
    }
  }

  async open(request) {
    const space = spaces().find((candidate) => candidate.id === request.space) ?? activeSpace();
    if (!space) {
      return;
    }
    if (space.machine) {
      notify({ title: "tode runs on this computer only", body: `${space.name} lives on ${space.machine}.`, level: "warning" });
      return;
    }
    const target = request.path ? { path: request.path, line: request.line, column: request.column } : null;
    const win = this.liveWindow(space.id);
    if (!win) {
      // Sockets are matched to windows by when they appear, so one window starts at a time.
      if (this.launching.size) {
        post({ kind: "open", space: space.id, ...(target ?? {}) });
        return;
      }
      await this.launch(space, target);
      return;
    }
    if (target) {
      await this.sendTo(space, win, target);
    }
    this.reveal(space, win.terminal);
  }

  async launch(space, target) {
    const folder = spaceFolder(space, panesOfSpace(space, panes()), home());
    const before = await this.sockets();
    const result = await hc([
      "run", "--bg", "--json", "--no-parent", "--no-notify", "--label", `${SPACE_LABEL}=${space.id}`, "--cwd", folder,
      "--", "sh", `${appHome()}/mods/${MOD}/launch.sh`, ...(target ? ["-g", gotoArg(target)] : []),
    ]);
    let address = null;
    try {
      address = JSON.parse(result.stdout).address ?? null;
    } catch {
      address = null;
    }
    if (result.code !== 0 || !address) {
      notify({ title: "Couldn't start tode", body: (result.stderr || result.stdout).trim(), level: "error" });
      return;
    }
    this.started.add(address);
    this.launching.set(space.id, { before, since: Date.now(), queued: [] });
    saveWindows({ ...windows(), [space.id]: { terminal: address, folder, socket: null, startedAt: Date.now() } });
    this.reveal(space, address);
  }

  reveal(space, terminal) {
    if (space.active) {
      this.focusWanted = terminal;
    }
  }

  async sendTo(space, win, target) {
    const launch = this.launching.get(space.id);
    if (!win.socket && launch) {
      launch.queued.push(target);
      return;
    }
    if (win.socket && await this.send(win.socket, target, win.folder)) {
      return;
    }
    // The window reloaded (a new extension host, a new socket) or the app restarted mid-launch.
    const socket = onlyUnclaimedSince(await this.sockets(), this.claimedSockets(space.id), (win.startedAt ?? 0) - 2000);
    if (socket && await this.send(socket, target, win.folder)) {
      patchWindow(space.id, { socket });
      return;
    }
    patchWindow(space.id, { socket: null });
    notify({
      title: "tode didn't take the file",
      body: `${target.path}\nClose this space's tode (the × on its bar) and open the link again.`,
      level: "warning",
      timeout: 12000,
    });
  }

  async send(socket, target, folder) {
    const result = await exec("sh", ["-c", SEND_TO_WINDOW, "tode-open", socket, todeBin(), gotoArg(target)], { cwd: folder ?? home(), timeout: IPC_TIMEOUT_MS }).catch(() => null);
    return result?.code === 0;
  }

  close(spaceId) {
    const win = windows()[spaceId];
    if (!win) {
      return;
    }
    this.closing.set(win.terminal, Date.now());
    this.toKill.push({ terminal: win.terminal, at: Date.now() });
  }

  // The kill waits for the block to let go of the terminal, so the block isn't taken out with it.
  flushKills() {
    if (!this.toKill.length) {
      return;
    }
    const shown = findNode(layout(), TERM_BLOCK)?.content?.terminal ?? null;
    this.toKill = this.toKill.filter(({ terminal, at }) => {
      if (terminal === shown && Date.now() - at < KILL_WAIT_MS) {
        return true;
      }
      run("terminal.kill", { terminal });
      return false;
    });
  }

  command(name) {
    const space = activeSpace();
    if (!space) {
      return;
    }
    if (name === "open") {
      post({ kind: "open", space: space.id });
    }
    if (name === "close") {
      post({ kind: "close", space: space.id });
    }
    if (name.startsWith("key-")) {
      this.route(ROUTES[name.slice("key-".length)], space);
    }
  }

  route(route, space) {
    if (!route) {
      return;
    }
    const win = this.liveWindow(space.id);
    if (win && focused()?.terminal === win.terminal) {
      run("terminal.send_key", { keys: route.keys, terminal: win.terminal });
      return;
    }
    if (route.otherwise) {
      run(...route.otherwise);
      return;
    }
    if (!win) {
      post({ kind: "open", space: space.id });
      return;
    }
    run("pane.focus", { terminal: win.terminal });
    run("terminal.send_key", { keys: route.keys, terminal: win.terminal });
  }

  iconButton(t, id, icon, label, onClick) {
    return div().id(id).size(BUTTON_PX).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(t.dim).cursor_pointer().hover((style) => style.bg(t.hover).text_color(t.foreground))
      .tooltip(label)
      .on_mouse_down("left", (_event, cx) => cx.stop_propagation())
      .on_click(() => onClick())
      .child(svg(ICON(icon)).size(HEAD_ICON_PX).flex_none());
  }

  renderHead(t) {
    const space = activeSpace();
    const win = space ? windows()[space.id] : null;
    return h_flex().id("tode-head").size_full().pl(12).pr(6).gap(8).items_center().border_b(1).border_color(t.border)
      .text_size(12).text_color(t.foreground)
      .child(svg(ICON("file-code")).size(HEAD_ICON_PX).flex_none().text_color(t.muted))
      .child(div().flex_none().font_medium().child("tode"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(tildePath(win?.folder, home())))
      .when(Boolean(space && win), (el) => el.child(this.iconButton(t, "tode-close", "x", "Close tode in this space", () => post({ kind: "close", space: space.id }))));
  }

  renderToggle(t) {
    const space = activeSpace();
    return div().id("tode-toggle").size_full().flex().items_center().justify_center()
      .when(Boolean(space), (el) => el.child(this.iconButton(t, "tode-open", "file-code", "Open tode in this space (Ctrl+Shift+E)", () => post({ kind: "open", space: space.id }))));
  }

  renderAnchor(t) {
    const space = activeSpace();
    const rows = [
      { id: "agent", label: "New agent", keys: "Ctrl+T", action: () => run("tab.new", { argv: AGENT_ARGV }) },
      { id: "tode", label: "Open tode", keys: "Ctrl+Shift+E", action: () => space && post({ kind: "open", space: space.id }) },
    ];
    return v_flex().id("tode-anchor").size_full().items_center().justify_center().gap(10).bg(t.background)
      .children(rows.map((row) => h_flex().id(`tode-anchor-${row.id}`).gap(16).px(12).py(4).rounded(6)
        .cursor_pointer().hover((style) => style.bg(t.hover)).on_click(() => row.action())
        .child(div().w(120).text_right().text_size(13).text_color(t.muted).child(row.label))
        .child(div().w(120).text_size(13).text_color(t.dim).child(row.keys))));
  }

  render() {
    const t = theme();
    if (this.part === "head") {
      return this.renderHead(t);
    }
    if (this.part === "toggle") {
      return this.renderToggle(t);
    }
    if (this.part === "anchor") {
      return this.renderAnchor(t);
    }
    return div().id(`tode-${this.part}`).size_full();
  }
}
