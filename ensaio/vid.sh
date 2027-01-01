# vid.sh <nome> <dist> <cena> <t> <n> <quando> [yaw alvo alt foco]
S=/tmp/claude-0/s/657608367827/scratchpad; mkdir -p $S/vid/$1
YAW=${7:-0} ALVO=$8 T=$4 N=$5 Q=$6 env ${9:+ALT=$9} ${10:+FOCO=${10}} node $S/video.mjs $3 $2 $S/vid/$1/q > $S/vid/$1.log 2>&1
