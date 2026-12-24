#!/bin/sh
# tools/tour.sh name '{view}' '{view}' ...   Pictures of the course on one sheet.
n=$1; shift; a=""; f=""; i=0; set -- "$@"; args=""
for v in "$@"; do i=$((i+1)); set -- "$@" "$v" "shots/$n-$i.jpg"; f="$f shots/$n-$i.jpg"; done
shift $i; node tools/look.mjs ${SIZE:-1600x900} "$@" && node tools/sheet.mjs shots/$n.jpg ${CELL:-960} ${COLS:-2} $f
