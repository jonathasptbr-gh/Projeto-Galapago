# Prova de jogo igual: velho × novo

Material da Organização 3, para quem move código sem mudar o jogo. Só neste ramo: não vai ao `main`.

| arquivo | faz |
|---|---|
| `montar.sh <commit> <pasta>` | árvore do commit em `<pasta>` e o build em `<pasta>/web/dist` |
| `fita.mjs` | joga um roteiro no navegador, com relógio e acaso na mão, e grava cada quadro: estado, pedidos ao corpo e o que foi à GPU |
| `tudo.sh <dist> <prefixo>` | os 8 roteiros de uma vez (~3 min cada build) |
| `par.sh <prefixo A> <prefixo B>` | compara as gravações; `compara.mjs` compara duas |
| `bancada.test.ts` | sem navegador: roda as funções de entrada dos dois `main.ts`, com sorteios, sequências e casos escolhidos |

## Rodar

```bash
prova/montar.sh <commit velho> /tmp/velho
prova/montar.sh <commit novo> /tmp/novo
prova/tudo.sh /tmp/velho/web/dist /tmp/v
prova/tudo.sh /tmp/novo/web/dist /tmp/n
prova/par.sh /tmp/v /tmp/n

cp prova/bancada.test.ts web/tests/zz_bancada.test.ts   # apagar depois
cd web && PROVA_VELHO=/tmp/velho PROVA_NOVO=/tmp/novo SEMENTES=40 CASOS=400 pnpm exec vitest run tests/zz_bancada.test.ts
```

- `CHROMIUM` aponta o navegador (padrão `/opt/pw-browsers/chromium`); `VAGAS`, quantos roteiros ao mesmo tempo (padrão 2).
- Um roteiro só: `CHROMIUM=… ROT=teclado SEM=1 HAB=fogo,cratera,agua,vento node prova/fita.mjs <dist> <saida.json> 650`.
- Roteiros (`ROT`): `gestos`, `teclado`, `troca` (de janela), `acaso` e `solta` (sorteio por `SEM`; `solta` com a autonomia dela) e `lento`.
- `lento` mostra o B125: com 143 quadros, o traço começa a 3 px por quadro (o último algarismo da contagem é a velocidade).
- No fim: `git worktree remove <pasta>`.

## Ler o resultado

- **Tem de dar 0:** `estado diferente` e `pedidos ao corpo … diferentes`.
- **GL diferente não reprova sozinho.** Varia de uma rodada para outra, também entre duas do mesmo build. Repita o roteiro nos dois lados: um par idêntico prova; nenhum, em várias, pede olhar.
- **Estado diferente desde o quadro 0, com `trocou de janela` diferente:** a troca do começo caiu dentro da gravação. Repita.

## Armadilhas

- **Aquecimento:** 90 quadros correm sem gravar, até a primeira troca de janela passar. No `troca`, não há.
- **Workers:** cada quadro espera as respostas pendentes (`sossegar`); sem isso a janela chega em quadros diferentes.
- **Máquina ocupada** estraga a gravação: não rode a suíte junto, e no máximo 3 roteiros em 4 núcleos.
- A fita embrulha métodos do `Corpo` pelo nome e lê `window.__GALAPAGO__`; a bancada recorta funções do `main.ts` pelo nome (`NOMES`) e trechos do laço pelo texto. **Função que muda de arquivo quebra a bancada:** ajuste o recorte do lado novo.
- A bancada sabe se a árvore é de antes ou depois dos comandos por existir `sim/caminho.ts`.
- **Prove que a prova enxerga:** estrague o lado novo de propósito e veja acusar. E confira que o par sem quebra dá igual antes de contar uma quebra como vista.
- Câmera, tela e relógio da bancada são de mentira. Nada aqui prova imagem no aparelho nem FPS.
