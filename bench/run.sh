#!/bin/sh
# Usage: bench/run.sh [page.htm] — load, interaction, memory and idle-CPU numbers for a Sciter app.
set -e
here=$(cd "$(dirname "$0")" && pwd)
A="$here/../../SciterAgent/sciteragent"
S="bench$$"
page=${1:-$here/../../SciterCN/demo/index.htm}
"$A" --session $S open "$page" >/dev/null
trap '"$A" --session $S close >/dev/null 2>&1' EXIT
for r in 1 2 3; do "$A" --session $S perf --reload | grep -o '"load":{[^}]*}\|"memory":{[^}]*}\|"relayoutMs":[0-9.]*\|"paintMs":[0-9.]*' | tr '\n' ' '; echo; done
"$A" --session $S eval --await "$(cat "$here/probe.js")" --timeout 120000
pid=$(pgrep -f "build/host .*$(basename "$page")" | head -1)
sleep 3; a=$(ps -o time= -p $pid); sleep 10; b=$(ps -o time= -p $pid)
echo "idle cputime over 10s: $a -> $b ; rss_kb=$(ps -o rss= -p $pid)"
