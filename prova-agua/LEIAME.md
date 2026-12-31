# Água: diagnóstico e provas

Material da Organização 9. Só neste ramo: não vai ao `main`. O código do lote está em `claude/organizacao-9-agua-b`.

| arquivo | faz |
|---|---|
| `diagnostico.json` | o retorno das quatro frentes e, por último, o de quem tentou derrubar as causas |
| `historia.md` | os consertos passados da água: que pergunta cada um respondia |
| `hash200.ts`, `cmp.mjs` | chão, nível, margem e lâmina em 200 sementes (`sementes.txt`), no começo, na montanha e na coroa; `cmp.mjs` compara antes e depois |
| `defeitos.ts` | conta cada defeito por semente: crista, beira no ar, furo, ordem da soleira, aba na borda |
| `crista.ts`, `amp.ts` | só a crista da coroa; quanto o chão da coroa muda |
| `experimentos.patch` | consertos que não entraram, atrás de chaves (`EXP`): teto do nível, corte da lagoa, contorno do lago do alto |
| `blocos_queda.conserto.ts.txt` | a laje da soleira encurtada (B116), que quebra `pn1_quedas` |
| `foto.mjs`, `fotos_tom.mjs` | fotos de um lugar, com relógio fixo |
| `fotos/` | `m1` a `m3`: o lote, antes e depois; `s33a_cmp` e `cmp_lago`: a lama sob a água (B129); `cmp_e7` e `cmp_e8`: a laje (B116) |

Rodar uma medida: `esbuild X.ts --bundle --platform=node --format=esm --outfile=X.mjs --alias:@w=<árvore>/web/src --alias:@t=<árvore>/web/tests`, e `node X.mjs <sementes>`. Os caminhos do rascunho dentro dos scripts precisam ser trocados.
