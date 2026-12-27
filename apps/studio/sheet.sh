#!/usr/bin/env bash
# sheet.sh <out.png> <frame>...  (after draft.sh)
o=$1; shift; rm -rf out/f/s; mkdir out/f/s; i=0
for n in "$@"; do f=$(ls out/f/all/element-$(printf %03d $n).jpeg out/f/all/element-$(printf %04d $n).jpeg 2>/dev/null | head -1); cp "$f" out/f/s/$(printf %03d $i).jpeg; i=$((i+1)); done
ffmpeg -v error -y -i out/f/s/%03d.jpeg -vf "tile=9x2:padding=4:color=white" -frames:v 1 out/f/$o
