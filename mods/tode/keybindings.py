#!/usr/bin/env python3
"""Adds to tode's VS Code keybindings the ones Herdr's own terminal keys need.

Herdr's `terminal` key section rewrites three keys for every terminal, in every layout, into
what shells expect: Ctrl+Left -> ESC b, Ctrl+Right -> ESC f, Ctrl+Backspace -> 0x17. VS Code
reads those as Alt+B, Alt+F and Ctrl+W: the word jumps do nothing and Ctrl+Backspace closes the
editor tab. Ctrl+W can't mean both things, so in text it deletes the word and closing a tab
moves to Ctrl+F4, which the mod's key router sends for Herdr's Ctrl+W.

launch.sh runs this before every start, because a tode window reads its keybindings once, when
it opens. tode rewrites the file on each start and keeps the entries that aren't its own.
"""
import json
import os
from pathlib import Path

WANTED = [
    {"key": "alt+b", "command": "cursorWordLeft", "when": "textInputFocus"},
    {"key": "alt+f", "command": "cursorWordRight", "when": "textInputFocus"},
    {"key": "ctrl+w", "command": "deleteWordLeft", "when": "textInputFocus && !editorReadonly"},
    {"key": "ctrl+f4", "command": "workbench.action.closeActiveEditor"},
]


def main():
    data_home = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    path = Path(data_home) / "tode" / "vscode" / "user-data" / "User" / "keybindings.json"
    header, entries = "// ", []
    if path.exists():
        text = path.read_text()
        first, _, rest = text.partition("\n")
        if first.lstrip().startswith("//"):
            header, text = first, rest
        try:
            entries = json.loads(text)
        except ValueError:
            # Hand-edited with comments: leave it to its owner.
            return
        if not isinstance(entries, list):
            return
    missing = [entry for entry in WANTED if entry not in entries]
    if not missing:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.herdr-tmp")
    temporary.write_text(header + "\n" + json.dumps(entries + missing, indent=2) + "\n")
    temporary.replace(path)


if __name__ == "__main__":
    main()
