#!/bin/bash
cd "$(dirname "$0")"
for a in "2024 130 10 1 carnivora 70" "99 130 10 5 herbivora 9" "5 130 1 15 onivora 100" "11 130 10 13 onivora 45" "7 130 1 3 herbivora 90" "3 130 10 20 carnivora 60" "42 130 10 6 onivora 20" "500 130 1 1 onivora 12"; do echo "=== $a"; timeout 170 node macaco.mjs $a 2>&1 | cut -c1-1000; done
