#!/usr/bin/env bash
# Compila as versões do dia em <scratch>/wt-saves/<versão> (worktrees já criadas).
for d in "$1"/wt-saves/*/web; do (cd "$d" && pnpm exec vite build > ../build.log 2>&1; echo "$d $?"); done
