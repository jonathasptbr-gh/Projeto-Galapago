# pares.sh <lado P|L> : os três vídeos de um lado
S=/tmp/claude-0/s/657608367827/scratchpad; A="3.14 -230.617,529.218 21 3.6"; D=$S/dist-liq; [ $1 = P ] && D=$S/dist-novo; N=${N:-150}
bash $S/vid.sh $1-capim $D capim 32 $N dia & bash $S/vid.sh $1-arvore $D arvore 50 $N dia $A & bash $S/vid.sh $1-noite $D arvore 50 $N noite $A & wait; tail -qn 1 $S/vid/$1-*.log
