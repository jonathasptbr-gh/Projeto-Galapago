# Protótipos do estudo de confiabilidade

Ponto de partida dos lotes 2 e 3 ([estudo](https://github.com/jonathasptbr-gh/Projeto-Galapago/blob/main/docs/estudos/confiabilidade/README.md)). Ramo de consulta: não vai para `main`; o lote reescreve o que usar, com testes.

Preparar: Node 24 e `npm install` nesta pasta. `$R` é a raiz de um clone com `pnpm install` feito em `web/`. Listas e contagens são de 3263fc95.

| arquivo | regra | rodar |
|---|---|---|
| `morto/knip.json` | função morta | copiar para `$R/web`; lá, `<aqui>/node_modules/.bin/knip` (sem leitor) e com `--production` (só teste usa) |
| `morto/morto.mjs` | métodos e o que só código morto chama; ~15 a 40 s, fora do gate | `node morto/morto.mjs $R/web saida.json` |
| `regras/chaves.mjs` | chave OTIM que ninguém troca (linha A), setter sem chamador, botões | `node regras/chaves.mjs $R` |
| `regras/comentarios.mjs` | botão, arquivo ou nome citado que não existe | `node regras/comentarios.mjs $R > saida.json` |
| `regras/jsdoc_orfao.py` | comentário solto | `python3 regras/jsdoc_orfao.py $R` |
| `regras/pureza.mjs` | simulação pura | `node regras/pureza.mjs $R` |
| `regras/constantes.mjs`, `regras/json_mortas.py` | valor constante e JSON sem leitor: só aviso, têm ruído | igual, com `$R` |
| `copias/detector.mjs` e `copias/gate_min.mjs` | cópias | `node copias/detector.mjs $R/web det.json && node copias/gate_min.mjs det.json v` |
| `copias/extrai_glsl.mjs` | separa o GLSL das strings, para o jscpd | `node copias/extrai_glsl.mjs $R/web pasta` |
| `prova/quebra.cjs` | "quebra e vê" | `node prova/quebra.cjs plano $R`, depois `rodar` |
| `prova/desfaz.sh` | desfaz a correção e espera teste vermelho | `prova/desfaz.sh <worktree descartável> <commit>` |

`quebra.cjs rodar` edita o `src` e o devolve; `desfaz.sh` troca de commit e descarta mudanças. Os dois só em worktree descartável, nunca no clone de trabalho.

## Tabelas e listas

- `tabelas/`: achado × regra. `morto.tsv` (144 achados), `copias.tsv` (91 linhas) e `regras.tsv` (comentários e chaves, com vários achados por linha). P/N em `copias.tsv` são pega e perde; parte da classificação é julgamento.
- `listas/knip.txt`: as 9 sobras sem leitor. `listas/knip-producao.txt`: 62, das quais 53 ficam como exceção (`morto/knip-suppressions.production.json`, depois de tirar as 9).
- `listas/copias.txt`: cópias de hoje, com homônimos legítimos em `nome` (não usar no gate).
- `listas/comentarios-falsos.md`: conferidos. `listas/comentarios-alarmes.tsv`: 94 por triar, a maioria falsa.
- As demais são a saída crua de cada regra.

## O que falta

- Nenhum tem teste nem código de saída de gate, salvo o knip. Todos imprimem relatório.
- **knip:** trocar as 53 exceções por marca `@soTeste` com motivo (`"tags": ["-soTeste"]` funcionou no teste) e pôr teto no total. Proibir `@public` e `--suppress-all`.
- **Chaves:** ler `tools/` como quem troca (`floraIndexadaTela` é alarme falso) e conferir a decisão aberta contra o roadmap, no guardião dos docs.
- **Comentários:** começar por botão e arquivo; os outros nomes pedem lista de nomes externos.
- **Cópias:** a forma `clamp` genérica fica fora; número de hash só avisa; falta a mensagem com o dono e a lista de utilitários.
- **quebra.cjs:** sorteia no código inteiro (~13 s por quebra); falta limitar às linhas do diff.
- **desfaz.sh:** prova que o teste falha, não que ele confere a promessa inteira.
- As regras juntas releem o código várias vezes; uma leitura só deve caber no aceite de 20 s.
