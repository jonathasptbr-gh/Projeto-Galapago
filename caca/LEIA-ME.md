# Caça a bugs, etapa 1 (jogo e simulação) — provas

Ramo só de prova; não entra no `main`. Código examinado: `b9aaa835` (o jogo da 0.1.896).

- **`ACHADOS.md`**: a lista, com causa, prova, conserto e lotes.
- **`jogo.mjs`**: a bancada (o jogo de verdade no Chromium, relógio virtual, toques, desenho desligado). Uso no cabeçalho e em `exemplo.mjs`.
- **`controles/`, `vida/`**: provas de quem achou. **`cetico/`**: provas de quem tentou derrubar.
- **`../web/tests/caca/`**: provas em Node. `cetico_*` são dos céticos. Umas falham de propósito enquanto o defeito existe; outras só imprimem os números, e o Vitest pode acusar "no assertions".
- **`cetico/contrafactuais_vida.patch`**: consertos de ensaio da sobrevivência, desligados até ligar `__CF1`, `__CF2`, `__CF3`, `__CF5`, `__CF6`, `__CF7` ou `__PISO`. Sem o patch, as linhas "CF" e "piso" das provas repetem o jogo de hoje. Aplicar com `git apply`, e `vite build` de novo para as provas `.mjs`.

## Rodar

```
cd web && pnpm install && pnpm exec vite build      # sem o tsc: as provas não passam no typecheck
cd .. && node caca/exemplo.mjs
cd web && SEM=5 N=20 pnpm exec vitest run tests/caca/cetico_bote.test.ts
```

`SEM` são as sementes e `N`, a quantidade; menos dos dois roda mais rápido. As provas `.mjs` param por tempo, então a contagem muda um pouco a cada rodada.
Nada foi conferido em celular nem em imagem.
