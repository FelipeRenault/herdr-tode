# Herdr + tode

A layout for [Herdr](https://herdr.dev), the desktop app for terminals and coding agents, where
every space has a real editor beside its agents:
[tode](https://github.com/zenbu-labs/terminal-code), VS Code drawn inside a terminal.

![tode beside the agents](preview.png)

- **Left column**, always there: Spaces, Projects, Agents, and Tasks and Notes.
- **Work area**: the tode card and the agents card, side by side.
  - A space without tode gives the whole row to its agents.
  - Close the last agent of a space that has tode, and tode takes the whole row.
- **Under the agents**: Claude Code's context, limits and cost for the shown tab.
- **Ctrl-click a file path** in any terminal and it opens in that space's tode, at the line and
  column of the link. tode opens in the space's folder, one per space.

The title bar, the bottom panel (Problems, Terminal, Ports) and the status bar come from
[herdr-vscode](https://github.com/barnuri/herdr-vscode), which this layout is built on.

| Agents only | tode only |
|---|---|
| ![a space without tode](docs/agents-only.png) | ![a space with only tode](docs/tode-only.png) |

## Install

**With an agent (the Herdr way).** In Herdr, tell your coding agent:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/FelipeRenault/herdr-tode
```

Herdr's `AGENTS.md` tells it how to read the recipe, copy the files and check them. This layout
needs a few things beyond the layout and its mods (themes, key bindings, a few settings files);
[RECIPE.md](RECIPE.md) lists them under "Built from", and the agent can run `install.py` for all
of it.

**With the script.** With Herdr open:

```sh
git clone https://github.com/FelipeRenault/herdr-tode
cd herdr-tode
python3 install.py
```

It copies the files, adds the layout's key bindings to yours, checks every mod with
`herdr-app check` and switches to the layout. Anything it replaces is first moved to
`~/.local/state/herdr-tode/backups/`, and running it again changes nothing. `--dry-run` shows what
would change; `--skip-keys` leaves `keys.json` alone.

Either way, your own layouts stay as they were: `ctrl-shift-l` switches between them.

**Then install tode**, if you don't have it:

```sh
curl -fsSL https://tode.sh/install | bash
```

On Ubuntu 24.04 and newer, tode's window can't start until its sandbox is allowed, once, with
sudo. `install.py` prints this command when it applies:

```sh
bash ~/.local/lib/tode/node_modules/@zenbu-labs/pixel/scripts/apparmor.sh \
  ~/.local/lib/tode/node_modules/@zenbu-labs/pixel/electron/dist/pixel
```

## Requirements

- The Herdr desktop app. Built and tried on Herdr 0.1.21 with herdr-core 0.1.23.
- Linux. The herdr-vscode mods here are adapted to it (`xdg-open`, `gio`, `wl-copy`); macOS is
  untried.
- [tode](https://github.com/zenbu-labs/terminal-code), tried with 0.4.7, and `python3`.
- [Claude Code](https://claude.com/claude-code): new tabs and projects open `claude`, and the
  strip under the agents shows its usage. Other agents run in the layout too, from a shell.
- `wl-clipboard` and `gio`, for the copy and trash actions of the herdr-vscode mods.

## Keys

| | |
|---|---|
| Open tode in the space | the button left of the tab bar, `ctrl-shift-e` or `ctrl-p` |
| Open a file at its line | `ctrl-click` on the path, in any terminal |
| Close the space's tode | `×` on its bar (at once), or `ctrl-q` inside it (asks first) |
| New Claude Code agent | `ctrl-t` |
| Close the editor tab, or the agent | `ctrl-w`, whichever has the keyboard |
| Reopen the last one closed | `ctrl-shift-t` |
| Bottom panel | `` ctrl-` `` |
| Tasks and Notes | `ctrl-shift-y` |
| Left column | `ctrl-shift-b` |

While tode has the keyboard, these go to it instead of Herdr: `ctrl-p`, `ctrl-shift-e`,
`ctrl-shift-g`, `ctrl-shift-o`, `ctrl-\`, `ctrl-shift-k`, `ctrl-pageup`, `ctrl-pagedown`,
`alt-up`, `alt-down`, `alt-left`, `alt-right` and `f2`. VS Code's command palette is `f1`.

## What it changes on your computer

- **`~/.config/herdr-app/`**: `layouts/herdr-tode.json` and its preview, 22 folders in `mods/`,
  four files in `themes/`, and bindings added to `keys.json`: a `layout:herdr-tode` section, and
  `ctrl-e` and `ctrl-j` handed back to terminal programs. A key you already bound stays yours.
- **Created only if you don't have them**:
  - `~/.config/herdr/plugins/config/barnuri.project-manager/projects.json`: the Projects card
    lists the folders in `~/Projects`. Its gear opens this file.
  - `~/.config/herdr/plugins/config/barnuri.auto-update/config.json`: herdr-vscode's updater does
    not restart Herdr or update herdr-core by itself.
  - `~/.config/herdr-vscode/settings.json`: auto save off, bottom panel closed, inline diffs.
  - `~/.local/state/herdr-folders/state.json`: ask before ending a running terminal.
- **`~/.claude/settings.json`**: `statusLine` is pointed at `mods/claude-status/statusline.sh`,
  only if you have no status line. With one of your own, the usage strip stays empty.
- **tode's key bindings**: each time tode starts from this layout, four bindings are added to
  `~/.local/share/tode/vscode/user-data/User/keybindings.json` (see "Good to know").
- **Data the mods keep**: tasks and notes in `~/.herdr-notes/data.json`; what Claude Code reports
  per terminal in `~/.config/herdr-app/claude-status/`.
- **Programs the mods run**: `hc`, `tode`, `python3`, `git`, `sh`, `ps`, `kill`, `lsof`,
  `xdg-open`, `gio` and `wl-copy`; `ssh` only for workspaces on other machines. git push, pull
  and sync ask first. No mod calls the network itself.

If you already use herdr-vscode, its mods are replaced by the copies in this repository, which
differ from upstream ([CREDITS.md](CREDITS.md) says how). The script keeps yours in the backup
folder.

## Good to know

- **Editing keys inside tode.** Herdr turns `ctrl-left`, `ctrl-right` and `ctrl-backspace` into
  what shells expect, for every terminal. So that they move and delete by word in the editor
  instead of doing nothing or closing the tab, the layout adds four bindings to tode's VS Code.
  The side effect: in a tode opened outside Herdr, `ctrl-w` deletes a word and `ctrl-f4` closes
  the tab.
- **`ctrl-shift-f`** inside tode opens Herdr's terminal search, not VS Code's.
- **Switching spaces.** Herdr puts a terminal back to a default size while it is off screen, so
  a tode takes about a second to redraw when you come back to its space.
- **One tode starts at a time.** tode has no window id; the layout tells its windows apart by the
  order they appear in.
- **Files opened from the title bar's search or the Problems panel** use herdr-vscode's own
  viewer, in a Herdr tab, not tode.
- **Local spaces only.** tode does not open in spaces that live on another machine.
- **tode's sandbox.** If a tode card closes with "could not open the tode window", the AppArmor
  step above is missing.

## Uninstall

1. If `statusLine` in `~/.claude/settings.json` points at `claude-status/statusline.sh`, remove
   it first: without the script, every Claude Code response shows an error.
2. Switch to another layout (`ctrl-shift-l`).
3. In `~/.config/herdr-app/`, delete `layouts/herdr-tode.json` and `layouts/herdr-tode.svg`, the
   mod folders (`tode`, `claude-resume`, `claude-alerts`, `claude-status`, `herdr-notes` and
   every `herdr-vscode-*`) and the themes `herdr-vscode-*.json` and `one-monokai.json`, unless
   another layout of yours uses them. Remove the `layout:herdr-tode` section from `keys.json`.
4. From tode's `keybindings.json`, remove the entries for `alt+b`, `alt+f`, `ctrl+w` and
   `ctrl+f4`.
5. The files listed under "Created only if you don't have them" and `~/.herdr-notes/` can go
   too, if nothing else of yours uses them.

What the script replaced when it installed is still in `~/.local/state/herdr-tode/backups/`.

## Development

```sh
sh tests/run.sh                    # the tode mod's rules and link handler, and the installer
herdr-app check mods/tode          # load a mod once and report problems
```

[RECIPE.md](RECIPE.md) is the brief to rebuild the layout from scratch.

## Credits and license

The `herdr-vscode-*` mods are from [barnuri/herdr-vscode](https://github.com/barnuri/herdr-vscode)
(MIT), `claude-status` from [ozcberkay/herdr-coban](https://github.com/ozcberkay/herdr-coban)
(Apache-2.0) and `herdr-notes` from [pedrohb88/herdr-mods](https://github.com/pedrohb88/herdr-mods)
(MIT). They are included as adapted for this layout and keep their own licenses, in
[`licenses/`](licenses/); [CREDITS.md](CREDITS.md) says which version each comes from and what
was changed.

Everything else here is under the [MIT license](LICENSE).
