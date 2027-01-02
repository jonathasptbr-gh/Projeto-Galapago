# Web — o casco do jogo

Rodar, testar, abrir, guardar preferências e publicar. O desenho do quadro está em [render](render.md); medir e comparar dentro do jogo, em [medição](medicao.md); a janela que anda e o Worker, em [mundo](mundo.md#streaming-dos-chunks).

## Estrutura
Arquivos: `main.ts`, `types.ts`, `copiar_baixar.ts`, `sim/rng.ts`, `sim/vec.ts`, `sim/vec3.ts`, `sim/v3.ts`, `sim/cfg.ts`, `sim/cor.ts`, `sim/estatistica.ts`

O jogo é a PWA em [`web/`](../../web/), TypeScript + three.js.

- [`main.ts`](../../web/src/main.ts) liga tudo: boot, relógio, cena, som, HUD, save e troca de janela. A ordem do quadro é a da [lista dos sistemas](sistema.md#lista-e-quadro).
- [`web/src/sim/`](../../web/src/sim/) é a camada pura: recebe tempo e semente como entrada, sem DOM, `three` nem `Math.random`. O sorteio é o de `sim/rng.ts`.
- [`web/src/`](../../web/src/) desenha e lê o navegador. Arquivo `*_view.ts` é o desenho de um sistema; o guia do sistema aponta o seu.
- Parâmetro de design mora em [`dados/`](../../dados/): jogo, Worker, testes e ferramentas importam dali. Constante de física ou de desenho fica no próprio módulo.
- `copiarTexto` cai num `textarea` quando a área de transferência recusa; `baixarTexto` baixa um arquivo. `window.__GALAPAGO__`, montado no fim do boot, expõe o estado para captura, e2e e console.
- **Conferir:** testes `rng` e `ordem_do_quadro`; a pureza da simulação, em `node tools/codigo.mjs`.

## Rodar e testar

```bash
cd web
pnpm install             # se faltam as dependências
pnpm dev                 # servidor de desenvolvimento
pnpm test                # Vitest, sem WebGL
pnpm build               # tipos e bundle em web/dist
pnpm run test:e2e        # Playwright; requer o build
pnpm exec playwright test e2e/smoke.spec.mjs   # um spec só
tools/docs.sh            # daqui para baixo, na raiz do clone: guardião da documentação
node tools/codigo.mjs    # guardião do código
tools/testes.sh          # o gate: docs, código, testes e build (`enxuto`: só o que segura a publicação)
```

O Playwright abre o próprio preview. Onde o Chromium da máquina tem outra revisão, `GALAPAGO_CHROMIUM` aponta o executável, para os e2e e para a captura. Teste e build não provam a imagem nem o FPS no aparelho.

### Guardião do código
`tools/codigo.mjs` barra no gate o que o compilador deixa passar: função sem leitor no jogo (pelo knip, [`knip.json`](../../web/knip.json)), interruptor que ninguém troca, comentário `/** … */` solto,
botão citado que não existe, simulação que usa tela, relógio ou sorteio e conta que já existe em outro lugar. O erro diz o que fazer.

- **Exceção** é marca com motivo no JSDoc da própria declaração; `@soTeste motivo` diz que só teste usa, e há mais duas:
  - `@impuro performance: motivo`: a simulação toca só aquilo de fora, sem mudar o resultado;
  - `@copia smoothstep: motivo`: juntar mudaria número, imagem ou custo por quadro.
- O número de marcas é exato, em `TETO` no script: pôr ou tirar uma aparece no diff.
- **Padrão de sistema** (`tools/padrao.mjs`, `tools/divida.mjs`): as regras e a dívida que só desce, no [guia dele](sistema.md#guardião).
- **Cópia** (`tools/copias.mjs`): conta comum escrita à mão, função de corpo igual (também em GLSL) ou constante com o mesmo nome e valor. Hash repetido é só aviso: os da simulação são parecidos de propósito, e juntar muda o mundo.
  `node tools/codigo.mjs --utilitarios` lista as contas que já existem.
- **Chave de otimização à espera do operador** leva `[decisão: <título>]` ([chaves](medicao.md#chaves-de-desempenho)).
- **Não vê** (é do revisor): método morto em classe, função morta que outra morta chama ou com nome de variável do arquivo, export sem uso em `main.ts` e `prefetch_worker.ts`, função pendurada em `__GALAPAGO__`, conta igual escrita de outro jeito, cópia em teste ou em `tools/`, motivo inventado.
- **Já recusados:** ESLint e Biome (2 de 190 achados reais, milhares de alarmes), TypeScript mais rígido e dividir `corpo.ts` ou `hidrografia.ts` (erram menos por linha que a média).

### Testes que provam

- **Todo teste confere algo:** o Vitest reprova o caso que termina sem nenhum `expect`. Laço que só confere dentro de um `if` conta quantas vezes conferiu.
- **Regra e teste** (`tools/regras.mjs`): índice da suíte, dos e2e e dos guardiões, feito a cada uso pelo teste que a regra cita e pelo nome do código comum aos dois. Diz onde procurar, não que o caso reprova o erro. O gate recusa "Teste", "Conferir:" ou "e2e" seguido de nome que não existe.
- **Campo novo no `Corpo`** entra numa tabela de `corpo_troca_janela.test.ts`: posição (anda na troca de janela), direção ou sem lugar.
- **Quebra e vê** (`tools/quebra.mjs`): estraga as linhas que o diff mudou, uma por vez, numa cópia, e mostra o que nenhum teste percebeu. É pergunta, não defeito: há quebra que não muda nada. `--em web/src/x.ts:10-40` escolhe o trecho; o total diz quantas rodaram, de quantas.
- **Correção de bug:** `--desfaz` devolve o código à base e exige teste vermelho. O erro sai na linha: confira se é o bug, e não um nome que a base não tem.

### Testes lentos

O Vitest ([config](../../web/vitest.config.ts)) usa um worker por núcleo e 20 s por caso; no CI, 40 s, porque o mesmo caso varia ~1,6× entre as máquinas de lá. No suite em paralelo um caso leva cerca do dobro do tempo: **o que passa de ~10 s sozinho se divide**, não ganha limite maior.

- Um caso por janela ou por grupo de sementes (`it.each`), quando cada iteração prova sozinha a regra; o que soma entre iterações fica num caso final.
- Janela, cena ou preparo gerado uma vez por arquivo, em memória preguiçosa, quando os casos só leem. Quem transfere ou muta clona antes. Quem compara com o mundo feito do zero gera sem a `MemoriaJanela` (`semMemoria` em `gerenciador.test.ts`).
- Montagem que vários arquivos usam vem de `web/tests/apoio/`: a cena de verdade em Node (`cena_node.ts`), o asset da flora (`flora.ts`), a água de grade (`agua.ts`), os materiais da grama (`grama.ts`), o avaliador que confere a conta do shader repetida em TypeScript (`glsl.ts`).
- Gerar só o necessário: `prepararJanela` com os chunks que o caso olha, e `semGrama` quando ele lê só flora ou margem (a grama é a maior parte do preparo).
- Caso que precisa da janela inteira com grama: um por metade da janela, e a regra da janela num caso que lê as metades da memória.
- Laço de milhares de pontos: contar os desvios e afirmar uma vez, com o primeiro desvio na mensagem. Buffer se compara byte a byte.
- A suíte lista no fim, e o CI avisa na página do run, os casos acima de 60% do limite (`casos_lentos.ts`; teste `casos_lentos`). Medir: `pnpm vitest run --reporter=json --outputFile=<arquivo>`.

### Tempo é no bench

Tempo de parede não se afirma no gate: em paralelo, o cronômetro mede a carga. O limite de tempo mora em [`web/bench/`](../../web/bench/tempo.test.ts), com um worker só, e roda por `tools/bench.sh`; no CI é um passo que avisa e não bloqueia.

- `tempo.test.ts` afirma o tempo da `margemDoChunk` no melhor de 5 e registra o de `gerarChunk`, `gerarJanela` e da vegetação.
- `geometria_fria.test.ts` mede as geometrias da flora feitas pela primeira vez; `corrida_cpu.test.ts` é a [corrida sem desenho](mundo.md#streaming-dos-chunks) (só com `GALAPAGO_CORRIDA=1`); `visibilidade_censo.mjs`, o [censo](medicao.md#censo-de-visibilidade), e `regua_memoria.mjs`, a [régua de memória](medicao.md#régua-de-memória), no navegador.

### e2e e CI

Os testes de navegador moram em `web/e2e/` e rodam sobre o build, que tem de ser o do código de agora (`build_em_dia.mjs`). No CI ([`web.yml`](../../.github/workflows/web.yml)) o job `mudancas` vê se o push é só de documentação (`tools/so_docs.sh`): aí roda só o guardião e nada é publicado.
Senão correm lado a lado o `gate` (tudo menos a suíte, e o bench), `testes` (o grupo rápido) e o `build`, que carimba o SHA e sobe o artefato do e2e. Com eles e o e2e **rápido** (`RAPIDOS`, em `tools/e2e_partes.mjs`) verdes, o `publicar` o manda ao Pages.
**Grupo rápido:** a suíte menos os `PESADOS` (`partes.ts`), os arquivos com tempo em `web/tests/tempos.json`. Arquivo novo entra nele. `tools/estado.sh --ci` mostra o que segura o site e o completo.
- **Não engorda:** arquivo dele que chega a 10 s no CI sai num aviso do run, sem reprovar. `node tools/e2e_partes.mjs --medir` tira a média das últimas rodadas e leva ao completo quem chega a 8 s: numa rodada lenta ele passaria de 10.

**Completo** ([`lentos.yml`](../../.github/workflows/lentos.yml)): a suíte inteira e os outros e2e, num run à parte, um por vez; o que esperava cede (`tools/vez_lentos.sh`) a código mais novo no `main`. Verde, marca a [estável](#versão-do-jogo); vermelho, avisa, e os outros lotes seguem; quem recusa o push é só a [fila parada](../PROTOCOLO-AGENTES.md#publicar) (`tools/completo.mjs`).

| spec | confere | desenha |
|---|---|---|
| `smoke.spec.mjs` | boot, opções, troca de janela, gestos e cratera | sim |
| `teste_gpu.spec.mjs`, `mapa_testes_etapas.spec.mjs`, `estresse.spec.mjs` | o TESTE DE LIMITES e as etapas da GPU rodam, cancelam e devolvem o jogo; cada etapa tira algo | sim |
| `vao_three.spec.mjs`, `sombra_teto.spec.mjs`, `agua_menor.spec.mjs`, `agua_reflexo.spec.mjs`, `respingos_chuva.spec.mjs` | a água em 1/3 só muda a água, nos dois modos; com o [remendo](render.md#trabalho-que-o-quadro-não-faz) do three, a mesma imagem e nenhum VAO a mais; a sombra guardada é igual ao redesenho; o traço branco risca a beira do lago, e o animal aparece inteiro na poça; a gota da chuva sai onde a regra manda | sim |
| `pwa.spec.mjs` | instalar, atualizar e abrir sem rede | sim |
| `rapido.spec.mjs`, `paisagem.spec.mjs`, `segurar.spec.mjs`, `dois_dedos.spec.mjs`, `joystick.spec.mjs`, `mapa_testes.spec.mjs`, `abertura.spec.mjs`, `vida_e_volta.spec.mjs`, `montanha.spec.mjs`, `relevo.spec.mjs`, `cachoeira.spec.mjs` | versão, andar e troca de janela; tela deitada e giro, gestos, TESTE GERAL, abertura, save, e a janela da MONTANHA e a do RELEVO NOVO vindas do Worker | não |
| `carregamento_sem_engasgo.spec.mjs` | nada compila depois do aquecimento | não |

- **Repartição:** `tools/e2e_partes.mjs` divide entre os jobs os testes e2e e os arquivos da suíte, pelos dois `tempos.json` (`--medir` os atualiza). Teste novo entra sozinho. Um teste não se divide entre jobs: o longo se parte em testes que abrem o jogo do zero.
- **Sem desenho:** quadro por software leva 1–3 s. O spec que só confere estado chama `semDesenho` (`web/e2e/sem_desenho.mjs`): cena, sombra e programas rodam, só o desenho dos triângulos não. Quem lê pixel desenha; melhor desligar na própria página, que enfileira quadros enquanto o teste espera.
- Commit de código só vai ao ar pelo run dele, com o e2e rápido dele verde; run que falha se repete. Os deploys esperam em fila, e não publica quem já tem um descendente no ar (`tools/ordem_publicacao.mjs`): runs terminam fora de ordem.

### Captura de tela

`tools/captura.sh` (opcional) imprime uma linha JSON e grava um PNG do jogo publicado ou, com `--local`, de `web/dist`. Sai com código 1 se a imagem não é confiável. O render é **por software**: serve para imagem, não para FPS.

- As opções estão no cabeçalho do script: semente, tamanho, modo, lugar do lobo (`--lobo X,Z`, `--na-agua`), zoom, estação ou dia, cheia, pegadas, ondulação da margem.
- `node tools/captura/id_triangulos.mjs` conta, por tipo de malha da flora, os triângulos enviados, os que ganham pixel (tela e sombra) e as instâncias na vista.
- As ferramentas que abrem o jogo usam `tools/navegador.mjs`: `vite preview` e Chromium por software, fechados no fim.
- No proot do Android o processo de GPU morre sem um shim ([ambiente](../AMBIENTE.md#apêndice-proot-no-android)); `GALAPAGO_SEM_SHIM=1` o desliga.

### Armadilhas dos testes

- Um arquivo de casos síncronos que somam mais de 60 s segura a resposta do worker e o gate cai com `Timeout calling "onTaskUpdate"`, com todos os casos verdes. Por isso [`ceder_laco.ts`](../../web/tests/ceder_laco.ts) cede uma macrotarefa depois de cada caso.
- Seguem perto de 10 s os casos que são uma chamada só: montar a cena da janela (`construirCenaJanela`) e preparar a janela inteira (`prepararJanela`). Baixar mais pede baratear a montagem.
- O runner do CI pode levar segundos por quadro: o e2e não depende da ordem em que trabalhos assíncronos terminam. No SwiftShader os tempos não valem para o aparelho, e `mediump` é calculado em 32 bits.

**Conferir:** os testes das ferramentas, `node --test tools/*.test.mjs`, e o da suíte, `casos_lentos`.

## Boot
Arquivos: `preparo_boot.ts`, `ceder.ts`, `janela_guardada.ts`, `aquecer_boot.ts`, `aquecer_programas.ts`, `aquecer_troca.ts`, `malhas_vazias.ts`

1. A [abertura](mundo.md#semente-e-abertura) decide a semente, e o boot começa na hora, com menu ou sem: o menu só aparece com o mundo pronto atrás dele.
2. O Worker faz o mapa (`pedirPreparoDoBoot`), que a thread principal adota, e, com o resumo do asset da flora, os 25 chunks. Enquanto isso, ela faz `Mundo`, superfície, água, fogo e as geometrias da flora.
   O mapa e os chunks ficam guardados no aparelho (`janela_guardada`, IndexedDB, `TETO_JANELAS`): quem volta ao mesmo canto os lê, e o Worker só se aquece (`workerMs: 0`). A chave tem o hash do arquivo do Worker, semente, canto, selos e flora. É cálculo, não save: vale no ensaio; no dev, não.
3. A cena só monta as malhas, em fatias (`FATIA_BOOT_MS`); entre elas, `ceder` devolve a vez (o Chromium às vezes não dispara um `setTimeout`). O mesmo Worker segue vivo no streaming, já quente. Sem ele, com erro ou sem resposta em `LIMITE_BOOT_MS`, a thread principal faz tudo.
4. Dois desenhos de aquecimento, atrás da tela de carregamento, compilam os programas e sobem a janela inteira à GPU; a leitura de 1 pixel espera a GPU acabar. A tela sai no 2º quadro do laço.

**O que o aquecimento faz**, para nenhum programa novo compilar no jogo (o e2e do carregamento prova isso numa troca de janela, na tempestade e à noite):

- `aquecerJanelaInteira` desliga os recortes pela vista e mostra malhas, pontos e linhas escondidos, também na cena desenhada por cima. A malha vazia traz os atributos da cheia (a chave do programa sai deles), e a vista criada sob demanda nasce antes.
- `Pipeline.prepararLuzes` monta as luzes antes do primeiro passe de sombra: o three desenha a sombra antes delas, e os programas de profundidade compilariam duas vezes.
- O segundo desenho refaz a sombra: nele entram as gêmeas indexadas, com outra chave de programa.
- O desenho que só nasce depois se adianta no `aquecer` do [sistema](sistema.md#formato) ou, na flora, num preparo de `registrarAquecimento`. A flora já monta uma instância de cada material e sombra, também na versão que esmaece: material novo da flora entra sozinho.
- `aquecerTroca` roda a herança da troca de janela sobre cópias descartáveis, para a primeira troca não pagar código frio.
- Depois do boot, o chunk montado escondido compila na hora o material que ainda não tem programa (`Pipeline.compilarFaltantes`).

**Conferir:** o console mostra `GALAPAGO_BOOT` com as etapas; `__GALAPAGO__.aquecerProgramas` conta só os chunks que compilaram material ao montar. Programa novo no desenho se vê em `renderer.info.programs`, como faz `carregamento_sem_engasgo.spec.mjs`.

**Tela de carga** (estilo e script no `<head>` do [`index.html`](../../web/index.html)): sem o código ou o estilo, recarrega sozinha até duas vezes e quando a rede volta; TENTAR DE NOVO abre a cópia guardada, se houver (`?guardada=1`).
Se um arquivo da flora não baixa, a mesma tela oferece tentar de novo ou ENTRAR ASSIM MESMO.
O nome do jogo fica no lugar exato do menu (a mesma regra de estilo). A barra anda por etapas do boot que acabaram (`galapagoCarga.etapa`, com os nomes do `GALAPAGO_BOOT`); o brilho que passa só diz que segue vivo. Os botões do menu aparecem depois que ela sai.
Dado da abertura se pede por `baixarJson`, `baixarComprimido` ou `comTentativas`, que insistem. Com o jogo aberto, erro solto só vai ao registro (`erros_soltos`). Testes `tela_carga` e `rede_abertura`.

### Armadilhas do boot

- Dividir a janela entre dois ou três Workers fica mais lento: cada um refaz o mapa e as bacias a frio.
- O carimbo do `requestAnimationFrame` do 1º quadro é de antes da última tarefa do boot: medir a partir dele a soma. Os quadros atrás da tela vão para `abertura` no registro.

## Preferências e save
Arquivos: `armazenamento.ts`, `arquivos.ts`, `dono_do_save.ts`

- Todo acesso a `localStorage` passa por [`armazenamento.ts`](../../web/src/armazenamento.ts): o navegador pode recusar já na leitura do objeto. Sem armazenamento, o jogo abre e a escolha vale só na visita.
- No mundo de ensaio (`?ensaio=1`) nenhuma preferência nem save é gravado ou apagado, e ele abre já na janela da primeira estação. Escolha visual do jogador se lê por `lerEscolhaDoJogador`, que lá devolve o padrão.
- O que é save: só as [edições do relevo](mundo.md#edições-do-relevo-e-save). O resto é preferência. Toda chave tem o prefixo `galapago-`.
- **Duas abas:** só grava o save a última que entrou no mundo à vista ([`dono_do_save.ts`](../../web/src/dono_do_save.ts)); a outra para de gravar e recarrega ao voltar à frente ou ao ser tocada. A aberta em segundo plano espera ser vista para entrar.
- Dado e modelo de `public/` se pedem por `urlDoArquivo`, que põe o `?v=<hash>` da versão.
- **Conferir:** testes `boot_save` (armazenamento que recusa), `dono_do_save` e `testes_versao` (a escolha guardada não entra no ensaio); e2e `vida_e_volta`.

## Painel de opções
Arquivos: `painel_opcoes.ts`, `hud.ts`, `fps_na_tela.ts`, `tela_gira.ts`, `limite_quadros.ts`, `sim/ritmo_quadros.ts`

O ⚙, sozinho no topo, abre o painel dentro das áreas seguras e da altura visível; a lista rola por dentro. O menu inicial abre o mesmo painel. As categorias são os `<details class="grupo">` de [`index.html`](../../web/index.html), e a lista de botões é a de lá.
**Jogador e desenvolvedor:** à vista ficam as três primeiras categorias e **VOLTAR AO MENU**. O resto mora em **DESENVOLVEDOR**, na base: relógio, data, lua, clima, fps e potencial, o CAMINHO e as quatro últimas categorias. Os guias escrevem só `⚙ › TELEPORTE`, sem repetir o DESENVOLVEDOR.
**Vidro** (`.vidro` e o painel, no `style.css`): o desfoque do que está atrás (`backdrop-filter`) só existe com o menu ou as opções abertos, em poucas superfícies; jogando, nenhum. Sem suporte, o fundo fica mais opaco.
**Celular deitado:** um bloco só do `style.css` (deitada e até 540 px de altura) troca altura por largura no ⚙ e na faixa de girar; o computador fica com o de sempre. O menu põe os botões à esquerda em toda tela deitada, no computador também.

| categoria | o que tem | guia |
|---|---|---|
| IMAGEM E DESEMPENHO | o MODO, o **LIMITE DE QUADROS** (60, o padrão, ou 30) e **FPS NA TELA** (desligado por padrão): o FPS real no canto superior esquerdo; o ensaio dos testes não o mostra | [render](render.md#modo-e-resolução) |
| SOM | liga/desliga e volume | [arte](arte.md#som) |
| CONTROLE E CÂMERA | [TELA](#pwa-e-publicação), [o controle](criatura.md#joystick-invisível), câmera automática e a velocidade do giro dela, pulo automático, sensibilidade | [criatura](criatura.md) e [câmera](camera.md) |
| TEMPO E CLIMA | acelerador e clima | [clima](clima.md) |
| MUNDO E SAVE | trocar semente, apagar edições | [mundo](mundo.md#semente-e-abertura) |
| TELEPORTE | levar a um lugar ou disparar um momento | [medição](medicao.md#teleporte) |
| MEDIÇÃO E TESTES | os dois testes, registro, testes da versão | [medição](medicao.md) |

- As categorias abrem **sempre recolhidas**, também ao reabrir na mesma partida, e nada lembra quais estavam abertas (regra do operador). Abrir uma não fecha as outras.
- Fecha pelo ✕, pelo ⚙, por Esc ou tocando fora: um fundo (`#configFundo`) engole o toque inteiro, até o `click` que vem depois de soltar, para ele não mandar o lobo andar nem mexer a câmera.

### Limite de quadros
- **60:** `RitmoDeQuadros` roda um quadro a cada N da tela, o maior N que não cai abaixo de 60: todos a 60 e 90 Hz, um a cada 2 a 120 e 144 (60 e 72 por segundo). Uma taxa fora da lista `TELAS_MS` roda todos.
- **30:** o menor N que não passa de 30 (2 a 60 Hz, 3 a 90, 4 a 120; numa de 75 ou 100 Hz saem 25). Nos dois não há dívida depois de um atraso, nem trabalho nos pulados. As medições julgam pelo `ritmo30` ou `ritmo60` da tela medida.
- **Orçamento por quadro** é escrito para 60. Em 30, `ORCAMENTO.vezes` o dá em dobro enquanto o quadro anterior couber: quem criar um novo o multiplica. Com pedaço que pode passar dele (montagem, descarte, manchas), `ORCAMENTO.volta` e `outra`, que só roda se couber.
- **Sem limite:** o salto do TELEPORTE e o TESTE DE LIMITES, com as etapas da GPU.

**Conferir:** testes `painel_opcoes`, `ritmo_quadros`, `fps_na_tela` e `tela_deitada`; e2e `paisagem`.

## Versão do jogo
Arquivos: `versao.ts`

Versão alfa **`0.S.P`**, calculada no build por [`build/versao.ts`](../../web/build/versao.ts). Aparece no título das opções, no menu (só o número) e no registro (`versao`).

- **S** é a série, em [`web/versao.json`](../../web/versao.json). Subir é decisão do operador: trocar `serie`, zerar `patchInicial` e publicar. P acima de `PATCH_MAXIMO` falha o build e a pede.
- **P** = `patchInicial` + commits que tocam o que entra no build (`dados/` e `web/`, menos `FORA_DO_BUILD`) desde o último commit que mudou `web/versao.json`. Commit de docs, ferramenta ou teste não muda o número, nem merge.
- Servidor de desenvolvimento, fora do git ou clone raso sem o commit da série: `0.S.dev`. O CI baixa o histórico inteiro e falha se sair `.dev`.
- **Estável** é a última que passou no completo: a tag `estavel-0.S.P`, com release. O build grava a que conhece no jogo (⚙: `última estável`) e no campo `estavel` do `version.json`; a versão só ganha o selo na publicação seguinte. Sem nenhuma, não aparece nada.
- O build publicado lê `version.json` 5 s depois de abrir, a cada 10 min e ao voltar ao app. Havendo versão mais nova, um ponto no ⚙ avisa e o painel ganha o botão **ATUALIZAR PARA …**, que recarrega.
- **Conferir:** teste `versao`; e2e `rapido`.

## PWA e publicação

Fontes: [`sw.js`](../../web/public/sw.js), [`build/service_worker.ts`](../../web/build/service_worker.ts), [`build/dados_sem_textos.ts`](../../web/build/dados_sem_textos.ts)

- **Cache por conteúdo:** um cache só (`galapago-web-arquivos`), que atravessa versões, com a chave `arquivo?v=<hash>` (os de `assets/` já trazem o hash no nome).
  A versão nova baixa só o que mudou, confere cada corpo pelo hash e apaga o que não é dela ao assumir. O three vai num chunk próprio, que não muda entre publicações do jogo.
- **Cada versão recebe os seus bytes:** a página pede com o hash dela, então a aba antiga nunca lê o dado da nova.
- **Sob demanda** (`SOB_DEMANDA`, lista à mão): as copas e os sons ficam fora do precache; a página pede e o worker guarda. Numa versão nova só se atualizam se o aparelho já os usava; se o arquivo trocou de nome, o `sw.js` liga o novo ao antigo, senão ele falta offline.
- **Primeira visita:** a copa e os sons descem antes de o worker existir; quando ele assume, a página diz o que usou (`guardarUsados`) e ele guarda a cópia.
- **Navegação:** rede primeiro, então reabrir com rede traz a versão publicada; sem rede, com erro do servidor ou sem a página inteira em 3,5 s, o `index.html` da versão guardada. ATUALIZAR (`?nova=1`) espera a rede sem esse limite.
- O worker novo só assume quando as abas antigas fecham: a partida em curso não recarrega à força. Ele não toca no `localStorage`: o save atravessa a troca de versão.
- **TELA** (`tela_gira.ts`): o app gira pelo manifesto; EM PÉ (`galapago-tela-em-pe`) o trava, no primeiro toque, porque o Android só trava em tela cheia.
  O app já instalado relê o manifesto dias depois; ir a EM PÉ e voltar a GIRA o solta na hora, até fechar.
- Chave de JSON que começa com `_` (`_leia`) é texto para quem edita e só sai no build. Dev e testes ainda a leem: código que dependa dela passa no teste e quebra no jogo publicado.
- O push em `main` publica pelo CI. **Publicado** é o site servir o SHA, ou um que só difere dele em documentação (`tools/estado.sh --ci`), não o CI verde; consulta que falha sai como "desconhecido", com código 1. Log de falha: `node tools/ci-log.mjs <run_id>`.

### Armadilhas da publicação

- Hospedagem estática pode servir corpo vazio ou velho: corpo que não confere com o hash não entra no cache. O GLSL não é minificado: o ganho não paga o risco de um shader quebrar só no aparelho.
- A listagem de artefatos do Actions atrasa e o nome se repete na segunda tentativa: por isso o artefato do Pages leva o número da tentativa e o job espera ele aparecer.

**Conferir:** testes `service_worker_build`, `dados_sem_textos` e `tools/publicacao.test.mjs`; e2e `pwa`.
