# O que o papel da v2 ensinou

Os tipos, a lista e os três papéis compilam juntos (`tsc -p tsconfig.json`, com os caminhos do rascunho). Imagem e jogo igual não foram provados. `roda.ts` e `roda_v2/` são roteiros com sistemas de mentira e com as fábricas reais.

## §1, `mudou`: os motivos

Os dois motivos não cobrem os casos reais. O fogo guarda a lista de copas e é ele quem avisa `queimada`. O contato guarda pontos do mundo que a troca não envelhece. A fauna guarda bichos e o `salto` não a toca. 'Nada guarda do mundo' é falso nos três, e nenhum deles relê. O motivo tem de valer para o tipo do aviso, não para o sistema inteiro. (Junta três ajustes das etapas 1 e 2.)

**Prova:** fogo/fogo.ts › `queimada`; agua/agua_contato.ts › `janela` e `salto`; fauna/fauna.ts › `salto`. No jogo: web/src/sim/fogo_janela.ts:179-180; web/src/sim/agua_fluidez.ts:239. Com a troca do texto, os três papéis compilam sem comentário de desculpa.

**Texto:** Cada resposta é uma função ou um motivo de lista fechada, que vale para aquele tipo: `'não o afeta'` (também para quem é o autor do aviso) ou `'relê a cada uso'`. Trocar também no exemplo da fábrica.

## §1 (falta): quem avisa e em que ordem

O texto obriga todos a responder, mas não diz por onde quem mudou o mundo avisa, nem o que acontece com um aviso feito dentro de outro (o fogo avisa `queimada` na resposta a `copas`). Falta também a ordem da troca. `rebase` e `janela` alternados por sistema fazem os alvos dos bichos nascerem deslocados. E a resposta que guarda o aviso prende a janela velha inteira na memória.

**Prova:** nucleo.ts › `criarAvisador` e `trocarJanela`; roda.ts, provas 1a, 1b, 1c, 3a e 3d, com contraexemplo (executado, 16 de 16). No jogo: web/src/coordenador_fila.ts:1655-1660; web/src/main.ts:3005 e 3025-3026.

**Texto:** **Quem muda o mundo avisa por `jogo.avisar.<tipo>(dado)`.** Todos ouvem na ordem de nascer; aviso feito dentro de aviso espera o atual chegar ao último. Na troca: `rebase` de todos, a janela nova no lugar, `janela` de todos e só então `salto` (se ela apareceu em outro lugar); `copas` vem num quadro seguinte. A resposta anota, limpa ou herda, e não guarda o aviso nem `antes`: copia os números. Em `janela` a cena ainda é a velha. `relevo` chega com o selo já no campo de todas as janelas, também nas em preparo.

## §1 e §2: a ordem do nascimento

O §1 diz que a fábrica nasce antes do mundo, e o §2 diz que `nascerMundo` roda com a janela pronta. A janela inclui água e fogo, que só existem depois do `preparar` dos sistemas. Falta ainda dizer quando rodam `save.ler`, `tela` e `aquecer`. E a lista de copas só chega por aviso: sem um aviso no boot, fogo e fauna nascem sem copa nenhuma.

**Prova:** central.ts › `abrir` compila nessa ordem, e as fábricas reais nascem em Node sem ler nada do mundo (roda_v2/real.mjs). No jogo: web/src/main.ts:5163 em diante (as edições guardadas entram 'antes de tudo'), 524 (`aplicarModo` antes da cena), 4872 (`definirCopasJunto` no boot) e 5124-5129.

**Texto:** `nascerMundo(jogo)` roda com o mapa pronto e a janela ainda não. Ordem: nascem todos; `save.ler`; `preparar` (a primeira janela é feita como as outras) e só então existe `jogo.janela`; a cena; `tela`; o aviso `copas`; `aquecer`. Não há aviso de `janela` no nascimento.

## §1, `preparar`

Não diz o que recebe, quem começa, nem o que acontece se um selo de relevo cair com a janela em preparo: hoje o fogo pronto é descartado e refeito. Sem a regra, a janela nova nasce com fogo velho. A `Mundo` põe os selos no mapa que água e fogo leem, então a ordem de nascer importa.

**Prova:** nucleo.ts › `criarPreparador`; roda.ts, prova 4: o fogo invalidado no 4º quadro se refaz antes de a janela ficar pronta. No jogo: web/src/main.ts:2776-2779 (`extrasValidos`) e 3275-3292.

**Texto:** `preparar(em)`: a parte dele na janela seguinte, uma etapa por quadro, na ordem de nascer e só se faltar (`em.fogo ??= …`). Quem a invalida põe `null`, e o streaming dá outra volta antes de trocar. O que o Worker mandou e é de todos (bacias, ravinas, formas) o streaming instala antes.

## §1, `aquecer` e `tela`

`aquecer` roda muitas vezes, e há trabalho que é só do boot (criar vista, ligar ouvinte). O que a água compila depende do MODO: se `tela` não vier antes, compila o programa errado e o certo sai no meio do jogo.

**Prova:** fogo/fogo.ts e fauna/fauna.ts › `if (vista) return`; web/src/main.ts:524, 3480-3484 e 5124-5129; web/src/agua_relevo_view.ts:346-351.

**Texto:** `tela` (tamanho e MODO: no nascimento e a cada mudança, sempre antes de `aquecer`); `aquecer(raiz)` (compila o desenho dele em `raiz`: no boot, a cada chunk novo ainda escondido e na troca de MODO; o que é só do boot confere se já fez).

## §1, `save`

A v2 tirou o `nome` do sistema, e com ele a chave do save. Sem chave, só sobra a ordem da lista: mover uma linha entregaria o save de um sistema a outro. Achado novo desta etapa.

**Prova:** Ao escrever central.ts › `abrir`, a única chave possível era o índice em `sistemas`. Em tipos.ts, `Save.chave` resolve e compila. Hoje cada parte tem a sua chave fixa (web/src/main.ts:2947, 3494, 3583).

**Texto:** `save: { chave, gravar, ler }` (sempre os três; a chave é um nome fixo, nunca a posição na lista).

## §1, "A fábrica só guarda `jogo`"

Ao pé da letra, a vista da água não poderia criar as malhas nem o gancho do render na fábrica. Mas palco, pipeline e câmera são da casca e já existem. O compilador não vê quem lê `jogo.janela` cedo demais, mas o boot vê, se `jogo` for feito como no ajuste do §9.

**Prova:** agua/agua_vista.ts › `criarPocas(jogo.palco)`; prova_agua.ts › `cedoDemais` compila; roda.ts, provas 3c e 5a (quem desestrutura na fábrica fica na janela velha; quem lê o irmão cedo quebra com ReferenceError).

**Texto:** **A fábrica só usa na hora o que é da casca** (palco, pipeline, câmera). O resto ela lê de `jogo` dentro das funções: lido cedo, quebra no boot. Não desestruturar `jogo` nem `jogo.janela` na fábrica, e nunca `{ ...jogo }`: a referência envelhece.

## §1, exemplo da fábrica (falta a interface)

Sem retorno anotado, o natural é tipar `jogo.fogo` como `ReturnType<typeof criarFogo>`. Dois sistemas que se leem fecham em círculo e não compilam (fogo e fauna se leem).

**Prova:** prova_tipos.ts, caso 7: TS7023 em `ola` e `oi`. prova_fauna.ts, caso 1: com as interfaces escritas à mão, fogo e fauna compilam no mesmo `jogo`.

**Texto:** O que os outros podem perguntar e pedir é uma interface escrita à mão em `tipos.ts`, e `jogo` só mostra ela: `satisfies Sistema & FaceDasFlores & Record<string, unknown>`. Nunca `ReturnType` da fábrica em `Jogo` (TS7023).

## §1, limite do `Pick`

'Passa de 10 campos, dividir' contradiz a frase seguinte, que manda a fauna ficar inteira. Ela tem 15 campos, e o cenário lê o que a microfauna escreveu no mesmo quadro. O fogo dá 11 só porque `avisar` conta.

**Prova:** fauna/fauna.ts › `type Le` (15, sem `medicao`); fogo/fogo.ts › `type Le` (10, mais `avisar`); web/src/main.ts:1881-1893.

**Texto:** Um sistema é um estado e um ritmo, não um assunto. Mais de 10 campos no `Pick` (sem contar `avisar` e `medicao`) é sinal de procurar dois estados ali dentro (a água são três: grade, contato e desenho). Se um pedaço lê no quadro o que o outro escreveu, fica inteiro, e o arquivo diz por quê (a fauna: 15).

## §2, `nascerCasca()` e a lista

Escrita com as classes de hoje (`Pipeline`, `CameraRig`, `Hud`), `nascerCasca` reprova no próprio guardião em construção, que só deixa a lista importar sistemas. O guardião também liga o momento ao nome da fábrica: `const contato = criarContatoDaAgua(jogo)` acusa 'ninguém chama'. Achado novo desta etapa.

**Prova:** tools/padrao.mjs (`medir`, só leitura) sobre os papéis: três erros em lista.ts (controls, hud, render) e três em agua_contato.ts. Com casca.ts e os nomes iguais, somem.

**Texto:** `nascerCasca()`: as fábricas de tela, câmera, HUD e medição, que também são sistemas. A lista só importa sistemas, e cada `const` tem o nome da fábrica (`const contatoDaAgua = criarContatoDaAgua(jogo)`).

## §2, `quadro(q)`: a entrada

O §2 põe 'entrada' na casca e deixa ao laço só relógio, saídas antecipadas, render e medição. Mas a câmera lenta depende do dedo deste quadro, já processado. O gesto e o teclado têm de rodar antes de `q.dt` existir, então não cabem como linha da lista. Achado novo desta etapa.

**Prova:** web/src/main.ts:4236-4249: `gestos.tick` e `teclado.aplicar` vêm antes de `const dt = dtReal * (gestos?.planejando() …)`. No papel: central.ts › `laco.entrada(agora)` devolve a escala.

**Texto:** Ao laço ficam relógio, saídas antecipadas, **a entrada (o gesto deste quadro decide a câmera lenta, logo o `dt`)**, render e fechamento da medição. No salto, atrás da tela, só o streaming anda.

## §2, `const eventos = corpo.passo(q)` e 'fora de ordem, não compila'

O exemplo muda o jogo: entre o passo do corpo e a leitura dos eventos, o caçador ainda põe `levou:golpe` no corpo, e a janela pode trocar. A garantia também só vale quando um valor passa de uma linha à outra: dois momentos do mesmo sistema trocados de lugar compilam (a fauna tem cinco). Falta ainda dizer quando usar argumento e quando usar `jogo`.

**Prova:** web/src/main.ts:4257, 4271, 4299 e 4345. No papel: lista.ts › `const fatos = r.corpo.fatos()` e `const rastro = contatoDaAgua.passo(q, fatos)`; prova_fauna.ts, caso 2 (`passoDoCenario` antes de `passoDaMicro` compila).

**Texto:** O que nasce num momento e só vale neste quadro vai por argumento (`const fatos = corpo.fatos()`, depois dos caçadores e da janela; `const rastro = contatoDaAgua.passo(q, fatos)`): fora de ordem, não compila. Em `jogo` fica só o que se pergunta a qualquer hora. Entre momentos do mesmo sistema o compilador não vê a troca: essa ordem precisa de teste.

## §2, `fase(F.x)`

O registro mede também etapas dentro da fase (`vida_micro`, `agua_passo`, `agua_luz`…). Só com `fase`, o lote perde a medição ou põe relógio na lista.

**Prova:** web/src/main.ts:4174-4178, 4298, 4319-4325, 4354, 4369, 4388 e 4604-4606. No papel: nucleo.ts › `criarMarcas`; o laço inteiro em lista.ts compila sem `let`, `if` nem conta. Única diferença: `agua_luz` passa a contar também as nuvens.

**Texto:** uma chamada por linha, na ordem de hoje, com `fase(F.x)` e, dentro dela, `etapa(E.y)` entre elas; `fase` também zera o relógio das etapas.

## §2, `calendario`

'Segundos do calendário' não diz se é o total ou só o quadro, nem que perde o sinal quando o tempo volta. O fogo precisa do sentido para não rebrotar com o tempo voltando.

**Prova:** web/src/sim/tempo.ts:382 (`Math.abs(this._velocidade)`); web/src/main.ts:2847; fogo/fogo.ts › `avancarChuva`.

**Texto:** …soma de `dt`; segundos do calendário neste quadro, sempre positivos (o sentido está em `jogo.tempo.velocidade`); relógio do navegador.

## §3, `fogo.acender(célula)`

Com o pedido na fila, a célula envelhece se a janela trocar entre pedir e esvaziar, porque é contada a partir da origem da janela. Contradiz o próprio §3, que pede metros de mundo.

**Prova:** web/src/main.ts:1167-1171 e 4346. No papel: `FaceDoFogo.acender(x, z)` e `FaceDaAgua.deitar(x, z, …)`. Executado com a grade real (roda_v2/real.mjs): a água pedida em metros continua no mesmo ponto do mundo depois da troca.

**Texto:** Os outros **perguntam** (`fogo.queimando(x, z)`) ou **pedem** (`fogo.acender(x, z)`), sempre em metros de mundo: célula e px envelhecem na troca de janela.

## §3, "Pedido fica na fila do dono"

A frase serve ao abalo e é absoluta demais. (1) A fila que só o dono lê (água, fogo) tem de esvaziar no começo do passo dele, para a corrida molhar no mesmo quadro. (2) Pedido com resposta que decide a linha seguinte não pode esperar: o golpe atordoa, e o mesmo passo pergunta `atordoado()`. (3) Quem pede e confere em laço não vê o efeito. (Junta dois ajustes da etapa 2.)

**Prova:** roda.ts, provas 2a a 2d: esvaziada depois do último leitor, a cratera vale no quadro seguinte; no fim do quadro, some; a do dono só se vê depois do passo dele. No jogo: web/src/main.ts:1159, 1631-1639, 1892-1893 e 4355-4356.

**Texto:** **O pedido fica na fila do dono.** Se outros a leem (o abalo), ele a esvazia depois do último leitor, e o que nasce mais tarde vale no quadro seguinte; se só ele a lê (água, fogo), no começo do passo dele. Nunca no fim do quadro. Pedido que devolve resposta se faz na hora (`corpo.levarGolpe`, `sobrevivencia.mordida`). Laço que pede e confere anda um passo por quadro.

## §5 SISTEMA contra §3 (a janela e a cena)

O §3 diz que cada parte da janela é mudada pelo seu sistema; o §5 diz que nada escreve no que veio de `jogo`. O dono só alcança a parte dele por `jogo.janela` ou `jogo.cena`, então reprova. O texto também não diz de quem é cada peça da cena, e hoje a água escreve em uniforms da grama. `janela.mundo` tem dois autores: o corpo e a cratera. No sentido contrário, o guardião não vê o método que muda, chamado por quem não é dono (`jogo.janela.agua.adicionarAgua(…)`).

**Prova:** tools/padrao.mjs sobre os papéis: sobram 4 acusações, todas de donos legítimos (agua.ts:67, duas; vizinhos.ts:30 e 40). No jogo: web/src/main.ts:1568-1575, 3599 e 4386-4387; web/src/mundo_chunks.ts:336.

**Texto:** §3: Cada parte da janela e cada peça da cena (grama, flora, nuvens) tem um dono, e só ele escreve nela; `janela.mundo` é do chão, e os outros pedem a ele. §5: nada escreve no que veio de `jogo`, nem com outro nome, salvo o dono na parte dele (tabela parte → arquivo no guardião: `janela.agua` → `agua.ts`, `cena.grama` → `grama.ts`).

## §5 SISTEMA, `as const`, importação e listas

Conta feita de JSON e cor que se escreve não aceitam `as const`. A importação de vista com estado de outro dono escapa da regra: o caçador come o fruto importando `procurarComida` de `frutos_view`. E uma função de `sim/` pode reescrever a lista de outro sistema sem atribuição visível.

**Prova:** tools/padrao.mjs acusou `ESTILO`, `TARDE`, `MANHA` e `VOLUME_LIDO` em agua_vista.ts e `RAIO_BICHO` em fauna.ts. No jogo: web/src/main.ts:1609-1611 e 2547; web/src/sim/alvos.ts:46. prova_fauna.ts, caso 4: TS4104.

**Texto:** sem estado no topo (tabela fixa leva `as const` ou tipo `Readonly<…>`; conta feita de JSON nasce na fábrica); outro sistema só por `import type`, e a vista com estado de outro dono também (comer o fruto é `jogo.frutos.comerPerto(…)`); lista que `jogo` mostra é `readonly`, e a função de `sim/` que só a lê pede `readonly`.

## §5, MUNDO

'As contas cruas' não está definido. A fauna importa seis contas de `sim/mapa/`. Quase todas só dependem da semente, mas a borda da água muda depois de uma cratera. Barrar todas obrigaria a repetir o mapa inteiro em `jogo.chao`.

**Prova:** fauna/fauna.ts, importações de `sim/mapa/`; web/src/sim/agua_editada.ts:1-9.

**Texto:** MUNDO (só o dono de `jogo.chao` importa conta que o jogo pode desmentir: altura, leito, lâmina, borda da água; a que só depende da semente, como serra e clareira, qualquer um importa).

## §3, `jogo.chao`

'Lâmina desenhada' são duas perguntas, com cortes diferentes. Uma só mudaria onde o peixe e o sapo contam água.

**Prova:** web/src/main.ts:1670 (0,015 m, bichos) e 1978 (0,01 m, corpo). No papel: tipos.ts › `lamina` e `laminaDosBichos`.

**Texto:** …uma resposta só (chão, leito, lâmina para o corpo, lâmina para os bichos, topo com laje…). O mesmo assunto com outro número é outra pergunta: juntar as duas é mudar o jogo.

## §3, Corpos

'Agora só não se escreve nada que suponha um corpo só' não se cumpre migrando o código de hoje: as regras da fauna recebem uma criatura só, e `Mundo.agua` guarda a água de um corpo dentro da janela.

**Prova:** web/src/perigo_view.ts:61; web/src/sim/mundo.ts:105; web/src/main.ts:3599. fauna/corpo_comum.ts só compila com dois remendos (a água e a mira em si mesmo).

**Texto:** Agora, os fatos do corpo já levam `quem`, e o que um sistema guarda sobre ela fica junto num objeto só (`dela`), que vira um por id na E6b. `Mundo.agua` e a mira em si mesmo ficam para a E6b.

## §4, Animal

Falta dizer de onde vem `Codigo`. Hoje `EspecieMicro` é escrito à mão, e um bloco novo em `dados/` sem as peças compila calado.

**Prova:** web/src/sim/microfauna.ts:39-40; fauna/animal_novo.ts: TS2741 em `ESQUECIDA`.

**Texto:** …com uma linha em cada índice `Record<Codigo, …>`, e `Codigo` sai do dado (`keyof typeof dados.especies`), nunca de lista escrita à mão: bloco sem peça não compila.

## §9, Meio migrado: como se faz `jogo`

O texto não diz como o sistema já nascido entra em `jogo`. A saída da etapa 2 (`nascerMundo(jogo: Mutavel<Jogo>)` com `jogo.agua = …`) não se sustenta: o central não consegue montar um `Mutavel<Jogo>` sem a água, que ainda não existe. Com getter lendo o `const` do que nasceu, tudo fica `readonly`, a assinatura `nascerMundo(jogo)` do §2 serve como está, e ler cedo quebra no boot. E `get chuva()` solto em `jogo` obrigaria a mudar os leitores quando o clima migrasse.

**Prova:** central.ts compila, e as fábricas reais nascem com ele (roda_v2/real.mjs). roda.ts, provas 5a e 5b (`{ ...jogo }` congela a leitura).

**Texto:** **Meio migrado:** `jogo` é um objeto só, todo de leitura viva. O que ainda é do central já entra na forma que o dono vai ter (`clima: { get chuva() { return climaAgora?.chuva ?? 0; } }`); o que migrou lê o que nasceu (`get agua() { return mundo.agua; }`, com `const mundo = nascerMundo(jogo)` logo abaixo). Migrar troca essa linha, e quem lê não muda.

## §9 contra §5 (CENTRAL): onde `jogo` mora

CENTRAL conta cada campo de objeto literal no topo do `main.ts`. `jogo` escrito ali, com cerca de 25 leituras, sobe a dívida e reprova o primeiro lote da sessão 4. Dentro de uma função conta 1. Achado novo desta etapa. Não muda o ponto 2 aprovado: evita ter de pedir `Divida-sobe`.

**Prova:** tools/padrao.mjs › `central`: num `main.ts` de teste, `const jogo = {` com três campos conta 4, e `function criarJogo()` conta 1.

**Texto:** `jogo` nasce dentro de uma função do `main.ts`, não solto no topo: ali cada leitura contaria como estado novo no CENTRAL.

## §9, Meio migrado: o central também ouve

Enquanto partículas e superfície não migram, ninguém na lista responde a `queimada` por elas, e a herança da `Mundo` e da superfície na troca fica sem lugar. Achado novo desta etapa.

**Prova:** lista.ts › `Restos.sistema`. No jogo: web/src/main.ts:1868-1871 e 4391-4394 (copas para partículas e superfície) e 3322-3334 (herança). Executado: os restos ouvem a troca feita com água e fogo reais.

**Texto:** O que o central ainda guarda também responde a `mudou`: entra na lista como um sistema só, o primeiro, e encolhe a cada migração.

## §2 ou §4 (falta): botões de ⚙

O contrato exige botão para o que o operador testa, e o texto não diz como o botão alcança o estado fechado na fábrica. A fauna tem sete casos, contando o ensaio.

**Prova:** web/src/main.ts:1077, 1093, 1813, 1900 e 2579-2606; tipos.ts › `TestesDaFauna`.

**Texto:** Botão de ⚙ é pedido como os outros: o sistema os devolve juntos em `testes`, na interface escrita à mão, e a casca liga cada um ao botão.
