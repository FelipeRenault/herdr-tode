# Herdr + tode

A Herdr layout where every space has a real editor beside its agents: tode (VS Code drawn in a
terminal with Kitty graphics). The left column always shows spaces, projects, agents and tasks;
the editor opens in the space's folder and Ctrl-clicked file paths open in it at their line.

![Herdr + tode](preview.png)

## What you see

Top to bottom: a 38px title bar, the body, a 24px status bar. The body is a row.

- **Left column** (300px, 200 to 640): four cards on `chrome`, 1px `raised` border, radius 12,
  6px apart. Spaces (170px), Projects (takes the rest), Agents (200px), Tasks and Notes (300px).
- **Work area**: a row of two cards on `background`, radius 12, 6px apart, equal weights.
  - The tode card (hidden until the space has a tode): a 29px bar with a file icon, "tode", the
    folder in `dim` and a close button; under it the tode terminal with 4px padding.
  - The agents card: a 29px row with a 30px tode button and the tab bar, 24px breadcrumbs, the
    shown tab's panes, and a 58px strip with Claude Code's context, limits and cost.
- **Bottom panel** (260px, closed at first): Problems, Terminal, Ports.

Theme: `atom-one-dark` in dark, `herdr-vscode-light-modern` in light. Terminal padding 10 by 12.

## How it behaves

- A space without a tode shows only the agents card, across the row, with the tode button at the
  left of its tab bar. Opening tode shows the tode card and hides the button; both cards share
  the row.
- Closing the last agent of a space that has a tode leaves the space open and gives tode the
  whole row. The agents card comes back with the next tab.
- Switching spaces switches the tode shown; each space has its own, in its own folder.
- Ctrl-click on a file path in any terminal opens the file in that space's tode, at the line and
  column of the link; it starts tode if the space has none. Folders, missing paths, PDFs,
  archives and media keep Herdr's own opener.
- The close button ends that space's tode at once. If tode fails to start, a toast shows the last
  lines it printed.
- Keys VS Code and Herdr both use go to tode while it has the keyboard and do their Herdr action
  otherwise: ctrl-p, ctrl-shift-e, ctrl-shift-g (these three open or focus tode from anywhere),
  ctrl-w, ctrl-shift-t, ctrl-shift-o, ctrl-\, ctrl-shift-k, ctrl-pageup, ctrl-pagedown, alt-up,
  alt-down, alt-left, alt-right, f2.
- Agent statuses look as the shipped `agents` and `spaces` mods draw them.

## Built from

Layout `layouts/herdr-tode.json`: root column of `titlebar`, `body`, `status`, and four 0px
blocks (`activity`, `tode`, `claude-resume`, `claude-alerts`) that only run their mods.
`body` is a row of `sidebar` (column: `spaces`, `projects`, `agents`, `herdr-notes`) and `work`
(column: `work-row`, `bottom`). `work-row` is a row of `tode-card` (column: `tode-head`,
`tode-term`) and `terminals-card` (column: `tabs-row` = `tode-toggle` + `tabs`, `breadcrumbs`,
`main` = `{tab: "active"}` with a `pane` header, `claude-strip`). Root `link_handlers: ["tode"]`.

Mod `tode`, one folder, parts by `props.part`:

- no part: the controller. Every 300 ms it takes stock of the terminals labelled
  `herdr-tode.space=<space id>`, sets `tode-term`'s content to `{terminal}` or to the `empty`
  part with `layout.set`, shows and hides `tode-card`, `terminals-card` and `tode-toggle` for the
  shown space, and keeps one settled tab (`part: "anchor"`, named "Welcome") in each space that
  has a tode. It serves requests from `shared("tode.inbox")` and commands from `nextCommand()`:
  `open`, `close`, `key-<id>`.
- `head`, `toggle`, `empty`, `anchor`: the bar, the button, the placeholder, the anchor's pane.
- `link.js`: `handleLink` posts `{kind: "open", space, path, line, column}` to the inbox.
- `launch.sh`: started with `hc run --bg --label herdr-tode.space=<id> --cwd <folder> -- sh
  launch.sh [-g path:line:col]`; waits for the terminal's first resize, sets
  `PIXEL_SKIP_GRAPHICS_CHECK=1` and `TERMINAL_BROWSER_PRESENT=animation`, runs `keybindings.py`,
  then execs tode.
- `keybindings.py`: adds four bindings to tode's VS Code `keybindings.json`.

A file reaches a running window with `TODE_IPC=<socket> tode -g path:line:col`; the socket is the
one that appeared in `~/.local/state/tode/ipc/` after that window was started.

Other mods: shipped `spaces`, `agents`, `pane`; `herdr-vscode-titlebar`, `-projects`, `-tabs`,
`-panel`, `-status`, `-activity` on screen and the rest of that family for what they open;
`claude-status` (`part: "strip"`), `herdr-notes`, `claude-resume`, `claude-alerts`.

Commands used by `tode`: `layout.set`, `layout.show`, `layout.hide`, `pane.focus`,
`terminal.kill`, `terminal.send_key`, `tab.new`, `tab.settle`, `tab.close`, and whatever a
routed key does outside tode (`pane.split`, `pane.go`, `tab.next`, `tab.prev`, `tab.rename`,
`agent.next`, `agent.prev`, `mod.open`, `herdr-vscode-activity.closeTerminal` and
`.reopenTerminal`). Programs: `hc`, `sh`, `kill`, `python3`, `tode`.

`keys.json` has a `layout:herdr-tode` section that binds the routed keys to `tode.key-<id>`,
`ctrl-t` to a new Claude Code tab, `ctrl-shift-y` to the Tasks card, and the bottom panel and tab
switcher to herdr-vscode's commands; its `terminal` section hands `ctrl-e` and `ctrl-j` back to
terminal programs, since the layout binds them.

Beyond `layouts/` and `mods/`, an install needs:

- the four files of `themes/` in the home's `themes/` (the layout's light theme is one of them);
- the bindings of `keys.json` merged into the person's, keeping any key they already bound;
- the files under `external/config` and `external/state`, created in `~/.config` and
  `~/.local/state` only where missing: without `herdr-vscode/settings.json` the bottom panel
  opens on start, and without the project-manager file the Projects card is empty;
- Claude Code's `statusLine` pointed at `mods/claude-status/statusline.sh`, when it has none;
- tode itself (`curl -fsSL https://tode.sh/install | bash`).

`install.py` does all of it except installing tode, and moves whatever it replaces to
`~/.local/state/herdr-tode/backups/`.

## Watch out

- tode's window is Chromium. On Ubuntu 24.04 it needs the AppArmor profile that pixel's
  `scripts/apparmor.sh` installs, or it ends with "could not open the tode window".
- A terminal from `hc run --bg` has no view and a 200x120 grid until a block shows it. tode
  started before that draws for the wrong size, and its graphics probe fails.
- Without `TERMINAL_BROWSER_PRESENT=animation` tode deletes and resends the whole picture on
  every change, and Herdr draws the gap: the editor blinks.
- Herdr removes a `{terminal}` block from the layout when its terminal ends. The controller
  swaps the content away before it kills a tode, and puts the block back if it is gone.
- The layout is exactly 16 levels deep as a `layout.set` argument, the most a mod may pass. A
  wrapper on the path to `main`'s pane header or to `tabs` breaks every `layout.set` from a mod.
- `keys.json`'s `terminal` section wins over `layout:<name>`: ctrl-left, ctrl-right and
  ctrl-backspace reach tode as alt-b, alt-f and ctrl-w whatever the layout binds. That is what
  `keybindings.py` answers on tode's side, and why ctrl-w is routed as ctrl-f4.
- A tode window reads its keybindings once, when it opens.
- tode has no window id. Two windows started at the same moment could be told apart wrongly, so
  the controller starts one at a time.
- While the Herdr window is not visible the app sizes and draws nothing; a tode opened then looks
  zoomed until the window is seen.
- `herdr-vscode-activity` must stay in the layout (0px): ctrl-w and ctrl-shift-t outside tode,
  and the bottom panel's toggle, are its commands.

## Done when

- `python3 install.py` on a home that Herdr has started once ends with every mod passing
  `herdr-app check`, and running it again reports nothing to do.
- With the layout shown, `herdr-app status` lists no errors.
- `herdr-app do tode.open` shows the tode card beside the agents within a few seconds, with VS
  Code drawn in it and the space's folder in the bar; `herdr-app do tode.close` hides it.
- Ctrl-click on `path/to/file:12:3` in an agent's terminal opens that file in the space's tode
  with the cursor on line 12, column 3.
- Closing the only agent tab of a space with a tode leaves tode across the whole row.
- Pressing keys in tode does not make the picture blink.
- `sh tests/run.sh` passes.
