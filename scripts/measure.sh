#!/bin/bash
# Peak-RSS + wall time for one CLI run. Samples the PID tree every 0.2 s.
# Usage: scripts/measure.sh <tag> <command...>
# Used for docs/performance.md; not part of the build.
shift
START=$(date +%s.%N)
"$@" >/tmp/svgforge-measure.log 2>&1 &
CLI=$!
peak=0
while kill -0 $CLI 2>/dev/null; do
  total=$(ps -o rss= -p $CLI 2>/dev/null | tr -d ' ')
  total=${total:-0}
  for w in $(pgrep -P $CLI 2>/dev/null); do
    sw=$(ps -o rss= -p $w 2>/dev/null | tr -d ' ')
    total=$((total + ${sw:-0}))
  done
  [ "$total" -gt "$peak" ] && peak=$total
  sleep 0.2
done
wait $CLI
END=$(date +%s.%N)
echo "peak: $((peak/1024))MB | wall: $(echo "$END - $START" | bc)s"
