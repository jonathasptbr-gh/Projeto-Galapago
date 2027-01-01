S=/tmp/claude-0/s/657608367827/scratchpad; A="3.14 -230.617,529.218 21 3.6"
(timeout 80 bash $S/vid.sh t-arv $S/dist-liq arvore 50 20 dia $A & timeout 80 bash $S/vid.sh t-cap $S/dist-liq capim 32 20 dia & timeout 80 bash $S/vid.sh t-noi $S/dist-liq arvore 50 20 noite $A & wait); grep -h "ERRO\|FALHOU" $S/vid/t-*.log
cd $S/vid; Z="select='not(mod(n,9))'"
ffmpeg -y -loglevel error -i t-arv/q-%03d.jpg -vf "$Z,crop=iw*0.75:ih*0.62:0:ih*0.1,scale=640:-1,tile=2x1" -frames:v 1 za.png & ffmpeg -y -loglevel error -i t-noi/q-%03d.jpg -vf "$Z,crop=iw*0.75:ih*0.62:0:ih*0.1,scale=640:-1,tile=2x1" -frames:v 1 zn.png & ffmpeg -y -loglevel error -i t-cap/q-%03d.jpg -vf "$Z,crop=iw*0.75:ih*0.32:iw*0.25:ih*0.5,scale=1280:-1,tile=2x1" -frames:v 1 zc.png & wait
ffmpeg -y -loglevel error -i za.png -i zn.png -i zc.png -filter_complex "[0][1]hstack[a];[a][2]vstack" z.png
