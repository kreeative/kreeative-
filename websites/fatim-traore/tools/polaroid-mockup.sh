#!/bin/bash
# pola.sh SRC.jpg OFFSET OUT.webp — Fatim's photo developed inside the real Polaroid scan:
# instant-film colour (lifted blacks, softer saturation), film grain, a vignette, the window's
# inner edge shadow, and a glossy reflection across the print. The face itself is not reshaped.
set -e
cd "$(dirname "$0")"
SRC=$1; OFF=$2; OUT=$3
WW=1546; WH=1586
if [ ! -f pola-gloss.png ]; then
  # glossy streak + faint second streak, for screen blending
  ffmpeg -loglevel error -y -f lavfi -i color=c=black:s=${WW}x${WH} -vf "format=gray,geq=lum='255*(0.20*exp(-pow((X*0.8+Y-1050)/260,2))+0.08*exp(-pow((X*0.8+Y-1650)/110,2)))',format=gbrp" -frames:v 1 pola-gloss.png
  # inner edge shadow of the window (the print sits slightly below the frame)
  ffmpeg -loglevel error -y -f lavfi -i color=c=white:s=${WW}x${WH} -vf "format=gray,geq=lum='255*(1-0.55*exp(-min(min(X,W-X),min(Y,H-Y))/9))',format=gbrp" -frames:v 1 pola-edge.png
fi
ffmpeg -loglevel error -y -i "$SRC" -i pola-gloss.png -i pola-edge.png -i pola.jpg -i winmask.png -filter_complex "\
[0]crop=iw:iw*$WH/$WW:0:ih*$OFF,scale=$WW:$WH,format=gbrp,\
eq=saturation=0.86:contrast=0.93,curves=r='0/0.07 1/0.99':g='0/0.06 1/0.98':b='0/0.08 1/0.96',vignette=PI/5,noise=alls=7:allf=t[ph];\
[ph][2]blend=all_mode=multiply[e];[e][1]blend=all_mode=screen,pad=1721:2150:86:118,format=rgba[p];\
[4]format=gray[m];[p][m]alphamerge[pm];[3][pm]overlay=format=auto,scale=860:-2" -map_metadata -1 -frames:v 1 -c:v libwebp -quality 88 "$OUT"
