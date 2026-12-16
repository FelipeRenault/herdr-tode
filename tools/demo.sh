#!/usr/bin/env bash
# A throwaway Herdr, cut off from the real one: its own home, its own herdr-core session and
# sample projects. For trying install.py on a fresh Herdr and for taking screenshots.
#
#   tools/demo.sh start       build the demo home and open a second Herdr window on it
#   tools/demo.sh install     run install.py inside the demo
#   tools/demo.sh settle      dismiss Herdr's first-run welcome and mute its sounds
#   tools/demo.sh scene       open the sample spaces, agents and tode, as in docs/*.png
#   tools/demo.sh run CMD...  run a command inside the demo (herdr-app, hc, tode...)
#   tools/demo.sh stop        close the window and end everything the demo started
#
# Screenshots: start, install, settle, scene, then `run herdr-app shot <file.png>`.
#
# HERDR_TODE_DEMO picks the folder (default: ${TMPDIR:-/tmp}/herdr-tode-demo).
set -euo pipefail

REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
DEMO=${HERDR_TODE_DEMO:-${TMPDIR:-/tmp}/herdr-tode-demo}
DEMO_HOME=$DEMO/home
REAL_HOME=$HOME
REAL_TODE_DATA=${XDG_DATA_HOME:-$HOME/.local/share}/tode
SESSION=herdr-tode-demo

# HC_SESSION gives herdr-core a socket and a registry of its own; the HC_* of the terminal this
# runs in would otherwise point every command at the real core.
INSIDE=(
  env -u HC_TERMINAL_ID -u HC_SCOPE -u HC_TERMINAL_SOCKET -u HC_SOCKET
  HOME="$DEMO_HOME" HC_SESSION="$SESSION" HERDR_APP_HOME="$DEMO_HOME/.config/herdr-app"
  XDG_CONFIG_HOME="$DEMO_HOME/.config" XDG_STATE_HOME="$DEMO_HOME/.local/state"
  XDG_DATA_HOME="$DEMO_HOME/.local/share" XDG_CACHE_HOME="$DEMO_HOME/.cache"
)

inside() {
  "${INSIDE[@]}" "$@"
}

core_pid() {
  "$@" hc server status --json 2>/dev/null | python3 -c 'import json, sys; print(json.load(sys.stdin)["pid"])' 2>/dev/null || true
}

build_home() {
  mkdir -p "$DEMO_HOME"
  cp -R "$REPO/demo/home/." "$DEMO_HOME/"
  for project in "$DEMO_HOME"/Projects/*/; do
    [ -d "$project.git" ] && continue
    inside git -C "$project" init -q -b main
    inside git -C "$project" add -A
    inside git -C "$project" -c user.name=Demo -c user.email=demo@example.com commit -q -m "Sample project"
  done
  # tode itself is the real install. Its data is the demo's own, except code-server (750 MB),
  # and with the marker that says its first-run pages were already shown.
  if [ -x "$REAL_HOME/.local/bin/tode" ]; then
    mkdir -p "$DEMO_HOME/.local/bin" "$DEMO_HOME/.local/lib" "$DEMO_HOME/.local/share/tode"
    ln -sfn "$REAL_HOME/.local/bin/tode" "$DEMO_HOME/.local/bin/tode"
    ln -sfn "$REAL_HOME/.local/lib/tode" "$DEMO_HOME/.local/lib/tode"
    if [ -d "$REAL_TODE_DATA/code-server" ]; then
      ln -sfn "$REAL_TODE_DATA/code-server" "$DEMO_HOME/.local/share/tode/code-server"
    fi
    date -u +%Y-%m-%dT%H:%M:%S.000Z > "$DEMO_HOME/.local/share/tode/import-intro"
  fi
}

start() {
  build_home
  if inside herdr-app status >/dev/null 2>&1; then
    echo "the demo window is already open"
    return
  fi
  # Not through inside(): a function in the background leaves a shell behind that keeps the
  # caller's output open, and $! would be that shell.
  (cd "$DEMO_HOME" && exec "${INSIDE[@]}" nohup herdr-app >"$DEMO/herdr-app.log" 2>&1 </dev/null) &
  echo $! >"$DEMO/herdr-app.pid"
  for _ in $(seq 1 60); do
    inside herdr-app status >/dev/null 2>&1 && break
    sleep 0.5
  done
  inside herdr-app status >/dev/null || { echo "the demo window did not come up: see $DEMO/herdr-app.log" >&2; exit 1; }
  echo "demo window open; home: $DEMO_HOME"
}

# The welcome is a window that only a click closes; Herdr remembers it as done in shared.json,
# which it owns while it runs. A first start is also 1280x820, small for a screenshot.
settle() {
  local app_home=$DEMO_HOME/.config/herdr-app
  inside herdr-app do window.close >/dev/null 2>&1 || true
  sleep 2
  python3 - "$app_home" <<'PY'
import json, sys
from pathlib import Path
home = Path(sys.argv[1])
changes = (
    ("shared.json", {"frame.welcomed": "finished"}),
    ("settings.json", {"sounds": {"enabled": False}}),
    ("window.json", {"state": "windowed", "bounds": [0.0, 0.0, 1680.0, 1000.0]}),
)
for name, change in changes:
    data = json.loads((home / name).read_text())
    data.update(change)
    (home / name).write_text(json.dumps(data, indent=2) + "\n")
PY
  start
}

json_field() {
  python3 -c 'import json, sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1"
}

agent_argv() {
  printf '["sh", "%s", "%s", "%s"]' "$REPO/demo/bin/demo-agent" "$1" "$2"
}

# Waits for the tode of a space to be reachable and prints its socket.
tode_socket() {
  python3 - "$DEMO_HOME/.config/herdr-app/shared.json" "$1" <<'PY'
import json, sys, time
for _ in range(120):
    try:
        window = (json.load(open(sys.argv[1])).get("tode.windows") or {}).get(sys.argv[2]) or {}
    except ValueError:
        window = {}
    if window.get("socket"):
        print(window["socket"])
        break
    time.sleep(0.5)
PY
}

scene() {
  local api=$DEMO_HOME/Projects/weather-api web=$DEMO_HOME/Projects/weather-web space socket
  space=$(inside herdr-app do space.new --name weather-api --folder "$api" --tab "hourly forecast" --argv "$(agent_argv working hourly)" | json_field space)
  inside herdr-app do tab.new --space "$space" --name "rate limit" --folder "$api" --focus false --argv "$(agent_argv blocked limit)" >/dev/null
  inside herdr-app do space.new --name weather-web --folder "$web" --focus false --argv "$(agent_argv idle page)" >/dev/null
  inside herdr-app do tode.open >/dev/null
  socket=$(tode_socket "$space")
  [ -n "$socket" ] || { echo "tode did not come up in the demo" >&2; exit 1; }
  # What a Ctrl-click on the agent's "src/forecast.ts:21" does.
  (cd "$api" && inside env TODE_IPC="$socket" tode -g "$api/src/forecast.ts:21:5")
  echo "scene ready"
}

# Ends a process only if it was started inside the demo home.
end_if_demo() {
  local pid=$1
  [ -n "$pid" ] && [ -r "/proc/$pid/environ" ] || return 0
  if tr '\0' '\n' <"/proc/$pid/environ" | grep -qxF "HOME=$DEMO_HOME"; then
    kill "$pid" 2>/dev/null || true
  fi
}

stop() {
  inside herdr-app do window.close >/dev/null 2>&1 || true
  [ -f "$DEMO/herdr-app.pid" ] && end_if_demo "$(cat "$DEMO/herdr-app.pid")"
  # Not `tode --shutdown`: it also ends every other tode window process of the same install,
  # the real ones included. The demo's window process leaves by itself once its windows close;
  # its code-server would stay, holding a port.
  local server=$DEMO_HOME/.local/state/tode/server.json
  if [ -f "$server" ]; then
    for pid in $(python3 -c 'import json, sys; d = json.load(open(sys.argv[1])); print(d.get("pid", ""), d.get("injectorPid", ""))' "$server"); do
      end_if_demo "$pid"
    done
  fi
  # Stopping a core ends every terminal in it: never without proof that it is the demo's.
  demo_core=$(core_pid inside)
  real_core=$(core_pid env)
  if [ -n "$demo_core" ] && [ "$demo_core" != "$real_core" ]; then
    inside hc server stop >/dev/null 2>&1 || true
    echo "demo stopped (herdr-core $demo_core)"
  elif [ -n "$demo_core" ]; then
    echo "the demo answers with the real herdr-core ($real_core): left running" >&2
    exit 1
  else
    echo "demo stopped"
  fi
}

case ${1:-} in
  start) start ;;
  install) shift; inside python3 "$REPO/install.py" "$@" ;;
  settle) settle ;;
  scene) scene ;;
  run) shift; inside "$@" ;;
  stop) stop ;;
  *) sed -n '2,14p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
