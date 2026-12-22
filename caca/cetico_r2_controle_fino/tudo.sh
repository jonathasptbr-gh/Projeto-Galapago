cd caca/cetico_r2_controle_fino
while pgrep -f "caca/r2_controle_fino/(teclado|camera_auto).mjs" >/dev/null; do sleep 1; done
for m in fimdedo fimtreme fimsolta fimsem giro girosolta girosemrota; do timeout 170 node a.mjs 7 $m; done
for m in duplo tiro shift; do timeout 170 node b.mjs $m; done
timeout 175 node ../r2_controle_fino/toque_bicho.mjs 99
echo ACABOU
