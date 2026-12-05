#!/bin/bash
# 用法: ./shot.sh name tp N        （传送到第 N 个传送点）
#       ./shot.sh name cam x y z yawDeg pitchDeg
cd "$(dirname "$0")"
D="$PWD/shots"
mkdir -p "$D"
if [ "$2" = "tp" ]; then
  agent-browser eval "(()=>{__wb.controls.teleport(__wb.teleports[$3-1]);return 'ok'})()" >/dev/null 2>&1
else
  agent-browser eval "(()=>{const s=__wb.controls.st;s.mode='fly';s.pos.set($3,$4,$5);s.yaw=$6*Math.PI/180;s.pitch=$7*Math.PI/180;s.vel.set(0,0,0);return 'ok'})()" >/dev/null 2>&1
fi
agent-browser wait 900 >/dev/null 2>&1
agent-browser screenshot "$D/$1.png" 2>&1 | tail -1
