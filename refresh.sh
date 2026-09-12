#!/usr/bin/env sh
# Refresh every source and rebuild the report.
#
# Run this after new games are played. It bypasses the six-hour cache, so it
# picks up new fixtures, box scores, roster changes and injury updates in one
# pass. Once the season starts the report switches from preseason friendlies to
# real games on its own — nothing here needs changing on 24 September.
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
"$DIR/.venv/bin/elfantasy" --no-cache report --out "$DIR/report.html"
"$DIR/.venv/bin/elfantasy" audit || echo "Some box scores were rejected — see the table above."
echo "Open $DIR/report.html"
