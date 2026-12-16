# Credits

This repository vendors three sets of Herdr mods written by other people, as they were adapted on
the machine this layout comes from. Each stays under its own license; the license texts are in
[`licenses/`](licenses/).

| Mods | From | Version | License |
|---|---|---|---|
| `mods/herdr-vscode-*` (17 folders), `themes/herdr-vscode-*.json`, `themes/one-monokai.json` | [barnuri/herdr-vscode](https://github.com/barnuri/herdr-vscode) | commit `86f4759` (2026-11-18) | MIT, `licenses/herdr-vscode.LICENSE` |
| `mods/claude-status` | [ozcberkay/herdr-coban](https://github.com/ozcberkay/herdr-coban) | commit `11f42e1` (2026-11-09) | Apache-2.0, `licenses/herdr-coban.LICENSE` |
| `mods/herdr-notes` | [pedrohb88/herdr-mods](https://github.com/pedrohb88/herdr-mods), then named herdr-notes | commit `4d23ca2` (2026-11-11) | MIT, `licenses/herdr-notes.LICENSE` |

`mods/herdr-vscode-files/fonts/Geist-Italic.ttf` is from
[vercel/geist-font](https://github.com/vercel/geist-font) v1.9.2 (SIL Open Font License; the text
is next to the file).

The mods `tode`, `claude-resume` and `claude-alerts`, the layout, the installer, the tools, the
tests and the demo were written for this setup and are under the MIT license in
[`LICENSE`](LICENSE). The three sets above keep their own licenses, local changes included.

## What was changed

### herdr-notes

Nothing: the three files are the upstream ones.

### claude-status

- `main.js` was changed to offer a third part, `strip`, and a picker popup.
- `strip.js`, `picker.js`, `switch.js` and `screen.js` are additions: limits and session in two
  short lines for a wide, low block, with model and effort lists that switch only that agent's
  session.
- `data.js`, `limits.js`, `session.js`, `statusline.sh` and `mod.json` are the upstream files.

### herdr-vscode

The upstream package targets macOS and its own layout. The copies here differ in:

- **Linux**: logs go to `~/.local/state/herdr-vscode/logs`; the trash is `gio trash`, reveal and
  open are `xdg-open`, copy is `wl-copy`; shortcuts and their labels use Ctrl instead of Cmd.
- **Confirmation** before git push, pull, sync and publish.
- **Editor**: files open in an editor card with its own tab strip per space (preview tabs,
  unsaved drafts per file, sideways scrolling, an italic face for preview tabs); a space with
  open files keeps a settled "Welcome" tab so it outlives its last agent; a double click in the
  Explorer keeps the file; opening at a line reaches the code editor.
- **Tabs**: the wheel over the tab bar scrolls it instead of switching tabs; a middle click
  closes a tab; Ctrl+W closes whichever side has the keyboard and Ctrl+Shift+T reopens the last
  tab closed there (a Claude Code terminal resumes its conversation).
- **Search**: works outside a git repository; a click on a file row opens its first match;
  paths inside virtual lists are plain text, since handlers there blank the list.
- **Explorer**: a virtual list, so folders with thousands of entries render.
- **Projects**: opening a project starts Claude Code in it.
- **Panel**: the bottom panel puts its body block back when Herdr removes it (which it does when
  the shown shell exits).
- `herdr-vscode-empty` is installed from the upstream repository's `mods/` folder, where it is
  missing from the packaged layout.

In the herdr-tode layout only part of the family is on screen (title bar, Projects, tab bar and
breadcrumbs, bottom panel, status bar) and `herdr-vscode-activity` runs in a 0px block for its
commands and timers. The whole family is installed because its mods open one another.
