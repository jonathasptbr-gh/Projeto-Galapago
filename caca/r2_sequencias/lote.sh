for s in 5 6 7 8 10 11; do timeout 170 node macaco.mjs $s 150 $((s%2)) 2>&1 | cut -c1-1300 >> mac2.log; done; echo fim >> mac2.log
