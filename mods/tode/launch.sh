#!/bin/sh
# Starts tode in a terminal the mod opened with `hc run --bg`.
#
# herdr-core starts such a terminal with no view, at its own default grid, and the layout block
# attaches a moment later. tode asks the terminal for its size, colors and graphics support as it
# starts, and only an attached view answers with the real ones, so wait for the resize that the
# attach causes (3 s at most).
DETACHED_GRID="120 200"
if [ "$(stty size 2>/dev/null)" = "$DETACHED_GRID" ]; then
  tries=0
  while [ "$tries" -lt 60 ] && [ "$(stty size 2>/dev/null)" = "$DETACHED_GRID" ]; do
    sleep 0.05
    tries=$((tries + 1))
  done
  sleep 0.15
fi

# If the view never attached, tode's graphics probe gets no answer and it would refuse to start;
# Herdr's terminals do draw Kitty graphics once shown.
export PIXEL_SKIP_GRAPHICS_CHECK=1

# tode takes Herdr for Ghostty (TERM_PROGRAM) and, sending pixels inline, replaces the whole
# picture on every change: delete, then ~57 KB of new image. Herdr draws between the two, so
# the editor blinks on each click and key. Asking for Kitty's frame edits makes it patch the
# picture in place; Herdr's terminal accepts them (the probe is tode's own, and without them
# it falls back by itself).
export TERMINAL_BROWSER_PRESENT=animation

# Word jumps, word delete and tab close under Herdr's terminal keys: see keybindings.py.
python3 "$(dirname "$0")/keybindings.py" 2>/dev/null || true

exec "${TODE_BIN:-$HOME/.local/bin/tode}" "$@"
