#!/bin/bash
curl -s --noproxy '*' --max-time 550 --data-binary @"$2" http://127.0.0.1:$1/
