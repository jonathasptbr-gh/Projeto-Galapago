#!/bin/bash
# Folhas comparativas e giros a partir de $S/fotos: S=<pasta> web/bench/chama_folha.sh fotos|giro. Saem em $S/imagens.
# Precisa em $S/fotos das versões listadas em V (a "antiga" vem de um checkout da 9ae31bfd).
: "${S:?pasta}"; F=$S/fotos; O=$S/imagens; T=$S/tmpf; mkdir -p $T $O; cd $F
V=(antiga atual aperfeicoada volume); N=("ANTIGA" "ATUAL (0.2.143)" "ANTIGA APERFEIÇOADA" "VOLUME + VÉU + CALOR")
case $1 in
fotos)
 for c in capim arvore incendio noite; do linhas=()
  for a in frente lado cima; do cols=()
   for i in 0 1 2 3; do f=${V[$i]}_${c}_$a.png; W=$(identify -format %w $f); H=$(identify -format %h $f)
    convert $f -gravity center -crop ${W}x$((H*66/100))+0+0 +repage -resize 400x $T/${c}_${a}_$i.png
    [ $a = frente ] && convert $T/${c}_${a}_$i.png -gravity north -background '#1c1c1c' -fill white -splice 0x52 -pointsize 27 -annotate +0+12 "${N[$i]}" $T/${c}_${a}_$i.png
    cols+=($T/${c}_${a}_$i.png); done
   convert "${cols[@]}" +append $T/l_${c}_$a.png; linhas+=($T/l_${c}_$a.png); done
  convert "${linhas[@]}" -append -quality 86 $O/folha_$c.jpg; done;;
giro)
 for c in arvore incendio; do
  ent=(); fil=""
  for i in 0 1 2 3; do ent+=(-framerate 12 -i $F/${V[$i]}_giro_${c}_%02d.png)
   fil+="[$i:v]crop=iw:ih*0.66,scale=400:-2,pad=iw:ih+44:0:44:color=0x1c1c1c,drawtext=text='${N[$i]}':fontcolor=white:fontsize=24:x=(w-tw)/2:y=10[v$i];"; done
  ffmpeg -v error -y "${ent[@]}" -filter_complex "${fil}[v0][v1]hstack[a];[v2][v3]hstack[b];[a][b]vstack,loop=2:48:0[o]" -map "[o]" -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart $O/giro_$c.mp4
  ffmpeg -v error -y -i $O/giro_$c.mp4 -t 4 -vf "fps=12,scale=640:-1,split[x][y];[x]palettegen=max_colors=160[p];[y][p]paletteuse=dither=bayer:bayer_scale=4" $O/giro_$c.gif; done;;
esac
ls -la $O
