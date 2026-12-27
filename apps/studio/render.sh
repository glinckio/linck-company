#!/usr/bin/env bash
# Final render: picture in parallel chunks, audio once, then loudness for YouTube (-14 LUFS).
#   bash render.sh <Composition> <frames> <out.mp4>
set -euo pipefail
id=$1; total=$2; out=$3; n=${CHUNKS:-4}
CH="${CHROME:-C:/Program Files/Google/Chrome/Application/chrome.exe}"
tmp=out/tmp-$id; rm -rf "$tmp"; mkdir -p "$tmp" "$(dirname "$out")"
npx remotion bundle src/index.ts --out-dir="$tmp/bundle" --log=error
pids=()
for ((i = 0; i < n; i++)); do
  a=$((total * i / n)); b=$((total * (i + 1) / n - 1))
  npx remotion render "$tmp/bundle" "$id" "$tmp/$i.mp4" --frames=$a-$b --muted --crf=16 --concurrency="${CONCURRENCY:-3}" --browser-executable="$CH" --log=error >"$tmp/$i.log" 2>&1 &
  pids+=($!)
  echo "file '$i.mp4'" >>"$tmp/list.txt"
done
npx remotion render "$tmp/bundle" "$id" "$tmp/audio.wav" --codec=wav --browser-executable="$CH" --log=error >"$tmp/audio.log" 2>&1 &
pids+=($!)
for p in "${pids[@]}"; do wait "$p" || { tail -n 20 "$tmp"/*.log; exit 1; }; done
ffmpeg -v error -y -f concat -safe 0 -i "$tmp/list.txt" -i "$tmp/audio.wav" -map 0:v -map 1:a \
  -c:v copy -af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 48000 -c:a aac -b:a 192k -movflags +faststart -shortest "$out"
rm -rf "$tmp"
