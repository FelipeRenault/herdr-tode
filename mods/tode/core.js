// The tode mod's rules, free of Herdr imports so `node --test` can load them.

export const MOD = "tode";
export const CARD = "tode-card";
export const TERM_BLOCK = "tode-term";
export const TOGGLE_BLOCK = "tode-toggle";
export const TERMINALS_CARD = "terminals-card";
export const EMPTY_EDITOR_MOD = "herdr-vscode-empty";
// The label on a core terminal that runs a space's tode; its value is the space id.
export const SPACE_LABEL = "herdr-tode.space";
// shared: { [spaceId]: { terminal, folder, socket, startedAt } }
export const WINDOWS_KEY = "tode.windows";
// shared: [{ id, kind: "open" | "close", space, path?, line?, column?, at }], written by any copy
// and by link.js, served by the controller copy only.
export const INBOX_KEY = "tode.inbox";
export const REQUEST_TTL_MS = 30000;

const SOCKET_NAME = /^w(\d+)-(\d+)\.sock$/;
const ANCHOR_IN_RAW = /#L(\d+)(?:C(\d+))?/;
const SUFFIX_IN_RAW = /:(\d+)(?::(\d+))?$/;
const NOT_TEXT = /\.(pdf|docx?|xlsx?|pptx?|od[tsp]|zip|tar|gz|tgz|bz2|xz|7z|rar|deb|rpm|appimage|iso|mp[34]|m4[av]|mov|mkv|avi|webm|wav|flac|ogg)$/i;

export function findNode(node, id) {
  if (!node) {
    return null;
  }
  if (node.id === id) {
    return node;
  }
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) {
      return hit;
    }
  }
  return null;
}

export function withContent(tree, id, content) {
  const walk = (node) => {
    const copy = { ...node };
    if (node.id === id) {
      copy.content = content;
    }
    if (Array.isArray(node.children)) {
      copy.children = node.children.map(walk);
    }
    return copy;
  };
  return walk(tree);
}

export function withChild(tree, parentId, child) {
  const walk = (node) => {
    const copy = { ...node };
    if (Array.isArray(node.children)) {
      copy.children = node.children.map(walk);
    }
    if (node.id === parentId) {
      copy.children = [...(copy.children ?? []), child];
    }
    return copy;
  };
  return walk(tree);
}

// Herdr may write a block's content back with other key order or defaults filled in.
export function sameContent(left, right) {
  return (left?.terminal ?? null) === (right?.terminal ?? null)
    && (left?.mod ?? null) === (right?.mod ?? null)
    && (left?.props?.part ?? null) === (right?.props?.part ?? null);
}

// A space made without a folder keeps the home folder it was created in, while Herdr names it
// after where its first terminal is now: that folder is the one the person means.
export function spaceFolder(space, spacePanes, homeDir) {
  const meaningful = (folder) => Boolean(folder) && folder !== homeDir && folder !== "/";
  if (meaningful(space?.folder)) {
    return space.folder;
  }
  const first = (spacePanes ?? []).find((pane) => pane.terminal && pane.cwd);
  return first?.cwd || space?.folder || homeDir;
}

export function panesOfSpace(space, allPanes) {
  const order = (space?.tabs ?? []).map((tab) => tab.id);
  return (allPanes ?? []).filter((pane) => order.includes(pane.tab)).sort((a, b) => order.indexOf(a.tab) - order.indexOf(b.tab));
}

// Herdr reads coordinates only from plain paths; an OSC 8 `file:` link (Claude Code's) carries
// them in the destination, which it hands over untouched as `raw`.
export function linkPosition(link) {
  if (link?.line) {
    return { line: link.line, column: link.column ?? 1 };
  }
  const raw = String(link?.raw ?? "");
  const match = ANCHOR_IN_RAW.exec(raw) ?? SUFFIX_IN_RAW.exec(raw);
  return match ? { line: Number(match[1]), column: Number(match[2] ?? 1) } : null;
}

export function tildePath(path, homeDir) {
  if (!path || !homeDir) {
    return path ?? "";
  }
  return path === homeDir || path.startsWith(`${homeDir}/`) ? `~${path.slice(homeDir.length)}` : path;
}

export const gotoArg = (target) => (target.line ? `${target.path}:${target.line}:${target.column ?? 1}` : target.path);

export const opensElsewhere = (path) => NOT_TEXT.test(String(path ?? ""));

export function parseSocket(path) {
  const match = SOCKET_NAME.exec(String(path).split("/").pop());
  return match ? { path, pid: Number(match[1]), at: Number(match[2]) } : null;
}

// tode names a window's socket after its extension host's pid and start time and has no window
// id, so a window is told apart by when its socket shows up.
export function newestUnclaimed(sockets, before, claimed) {
  const taken = new Set([...(before ?? []), ...(claimed ?? [])]);
  const fresh = (sockets ?? []).map(parseSocket).filter((socket) => socket && !taken.has(socket.path));
  return fresh.sort((a, b) => b.at - a.at)[0]?.path ?? null;
}

export function onlyUnclaimedSince(sockets, claimed, since) {
  const taken = new Set(claimed ?? []);
  const fresh = (sockets ?? []).map(parseSocket).filter((socket) => socket && !taken.has(socket.path) && socket.at >= since);
  return fresh.length === 1 ? fresh[0].path : null;
}

export const freshRequests = (inbox, now) => (Array.isArray(inbox) ? inbox : []).filter((request) => now - (request?.at ?? 0) < REQUEST_TTL_MS);

export function withRequest(inbox, request, now) {
  const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return [...freshRequests(inbox, now), { ...request, id, at: now }];
}

// The tab that keeps a space open while tode is its only content: its panes are this mod's.
export function isAnchorTab(tabId, allPanes) {
  const own = (allPanes ?? []).filter((pane) => pane.tab === tabId);
  return own.length > 0 && own.every((pane) => pane.mod === MOD);
}

// A tab with nothing running in it: the anchor, or herdr-vscode's empty editor.
export function isIdleTab(tabId, allPanes) {
  const own = (allPanes ?? []).filter((pane) => pane.tab === tabId);
  return own.length > 0 && own.every((pane) => !pane.terminal && (pane.mod === MOD || pane.mod === EMPTY_EDITOR_MOD));
}

// The newest live tode terminal per space id.
export function liveBySpace(allTerminals, skip = new Set()) {
  const live = new Map();
  for (const terminal of allTerminals ?? []) {
    const space = terminal.labels?.[SPACE_LABEL];
    const local = typeof terminal.address === "string" && !terminal.address.includes("/");
    if (!space || !local || skip.has(terminal.address) || (terminal.state && terminal.state !== "live")) {
      continue;
    }
    const known = live.get(space);
    if (!known || (terminal.created_ms ?? 0) > (known.created_ms ?? 0)) {
      live.set(space, terminal);
    }
  }
  return live;
}
