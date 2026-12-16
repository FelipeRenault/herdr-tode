// One reusable centre tab per space for a mod's viewer (a file preview, a diff): opening again only
// updates shared(`${mod}.view`)[spaceId], renames the tab and selects it, so browsing never piles up tabs.
import { panes, spaces, run, shared, setShared, layout, terminals, readTextFile, appHome } from "herdr";
import { isEmptyEditorTab } from "./untitled-core.js";

const PENDING_MS = 2000;
const MAX_RECENT_FILES = 50;
const KEPT_TABS_KEY = "herdr-vscode.tabs.kept";
const RECENT_FILES_KEY = "herdr-vscode.goto.recent";
const FILES_MOD = "herdr-vscode-files";
const PREVIEW_MODS = [FILES_MOD, "herdr-vscode-changes"];

const viewKey = (mod) => `${mod}.view`;

const CHANGES_MOD = "herdr-vscode-changes";
const GRAPH_MOD = "herdr-vscode-graph";
const VIEWER_MODS = [FILES_MOD, CHANGES_MOD, GRAPH_MOD];
const EMPTY_MOD = "herdr-vscode-empty";
const EDITOR_CARD = "editor-card";
const TERMINALS_CARD = "terminals-card";
const DIRTY_KEY = "herdr-vscode.dirty";
const ANCHOR_RETRY_MS = 3000;
const OPEN_FIELDS = ["line", "edit"];
const TRANSIENT_FIELDS = ["at", "opening", ...OPEN_FIELDS];

// A viewer block placed in the layout (props.space "active") follows whichever space is shown.
export const ACTIVE_SPACE = "active";

export const resolveViewSpace = (space) => (space === ACTIVE_SPACE ? spaces().find((candidate) => candidate.active)?.id ?? null : space);

// The editor card's tabs, one list per space: { [spaceId]: { tabs: [{ id, mod, key, name, value, preview }], active } }.
export const EDITOR_KEY = "herdr-vscode.editor";
// Unsaved edits of a file while its editor tab isn't shown: { [root/rel]: { text, base } }.
export const DRAFTS_KEY = "herdr-vscode.files.drafts";
// Whether a file or diff editor has the keyboard (preview.js and diff.js keep it current).
export const EDITOR_KEYBOARD_KEY = "herdr-vscode.editor.keyboard";
// The editor tab strip holds the keyboard for the editor side (herdr-vscode-files main.js publishes when it has
// it); an editor action asks it to take the keyboard through a timestamp it polls.
export const STRIP_KEYBOARD_KEY = "herdr-vscode.editor.stripKeyboard";
export const EDITOR_FOCUS_REQUEST_KEY = "herdr-vscode.editor.focusRequest";

export const editorHasKeyboard = () => Boolean(shared(EDITOR_KEYBOARD_KEY) || shared(STRIP_KEYBOARD_KEY));

export function requestEditorFocus() {
  setShared(EDITOR_FOCUS_REQUEST_KEY, Date.now());
}

const anchorAsked = new Map();
const newTabId = () => `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const fileMark = (value) => `${value.root}/${value.rel}`;
const pickFields = (value, fields, keep) => Object.fromEntries(Object.entries(value ?? {}).filter(([field]) => fields.includes(field) === keep));

export const editorState = (spaceId) => (shared(EDITOR_KEY) ?? {})[spaceId] ?? { tabs: [], active: null };

function setEditorState(spaceId, state) {
  setShared(EDITOR_KEY, { ...(shared(EDITOR_KEY) ?? {}), [spaceId]: state });
}

// One tab per file, diff or repo graph; the keys match what each viewer compares to reload.
function viewerIdentity(mod, value) {
  if (mod === FILES_MOD) {
    return `${value.on ?? ""}|${value.root}/${value.rel}`;
  }
  if (mod === CHANGES_MOD) {
    return `${value.on ?? ""}|${value.root}|${value.scope}|${value.sha ?? value.ref ?? value.base ?? ""}|${value.path}`;
  }
  return `${mod}|${value.on ?? ""}|${value.root ?? ""}`;
}

export function editorTabDirty(tab) {
  if (tab.mod !== FILES_MOD) {
    return false;
  }
  const mark = fileMark(tab.value);
  return Boolean(shared(DIRTY_KEY)?.[mark] || shared(DRAFTS_KEY)?.[mark]);
}

function pathTo(node, match) {
  if (!node) {
    return null;
  }
  if (match(node)) {
    return [node];
  }
  for (const child of node.children ?? []) {
    const rest = pathTo(child, match);
    if (rest) {
      return [node, ...rest];
    }
  }
  return null;
}

const nodeById = (root, id) => pathTo(root, (node) => node.id === id)?.at(-1) ?? null;

const viewerPath = (mod) => pathTo(layout(), (node) => node.content?.mod === mod && node.content?.props?.space === ACTIVE_SPACE);

// Selects the viewer's block in its stack and shows every hidden node above it, running commands only for changes.
function showViewerBlock(path) {
  path.forEach((node, index) => {
    const child = path[index + 1];
    if (node.type === "stack" && child && node.active !== child.id) {
      run("layout.select", { stack: node.id, child: child.id });
    }
    if (node.hidden) {
      run("layout.show", { id: node.id });
    }
  });
}

export function activateEditorTab(spaceId, tab, open = {}) {
  const key = viewKey(tab.mod);
  setShared(key, { ...(shared(key) ?? {}), [spaceId]: { ...tab.value, ...open, at: Date.now() } });
  const state = editorState(spaceId);
  if (state.active !== tab.id) {
    setEditorState(spaceId, { ...state, active: tab.id });
  }
  const path = viewerPath(tab.mod);
  if (path) {
    showViewerBlock(path);
  }
}

function openInEditor(mod, value, name, spaceId, preview = true) {
  const stable = pickFields(value, TRANSIENT_FIELDS, false);
  const key = viewerIdentity(mod, stable);
  const state = editorState(spaceId);
  const found = state.tabs.find((tab) => tab.key === key);
  const tab = found ? { ...found, name, preview: found.preview && preview } : { id: newTabId(), mod, key, name, value: stable, preview };
  let tabs;
  if (found) {
    tabs = state.tabs.map((candidate) => (candidate.id === found.id ? tab : candidate));
  } else {
    // As in VS Code, a new file takes the preview (italic) tab's place, unless that one has unsaved edits.
    const reusable = preview ? state.tabs.findIndex((candidate) => candidate.preview && !editorTabDirty(candidate)) : -1;
    const after = state.tabs.findIndex((candidate) => candidate.id === state.active);
    tabs = reusable >= 0
      ? state.tabs.map((candidate, index) => (index === reusable ? tab : candidate))
      : [...state.tabs.slice(0, after + 1), tab, ...state.tabs.slice(after + 1)];
  }
  setEditorState(spaceId, { tabs, active: tab.id });
  activateEditorTab(spaceId, tab, pickFields(value, OPEN_FIELDS, true));
  requestEditorFocus();
}

export function keepEditorTab(spaceId, key) {
  const state = editorState(spaceId);
  if (state.tabs.some((tab) => tab.key === key && tab.preview)) {
    setEditorState(spaceId, { ...state, tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, preview: false } : tab)) });
  }
}

export function closeEditorTab(spaceId, tabId) {
  const state = editorState(spaceId);
  const index = state.tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) {
    return;
  }
  const closing = state.tabs[index];
  rememberClosed(EDITOR_CLOSED_KEY, spaceId, { mod: closing.mod, name: closing.name, value: closing.value });
  const tabs = state.tabs.filter((tab) => tab.id !== tabId);
  const wasActive = state.active === tabId;
  const next = wasActive ? tabs[Math.min(index, tabs.length - 1)] ?? null : null;
  setEditorState(spaceId, { tabs, active: wasActive ? next?.id ?? null : state.active });
  if (closing.mod === FILES_MOD) {
    forgetUnsaved(closing);
  }
  if (!wasActive) {
    return;
  }
  if (next) {
    activateEditorTab(spaceId, next);
    return;
  }
  for (const mod of VIEWER_MODS) {
    const all = shared(viewKey(mod)) ?? {};
    if (spaceId in all) {
      const rest = { ...all };
      delete rest[spaceId];
      setShared(viewKey(mod), rest);
    }
  }
}

const CLOSE_ARMED_KEY = "herdr-vscode.editor.closeArmed";
const CLOSE_ARMED_MS = 4000;

// Ctrl+W on the editor closes its shown tab; one with unsaved edits needs a second press within a few seconds.
// Answers "closed", "armed" (first press on unsaved edits) or "none" (no tab open).
export function closeShownEditorTab() {
  const space = spaces().find((candidate) => candidate.active);
  const state = space ? editorState(space.id) : null;
  const tab = state?.tabs.find((candidate) => candidate.id === state.active);
  if (!tab) {
    return "none";
  }
  const armed = shared(CLOSE_ARMED_KEY);
  if (editorTabDirty(tab) && !(armed?.tab === tab.id && Date.now() - armed.at < CLOSE_ARMED_MS)) {
    setShared(CLOSE_ARMED_KEY, { tab: tab.id, at: Date.now() });
    return "armed";
  }
  closeEditorTab(space.id, tab.id);
  requestEditorFocus();
  return "closed";
}

// Ctrl+Shift+T reopens the last tab closed in the space, per side: { [spaceId]: [oldest … newest] }.
const EDITOR_CLOSED_KEY = "herdr-vscode.editor.closed";
const TERMINALS_CLOSED_KEY = "herdr-vscode.terminals.closed";
const CLOSED_LIMIT = 30;
const SESSIONS_READ_MS = 5000;
const CLAUDE_APP = "claude-code";
const UNKNOWN_PROGRAMS = ["program", "agent", "shell"];

function rememberClosed(store, spaceId, entry) {
  const all = shared(store) ?? {};
  setShared(store, { ...all, [spaceId]: [...(all[spaceId] ?? []), entry].slice(-CLOSED_LIMIT) });
}

function takeClosed(store, spaceId) {
  const all = shared(store) ?? {};
  const stack = all[spaceId] ?? [];
  if (!stack.length) {
    return null;
  }
  setShared(store, { ...all, [spaceId]: stack.slice(0, -1) });
  return stack[stack.length - 1];
}

export function reopenClosedEditorTab() {
  const space = spaces().find((candidate) => candidate.active);
  const entry = space ? takeClosed(EDITOR_CLOSED_KEY, space.id) : null;
  if (!entry) {
    return false;
  }
  openInEditor(entry.mod, entry.value, entry.name, space.id, false);
  return true;
}

// Reopens the space's last closed terminal where it ran. Claude Code resumes its conversation; without a known
// session it opens Claude Code's own resume picker.
export function reopenClosedTerminal() {
  const space = spaces().find((candidate) => candidate.active);
  const entry = space ? takeClosed(TERMINALS_CLOSED_KEY, space.id) : null;
  if (!entry) {
    return false;
  }
  const claude = entry.app === CLAUDE_APP || entry.program === "claude";
  let argv = null;
  if (claude) {
    argv = ["claude", "--resume", ...(entry.session?.id ? [entry.session.id] : [])];
  } else if (!entry.shell && entry.program && !UNKNOWN_PROGRAMS.includes(entry.program)) {
    argv = [entry.program];
  }
  const folder = (claude && entry.session?.cwd) || entry.cwd;
  run("tab.new", { space: space.id, ...(entry.tabName ? { name: entry.tabName } : {}), ...(folder ? { folder } : {}), ...(argv ? { argv } : {}) });
  return true;
}

let liveTerminals = null;
const claudeSessions = new Map();
let sessionsReadAt = 0;

// Every terminal that leaves its pane for good (its ×, Ctrl+W, the Running view, its program exiting) is
// remembered with what reopening it needs. The activity mod calls this on its timer, with syncEditorLayout.
export function trackClosedTerminals() {
  const now = Date.now();
  const tabs = new Map(spaces().flatMap((space) => (space.tabs ?? []).map((tab) => [tab.id, { space, tab }])));
  const current = new Map();
  for (const pane of panes()) {
    const where = pane.terminal ? tabs.get(pane.tab) : null;
    if (where) {
      current.set(pane.terminal, {
        space: where.space.id, cwd: pane.cwd, app: pane.app, program: pane.program?.key ?? null,
        shell: Boolean(pane.program?.shell), tabName: where.tab.named ? where.tab.name : null,
      });
    }
  }
  const next = new Map(current);
  if (liveTerminals) {
    const running = new Set(terminals().map((terminal) => terminal.address));
    for (const [address, info] of liveTerminals) {
      if (current.has(address)) {
        continue;
      }
      // Out of its pane but still running (parked, or still ending): decided on a later tick.
      if (running.has(address)) {
        next.set(address, info);
      } else {
        rememberClosed(TERMINALS_CLOSED_KEY, info.space, { ...info, session: claudeSessions.get(address) ?? null, at: now });
      }
    }
  }
  for (const address of [...claudeSessions.keys()]) {
    if (!next.has(address)) {
      claudeSessions.delete(address);
    }
  }
  liveTerminals = next;
  if (now - sessionsReadAt > SESSIONS_READ_MS) {
    sessionsReadAt = now;
    readClaudeSessions([...current].filter(([, info]) => info.app === CLAUDE_APP).map(([address]) => address));
  }
}

// claude-status's statusline keeps each Herdr terminal's last Claude Code input (session id included) and
// deletes it when the terminal ends, so the id is read while the terminal lives.
async function readClaudeSessions(addresses) {
  for (const address of addresses) {
    const text = await readTextFile(`${appHome()}/claude-status/sessions/${address}.json`).catch(() => null);
    try {
      const input = JSON.parse(text ?? "null")?.input;
      if (input?.session_id) {
        claudeSessions.set(address, { id: input.session_id, cwd: input.workspace?.project_dir ?? input.cwd ?? null });
      }
    } catch {
      // Caught mid-write: the next read gets it.
    }
  }
}

// Closing a file's last tab (in any space) throws its unsaved edits away.
function forgetUnsaved(closing) {
  const stillOpen = Object.values(shared(EDITOR_KEY) ?? {}).some((state) => state.tabs?.some((tab) => tab.key === closing.key));
  if (stillOpen) {
    return;
  }
  const mark = fileMark(closing.value);
  for (const store of [DRAFTS_KEY, DIRTY_KEY]) {
    const all = shared(store) ?? {};
    if (mark in all) {
      const rest = { ...all };
      delete rest[mark];
      setShared(store, rest);
    }
  }
}

// Per space, the editor card shows while it has tabs and the terminals card while the space runs something
// (or the editor is empty). Herdr's show/hide is per layout, so this re-applies them as spaces change.
export function syncEditorLayout() {
  const root = layout();
  const editorCard = nodeById(root, EDITOR_CARD);
  const terminalsCard = nodeById(root, TERMINALS_CARD);
  const space = spaces().find((candidate) => candidate.active);
  if (!editorCard || !terminalsCard || !space) {
    return;
  }
  const all = panes();
  const state = editorState(space.id);
  const tab = state.tabs.find((candidate) => candidate.id === state.active) ?? state.tabs[0] ?? null;
  const path = tab ? viewerPath(tab.mod) : null;
  if (path) {
    const shown = (shared(viewKey(tab.mod)) ?? {})[space.id];
    if (state.active !== tab.id || !shown || viewerIdentity(tab.mod, shown) !== tab.key) {
      activateEditorTab(space.id, tab);
    } else {
      showViewerBlock(path);
    }
  } else {
    if (!editorCard.hidden) {
      run("layout.hide", { id: EDITOR_CARD });
    }
    // A hidden editor holds no keyboard, whatever its unmounted copies last published.
    for (const key of [EDITOR_KEYBOARD_KEY, STRIP_KEYBOARD_KEY]) {
      if (shared(key)) {
        setShared(key, false);
      }
    }
  }
  const running = (space.tabs ?? []).some((candidate) => !isEmptyEditorTab(candidate.id, all, EMPTY_MOD));
  const terminalsShown = running || !path;
  if (terminalsShown === Boolean(terminalsCard.hidden)) {
    run(terminalsShown ? "layout.show" : "layout.hide", { id: TERMINALS_CARD });
  }
  keepAnchors(all);
}

// Herdr closes a space with its last tab, so a space with files open keeps a settled empty tab:
// when its last agent exits, the space stays and the editor takes the window.
function keepAnchors(all) {
  const now = Date.now();
  for (const space of spaces()) {
    if (!editorState(space.id).tabs.length) {
      continue;
    }
    const empties = (space.tabs ?? []).filter((tab) => isEmptyEditorTab(tab.id, all, EMPTY_MOD));
    if (!empties.length) {
      if (now - (anchorAsked.get(space.id) ?? 0) > ANCHOR_RETRY_MS) {
        anchorAsked.set(space.id, now);
        run("tab.new", { space: space.id, name: "Welcome", mod: EMPTY_MOD, focus: false });
      }
      continue;
    }
    empties.filter((tab) => !tab.active && !tab.settled).forEach((tab) => run("tab.settle", { id: tab.id }));
  }
}

// Tabs you kept (double-click a preview in herdr-vscode-tabs) hold their own file and are never reused.
// shared("herdr-vscode.tabs.kept") = { [tabId]: { mod, value } }.
export const keptTabs = () => shared(KEPT_TABS_KEY) ?? {};

export function viewerTab(mod, spaceId) {
  const space = spaces().find((candidate) => candidate.id === spaceId);
  const tabIds = new Set((space?.tabs ?? []).map((tab) => tab.id));
  const kept = keptTabs();
  return panes().find((pane) => pane.mod === mod && tabIds.has(pane.tab) && !kept[pane.tab])?.tab ?? null;
}

export const isPreviewTab = (tabId, mod) => PREVIEW_MODS.includes(mod) && !keptTabs()[tabId];

// Quick Open's "recently opened": every local file previewed, from anywhere.
function rememberRecentFile(value) {
  const rest = (shared(RECENT_FILES_KEY) ?? []).filter((recent) => !(recent?.root?.path === value.root && recent.rel === value.rel));
  const entry = { root: { name: value.root.split("/").pop(), path: value.root }, rel: value.rel };
  setShared(RECENT_FILES_KEY, [entry, ...rest].slice(0, MAX_RECENT_FILES));
}

export function showInViewer(mod, value, name, { keep = false } = {}) {
  const space = spaces().find((candidate) => candidate.active);
  if (!space) {
    return;
  }
  if (mod === FILES_MOD && value?.root && value.rel && !value.on) {
    rememberRecentFile(value);
  }
  if (viewerPath(mod)) {
    openInEditor(mod, value, name, space.id, !keep);
    return;
  }
  const key = viewKey(mod);
  const all = shared(key) ?? {};
  const previous = all[space.id];
  setShared(key, { ...all, [space.id]: { ...value, at: Date.now(), opening: previous?.opening ?? 0 } });
  const tab = viewerTab(mod, space.id);
  if (tab) {
    run("tab.rename", { id: tab, name });
    run("tab.select", { id: tab });
    return;
  }
  // A tab asked for a moment ago may not be listed yet: don't open a second one.
  if (previous?.opening && Date.now() - previous.opening < PENDING_MS) {
    return;
  }
  const now = shared(key) ?? {};
  setShared(key, { ...now, [space.id]: { ...now[space.id], opening: Date.now() } });
  run("tab.new", { space: space.id, name, mod, props: { mode: "view", space: space.id } });
}

export const viewerValue = (mod, spaceId) => (shared(viewKey(mod)) ?? {})[spaceId] ?? null;
