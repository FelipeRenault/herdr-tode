"""The installer against a throwaway HOME: what it writes, what it keeps, that it backs up."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
GENERATED = {"gpui-kit.d.ts", "jsconfig.json"}
THEIR_KEYS = {"global": {"ctrl-t": "tab.new", "alt-x": "app.help"}}


def files(root: Path) -> dict:
    return {
        str(file.relative_to(root)): file.read_bytes()
        for file in root.rglob("*")
        if file.is_file() and file.name not in GENERATED
    }


class InstallTest(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.home = Path(self.scratch.name)
        self.app = self.home / ".config" / "herdr-app"
        self.app.mkdir(parents=True)
        (self.app / "keys.json").write_text(json.dumps(THEIR_KEYS))

    def tearDown(self):
        self.scratch.cleanup()

    def install(self, *options):
        # HOME moves everything the installer touches into the scratch folder; without these two
        # options it would also run herdr-app against the developer's own window.
        env = {**os.environ, "HOME": str(self.home)}
        for name in ("HERDR_APP_HOME", "XDG_STATE_HOME"):
            env.pop(name, None)
        command = [sys.executable, str(REPO / "install.py"), "--no-check", "--no-switch", *options]
        return subprocess.run(command, capture_output=True, text=True, env=env)

    def test_fresh_home_gets_the_whole_setup(self):
        result = self.install()
        self.assertEqual(result.returncode, 0, result.stderr)
        for mod in (REPO / "mods").iterdir():
            self.assertEqual(files(self.app / "mods" / mod.name), files(mod), mod.name)
        self.assertEqual((self.app / "layouts" / "herdr-tode.json").read_bytes(), (REPO / "layouts" / "herdr-tode.json").read_bytes())
        self.assertTrue((self.home / ".config/herdr/plugins/config/barnuri.project-manager/projects.json").exists())
        self.assertTrue((self.home / ".local/state/herdr-folders/state.json").exists())

    def test_what_it_replaces_is_backed_up(self):
        self.install()
        backups = list((self.home / ".local/state/herdr-tode/backups").glob("*/keys.json"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(json.loads(backups[0].read_text()), THEIR_KEYS)

    def test_second_run_changes_nothing(self):
        self.install()
        before = files(self.home)
        result = self.install()
        self.assertIn("Nothing to do", result.stdout)
        self.assertEqual(files(self.home), before)

    def test_keys_are_added_to_theirs(self):
        (self.app / "keys.json").write_text(json.dumps({**THEIR_KEYS, "terminal": {"ctrl-e": "send:x"}}))
        result = self.install()
        keys = json.loads((self.app / "keys.json").read_text())
        self.assertEqual(keys["global"], THEIR_KEYS["global"])
        self.assertEqual(keys["layout:herdr-tode"], json.loads((REPO / "keys.json").read_text())["layout:herdr-tode"])
        self.assertEqual(keys["terminal"]["ctrl-e"], "send:x")
        self.assertEqual(keys["terminal"]["ctrl-j"], "terminal")
        self.assertIn("terminal ctrl-e", result.stdout)

    def test_skip_keys_leaves_the_file_alone(self):
        self.install("--skip-keys")
        self.assertEqual(json.loads((self.app / "keys.json").read_text()), THEIR_KEYS)

    def test_files_outside_the_herdr_home_are_never_replaced(self):
        theirs = self.home / ".config/herdr-vscode/settings.json"
        theirs.parent.mkdir(parents=True)
        theirs.write_text('{"files": {"autoSave": "afterDelay"}}')
        self.install()
        self.assertIn("afterDelay", theirs.read_text())

    def test_status_line_is_set_only_when_claude_code_has_none(self):
        settings = self.home / ".claude" / "settings.json"
        settings.parent.mkdir()
        settings.write_text('{"model": "opus"}')
        self.install()
        written = json.loads(settings.read_text())
        self.assertEqual(written["model"], "opus")
        self.assertIn("claude-status/statusline.sh", written["statusLine"]["command"])

        settings.write_text('{"statusLine": {"type": "command", "command": "mine"}}')
        self.install()
        self.assertEqual(json.loads(settings.read_text())["statusLine"]["command"], "mine")

    def test_dry_run_writes_nothing(self):
        before = files(self.home)
        result = self.install("--dry-run")
        self.assertIn("Dry run", result.stdout)
        self.assertEqual(files(self.home), before)

    def test_a_missing_herdr_home_is_an_error(self):
        (self.app / "keys.json").unlink()
        self.app.rmdir()
        self.assertEqual(self.install().returncode, 1)


if __name__ == "__main__":
    unittest.main()
