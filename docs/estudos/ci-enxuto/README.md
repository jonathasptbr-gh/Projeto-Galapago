# CI enxuto para publicar, CI completo para a versão estável

Estado: aberto
Destino: linha nova na fila de acabamento do [roadmap](../../ROADMAP.md#acabamento--fila-única-ao-lado-do-esqueleto); o feito vai ao [protocolo](../../PROTOCOLO-AGENTES.md#publicar) e ao [guia web](../../guias/web.md).

O pedido: testar logo o que mudou e, de tempos em tempos, rodar tudo para marcar uma versão estável. **É viável.** Nada daqui está no CI.
Medido em 600 runs do GitHub (17 a 25/12); o detalhe é de 22 a 25/12, e os lotes são os 17 juntados desde a noite de 24/12. "Estimado" é conta, não medida.

## Para escolher

| desenho | do pronto ao site | o que pode ir ao ar com erro | esforço |
|---|---|---|---|
| **Hoje** | 41 min | o que só os e2e lentos pegam | — |
| **A** completo só no ramo; enxuto no main | ~20 min (estimado) | o de hoje, mais o erro que só a junção cria e só um teste pesado vê | meio lote |
| **B** enxuto no ramo e no main; completo com hora marcada | ~11 min (estimado) | o de C, escondido por horas ou por um dia | um lote |
| **C** como o B, mas o completo roda sozinho depois de cada publicação | ~11 min (estimado) | erro que só um teste pesado vê, por ~15 a 30 min | um lote |

**Recomendação: C.** Dá a rapidez do B, e o erro aparece com 1 a 3 lotes suspeitos, não com um dia inteiro. O mecanismo já existe: os e2e lentos rodam assim hoje.

## 1. Para onde vai o tempo

Mediana por lote, do último commit ao site, em minutos (medianas não somam exato):

| CI do ramo | espera pela junção | junção e CI do conjunto | CI do main e publicação | total |
|---|---|---|---|---|
| 12 | 2 | 12 (10 de CI) | 10 | **41** (30 a 62) |

- Cerca de 80% é CI; o método custa poucos minutos depois do verde. Fora da conta: as rodadas anteriores do ramo, 3 por lote (até 6).
- A suíte manda no relógio: cada parte leva de 5 a 7 min, e a mais lenta das seis, 9 (11 nos dias ruins). Gate 1 min, build 35 s, e2e rápido 2,4 min, publicar 32 s.
- Fila: quase zero no comum; com muitas sessões abertas, um em cada dez jobs do Web espera mais de 3 min. A conta roda 20 jobs ao mesmo tempo.

## 2. O que a suíte completa pegou

De 22 a 25/12, 18 runs com a suíte vermelha:

| causa | runs | testes | tempo do teste |
|---|---|---|---|
| limite de tempo estourado | 10 | montanha, margem, água, travessia | 14 a 440 s |
| erro de verdade | 8 (6 lotes) | `b5_glsl_dominio`, `testes_versao`, `escala_pontos`, `bocas_janela`, `bacias_worker`, `salvar_vida` | 0 a 2 s |

- **Os 8 erros de verdade caíram em testes de até 2 s.** Um pesado (`agua_ordem`) também acusou, no mesmo run em que dois rápidos já acusavam.
- Todos os 8 estavam ligados ao que o lote mudou. O único que veio da junção (`salvar_vida`) também é rápido.
- Desde a noite de 24/12, os 7 runs de conjunto concluídos e os 10 de código no main saíram verdes: a repetição não achou nada.
- Os e2e ficaram vermelhos em 12 runs. Vários consertos mexeram na espera do próprio teste; não conferi um por um. Eles já não seguram o site.
- **Limite desta prova:** são 3 dias, e as sessões rodam testes antes de subir o ramo. O que um pesado pegou antes do CI não aparece aqui.

## 3. Escolher só o que a mudança toca

Simulado nos 17 lotes, pelas importações mais os arquivos que os testes leem como texto:

- A escolha pega metade dos testes (mediana de 209 em cerca de 414), mas **13 dos 17 lotes puxam os pesados da montanha**, e aí o relógio não cai. Só 4 lotes baixariam a ~1 min.
- Motivo: os testes da montanha importam `mundo_chunks.ts`, que traz o desenho junto. Separar essa função cortou até 30% da soma de alguns lotes, e o arquivo de 440 s continuou entrando.
- O grafo do Vitest (`--changed`) não vê texto lido: o `b5_glsl_dominio`, que varre os shaders e pegou 2 dos 8 erros, ficaria de fora.

**O corte que funciona é pelo tempo do teste, não pelo diff.** Dos 418 arquivos, 293 levam menos de 10 s: juntos rodaram em 2 min 43 s num contêiner de 4 núcleos, todos verdes. Os 125 pesados são 94% do tempo.
Com o grupo rápido, nenhum dos 8 erros teria escapado. O `web/tests/tempos.json` já lista só os pesados: a separação sai dele.

## 4. Os testes lentos

Segundos por arquivo no CI, e quanto sobraria com só a primeira semente de cada caso (estimado):

| arquivo | s | 1 semente | arquivo | s | 1 semente |
|---|---|---|---|---|---|
| `ma1_montanha` | 440 | 148 | `ma4_volta_3` | 197 | 66 |
| `m0_montanha` | 405 | 49 | `ma3_flora` | 182 | 39 |
| `ma2_rios` | 387 | 70 | `ds11_margem` | 181 | 58 |
| `ma4_volta_2` | 358 | 72 | `b60_baixada_montanha` | 174 | 51 |
| `m0_montanha_agua` | 346 | 76 | `pn1_montanha_pedra` | 136 | 41 |
| `ma4_volta` | 344 | 73 | `serra_mundo` | 131 | 48 |
| `ma3_margem` | 231 | 53 | `neve_montanha` | 123 | 46 |
| `ma4_formacoes` | 224 | 77 | `tl1_teleporte` | 116 | 59 |
| `pt1_travessia` | 201 | 44 | `mata_zonas_plano` | 115 | 65 |
| `ma3_cobertura` | 199 | 54 | `pt1b_pedras_agua` | 115 | 24 |

- São lentos porque geram a montanha de novo em até 10 sementes. Um arquivo não se reparte entre máquinas: o de 440 s é o piso da suíte, com quantas partes houver. Dividir os seis maiores baixa esse piso sem perder prova.
- **A completa não cabe no tempo do enxuto.** Com uma semente por caso, a soma cai de 8.440 para ~3.760 s e a suíte iria a ~4 ou 5 min (estimado): é o próximo passo se o enxuto deixar passar erro. As várias sementes, que o contrato pede, ficam no completo.

## 5. As duas versões

- **De teste:** a que está no site. **Estável:** a última que passou em tudo. O completo verde no main cria a tag `estavel-0.S.P` e uma release com o mesmo nome.
- **No jogo:** `versão 0.S.412 · última estável 0.S.409`, na abertura e em ⚙, gravada no build e no `version.json` (campo `estavel`). O selo de uma versão só muda na publicação seguinte.
- **Um endereço só.** O segundo já foi recusado (DS15), e os dois dividiriam o mesmo save e o mesmo cache do aparelho.
- **Voltar:** `git revert -m 1` do lote e push; em ~5 min está no ar com número maior, e o celular avisa. Republicar o build antigo não serve: o aviso do jogo só aparece para versão mais nova.
- **Quando roda:** depois de cada publicação de código, uma rodada por vez; a que espera cede à mais nova (`tools/vez_lentos.sh`). Leva ~15 a 30 min com a espera.
- **Quem conserta:** a sessão que publicou, como hoje. Vermelho no completo não tira o site do ar, mas **nenhum lote novo entra** até o conserto ou o revert. O `culpado` do `tools/juntar.mjs` acha o lote.

## 6. Riscos e o que nunca sai do enxuto

- **Erro escondido:** no C dura até o completo seguinte; no B, até a hora marcada, com vários lotes em cima.
- **Mundo:** erro que só aparece em certas sementes passa pelo enxuto. Lote que mexe em `web/src/sim/mapa/` ou `dados/` roda o completo no ramo antes de entregar.
- **Save:** não há migração, e o save velho é descartado; publicar e reverter não pioram isso.
- **Publicação concorrente:** a fila do Pages e o `tools/ordem_publicacao.mjs` ficam como estão.
- **Nunca sai do enxuto:** guardiões dos docs e do código, tipos, testes das ferramentas, build, os 293 rápidos e o e2e rápido, que prova que o jogo abre e que o aparelho consegue atualizar.
- **Segurança:** só o job da tag ganha escrita no repositório, só no main e depois do completo verde; nunca em pull request. O Pages continua restrito ao job de publicar.

## 7. Custo

- **Dinheiro:** zero nos dois casos; repositório público não paga o runner padrão. O recurso escasso são os 20 jobs ao mesmo tempo.
- **Hoje:** ~4.180 min de runner em 9 h para 17 lotes, ~245 por lote (ramo 160, conjunto 19, main 27, e2e lentos 40).
- **C:** ~105 min por lote (estimado: ~9 por rodada enxuta, ~105 por completo, dividido entre os lotes da mesma publicação).
- **Espera das sessões:** cada rodada do ramo cai de ~11 para ~4 min (estimado).

## O que muda se ele escolher o C

1. `web.yml`: a suíte vira o grupo rápido em 2 partes. `lentos.yml` vira o completo: suíte inteira, e2e lentos e a tag. O ramo pode pedir o completo à mão.
2. Protocolo §Publicar: sai o CI do conjunto; entra a trava do completo vermelho. `tools/estado.sh --ci` passa a dizer a última estável.
3. `AGENTS.md`, com o "sim" do operador: "o push em `main` roda o gate enxuto e publica; o completo roda em seguida e marca a versão estável".
4. Depois de uma semana, contar o que só o completo pegou: se for mais de um erro de verdade, entra a suíte com uma semente no enxuto.
