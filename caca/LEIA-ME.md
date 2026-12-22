# Caça a bugs — provas

Ramo só de prova; não entra no `main`. Cada defeito foi achado por um agente e refeito por outro, que tentou derrubá-lo.

- **`ACHADOS.md`**: os defeitos em aberto, por gravidade, com lote e prova; depois, os que pedem decisão do operador e os de mesma causa.
- **`confirmados.json`**: por id, a causa, o comando da prova e o medido. As linhas de código são do commit em que o achado foi feito.
- **`jogo.mjs`**: a bancada. Abre o `web/dist` no Chromium, com relógio virtual e toques reais; o uso está no cabeçalho e em `exemplo.mjs`.
- **`<área>/`**: provas de quem achou. **`cetico_<área>/`**: provas de quem tentou derrubar.
- **`../web/tests/caca/`**: provas em vitest. Muitas falham enquanto o defeito existe; outras só imprimem os números.

## Rodar

```
cd web && pnpm install && pnpm exec vite build   # sem o tsc: as provas não passam no typecheck
cd .. && node caca/exemplo.mjs
cd web && pnpm exec vitest run tests/caca/<arquivo>.test.ts
```

Nada foi conferido em celular; imagem, só por software.
