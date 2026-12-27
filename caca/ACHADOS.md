# Caça a bugs, etapa 1: jogo e simulação

## Resumo

- **19 defeitos confirmados**, cada um achado por um agente e refeito por outro. Nenhum prende o jogador de vez nem perde progresso.
- Mais **1 fato que pede decisão** do operador (o golpe do caçador por cima do rio), que não conta como defeito.
- **Céticos:** dos 17 achados distintos que receberam, não derrubaram nenhum, corrigiram a causa ou o tamanho de 8 e passaram 1 para decisão. Das 4 suspeitas que receberam, provaram 3 (já contadas nos 19) e derrubaram 1.
- **O padrão:** a montanha chegou depois, e várias regras antigas continuam medindo distância só no plano, sem olhar a altura.
- Código examinado: `b9aaa835` (jogo da 0.1.896). Tudo foi medido em Node ou no Chromium sem desenho. **Nada foi visto em imagem nem no aparelho.** Taxas vêm de traços, botes e lugares sorteados: não são a frequência de quem joga.

Caminhos de código a partir de `web/src/`. Provas: `T:` é `web/tests/caca/` (rodar em `web/` com `pnpm exec vitest run tests/caca/<arquivo>`); `J:` é `caca/` (rodar na raiz com `node`). Tamanho: P até ~10 linhas, M um dia de lote ou menos, G mais que isso. O código entre parênteses é o nome do achado nas provas.

## Defeitos

### Tira parte do controle

**2C-01 (VIDA-5). Faminta junto do paredão, ela recusa os traços por uma fruta que já desistiu de alcançar.**
- **Jogador:** a fruta está lá embaixo ou atrás da parede. Ela tenta, desiste, e continua dizendo "QUER COMER" e largando o caminho que a leva embora.
- **Frequência:** só com SOBREVIVÊNCIA, fome baixa e paredão perto. Nessa situação, obedeceu 20 de 75 traços (sementes 42 e 17).
- **Causa:** `sobrevivencia.ts` `aoTraco` olha `instintoAlvo` sem descontar o ponto evitado (`evitar`), e `sim/comer.ts` `procurarNoBuffer` tem teto de altura, mas não piso. O guia da criatura diz que ela "desiste e evita aquele ponto por um tempo".
- **Prova:** `J: cetico/teima.mjs 17 63 85 -697 254` e `... 42 63 88 -763 110`. Com o patch e a ordem dos traços invertida (`ORDEM=2`, `cetico/teima2.mjs`): 38 de 41 obedecidos com piso de altura, contra 15 de 40 sem ele.
- **Conserto (P/M):** piso de altura na procura e descontar `evitar` ao escolher o alvo do instinto. Só o piso foi medido.

**2C-02 (VIDA-2). O dedo em cima da fruta marca outra, ou nada.**
- **Jogador:** toca na fruta que vê no arbusto e o anel acende noutra.
- **Frequência:** quanto mais alta, pior. Semente 42: certa em 42 de 44 toques até 0,5 m do chão, 12 de 43 entre 0,5 e 1 m, 2 de 43 entre 1 e 1,4 m. Semente 7: entre 0,8 e 1,4 m, de 9 em 81 a 17 em 31, conforme a rodada. "Certa" é a até 0,3 m; numa moita cheia a vizinha costuma servir.
- **Causa:** `main.ts` `tocaveisAgora` procura a fruta no ponto do chão sob o dedo. Os bichos já usam onde o corpo aparece (`vistoEm`); a comida ficou de fora.
- **Prova:** `J: vida/toque_fruta.mjs 42 63 80`; `J: cetico/toque.mjs 7 63 95`. Com o patch (`__CF2`), na mesma rodada: 36 de 57 certas contra 17 de 57.
- **Conserto (M):** procurar pela fruta que aparece sob o dedo. Fazer junto com a 2C-03. Sobram toques que não marcam nada, por causa não investigada.

**2C-03 (VIDA-1). Aceita marcar fruta que a boca não alcança.**
- **Jogador:** o anel acende, ela vai, para embaixo e nunca come, sem aviso.
- **Frequência:** toda fruta entre 1,4 e 2,2 m do chão (7 a 15 % das boas). 0 comidas em 16 marcadas nesta faixa.
- **Causa:** o toque e a marca vão até 2,2 m (`main.ts` `tocaveisAgora`, `quadroDaMarca`); a boca, até `alcance_alto`, 1,4.
- **Prova:** `J: vida/marca.mjs 7 60 90`.
- **Conserto (P):** o toque usar `alcance_alto`, ou avisar (D2).

**2C-04 (CONTROLES-2). Dois toques rápidos em lugares diferentes: o primeiro some.**
- **Jogador:** marca o caçador e toca fora em seguida para atirar; a marca não pega.
- **Frequência:** sempre que os toques estão a mais de 70 px e o segundo dedo sobe até 280 ms depois do primeiro.
- **Causa:** `sim/gestos.ts` `soltarCaminho` sobrescreve o toque pendente sem o emitir.
- **Prova:** `T: controles_dois_toques_longe.test.ts` (falha de propósito); `J: cetico/dois_toques.mjs` (400 ms avisa "SEM SONO"; 120 ms, nada). `J: controles/dois_toques_longe.mjs` não serve de prova: o controle dela também falha.
- **Conserto (P):** em `Gestos.tick`, soltar o pendente quando o segundo dedo não pode formar o toque duplo. Não em `soltarCaminho`: ali o primeiro sairia com o ponto e os alvos do segundo. Ensaiado, com 375 testes de gestos, corpo e controles verdes.

**2C-05 (CORPO-5). Para numa quina de falésia com o traço livre logo à frente.**
- **Jogador:** na montanha ela para e não segue; outro traço resolve.
- **Frequência:** ~1 % dos traços sorteados na montanha (7 de 635; antes, 13 de 1.758).
- **Causa:** `sim/corpo.ts` `_desvioLeque` desiste aos 36 desvios sem avanço (5 dos 7) ou aos 80 (2 dos 7). Parar quando não dá é decisão; aqui há reta livre até o traço, a 0,3–0,9 u.
- **Prova:** `T: cetico_sede.test.ts` (`SEM=5,99,42`); `T: corpo_barrada.test.ts`.
- **Conserto (M):** ao esgotar o leque, procurar o primeiro ponto do traço em reta livre a até ~2 u e ir a ele. Só zerar a conta resolve 5 de 7.

### Quebra a imagem

**2C-06 (VIDA-6). O salto do caçador o põe do outro lado do paredão num quadro.**
- **Jogador:** protegida pela parede, ela vê o bicho aparecer do seu lado.
- **Frequência:** rara, na montanha. Com barreira entre os dois, 9 de 103 encontros tiveram passo acima de 1 u num quadro (máximo 4,1 u); ao acaso, 2 de 400. Visto no carnívoro; o herbívoro usa o mesmo código, mas não apareceu em 211 pares.
- **Causa, em dois pontos:** `sim/cacadores.ts` (`u = dt / golpeT`) junta no último quadro o que a parede segurou, e `sim/perigo.ts` `moverContornando` só confere a chegada na segunda tentativa.
- **Prova:** `T: cetico_67.test.ts` (rápida: `SEM=17 N=4`, 1 de 12, 2,91 u). Com o patch (`__CF6`): 0 de 103, e 115 testes dos caçadores verdes. O "21 de 92" de `T: vida_atravessa.test.ts` está inflado: conta raspão de quina.
- **Conserto (P):** golpe em velocidade constante, só por chão livre; são precisas as duas correções.

**2C-07 (CORPO-2). O bote contra o paredão entra na parede e volta num quadro.**
- **Jogador:** ela voa para dentro da face e reaparece embaixo.
- **Frequência:** 3 a 5 % dos botes em rumo sorteado na montanha (35 de 1.073 pela altura, até 2,7 u); mirando a parede, bem mais.
- **Causa:** `sim/mundo.ts` `alvoDoBote` escolhe o pouso antes do voo para falésia e para descida, mas não para subida (`sobeDemais`), que só se vê no fim.
- **Prova:** `T: cetico_bote.test.ts` (`SEM=5 N=20`, 20 s): 2 de 69 hoje, 0 com o conserto.
- **Conserto (P):** incluir `sobeDemais` na condição. Os 13 casos que sobram têm outra causa, provavelmente pedra alta.

**2C-08 (CORPO-1). O pulo automático termina com um tranco para trás.**
- **Jogador:** correndo barranco acima ou pulando degrau, ela recua de 0,4 a 1 u no pouso (máximo 1,4; 2,2 no primeiro censo).
- **Frequência:** ~5 % dos pulos de encosta correndo (19 de 344) e 2 de 22 degraus.
- **Causa:** no ar ela segue virando com o traço (até 39°) e passa do ponto no último quadro; `sim/corpo.ts` `_validarPouso` a puxa de volta. O ponto escolhido era bom em todos os casos. Voar mais longe correndo é decisão, não defeito.
- **Prova:** `T: cetico_pulo.test.ts` (`SEM=5,99,3,11 N=45`). Rumo fixo e parada no ponto escolhido: 0 de 343 e 0 de 17.
- **Conserto (M):** guardar o pouso na decolagem e ir reto até ele, sem passar. Junto, `_tentarPuloObstaculo` valida o pouso no alcance real da corrida (hoje confere a ~1,95 u e cai a ~3,8). Não trocar o `Math.max` da velocidade: ela frearia no ar.

**2C-09 (FAUNA-1). O peixe assustado atravessa a cachoeira.**
- **Jogador:** o peixe passa da água de cima para o poço, ou ao contrário, e salta 0,8 a 1,8 u de altura num quadro.
- **Frequência:** só ao assustar peixe perto de queda. 343 de 5.022 sustos nas sementes 99 e 1; em 10 sementes, 45 de 1.218 quedas.
- **Causa:** `sim/fuga_peixe.ts` `mapearFuga` e `trechoMolhado` olham profundidade, não o nível da água.
- **Prova:** `T: cetico_peixe.test.ts` (`SEM=99 N=60`, 2 min). Com a comparação de nível: 0 de 5.022, e os peixes fogem igual.
- **Conserto (P):** recusar o vizinho com nível a mais de ~0,6 u.

**2C-10 (GERACAO-1). Árvore da montanha saindo de dentro de um matacão.**
- **Jogador:** a pedra cobre de 0,2 a 1 u do tronco.
- **Frequência:** 8 de 994 árvores da montanha, em 5 de 20 janelas; na serra, 0 de 805.
- **Causa:** `sim/flora_plano.ts` `planejarFlora` só recusa a pedra com o **centro** na célula da árvore, e a pedra tem até 1,3 u de raio.
- **Prova:** `T: geracao_arvore_na_pedra.test.ts` (falha de propósito, 8 de 8; sem as pedras da montanha, 0); `T: cetico_montanha.test.ts` mede a malha desenhada.
- **Conserto (P/M):** distância menor que o raio da pedra, olhando também as árvores do chunk vizinho. Muda o mundo: sobe a `VERSAO_GERADOR`.

### Menor

**2C-11 (VIDA-3 e CONTROLES-1, achado por duas áreas). A marca fica acesa no fruto já comido.** Com outra fruta a menos de 0,3 m, ela come uma e para, com o anel aceso. `main.ts` `quadroDaMarca` aceita qualquer fruta a 0,3 m; a mordida exige 0,08. Frequência: 6 a 7 de 7 com vizinha, na semente 7. Prova: `J: controles/marca_do_comido.mjs 7`; `J: vida/marca_presa.mjs 7`. Conserto (P): 0,08 nas duas, ou passar à vizinha (D3).

**2C-12 (CORPO-4). Tiro ou golpe no meio do pulo automático a deixa dentro da pedra.** O avanço para e a queda segue. Ela sai em menos de 1 s em quase todos os casos. Tiro no trote: 265 de 612 interrupções; no controle, 1 de 312. `sim/corpo.ts` `_passoCorpo`. Prova: `T: cetico_ar.test.ts`; `T: corpo_sede_e_ar.test.ts -t interrompido`. Conserto (P/M, com a 2C-08): o tiro só começa a carregar no pouso, e o golpe não corta o arco.

**2C-13 (CORPO-3). Com a sede zerada ela não pula obstáculo, mas pula degrau.** `sim/corpo.ts` `_tentarPuloAuto` é o único pulo automático que não lê `bloqueio.pular`. Sempre: 49 pulos de degrau e 0 de obstáculo. Prova: `T: cetico_sede.test.ts`. Conserto (P): uma condição (D4).

**2C-14 (S2). Atrás do alvo marcado, neve, vau e encosta não a freiam.** No fim do traço, por até 3 s, ela corre a 3,44 m/s onde a rota faz 1,69. `sim/corpo.ts` `_perseguir` não aplica `_fatorTerreno` nem o da encosta. Prova: `T: cetico_corpo.test.ts` (linhas S2). Conserto (P): multiplicar pelos dois; medido, dá 1,72.

**2C-15 (S4). A bola de fogo acerta o caçador e não o queima.** Um toque sem fogo com a bola no ar, mesmo recusado, apaga o tipo do tiro anterior. Raro: fome quase zerada ou FOGO desligada durante o voo. `main.ts` `tratarToque` escreve `corpo.tiroComElemento` antes de o comando ser aceito. Prova: `T: cetico_corpo.test.ts` (linhas S4: `[fogo]` vira `[]`); o caminho pela fome só foi lido. Conserto (P): o impacto ler o tipo do projétil.

**2C-16 (VIDA-4). Bebe do alto do paredão.** Com a água até 7,3 u abaixo, a sede enche. No começo do mundo, 0 %; em beira de cachoeira, 9 a 12 % dos pontos; de lago da montanha, 18 a 35 %. `sim/comer.ts` `naBeira` não recebe altura. Prova: `J: vida/bebe_do_alto.mjs 17 -1038 171` (3,25 u abaixo). Conserto (P/M): só água a ~1 u do pé dela; não ensaiado.

**2C-17 (FAUNA-2). Depois da cheia, o pássaro do chão cisca dentro d'água.** Clima real, 8 dias, 4 sementes: até 0,30 u de água, quando o limite do código é 0,15. ~0,1 % do tempo perto do rio. `sim/microfauna.ts` `conferirAgua` só relê a água perto de cratera ou aterro. Prova: `T: cetico_passaro_real.test.ts`. Conserto (P): reavaliar o limite para rato e pássaro enquanto a cheia muda; não ensaiado.

**2C-18 (S1). Cogumelo em pé no paredão da montanha.** 50 de 537 em parede acima de 30°, alguns quase a prumo; na serra, 3 de 105 sobre laje, um deles enterrado. `sim/flora_plano.ts`, laço de `tufosDeCogumelo`, não checa parede nem laje como as outras plantas. Prova: `T: cetico_montanha.test.ts`. Conserto (P): as duas checagens; muda o mundo.

**2C-19 (CONTROLES-3). Dedo desenhando na chegada do TELEPORTE a manda de volta.** Só no menu de testes: começar o traço durante "PROCURANDO…" e mexer ao chegar. Nasce uma rota de 61 m para o lugar antigo. `main.ts` `porNoPonto` não cancela o gesto. Prova: `J: cetico/teleporte.mjs`. Conserto (P): `anularGesto(gestos.cancelarTudo(nowMs()))` antes do `porEm`; ensaiado.

## Perguntas ao operador

| # | pergunta | recomendação |
|---|---|---|
| D1 (VIDA-7) | Um rio estreito protege do bote do caçador? Hoje ele fere por cima: 23 de 103 encontros com barreira, 0 de 400 ao acaso. O guia só fala da água onde **ela** está. | Fica como está: um salto de 4,5 m sobre riacho é natural. Só o guia ganha a frase. |
| D2 (2C-03) | Fruta alta demais: não marca, ou marca e avisa? | Não marca a alta quando há outra ao alcance; sozinha, avisa "ALTO DEMAIS". |
| D3 (2C-11) | Comida a fruta marcada, a marca apaga ou passa à vizinha? | Apaga: o guia diz que ela sai quando o alvo some. |
| D4 (2C-13) | Com a sede zerada ela também não pula degrau? Hoje isso a ajuda a chegar à água. | Sim, a mesma regra para todo pulo; o caminho a pé continua. |

## Suspeitas (sem prova)

- **Mordida dela e captura da presa só no plano** (`main.ts` ~1637, `sim/perigo.ts` `passoPresa`): morderia por cima de parede ou ponte. Falta medir.
- **Beber parada em cima do tronco-ponte:** `naBeira` lê a água debaixo dele. Só lido.
- **Caçador na disputa por comida inalcançável** correria no lugar sem prazo (`sim/cacadores.ts`, `case 'disputa'`). Só lido.
- **Bote no quadro seguinte à troca de janela:** `_ateOTronco` usa `_mundoReal`, que só se atualiza no passo; as árvores estariam 16 células fora. Só lido, raro.
- **Marcha parada:** 1 em 5.362 traços (semente 2024, (-739,62, -223,15)); não reproduzido.
- **Pouso apertado:** 2 de 8.891 botes acabam onde a pé ela quase não anda; falta ver se outro bote a tira.
- **Tronco caído atravessando** raízes (30), pedra (11) ou outro tronco (3), em 48 janelas. Falta ver a imagem.
- **Cratera perto da divisa da janela, alcançando um chunk só pela laje:** a fila usa `selosAlcancamChunk`, e a edição, `chunksDasLajes`. Só lido.
- **Rato e pássaro na parede:** 24 de 538 ratos cruzam trecho acima de 63° no caminho da toca. Vizinho do R45.
- **Derrubada:** "o empurrão do golpe se perde no bote". É decisão: no ar ninguém a acerta.

## Causas comuns

| # | causa | defeitos | conserto que serve a todos |
|---|---|---|---|
| A | Regra antiga mede só no plano, e a montanha pôs altura no meio | 2C-01, 02, 03, 06, 07, 09, 16, 18 | cada pergunta de alcance recebe a altura |
| B | O pouso escolhido e o pouso feito são contas separadas | 2C-07, 08, 12 | guardar o pouso na decolagem e voar até ele |
| C | A mesma regra escrita em vários lugares, e um ficou para trás | 2C-03, 10, 11, 13, 14, 18 | uma função só por regra |
| D | Estado escrito cedo demais, ou lido uma vez só | 2C-04, 15, 17, 19 | ligar o dado ao objeto dele (toque, projétil, lugar) |

## Lotes propostos

| lote | defeitos | arquivos | tamanho |
|---|---|---|---|
| **1. Pulo e bote** | 2C-05, 07, 08, 12, 13, 14 | `sim/corpo.ts`, `sim/mundo.ts` | M |
| **2. Comida, água e toque** | 2C-01, 02, 03, 04, 11, 15, 16, 19 | `main.ts`, `sobrevivencia.ts`, `sim/comer.ts`, `sim/gestos.ts` | M |
| **3. Caçador na parede** | 2C-06 | `sim/cacadores.ts`, `sim/perigo.ts` | P |
| **4. Peixe e pássaro** | 2C-09, 17 | `sim/fuga_peixe.ts`, `sim/microfauna.ts` | P |
| **5. Plantio na montanha** | 2C-10, 18 | `sim/flora_plano.ts` (sobe a `VERSAO_GERADOR`) | P |

Os cinco não dividem arquivo e podem ir em paralelo. Ordem sugerida, pelo que o jogador mais sente: 2, 1, 3, 4, 5. O 4 pode precisar de uma linha no `main.ts` (o nível da água para o peixe); nesse caso, depois do 2.

## Varrido e limpo

**Rodado:**
- **Rota:** 5.362 traços (4 sementes, planície e montanha, filhote e adulta): nenhum NaN, nenhuma rota sem fim em 60 s, nenhuma parada em cima de falésia. 8.891 botes: nenhum pouso dentro de sólido.
- **Trilha até o topo da montanha:** 21 sementes, 506 trechos subidos com o corpo real, 0 falhas. **Nascer:** 90 sementes, 0 inícios ruins.
- **Mesmo lugar por janelas e ordens diferentes** (semente 42, 14 lugares): mapa, relevo, água, árvores e colisores iguais. A grama muda pouco na borda do chunk; `frieza` difere na montanha, e não foi medido quanto.
- **Cratera longe:** os chunks que não se refazem mudam no máximo 1,2e-6 nos 4 medidos.
- **Microfauna e cenário vivo** por 20 a 40 min: sem NaN, sumiço à vista, rato na água nem esquilo fora do lugar.
- **Recarregar** dormindo, apagada, com fome zero, envenenada, queimando, molhada e à noite: tudo volta igual.

**Só lido, sem defeito:** troca de janela (todo campo de posição do corpo e do `main.ts` se desloca), passo do tempo e câmera lenta, dois dedos, opções de ⚙, pausa e relatório, SOBREVIVÊNCIA ligada e desligada, posse do save entre abas, `necessidades.ts`, `fases.ts`, `frio_sono.ts`, `clima.ts`, `tempo.ts`, `fogo.ts`, `frutos.ts`, vento, sopro, poças, pedras e folhas soltas, `coordenador_fila.ts`.

**Causas antigas (C1 a C18), por amostra:** C1, C2, C3, C5, C6, C14, C15 e C17 continuam consertadas, por leitura. C8 e a cratera longe (C12), sem sinal de volta. As outras não foram conferidas.

## Não varrido

- Duas crateras juntas, e cratera sobre rio, ponte, cachoeira ou lago do alto, com troca de janela e volta.
- Mundo do Worker × da página, e boot no lugar × chegar andando, comparados por teste.
- Troca de janela no meio de pulo, bote ou ponte, e 30/60/120 Hz: só leitura, sem rodar.
- Uma vida inteira jogada até morrer e recomeçar; recarregar nadando, na montanha, na neve, morta, com relatório aberto ou com o caçador atacando.
- Corpo com água que muda (cratera, cheia, vazante), sair da água em beira íngreme, travessia de pedras, teclado, meio porte.
- `passagem.ts`, `tronco_grosso.ts`, `travessia.ts`, `atracao_travessia.ts`, `vento_copa.ts`, `flor_vento.ts` e o ACELERADOR negativo: não lidos. `anel_pulo.ts`: não lido por dentro.
- Bichos depois de uma cratera, em corrida longa; descer a trilha; coordenadas muito longe da origem.
- Defeito da etapa 2: nenhum apareceu no caminho.

## Repetições notadas (para o estudo de reaproveitamento)

- **"Essa fruta existe e se alcança?"**: quatro vezes no `main.ts` (`procurarComida` da sobrevivência, `tocaveisAgora`, `quadroDaMarca`, `comerFruto`), com raios de 0,08, 0,3 e 0,9 e alturas de 1,4 e 2,2.
- **"Dá para passar daqui até ali?"**: `Cacadores.barreira`, `moverContornando` (`livre`) e a reta do corpo dela.
- **"Posso pular agora?"**: escrita à mão em `_tentarPuloAuto` (incompleta), `_tentarPuloObstaculo`, `_tentarPuloEncosta` e `_pulinhoPonte`, além de `_podeSaltar`.
- **"Cabe aqui?"**: `Corpo._ocupado`, o `cabe` de `_pousarBote` e um bloco de `_tentarPuloObstaculo`.
- **"Sobe ou desce demais?"**: `Mundo.pousoValido`, `Mundo.alvoDoBote` e `Corpo._validarPouso`.
- **"Que freio o chão põe?"**: rota, teclado e passeio aplicam; a perseguição, não.
- **"Que chunks uma cratera alcança?"**: `chunksDoSelo`, `selosAlcancamChunk` e `chunksDasLajes`.
- **"Sólido não nasce sobre árvore"**: por célula e por distância, no mesmo `planejarFlora`.
- **Zerar a rota:** `cancelarRota`, `_terminarRota` e `_guardarRota`, cada uma com a sua lista de campos.
