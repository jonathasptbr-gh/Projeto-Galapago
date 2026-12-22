for s in 21 22 23 24 25 26 27 28; do timeout 170 node macaco2.mjs $s 150 $((s%2)) 2>&1 | cut -c1-1300 >> mac3.log; done; echo fim >> mac3.log
