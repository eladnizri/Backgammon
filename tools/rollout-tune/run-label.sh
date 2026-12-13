#!/bin/bash
# ניתן להפעלה חוזרת: כל שלב ממשיך מהמקום שבו נעצר
cd "$(dirname "$0")"
for i in 0 1 2 3; do
  ( [ -f lv-$i.json ] || node label.js $i 4 ds-val.json lv-$i.json 300 >> llog-v$i.txt 2>&1
    [ -f lt-$i.json ] || node label.js $i 4 ds-train.json lt-$i.json 150 >> llog-t$i.txt 2>&1 ) &
done
wait
