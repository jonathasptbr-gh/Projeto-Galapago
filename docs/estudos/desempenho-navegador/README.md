# Desempenho no navegador: o que se sabe e o que serve aqui

Estado: aberto
Destino: cardápio para o operador escolher (DS43 do [Estacionamento](../../conceito/README.md#estacionamento)); o escolhido vira linha do [roadmap](../../ROADMAP.md), e o aprendido vai ao [desenho](../../guias/render.md) e à [medição](../../guias/medicao.md).

O que os criadores do Chrome, do V8, do three e da GPU recomendam, cruzado com o que o jogo já faz. Alvo: 60 quadros reais sempre, sem engasgo, e folga para 100, com a mesma imagem.

**Como ler a prova:**

- *Aparelho:* medido no S24 Ultra. *Fonte:* está no documento citado. *Suposição:* sem prova ainda.
- *Contêiner:* medido neste estudo no Chromium 159 sem placa de vídeo, numa corrida a leste (semente 42, 8 células por segundo). Valem contagem e bytes; os milissegundos só comparam um com o outro.

## Em cinco frases

1. O jogo já faz quase tudo que os manuais pedem para a GPU; ali sobra pouco sem mexer na imagem.
2. O que falta está na CPU e na memória: cerca de 600 KB de lixo por quadro, a maior parte mesmo com ela parada.
3. A coleta grande não vem só de objetos pequenos: conta também cada bloco de números (malha, matriz) que nasce e morre na troca de janela.
4. O three tinha um laço caro que o jogo aciona a cada troca; o [remendo](../../guias/render.md#trabalho-que-o-quadro-não-faz) dele está no jogo.
5. O Chrome do Android segura a página em 60 quadros numa tela de 120: 100 é folga, não quadro na tela, enquanto o desenho morar na thread principal.

## O que pesa hoje

*Aparelho:* S24 Ultra com a água em 1/3, fora do carregador (etapas da GPU); S20 FE com a água cheia, e o [estudo dele](../s20fe-30/README.md). A porcentagem é do desenho com a sombra refeita.

| o que pesa | S24 Ultra | S20 FE |
|---|---|---|
| sombra do que projeta (`sombra-objetos`) | outono 26% (12 ms), alto 24% (10), pedras 23% (11) | 0,5 a 12 ms |
| beira: moita e junco; plantas baixas | margem 16% (4,4 ms); encosta 13% (5,1), outono 8% (3,5) | sem medida boa |
| copas | margem 8% (2,3 ms); mata 30%, com a água cheia | mata 31% (11,6 ms) |
| chão | não medido | vagalumes 16% (10,2 ms) |
| passe final | margem 12% (3,6 ms), outono 5% (2,5) | 2,1 ms |
| processador, no quadro | 10 a 12,5 ms, no relógio baixo (abaixo) | 10 a 24 ms |

- **Cuidado:** os ms da tabela são crus, e a porcentagem é de um desenho de teste de 24 a 47 ms, não do quadro do jogo. Eles são de antes da mistura de dois mapas: hoje a sombra se refaz em ~1 quadro de cada 8.
- **Já saiu do jogo**, e a tabela não o traz: o espelho das plantas, 14% no lago (3,4 ms) e em pedras (6), 12% nos vagalumes (2,8), no desenho que o refazia.
- **Ruído:** entre rodadas, o mesmo lugar variou até 2,8 ms (mata, lago, vagalumes, outono); a margem, 0,3: serve de controle.
- **Água:** contra a rodada quente, 1/3 poupou 1,4 a 2 ms no lago e nos vagalumes do S24; contra a anterior a essa, 0,2 a 0,3, e a mata, sem água, melhorou 1. No lago ela cai de 430 para 60 mil pontos. *Conta.*

### O registro cru do S24 (uma rodada, água em 1/3)

- **O relógio engana o processador.** Segurando 60, o aparelho roda a CPU a ~40%: a carga fixa leva 3,2 ms no jogo e 1,4 a pleno, 2,3 a 2,6 vezes. Os 10 a 12,5 ms são desse relógio, por isso quase iguais em todo lugar; a pleno, o desenho leva 4 a 8.
- **Quem limita é a GPU a pleno:** 8,6 ms no campo, 9,3 na margem, 10,6 a 11,5 em oito lugares, 12,3 na mata e 12,8 no outono. Para 100 de possível faltam 1 a 3 ms nesses dez. Isso é pela rajada; solto da tela, a CPU faz 54 a 81% do quadro ([medição confiável](../medicao-confiavel/README.md#no-modo-normal)).
- **Onde vai a CPU:** o desenho é 67 a 84% do quadro. Cena 3,2 a 3,9 ms, percurso e cortes 2,0 a 2,7, sombra 1,4 a 2,9, espelho 0,5, água 0,5.
  Cena, percurso e cortes quase não mudam do campo (600 chamadas GL) ao outono (1.240), mas não é custo fixo: há um piso por material, e o relógio baixo achata o resto ([cena e copas](../cena-e-copas/README.md#1-o-processador)).
- **A etapa da GPU mistura os dois:** no quadro parado, 13 a 16 dos 24 a 30 ms são envio na CPU. Da sombra, um terço é envio (3 a 4 dos 12 ms no outono); do espelho, metade (1,9 de 3,4 no lago). Moitas e passe final são só GPU.
- **Os ms crus saem inflados:** em 5 dos 7 testes a referência subiu de ~24 para ~39 ms segundos depois de começar, com o relógio dado como cheio nas pontas. No pleno, a sombra do outono custa 9,2 ms por redesenho (4,6 no quadro médio, antes da mistura).
- **Sem dono:** as etapas medidas somam 15 a 40% da cena; no lago, 29 dos 34 ms. Chão, copas, grama e troncos não rodaram no S24.
- **Sol baixo, pela conta:** com a sombra refeita em todo quadro, a GPU a pleno dá 16 ms no outono (62 quadros), 14,5 na mata e 14,3 no alto. Sombra mais comprida pode custar mais: não medido.
- **Engasgos da corrida:** os 6 são um quadro de 18 a 30 ms de trabalho no relógio baixo (desenho de 13 a 19, mais ~4,5 do preparo); um com coleta. Parada no outono, a microfauna fez um pico de 27,7 ms.
- **Ordem sugerida, com a mesma imagem:** pôr chão, copas, grama e troncos no roteiro do S24, para dar dono ao resto; depois a sombra (o maior dono medido, DS19) e o pré-passe nas moitas e plantas baixas. À parte, o pico da microfauna.
- **Copas:** tirar a conta do furo rendeu 2 ms; o corte a provar é a [ordem dos cartões](../cena-e-copas/README.md#o-desperdício-achado-a-ordem-dos-cartões).

## O que aprendemos

### Memória

- **Duas coletas.** A pequena recolhe o que acabou de nascer, e o custo dela é o que *sobrevive*, não o que morre. A grande varre tudo; quase toda corre ao lado, mas o fecho para a thread principal ([V8, Orinoco][v8]).
- **O que dispara a grande.** O V8 compara com o limite não só o heap do JavaScript, mas a soma dele com a memória do Blink e a dos `ArrayBuffer` ([V8, `heap.cc`][heap]).
- **Foi assim aqui.** No contêiner, as 4 coletas grandes de 45 s começaram com folga no heap (de 66 a 79 MB, para limites de 112 a 147) e a soma perto do teto (de 193 a 281 MB, para 225 a 313): foi a soma que as chamou.
- **Quem enche a soma.** Na mesma corrida nascem ~6,6 MB/s de `ArrayBuffer`: 3,7 na thread principal e 2,9 vindos do Worker.
- **Na principal, por ordem:** a cópia recortada das instâncias e as esferas da grama, as tabelas de chão e água da janela (sempre do mesmo tamanho), a sombra por altura, o terreno e as poças.
- **Apagar na hora não basta.** Soltar à mão (`transfer(0)`) os blocos das geometrias descartadas, 45 MB em 45 s, não mudou a conta: 4 coletas com e 4 sem. O caminho é não criar, e isso ninguém mediu ainda.
- **Reuso é prática de estúdio.** O Slow Roads, mundo sem fim no navegador, guarda o pedaço que ficou para trás e o reusa no próximo, e não cria memória no laço ([caso no web.dev][slow]).
- **`Math.hypot` não é grátis.** É uma função do V8 que devolve um número novo na memória a cada chamada; `Math.sqrt(x*x + y*y)` não. No contêiner, 27 KB por quadro.

### Processador

- **WebGL cobra por chamada e por troca de estado:** juntar desenhos, guardar os atributos em VAO fixo e nunca perguntar nada à GPU no quadro ([MDN][mdn]).
- **Agendamento:** as funções postTask e yield, do *scheduler*, existem no Chrome do Android e partem tarefa longa ([Chrome][yield]). Não criam tempo: trabalho que não cabe no quadro continua não cabendo.
- **Worker e `OffscreenCanvas`:** o Worker que troca blocos sem copiar é o que o jogo já usa. O desenho inteiro também pode morar num Worker ([web.dev][ofc]).
- **`SharedArrayBuffer`** pede página isolada, com dois cabeçalhos ([web.dev][coop]) que o GitHub Pages não deixa pôr; o *service worker* do jogo poderia pô-los.

### GPU de ladrilhos (Adreno)

Tudo do [guia da Qualcomm][qcom], salvo indicação.

- A tela é feita em ladrilhos numa memória rápida. Caro é tirar e pôr o ladrilho: limpar no começo do passe e avisar cedo o que não se lê mais (`invalidateFramebuffer`, também no [MDN][mdn]).
- **Rejeitar cedo:** o opaco sem `discard` vai antes; `discard` tira a chamada da escrita da profundidade grossa (LRZ) e do teste antecipado; mudar o sentido da profundidade desliga a grossa até a próxima limpeza.
- **Só profundidade:** fragmento vazio e cor desligada ligam um modo rápido.
- **Vértice:** a posição separada do resto, números curtos, índice de 16 bits. O que se sobe à GPU vai antes do primeiro desenho.
- **`mediump`** rende até o dobro nas contas do fragmento.

### Celular

- **60 numa tela de 120.** No Chrome 159, o limite de 60 da thread principal vem ligado no Android quando a tela passa de ~108 Hz. O limite equivalente para o `OffscreenCanvas` num Worker existe e vem **desligado** ([código do Chromium][cc60]).
  Que o S24 entregue 120 por esse caminho é *suposição*: nada no jogo mede isso.
- **Calor:** o aviso térmico e a dica de desempenho do Android são só para aplicativo nativo ([Android, ADPF][adpf]). Na web o Compute Pressure não existe no Chrome do Android ([lista de recursos do 159][feat]). Resta medir como o TESTE DE LIMITES: o aparelho já quente e o relógio da GPU.
- **PWA ou aba:** nenhuma fonte achada diz que o PWA rode mais depressa; o motor é o mesmo (*suposição*).

### Medir

- **Sem cabo:** tempo de quadro, fases, envios, indício de coleta e as etapas da GPU, tudo já no jogo. O heap vem arredondado, porque a página não é isolada.
- **Com cabo** ([Chrome, depuração remota][remota]): o motivo de cada coleta, o perfil da CPU e quem aloca. Quem aloca também se vê no contêiner; quantas vezes coleta, ali, só serve para comparar antes e depois.

## Cruzamento com o jogo

| truque | estado | no jogo |
|---|---|---|
| mundo gerado em Worker, com blocos passados sem cópia | já fazemos | `prefetch_worker.ts`, e um segundo de socorro |
| montar a janela em fatias, com orçamento | já fazemos | `coordenador_fila.ts`; sobram passos longos (DS23) |
| compilar programas antes de jogar | já fazemos | `aquecer_programas.ts` |
| subir só o que mudou, e antes de desenhar | já fazemos | `subir_atributo.ts`, `subida_adiantada.ts` |
| não perguntar nada à GPU no quadro | já fazemos | a espera por ela só existe nos testes |
| opaco sem `discard` primeiro; pré-passe da folhagem | já fazemos | `ordem_opacos.ts`, `remendo.ts` |
| sombra com fragmento vazio, 16 bits, só profundidade, e dois mapas que se misturam | já fazemos | `sombra_tela.ts` |
| `mediump` onde não aparece | já fazemos | `fragmento_mediump.ts`, nome por nome |
| números curtos nos vértices | já fazemos | posição em buffer próprio, `f16`, `int8`, `uint16` |
| matrizes paradas e lista plana da cena | já fazemos | `matrizes_fixas.ts`, `percurso_cena.ts` |
| avisar a GPU do que não se lê mais | já fazemos onde rende | a profundidade da cena é lida no passe final, então o ladrilho já saiu da memória rápida: avisar depois não poupa isso |
| não criar memória no laço | em parte | ~600 KB por quadro no contêiner, ~40 MB/s no aparelho |
| reusar os blocos grandes | em parte | a cópia recortada, as esferas e as tabelas da janela nascem de novo a cada troca |
| instância pequena | em parte | cada planta leva 64 bytes de matriz; metade bastaria (AC9b) |
| poucas trocas de programa e de uniform | em parte | a ordem é a da profundidade grossa; uniforms comuns sobem por programa |
| LRZ viva depois do pré-passe | em parte | o pré-passe grava profundidade com a cor desligada. O guia diz que escrita com *parte* dos canais desliga a escrita da LRZ; se cor *nenhuma* conta, é *suposição*. O opaco já foi desenhado antes, e o efeito seria pequeno |
| medir lixo e coletas a cada mudança | já fazemos | no contêiner, a [régua de memória](../../guias/medicao.md#régua-de-memória); no aparelho, só o indício |
| agendar com postTask e yield | não fazemos | o orçamento por quadro já reparte; ganho incerto |
| desenhar num Worker (`OffscreenCanvas`) | não fazemos | grande demais agora |
| uniforms comuns num bloco (UBO) | não fazemos | dentro da proposta 7 |
| soltar a cópia da CPU depois de subir à GPU | não serve agora | a sombra por altura, os recortes e a volta de contexto perdido releem os números; e base menor também baixa o limite, então não promete menos coletas |
| `multi_draw`, `BatchedMesh` | não serve agora | só CPU, e pede refazer o corte e os materiais remendados; o aparelho já mostrou o dobro de chamadas com quase a mesma CPU |
| WASM, SIMD, memória partilhada | não serve agora | a conta pesada já está fora da thread principal |
| MSAA, `alpha: false`, `flush` à mão | não serve aqui | o primeiro está recusado no [guia](../../guias/render.md#armadilhas-do-desenho); o segundo pode sair caro e o terceiro não é preciso com `requestAnimationFrame` ([MDN][mdn]) |

## As propostas, da melhor à pior

O número que falta é de proposta já feita, que está nos guias. Nenhuma muda o que se vê de propósito. O esforço: pequeno (uma sessão curta), médio (um lote), grande (mais de um).

### 2. Reusar os blocos grandes na troca de janela

- **Ganho:** menos coletas grandes, a suspeita em 3 dos 5 engasgos do aparelho.
- **Evidência:** a soma com os `ArrayBuffer` é que chama a coleta grande ([V8][heap], e o contêiner). O [Slow Roads][slow] reusa blocos assim. **Que o número de coletas caia é suposição.**
- **Tamanho:** dos 3,7 MB/s da thread principal, perto de metade é de blocos fáceis de guardar: a cópia recortada e as esferas da grama (~25 MB em 20 s) e as tabelas da janela (~9 MB).
- **Esforço:** médio. **Risco à imagem:** baixo, mas o erro típico é ver número velho num bloco reusado: limpar, e testar.
- **Provar:** começar só pela cópia recortada e pelas esferas, contar coletas pela [régua](../../guias/medicao.md#régua-de-memória) e parar ali se não caírem.
- **Arquivos:** `recorte_instancias.ts`, `recorte_grama.ts`, `mundo_chunks.ts`, `sim/superficie.ts`, a água da janela; depois, `prefetch_worker.ts`, para devolver blocos ao Worker.

### 4. Cortar o lixo de todo quadro

- **Ganho:** menos coletas pequenas e um pouco de CPU; parada, ela ainda faz ~600 KB por quadro.
- **Evidência:** no contêiner, por quadro: `Math.hypot` 27 KB, o vento das árvores (`passo`) 26, os uniforms de três números do three 26, a lista de `baciasNaArea` 19, e a microfauna ~4 % do total. Ganho por quadro pequeno, pois objeto que morre cedo é barato ([V8][v8]).
- **Esforço:** pequeno a médio. **Risco à imagem:** nenhum no desenho. **Não** trocar `hypot` no gerador: o último dígito pode mudar e, com ele, o mundo.
- **Provar:** a [régua](../../guias/medicao.md#régua-de-memória), e os testes da simulação iguais.
- **Arquivos:** `sim/vento_arvores.ts`, `sim/microfauna.ts`, `microfauna_view.ts`, `sim/mapa/hidrografia.ts` (só a lista).

### 6. Instância com metade do tamanho (AC9b, já no roadmap)

- **Ganho:** memória, subida à GPU e a cópia recortada, que cai pela metade. As matrizes de instância são ~26 dos 118 MB de `ArrayBuffer` vivos.
- **Evidência:** foto do heap no contêiner; a Qualcomm pede vértice enxuto ([guia][qcom]). Ganho de GPU é *suposição*.
- **Esforço:** grande: mexe em todo remendo que lê a matriz. **Risco à imagem:** médio; planta inclinada na encosta usa cisalhamento, que posição, giro e escala não guardam.
- **Provar:** imagem igual em vários lugares, com sombra, vento e fogo; etapas da GPU.
- **Arquivos:** os de grama, flora, sombra e recorte. Se a 2 for feita antes, esta rende menos.

### 7. Menos trocas de programa e de uniform

- **Ganho:** CPU do `render`. No contêiner, `setProgram` leva ~1,8 ms por quadro, metade disso subindo uniforms.
- **Evidência:** o [MDN][mdn] pede juntar trocas; o tempo é do contêiner, e a parte do aparelho é *suposição*.
- **Esforço:** médio. **Risco à imagem:** baixo; na ordem, só entre opacos sem `discard`, para não perder a rejeição cedo.
- **Provar:** `contador_gl.ts` conta trocas antes e depois; o tempo do `render` no TESTE GERAL.
- **Arquivos:** `ordem_opacos.ts`, os remendos que põem uniforms iguais em cada material.

### 8. Página isolada só para medir

- **Ganho:** nenhum direto; o heap verdadeiro no aparelho, sem cabo.
- **Evidência:** o isolamento libera a memória exata ([web.dev][coop]), e o `sw.js` do jogo já responde às páginas. O jogo já sabe ler `crossOriginIsolated`.
- **Esforço:** pequeno. **Risco à imagem:** nenhum; o risco é o *service worker* servir a página errada, então só com parâmetro de medição, nunca no jogo comum.
- **Provar:** `dispositivo.heap` deixa de dizer `quantizado`; o modo sem rede segue.
- **Arquivos:** `web/public/sw.js`, o guia de medição. Só vale se o indício de coleta de hoje não bastar.

## Grande demais agora

- **WebGPU.** O desenhista novo do three gasta cerca do dobro de CPU com muitas malhas e abre mais devagar (relato com números no [fórum do three][forum]), e aqui o desenho já é a maior parte da CPU do quadro. Pede reescrever todo material remendado.
  - **Reabrir** quando o three igualar o WebGL nesse caso, ou quando um lugar do jogo ficar preso à GPU com a CPU folgada.
- **Desenhar num Worker.** Tira o desenho da thread do toque e pode fugir do teto de 60. Pede cena, toque, HUD e som por mensagem. **Reabrir** se um aparelho provar bem mais de 60 no Worker *e* o jogo já tiver 100 de folga; ou se, feitas a 1, a 2 e a 4, o engasgo continuar na thread principal.
- **WASM com memória partilhada.** **Reabrir** se a geração no Worker virar o gargalo da troca de janela.

## O que não vale a pena

- Soltar à mão o bloco das geometrias descartadas: testado, sem efeito.
- Avisar a GPU da profundidade da cena depois do passe final: tarde demais para poupar.
- `alpha: false`, `flush` à mão e MSAA: na tabela.
- Compute Pressure e aviso térmico: não existem para página no Android.

[v8]: https://v8.dev/blog/trash-talk
[heap]: https://chromium.googlesource.com/v8/v8/+/refs/heads/main/src/heap/heap.cc
[slow]: https://web.dev/case-studies/slow-roads
[mdn]: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
[ofc]: https://web.dev/articles/offscreen-canvas
[yield]: https://developer.chrome.com/blog/use-scheduler-yield
[coop]: https://web.dev/articles/coop-coep
[qcom]: https://docs.qualcomm.com/doc/80-78185-2/topic/mobile_best_practices.html
[cc60]: https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/cc/base/features.cc
[adpf]: https://developer.android.com/games/optimize/adpf
[feat]: https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/third_party/blink/renderer/platform/runtime_enabled_features.json5
[remota]: https://developer.chrome.com/docs/devtools/remote-debugging
[forum]: https://discourse.threejs.org/t/91904
