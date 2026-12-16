#!/usr/bin/env python3
"""Copies the herdr-tode layout, and what it needs, from a live Herdr home into this repository.

Run it after changing the setup in ~/.config/herdr-app, then review `git diff` and commit.
Files outside the Herdr home (external/) are not exported; copy those by hand. Of keys.json only
the bindings this layout needs are taken.
"""
import argparse
import json
import os
import shutil
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LAYOUT = "herdr-tode"
# Mods that are neither shipped with Herdr nor part of the herdr-vscode family.
OWN_MODS = ["tode", "claude-resume", "claude-alerts", "claude-status", "herdr-notes"]
FAMILY_PREFIX = "herdr-vscode-"
# Themes that Herdr does not ship itself.
THEMES = ["herdr-vscode-dark-modern", "herdr-vscode-dark-plus", "herdr-vscode-light-modern", "one-monokai"]
# Herdr writes these into every mod folder on start.
GENERATED = {"gpui-kit.d.ts", "jsconfig.json"}
EMPTY_TODE = {"mod": "tode", "props": {"part": "empty"}}
PANEL_BODY = {"mod": "herdr-vscode-panel", "props": {"view": "problems"}}


def wanted(path: Path) -> bool:
    return not (path.name in GENERATED or path.name.startswith(".") or "node_modules" in path.parts)


def copy_tree(source: Path, target: Path) -> int:
    if target.exists():
        shutil.rmtree(target)
    count = 0
    for file in sorted(source.rglob("*")):
        relative = file.relative_to(source)
        if not file.is_file() or not wanted(relative):
            continue
        destination = target / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(file, destination)
        count += 1
    return count


def find(node, node_id):
    if node.get("id") == node_id:
        return node
    for child in node.get("children", []):
        hit = find(child, node_id)
        if hit:
            return hit
    return None


def resting_layout(tree: dict) -> dict:
    """The layout as it is with no tode open and the bottom panel closed.

    The tode and panel mods rewrite a few nodes while they run (which terminal a block shows,
    what is hidden for the shown space), and Herdr saves that into the file. Terminal addresses
    mean nothing on another machine.
    """
    find(tree, "tode-card")["hidden"] = True
    find(tree, "tode-toggle").pop("hidden", None)
    find(tree, "tode-term")["content"] = EMPTY_TODE
    find(tree, "term")["content"] = PANEL_BODY
    find(tree, "bottom")["hidden"] = True
    return tree


def layout_keys(keys: dict) -> dict:
    """What someone else's keys.json needs for this layout, and nothing personal.

    Herdr lets the `terminal` section win over a layout's, so a key the layout binds only
    reaches terminal programs if `terminal` hands it back to them.
    """
    section = f"layout:{LAYOUT}"
    own = keys[section]
    handed_back = {key: "terminal" for key, action in keys.get("terminal", {}).items() if action == "terminal" and key in own}
    return {"terminal": handed_back, section: own}


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--home", type=Path, default=Path(os.environ.get("HERDR_APP_HOME") or Path.home() / ".config" / "herdr-app"))
    home = parser.parse_args().home

    mods = OWN_MODS + sorted(p.name for p in (home / "mods").iterdir() if p.name.startswith(FAMILY_PREFIX))
    for name in mods:
        print(f"mods/{name}: {copy_tree(home / 'mods' / name, REPO / 'mods' / name)} files")

    (REPO / "layouts").mkdir(exist_ok=True)
    tree = resting_layout(json.loads((home / "layouts" / f"{LAYOUT}.json").read_text()))
    (REPO / "layouts" / f"{LAYOUT}.json").write_text(json.dumps(tree, indent=2) + "\n")
    shutil.copy2(home / "layouts" / f"{LAYOUT}.svg", REPO / "layouts" / f"{LAYOUT}.svg")
    print(f"layouts/{LAYOUT}.json, .svg")

    (REPO / "themes").mkdir(exist_ok=True)
    for name in THEMES:
        shutil.copy2(home / "themes" / f"{name}.json", REPO / "themes" / f"{name}.json")
    print(f"themes: {len(THEMES)}")

    (REPO / "keys.json").write_text(json.dumps(layout_keys(json.loads((home / "keys.json").read_text())), indent=2) + "\n")
    print("keys.json")


if __name__ == "__main__":
    main()
