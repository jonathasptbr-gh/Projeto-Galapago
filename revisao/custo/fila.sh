S=$1; until grep -q . constroi.log && [ -f $S/wt-custo/atual/web/dist/version.json ]; do sleep 1; done
P=$S/pesado.sh
$P timeout 420 node fogo.mjs $S > fogo.txt 2>&1 &
$P timeout 420 node cpu.mjs $S 42 10 > cpu_42.txt 2>&1 &
$P timeout 420 node cpu.mjs $S 7 8 > cpu_7.txt 2>&1 &
$P timeout 560 node janela.mjs $S 42 3 > janela_42.txt 2>&1 &
$P timeout 560 node janela.mjs $S 7 2 > janela_7.txt 2>&1 &
$P timeout 300 node abertura.mjs $S 4 > abertura.txt 2>&1 &
wait
