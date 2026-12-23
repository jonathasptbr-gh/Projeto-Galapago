# Revisão geral de 2026-12-22

Ramo só de prova; não vai ao `main`. Nada foi corrigido.

**Resultado: nenhum defeito grave.** São 14 achados provados: 6 médios e 8 menores. Dos médios, 4 são do dia (um deles uma perda já declarada) e 2 são antigos. Dos 107 defeitos da caça, 97 estão corrigidos, 5 só com ACERTOS DA ÁGUA ligado, 4 em parte e 1 sem veredito.

- **Antes:** 0.1.342 (`faaf573a`). **Depois:** 0.1.402 (`e1a87a8a`).
- **Refeito em:** 0.1.416 (`db0dfbad`), o `main` das 00:33 de 23/12, onde a tabela diz "sim".
- **Fechada antes do fim**, a pedido da gerência; o limite de uso também cortou quatro das onze áreas. O que faltou está em [Não coberto](#não-coberto).
- Tudo por software: nada foi visto nem ouvido no celular.

## Achados

As provas estão em `revisao/`, na pasta da área. As saídas refeitas estão em `revisao/saidas_0.1.416/`.

### Médios

| id | o jogador percebe | onde | lote | regressão do dia? | refeito na 0.1.416 | prova e medida |
|---|---|---|---|---|---|---|
| SAVES-1 | Perde a vida se levou o relógio para antes do ano 0 (ACELERADOR para trás) e depois abre sem rede, ainda com a versão antiga guardada no aparelho | `web/src/salvar_vida_view.ts` `lerVidaGuardada`: apaga o save que não entende. As versões até a 0.1.397 recusam relógio negativo | RT2 (`6816d251`) | sim | repetida entre a 0.1.397 e a 0.1.402; na 0.1.416 o trecho é o mesmo | `saves/atualizar.mjs 0.1.397 velhafora 12`: 2 luas → 0, e segue 0 com a rede de volta. A prova recua o relógio direto e segura o `sw.js` novo |
| SAVES-2 | As crateras feitas antes da 0.1.371 somem ao atualizar; só o console avisa. A primeira cratera nova grava por cima das antigas | `web/src/sim/mapa/save.ts` `VERSAO_GERADOR` 3 | LR1/LR3 (`de3e010b`) | sim, **declarada** no commit e no guia do mundo | não | `saves/matriz.mjs 0.1.342`: 3 crateras → 0. Só 0,29 % dos pontos de altura mudaram em 40 janelas |
| EM1 | Abre uma cratera num juncal, ela enche, e o peixe assustado foge e some em junco que não existe mais | `web/src/sim/agua_editada.ts`, `junco`: só descarta o junco que secou, e a cratera arranca todos | RT1 (`84ed9268`) sobre B63 (`0db7bc8b`) | sim, encontro de lotes | sim | `encontro_mundo/revisao_encontro_mundo_junco.test.ts`: 136 de 256 fugas. Em Node, não visto na tela |
| SOM-1 | Ao lado de um rio manso, no seco, toca o som de corredeira, que sobe e desce com ela parada | `web/src/main.ts` `aguaSomEm`: a água rasa da grade passa por água branca | RT3 (`f1182573`) | sim | sim | `fila_som/corredeira_falsa.mjs`: corredeira a 0,29–0,325 com a mansa a 0,20. **É pista para o B86**, cujo código ainda não estava no `main`. Não ouvido |
| A3 | Com dois caçadores juntos, o segundo golpe dentro de 0,8 s tira vida inteira, embora o guia diga que ela não pode ser atingida de novo | `web/src/perigo_view.ts:321` não pergunta `corpo.invencivel()` | – | não, antigo | sim | `caca/r5_bichos_combate/invencivel.mjs` (ramo da caça): perde 0,2 e mais 0,2 em 0,28 s. Os golpes são postos à mão; a frequência real não foi medida |
| NAT-1 | Aterro a até ~2,3 m de uma árvore queimada devolve a copa verde na hora | `web/src/sim/fogo.ts` `removerCombustivel` + `fogo_view.ts` `atualizarFlora` | – | não, antigo | não | `natureza/revisao_natureza_fogo.test.ts`: 17 de 17 a 1 m, 0 de 17 a 2,8 m. Em Node, com copa de teste |

### Menores

| id | o jogador percebe | onde | lote | regressão do dia? | refeito na 0.1.416 | prova e medida |
|---|---|---|---|---|---|---|
| A1 | Indo sozinha à comida, um toque no vazio a faz atirar e gastar 0,03 de fome | `web/src/sim/marca.ts` `resolverToque` (`noCaminho`) | RT2, R42 (`bfb2f469`) | sim | sim | `encontro_corpo/comida_tiro.mjs 1234 70`: disparo, fome 0,199 → 0,169; na 0.1.342, nada |
| PED-2 | Andando, um toque no vazio a para ~0,7 s para rosnar, mesmo com FOGO desligado | o mesmo do A1 | RT2, R42 (`bfb2f469`) | sim, pela letra do pedido | não | `pedidos/comportamento.mjs`: 7 amostras de 100 ms sem avançar; na 0.1.342, nenhuma |
| A2 | Se ela apaga no meio da carga do tiro, atira sozinha ao acordar | `web/src/sim/corpo.ts`: a carga congela com `bloqueio.quieta` | – | não; o desmaio de 3 s do RT2 dá mais chance | sim | `encontro_corpo/revisao_encontro_corpo_corpo.test.ts -t T2`. Não reproduzido no navegador em 5 tentativas |
| A4 | Com o dedo parado na tela depois do traço, ela não chega à comida até soltar | `web/src/main.ts` `livePath` | – | não, antigo | sim | `encontro_corpo/ida_dedo.mjs 42 63`: 30 s sem comer; solta, come em 2,5 s |
| C-1 | Dedo parado mas tremendo mantém o mundo em câmera lenta (a D2 diz "não com o dedo parado") | `web/src/sim/gestos.ts` `moverCaminho`: passo acima de 1 px conta | CB1 | caso que o conserto deixou fora | não | `controle/vizinhos_gesto.mjs` com `SO=d2,d2girando,d1`: tremor de ±1,2 px → 0,36x. Tremor sintético |
| C-2 | Traço que acaba em cima de tronco caído para até 4,3 m antes do fim | chegada em `web/src/sim/corpo.ts` | – | não; o CB1 só reduziu | não | teste da caça `r4_chegar_tronco.test.ts`: até 36 de 144 traços com tronco de 0,6 m; até 19 de 144 com 0,3 m |
| CUSTO-1 | Nada. Depois do primeiro fogo, a flora é percorrida 3 vezes por segundo até recarregar | `web/src/fogo_view.ts` `houveFogo` nunca volta a falso | B73 (`2749d4e1`) | em parte: antes parava quando não restava marca | não | `custo/fogo.mjs`: 0 → 3 percursos por segundo sem marca nenhuma; CPU abaixo do ruído |
| PED-1 | LEVAR AO RIACHO QUE ENCONTRA O LAGO só avisa e não sai do lugar, contra o pedido do B54 | `web/src/main.ts`, botão `testeRiachoLago`: não chama a busca além da janela | B54 não o cobriu | não, antigo | só o código | `pedidos/revisao_pedidos_riacho.test.ts`: 5 de 40 partidas, todas com encontro até 400 m |

### Transitório

**SAVES-3:** quem ainda tem o service worker da 0.1.342 e perde a rede no meio da atualização vê NÃO DEU PARA BAIXAR O JOGO, e TENTAR DE NOVO volta à mesma tela, com a versão antiga inteira no aparelho. Nada se perde. Antigo; não entra na conta.

## Pedem decisão

1. **R42 sem FOGO (PED-2 e A1):** o toque no vazio deve valer quando o FOGO está desligado, ou quando é ela que vai sozinha à comida?
2. **Água fora da opção:** o contrato diz que toda mudança na água entra desligada até a aprovação. O CB5 pôs parte atrás de ACERTOS DA ÁGUA e parte direto no ar: nublado que não encharca, nascente na cratera do rio, faixa nova da janela, bolsões da cratera e rastro acima de 60 Hz. São consertos da lista aprovada, mas mudam a água que se vê.
3. **Crateras antigas (SAVES-2):** confirmar que o operador sabe da perda.

## Defeitos da caça refeitos

As provas foram refeitas na 0.1.402 ou na 0.1.416 (água: no ramo do CB5, igual ao `main`).

| situação | ids |
|---|---|
| **Corrigidos: 97** | todos os que não estão abaixo, inclusive os 19 de "tira o controle" e os 2 de "perde progresso" |
| Só com ACERTOS DA ÁGUA ligado: 5 | AGD1, AGD2, r3_enchente-3, r3_enchente-4, r4_imagem-1 (por desenho: opção desligada) |
| Em parte: 4 | **AGD6:** faz onda no fio de água, mas quase não freia. **AGUA_CORPO-4:** 1 bote em 1500 ainda pousa em árvore (eram 10). **CF5:** 89 de 93 toques marcam o bicho de perto. **r3_estacoes_neve-1:** em neve média, 5 trocas de ritmo em 3 s (eram 31), agora pequenas |
| Sem veredito: 1 | **INT-5:** o som é pedido de novo, mas a prova acaba antes de ele chegar. |

- **r4_fogo_raio-1:** a prova da caça ainda acusa queimadura, mas ela não anda mais até a chama: em 21 incêndios, 0 vezes; em 5 o fogo se alastrou até onde ela estava (`controle/quem_chegou.mjs`).
- **r3_deslocamento-4:** conferido só na hesitação; a prova da carga usa um nome interno que mudou.
- **CLIMA-2:** a prova antiga não roda; vale o teste do próprio lote (`cb4_clima.test.ts`), que passa.
- **Provas velhas, não defeitos:** `relevo_fogo_chuva` e `r2_longe_e_tempo_virada_folhas` esperam o comportamento anterior; `r4_fogo_raio_raio` nunca foi defeito.
- **Decisões:** D1 a D8, D10 e D11 conferem no jogo ou na simulação, a D2 com a ressalva do C-1. D9: o golpe do traço não vale mais como tiro. D12 e D13: só leitura do código e, na D13, um caso no jogo (o golpe a acordou).

## O que está certo

- **Vida salva:** 0.1.342, 0.1.368 e 0.1.375 → 0.1.402 → a antiga → 0.1.402, campo a campo, sem perda. Preferências também.
- **Cache offline:** os arquivos do precache existem e têm o hash certo em 7 versões; atualizar da 0.1.342 com queda no meio não perde o jogo; sem a mata, o aviso aparece e TENTAR DE NOVO a traz.
- **MONTANHA desligada:** alturas, árvores e colisores iguais aos da 0.1.342 em 19 de 20 janelas; o relevo muda em 4, atribuído à lagoa do B60. Ligada, o preparo não depende da ordem nem da memória. Os saves ficam intactos.
- **Custo:** chamadas e triângulos iguais, fora a quantidade de bichos (parado, semente 42: 223 chamadas e 448 → 453 mil triângulos). CPU por quadro dentro do ruído. Sem vazamento em 54 trocas de janela. A abertura baixou de 2,79 para 2,38 MB com gzip.
- **Plantas (RT4):** densidade da grama idêntica; triângulos da flora −10 % na janela. Efeito de jogo, antes do B87: a área que esconde do caçador caiu 23 % e os frutos de moita e de chão subiram ~25 %.
- **Opções de ⚙ do dia:** as de imagem, controle e clima ligam e desligam sem erro; seções recolhidas; 25 botões de TELEPORTE em 3 sementes sem erro.
- **Vento (RT3):** nenhum programa novo compila na primeira rajada; teto de folhas respeitado.

## Documentação a corrigir

Nenhuma chega ao jogador. Linhas do `main` em `81618fb2`.

| onde | diz | o certo |
|---|---|---|
| `dados/terrenos.json:2` | as cores são só do mockup em `jogo/` | são as cores do chão do jogo; `jogo/` não existe. **A que mais engana** |
| `dados/acoes.json:2` | sem alvo marcado, o tiro é recusado | vai ao destino do caminho (R42); só sem marca nem caminho é recusado |
| `dados/acoes.json:2` | a reação ao golpe fica para criaturas futuras | já é usada quando o caçador acerta |
| `dados/acoes.json:7` | bote sem alvo marcado vai reto | mira o bicho miúdo à frente ou o ponto do caminho, e para antes do tronco |
| `dados/gestos.json:2` | nenhum gesto de dois dedos | giram a câmera e dão zoom |
| `dados/perigo.json:2` | célula em chamas tira `dano_por_s` | só liga a queimadura; o dano é `queimadura_vida_s`, em `necessidades.json` |
| `dados/superficie.json:2`, `sim/superficie.ts:573`, `relevo_view.ts:53` | 1 vértice por célula, raio 0,26 | 2 segmentos por célula, raio 0,4 |
| `dados/estilo.json:2` | MÉDIA reflete com raio curto | MÉDIA e BAIXA refletem só o céu |
| `dados/particulas.json:2` | o modo AUTO corta pelo fps | quem decide é o perfil |
| `dados/microfauna.json:77`, `sim/cenario_vivo.ts:591` | o esquilo sobe para a copa | entra no buraco do tronco |
| `sim/fogo.ts:17`, `:38`, `:443`, `main.ts:3048` | o fogo nasce da corrida e não faz nada a ela | nasce do tiro e do raio; queima e acorda |
| `testes_versao.ts:35` | FAIXA DO JUNCO de 0,9 u | 0,5 u (R41) |
| `docs/guias/flora.md:199` | sem caída na janela, pede para apertar de novo | a busca segue sozinha (B54) |
| `docs/guias/medicao.md` | a busca nunca só avisa | falso para o botão do PED-1 |
| `docs/guias/criatura.md:27` | tiro "no meio de um caminho" | dizer se vale para a ida sozinha (A1) |
| `docs/conceito/montanha.md:7`, `conceito/README.md:23` | 10 decisões; itens M1 a M11 | 11 decisões; faltam MA2 a MA4 |
| `docs/conceito/montanha.md:32`, `biomas.md:7` | temperatura → guia do mundo | é o guia do clima |
| `docs/conceito/montanha.md:311-323` | etapas já feitas pela MA1 como futuras | podar; o que resta é da direção |
| `README.md:4` | o trabalho está na construção do mundo | o foco é o esqueleto jogável |
| `docs/ROADMAP.md`, RT5, RT6 e MA3 | "Depois do RT4" | o RT4 já publicou |

O guardião não vê o texto dos `_leia`, comentário com regra velha, número citado em prosa nem condição "depois do X" já cumprida.

## Suspeitas

- **Teleporte sem peixes (era o EM2, derrubado como regressão):** ao forçar o salto para longe, a água abre com 0 a 13 peixes conforme o tempo da troca; na 0.1.342 também varia (4 numa rodada). Pelo botão, 2 de 2 lugares saíram iguais a abrir ali.
- **Borboletas:** o enxame de um trecho ainda não visto nasce opaco a ~20 m, na borda da vista (`natureza/revisao_natureza_bichos.test.ts`, 0.1.416). Não se sabe se é do dia: o teste não roda na versão anterior ao RT1.
- **Som da cratera no rio (FA-1):** `aguaSomEm` não pergunta `trechoSolto`, então a água quase parada soaria como o rio antigo (2 de 4 crateras, em Node, na junção dos ramos). O trecho continua assim na 0.1.416; o som no jogo não foi medido. Também serve ao B86.
- **Save futuro:** se `VERSAO_VIDA` subir, a versão antiga em cache apaga a vida nova. As crateras têm proteção contra isso; a vida, não.
- **Água funda:** `profundidadeAguaDela` consulta o mapa sem memória, ~6 vezes por quadro; estimado em 0,1–0,25 ms perto de rio.
- **LOBO NADANDO NO RIO, semente 7:** desistiu depois de 3 janelas, não de 8.
- **Folha da bétula no outono:** a copa só amarela, e a folha que cai pode sair alaranjada.

As demais estão nas pastas das áreas ou dependem do aparelho.

## Não coberto

- **Saves:** 0.1.378, 0.1.390 e 0.1.397 campo a campo; MONTANHA com crateras guardadas; painel aberto quando a aba morre.
- **Pedidos só lidos:** R25 (fuga até o junco), R28, R29, R31, R34, R41 e R42 com inimigo marcado; B53, B57, B61 a B64 e B67 a B76.
- **Código que entrou depois:** até as 00:33, B85 a B88 e R43 só tinham linha no roadmap; o código deles não foi revisado.
- **Pico na troca de janela e custo do susto dos peixes:** sem conclusão.
- **Imagem:** poucas fotos por software (montanha, plantas, vento).
- **Segundo agente contra cada achado:** não houve. Cada área tentou derrubar os próprios, e a sessão principal refez os marcados "sim".
- **Só o aparelho diz:** FPS, engasgo, custo de GPU do furo das copas, tremor do dedo e som.
