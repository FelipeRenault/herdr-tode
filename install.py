#!/usr/bin/env python3
"""Installs the herdr-tode layout into a Herdr home. See README.md.

Whatever a step replaces is first moved to a backup folder, and files outside the Herdr home
(external/) are only created, never replaced. Running it again changes nothing.
"""
import argparse
import filecmp
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent
LAYOUT = "herdr-tode"
# Herdr writes these into every mod folder on start.
GENERATED = {"gpui-kit.d.ts", "jsconfig.json"}
TODE_INSTALL = "curl -fsSL https://tode.sh/install | bash"
# Where the folders under external/ belong, relative to the user's home.
EXTERNAL_ROOTS = {"config": ".config", "state": ".local/state"}
USERNS_SWITCH = Path("/proc/sys/kernel/apparmor_restrict_unprivileged_userns")


def wanted(relative: Path) -> bool:
    return not (relative.name in GENERATED or relative.name.startswith("."))


def tree_files(root: Path) -> set:
    return {file.relative_to(root) for file in root.rglob("*") if file.is_file() and wanted(file.relative_to(root))}


def same_tree(source: Path, target: Path) -> bool:
    if not target.is_dir():
        return False
    files = tree_files(source)
    return files == tree_files(target) and all(filecmp.cmp(source / f, target / f, shallow=False) for f in files)


def read_json(path: Path):
    return json.loads(path.read_text())


class Installer:
    def __init__(self, args):
        self.home = args.home.expanduser()
        self.user_home = Path.home()
        self.dry_run = args.dry_run
        self.keys = args.keys
        self.check = not args.no_check
        self.switch = not args.no_switch
        state_home = Path(os.environ.get("XDG_STATE_HOME") or self.user_home / ".local" / "state")
        self.backups = state_home / "herdr-tode" / "backups" / time.strftime("%Y%m%d-%H%M%S")
        self.changed = 0
        self.notes = []

    def say(self, status: str, what: str):
        print(f"  {status:<10} {what}")

    def note(self, text: str):
        self.notes.append(text)

    def back_up(self, path: Path, label: str):
        target = self.backups / label
        if not self.dry_run:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(path), str(target))

    def write(self, path: Path, text: str):
        if not self.dry_run:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)

    def install_tree(self, source: Path, target: Path, label: str):
        if same_tree(source, target):
            return self.say("unchanged", label)
        existed = target.exists()
        if existed:
            self.back_up(target, label)
        if not self.dry_run:
            shutil.copytree(source, target, ignore=shutil.ignore_patterns(*GENERATED, ".*"))
        self.changed += 1
        self.say("replaced" if existed else "installed", label)

    def install_file(self, source: Path, target: Path, label: str, replace: bool = True):
        existed = target.exists()
        if existed:
            if filecmp.cmp(source, target, shallow=False):
                return self.say("unchanged", label)
            if not replace:
                return self.say("kept yours", label)
            self.back_up(target, label)
        if not self.dry_run:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        self.changed += 1
        self.say("replaced" if existed else "installed", label)

    def herdr_files(self):
        print("Herdr home:", self.home)
        for mod in sorted(p for p in (REPO / "mods").iterdir() if p.is_dir()):
            self.install_tree(mod, self.home / "mods" / mod.name, f"mods/{mod.name}")
        for file in sorted((REPO / "layouts").iterdir()):
            self.install_file(file, self.home / "layouts" / file.name, f"layouts/{file.name}")
        for file in sorted((REPO / "themes").iterdir()):
            self.install_file(file, self.home / "themes" / file.name, f"themes/{file.name}")
        # settings.json is the person's: zoom, sounds, fonts. Only a home without one gets ours.
        self.install_file(REPO / "settings.json", self.home / "settings.json", "settings.json", replace=False)

    def keys_file(self):
        ours, target = REPO / "keys.json", self.home / "keys.json"
        if self.keys == "skip":
            return self.say("skipped", "keys.json")
        if self.keys == "replace" or not target.exists():
            return self.install_file(ours, target, "keys.json")
        mine, theirs = read_json(ours), read_json(target)
        added, clashes = 0, []
        for section, bindings in mine.items():
            have = theirs.setdefault(section, {})
            for key, action in bindings.items():
                if key not in have:
                    have[key] = action
                    added += 1
                elif have[key] != action:
                    clashes.append(f"{section} {key}")
        if clashes:
            self.note("keys.json kept your binding for: " + ", ".join(clashes))
        if not added:
            return self.say("unchanged", "keys.json (merge)")
        if not self.dry_run:
            self.backups.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, self.backups / "keys.json")
        self.write(target, json.dumps(theirs, indent=2) + "\n")
        self.changed += 1
        self.say("merged", f"keys.json (+{added} bindings)")

    def external_files(self):
        print("Outside the Herdr home (created only where missing):")
        for folder, destination in EXTERNAL_ROOTS.items():
            root = REPO / "external" / folder
            for file in sorted(f for f in root.rglob("*") if f.is_file()):
                relative = Path(destination) / file.relative_to(root)
                self.install_file(file, self.user_home / relative, f"~/{relative}", replace=False)

    def status_line(self):
        """Points Claude Code's status line at claude-status, which feeds the strip under the agents."""
        settings = self.user_home / ".claude" / "settings.json"
        label = "~/.claude/settings.json statusLine"
        if not settings.parent.is_dir():
            self.note("Claude Code has no ~/.claude yet: run the installer again after its first start, for the usage strip.")
            return self.say("skipped", label)
        try:
            shown = "~/" + str(self.home.relative_to(self.user_home))
        except ValueError:
            shown = str(self.home)
        wanted_line = {"type": "command", "command": f"sh {shown}/mods/claude-status/statusline.sh"}
        current = read_json(settings) if settings.exists() else {}
        if current.get("statusLine") == wanted_line:
            return self.say("unchanged", label)
        if "statusLine" in current:
            self.note(f"Claude Code already has another statusLine; the usage strip needs: {json.dumps(wanted_line)}")
            return self.say("kept yours", label)
        if settings.exists() and not self.dry_run:
            self.backups.mkdir(parents=True, exist_ok=True)
            shutil.copy2(settings, self.backups / "claude-settings.json")
        self.write(settings, json.dumps({**current, "statusLine": wanted_line}, indent=2) + "\n")
        self.changed += 1
        self.say("set", label)

    def requirements(self):
        print("Programs:")
        local_tode = self.user_home / ".local/bin/tode"
        tode = shutil.which("tode") or (str(local_tode) if local_tode.exists() else None)
        needs = [
            ("herdr-app", shutil.which("herdr-app"), "the Herdr desktop app (herdr.dev)"),
            ("hc", shutil.which("hc"), "herdr-core, installed with Herdr"),
            ("claude", shutil.which("claude"), "Claude Code: new tabs and projects open it"),
            ("tode", tode, f"the editor: {TODE_INSTALL}"),
            ("wl-copy", shutil.which("wl-copy"), "copy actions of the herdr-vscode mods (apt install wl-clipboard)"),
            ("gio", shutil.which("gio"), "moving files to the trash from the herdr-vscode mods"),
        ]
        for name, found, why in needs:
            self.say("found" if found else "MISSING", f"{name}" if found else f"{name}: {why}")
        if tode:
            self.sandbox_hint()

    def sandbox_hint(self):
        """tode's window is Chromium, whose sandbox Ubuntu 24.04+ only allows with an AppArmor profile."""
        if not USERNS_SWITCH.exists() or USERNS_SWITCH.read_text().strip() != "1":
            return
        root = Path(os.environ.get("TODE_INSTALL_ROOT") or self.user_home / ".local/lib/tode")
        pixel = root / "node_modules/@zenbu-labs/pixel"
        binary = pixel / "electron/dist/pixel"
        if not binary.exists():
            return
        profile = "pixel-" + hashlib.sha256(str(binary.resolve()).encode()).hexdigest()[:12]
        if Path("/etc/apparmor.d", profile).exists():
            return
        self.note(f"tode can't open its window until this is run once (asks for sudo):\n      bash {pixel}/scripts/apparmor.sh {binary}")

    def herdr(self, *command) -> subprocess.CompletedProcess:
        return subprocess.run(["herdr-app", *command], capture_output=True, text=True, env={**os.environ, "HERDR_APP_HOME": str(self.home)})

    def check_mods(self):
        if not self.check or self.dry_run or not shutil.which("herdr-app"):
            return
        print("Checking the mods with herdr-app:")
        failed = [mod.name for mod in sorted((REPO / "mods").iterdir()) if self.herdr("check", str(self.home / "mods" / mod.name)).returncode != 0]
        self.say("FAILED" if failed else "passed", ", ".join(failed) if failed else "every mod loads")
        if failed:
            self.note("Some mods did not load on this Herdr version: herdr-app check <home>/mods/<name> says why.")

    def show_layout(self):
        if self.dry_run or not shutil.which("herdr-app"):
            return
        running = self.herdr("status").returncode == 0
        if running and self.switch:
            done = self.herdr("do", "layout.switch", "--name", LAYOUT).returncode == 0
            self.say("shown" if done else "FAILED", f"layout {LAYOUT}")
        else:
            self.note('Pick the layout "Herdr + tode" in Herdr (ctrl-shift-l cycles through the layouts).')

    def run(self) -> int:
        if not self.home.is_dir():
            print(f"{self.home} does not exist. Start Herdr once so it creates its home, then run this again.", file=sys.stderr)
            return 1
        self.herdr_files()
        self.keys_file()
        self.external_files()
        self.status_line()
        self.requirements()
        self.check_mods()
        self.show_layout()
        print()
        if self.dry_run:
            print("Dry run: nothing was written.")
        elif self.changed:
            print(f"Done: {self.changed} items written." + (f" What they replaced is in {self.backups}" if self.backups.exists() else ""))
        else:
            print("Nothing to do: this home already matches the repository.")
        for note in self.notes:
            print(f"  - {note}")
        return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--home", type=Path, default=Path(os.environ.get("HERDR_APP_HOME") or Path.home() / ".config" / "herdr-app"), help="the Herdr home (default: $HERDR_APP_HOME or ~/.config/herdr-app)")
    parser.add_argument("--keys", choices=["replace", "merge", "skip"], default="replace", help="keys.json: take this repository's (default), only add what is missing, or leave it")
    parser.add_argument("--no-check", action="store_true", help="don't run herdr-app check on the installed mods")
    parser.add_argument("--no-switch", action="store_true", help="don't switch the running Herdr to the layout")
    parser.add_argument("--dry-run", action="store_true", help="say what would change and write nothing")
    return Installer(parser.parse_args()).run()


if __name__ == "__main__":
    sys.exit(main())
