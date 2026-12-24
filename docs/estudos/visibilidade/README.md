# Visibilidade — quem não é visto, não é lembrado (AC20)

Estado: aberto
Destino: fila OT do [roadmap](../../ROADMAP.md#agora); o que for feito vai ao [guia do desenho](../../guias/render.md).

O que o jogo desenha ou calcula para a tela sem aparecer nela, sombras incluídas, e o que
dá para cortar com a mesma imagem ao olho normal. Nada daqui está ligado no jogo: o
operador liberou todos os cortes que não mudam a imagem: P1, P2, P3, P6, P7 e P8 (P4 e P5 não compensam).

## Para escolher

Medido no S24, pelo TESTE DE GPU: ms que a proposta poupa por quadro (o quadro inteiro
levava 38,85 ms). A faixa é a menor e a maior diferença: larga ou cruzando o zero é ruído.

| proposta | medido (faixa) | recomendação |
|---|---|---|
| **P1** chão fora do mapa de sombra | 6,7 (−0,4 a 13,7) | medir de novo com sol alto; confirmando, sim |
| **P2** recorte de plantas baixas e rochas na sombra | 1,5 (0 a 2,6), teto | sim, logo depois da P3 |
| **P3** recorte da grama na tela | **2,5** (2,15 a 5,05) | **sim, a primeira**: é a medida mais firme |
| **P4** grama da frente para trás | 0,55 (−6,9 a 1,25) | não agora |
| **P5** opacos antes do pré-passe da grama | −0,2 | descartar: sem ganho |
| **P6** troncos na sombra só até a copa | 0,85 (−0,7 a 1,6), teto | só se sobrar tempo |
| **P7** faixa do junco só onde há faixa | sem número do S24 | sim, pequena, junto de outro lote |
| **P8** bichos fora da vista sem desenho | sem número próprio; até 0,7 | sim, pequena, junto de outro lote |

Os ganhos não se somam direto. P1, P2 e P6 só valem nos quadros que redesenham a sombra
(andando, com o sol mexendo); parado, a sombra fica guardada.

## As propostas

Conferidas no código de hoje: nenhuma foi feita. "Teto" é a etapa que tira a categoria
inteira, inclusive a parte que aparece: a proposta poupa menos que isso.

### P1 — Chão fora do mapa de sombra onde o relevo não faz sombra

- **O que é:** por chunk, o maior declive contra a altura do sol decide se o chão entra no passe.
- **Por quê:** às 10 h o chão não muda nenhum texel de sombra nas 5 estações, e custa 12 a 18 chamadas e 25 a 37 mil triângulos.
- **Ganho:** 1 a 3 ms estimados, 6,7 medidos. É quase toda a sombra daquele teste (8,3), por isso a desconfiança. Some com o sol baixo.
- **Risco à imagem:** baixo, com cuidado: refazer o declive a cada edição do relevo (cratera) e medir por triângulo, com a divisa entre chunks.
- **Conferir em print:** a sombra do barranco, que cai na água e nas plantas, e os feixes de luz, que leem o mapa.
- **Depende de:** nada. Etapa `vis-sombra-sem-chao`.

### P2 — Recorte por instância na sombra, pela tesoura

- **O que é:** o passe de sombra deixa de calcular a planta que cai fora do retângulo redesenhado; plantas baixas e rochas primeiro.
- **Por quê:** 37 a 50 % das plantas baixas e 25 a 70 % das rochas estão fora dele. Copas e troncos quase não.
- **Ganho:** 1 a 2 ms estimados; 1,5 medido como teto.
- **Risco à imagem:** baixo; o vento, o sopro e a trilha tiram a ponta do lugar, então o recorte precisa de folga pelo maior deslocamento.
- **Depende de:** o mecanismo de [`recorte_flora.ts`](../../../web/src/recorte_flora.ts), que hoje só vale na tela. Etapa `vis-sombra-sem-plantas`.

### P3 — Recorte por instância da grama na tela

- **O que é:** a grama desenha só as instâncias que tocam a vista, como a flora já faz.
- **Por quê:** 30 a 77 % das instâncias estão fora da vista. Sem elas, os fragmentos saem iguais, número a número, nas 5 estações.
- **Ganho:** 0,5 a 1,5 ms estimados; 2,5 medidos.
- **Risco à imagem:** baixo; sem folga, uma ponta pode sumir na borda da tela com rajada. A densidade da grama não muda.
- **Depende de:** o mesmo mecanismo da P2. Etapa `vis-grama-recorte`.

### P4 — Grama da frente para trás

- **O que é:** guardar 2 a 4 ordens das instâncias por trecho e usar a do lado da câmera.
- **Por quê:** o pré-passe da grama pinta 2,7 a 3,9 vezes o que fica; em ordem, 20 a 27 % menos.
- **Ganho:** 0,3 a 1 ms estimados; 0,55 medido, dentro do ruído.
- **Risco à imagem:** baixo (empate entre cartões no mesmo plano). Custa memória: uma cópia das instâncias por ordem.
- **Depende de:** melhor depois da P3. Etapa `vis-grama-frente`.

### P5 — Copas, plantas, troncos e bichos antes do pré-passe da grama

- **O que é:** só trocar a ordem do desenho.
- **Por quê:** o pré-passe da grama pinta 7 a 30 % menos, mas o aparelho não sentiu.
- **Ganho:** 0,2 a 0,8 ms estimados; −0,2 medido.
- **Risco à imagem:** baixo; empates de profundidade já mudaram pixels antes.
- **Depende de:** nada; o pré-passe das copas (`prepasseCopasT3`) ficou fixo no jogo. Etapa `vis-opacos-antes-da-grama`.

### P6 — Troncos na sombra só até a base da copa

- **O que é:** a parte do tronco dentro da copa sai do mapa de sombra.
- **Por quê:** 75 a 93 % da sombra do tronco já cai dentro da sombra da copa.
- **Ganho:** até 1 ms estimado; 0,85 medido como teto.
- **Risco à imagem:** baixo; some a linha do tronco vista pelos furos da renda da copa.
- **Depende de:** nada. Etapa `vis-sombra-sem-troncos`.

### P7 — Faixa do junco só onde há faixa

- **O que é:** cortar a malha da faixa escura na largura dela: hoje vai a 2 u do junco e a cor some em 0,5 u (`FAIXA_JUNCO`).
- **Por quê:** 105 a 261 mil fragmentos por quadro na beira d'água, boa parte multiplicando a cor por 1.
- **Ganho:** no máximo o custo da etapa `grama-sem-sombra-junco`, só perto de junco.
- **Risco à imagem:** nenhum, com a borda do corte além da largura.
- **Depende de:** nada; por ser na água, entra como opção desligada até o operador aprovar.

### P8 — Bichos fora da vista sem matriz nem subida

- **O que é:** a simulação continua; só o desenho dos bichos do cenário vivo e da microfauna fora da vista para.
- **Por quê:** 66 a 82 % deles estão fora da vista e são montados e enviados à GPU todo quadro.
- **Ganho:** até 0,7 ms de GPU, mais a parte de desenho na CPU.
- **Risco à imagem:** nenhum com folga de alguns metros; sem ela o bicho aparece de repente na borda.
- **Depende de:** nada. Etapas `cenario-vivo` e `microfauna`, vezes a fração fora.

**Sem proposta:** tirar a sombra da planta pequena sob árvore grande (FL1b) rende pouco, só 4 a 20 % dela fica
escondida. A sombra de copa sobre copa (24 a 32 %) não sai sem mudar a renda. Céu, chão, flora e água na tela já estão bem.

## Cruzamento com o MAPA DE TESTES

- **TESTE DE GPU solto** (ALTA, nublado, mundo do operador), em ms: flora 11,45; sombra inteira 8,3; chão 5,4; copas 5,25; água 3,95. O pré-passe da grama poupa 8,05.
- **MAPA DE TESTES** (estação mata, dia limpo, quadro de 56,9 ms): sombra 16,55; água 15,75; luz da água 11,05; reflexo só do céu 11,0. Veio cortado antes das etapas `vis-*`.
- **Cautela:** na "mata" e no "lago com árvores" não havia árvore à vista (as estações mudaram depois): valem como "água × sem água", não como mata.
- **Falta:** repetir com sol alto e com as etapas `vis-*` até o fim.

## Método e como repetir

Censo no navegador, quadro parado, nas 5 estações do MAPA DE TESTES, às 10 h de dia limpo, ALTA, 720 × 1600. Três contas: fragmentos
pintados contra os que ficam, instâncias fora da vista ou da tesoura, e texels de sombra que mudam sem a categoria. Tabelas em [`censo.json`](censo.json).

- **Navegador:** em `web/`, depois de `pnpm build`: `node bench/visibilidade_censo.mjs --saida censo.json` (cerca de 8 min).
- **S24:** ⚙ › MEDIÇÃO E TESTES › TESTE DE GPU ou MAPA DE TESTES; as `vis-*` saem em `etapas` no JSON. Negativo no JSON é ms poupado.
