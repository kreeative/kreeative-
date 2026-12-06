#!/bin/bash
# mag2.sh LEFT.png RIGHT.png OUT.png
# Photoshop-style mockup integration of two page designs on the real open-magazine photo:
#  1. ink: printed look (blacks lifted, slightly less saturation/contrast, a touch of ink spread)
#  (no displacement: it would warp Fatim's face)
#  3. shadows: the photo's own light and fold, multiplied over the print (deeper than before)
#  4. texture: the fine grain of the photographed paper, soft-lighted into the print
#  5. reflections: the photo's own highlights + a soft glossy light streak, screened on top
set -e
cd "$(dirname "$0")"
L=$1; R=$2; OUT=$3
W=3420; H=2280
LQ="680:237:1727:232:1737:1840:650:1835"
RQ="1717:232:2750:240:2760:1840:1727:1840"
warp() {
  IFS=: read x0 y0 x1 y1 x2 y2 x3 y3 <<< "$2"
  ffmpeg -loglevel error -y -i "$1" -vf "format=rgba,pad=iw+8:ih+8:4:4:color=black@0,scale=$W:$H,perspective=x0=$x0:y0=$y0:x1=$x1:y1=$y1:x2=$x3:y2=$y3:x3=$x2:y3=$y2:sense=destination:interpolation=cubic" -frames:v 1 "$3"
}
warp "$L" "$LQ" wl.png
warp "$R" "$RQ" wr.png

# one-time layers built from the photo
if [ ! -f layer-shade.png ]; then
  # shadows: page paper -> white, fold/curl kept and deepened
  ffmpeg -loglevel error -y -i mag2.jpg -vf "format=gray,curves=all='0/0 0.55/0.42 0.80/0.86 0.93/1 1/1',format=gbrp" -frames:v 1 layer-shade.png
  # fine paper grain: high-pass of the photo, centred on mid-grey, amplified
  ffmpeg -loglevel error -y -i mag2.jpg -filter_complex "[0]format=gray,split[a][b];[b]gblur=sigma=6[bb];[a][bb]blend=all_expr='clip(128+(A-B)*4,0,255)',format=gbrp" -frames:v 1 layer-grain.png
  # reflections: where the photographed paper catches light (positive high-pass at large scale) + a diagonal glossy streak
  ffmpeg -loglevel error -y -i mag2.jpg -filter_complex "[0]format=gray,split[a][b];[b]gblur=sigma=70[bb];[a][bb]blend=all_expr='clip((A-B)*5,0,255)'[hl];\
color=c=black:s=${W}x${H},format=gray,geq=lum='255*(0.30*exp(-pow((X*0.62+Y-2050)/330,2))+0.14*exp(-pow((X*0.62+Y-2900)/160,2)))'[st];\
[hl][st]blend=all_mode=lighten,format=gbrp" -frames:v 1 layer-light.png
  # displacement maps from the uncoated paper scan: tiny shifts so the ink follows the fibres
  ffmpeg -loglevel error -y -i ../../sleigh2/paper-ticket.webp -vf "scale=$W:$H,format=gray,gblur=sigma=1.2,lut=y='clip(128+(val-200)*0.35,0,255)'" -frames:v 1 layer-dx.png
  ffmpeg -loglevel error -y -i layer-dx.png -vf "hflip,vflip" -frames:v 1 layer-dy.png
fi

ffmpeg -loglevel error -y -f lavfi -i color=c=white:s=${W}x${H} -i wl.png -i wr.png -i layer-shade.png -i layer-grain.png -i layer-light.png -i layer-dx.png -i layer-dy.png -i mag2.jpg \
  -filter_complex "\
[0]format=rgba[c];[c][1]overlay[c1];[c1][2]overlay,format=gbrp,\
eq=saturation=0.9:contrast=0.95,curves=all='0/0.07 0.5/0.5 1/0.985',gblur=sigma=0.7[ink];\
[ink][3]blend=all_mode=multiply[sh];\
[sh][4]blend=all_mode=softlight:all_opacity=0.55[tx];\
[tx][5]blend=all_mode=screen:all_opacity=0.85,format=gbrp[printed];\
[1]alphaextract[a1];[2]alphaextract[a2];[a1][a2]blend=all_mode=lighten,gblur=sigma=0.7,format=gbrp[am];\
[8]format=gbrp[bg];[bg][printed][am]maskedmerge,format=rgb24" -frames:v 1 "$OUT"
