#!/usr/bin/env bash
# Quick look: renders low-res frames in parallel chunks to out/f (and a contact sheet).
set -e
CH="${CHROME:-C:/Program Files/Google/Chrome/Application/chrome.exe}"
rm -rf out/f/* out/bundle; mkdir -p out/f
npx remotion bundle src/index.ts --out-dir=out/bundle --log=error
for r in 0-253 254-507 508-761 762-1016; do
  npx remotion render out/bundle Sort "out/f/$r" --sequence --image-format=jpeg --frames=$r --scale=0.3 --concurrency=5 --muted --browser-executable="$CH" --log=error 2>/dev/null &
done; wait
mkdir -p out/f/all; mv out/f/*-*/*.jpeg out/f/all/
