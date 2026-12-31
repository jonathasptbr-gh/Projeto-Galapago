# Organização: padrão de código e de documentos para o jogo crescer

Estado: aberto
Destino: **aprovado pelo operador em 30/12, com exclusividade**: nada novo se cria antes de ele acabar. O padrão está no [guia de sistema](../../guias/sistema.md), que o guardião cobra; a linha da sessão sai daqui quando ela publica, e a pasta, com a última.

O operador quer um padrão que reduza defeitos e deixe o jogo crescer, antes dos trabalhos criativos novos.

## O que a medida diz

*Contado* no git, 14 dias até 30/12: 325 commits de conserto que mexem no código do jogo (pelo título: bug, conserto, correção ou revisão). É aproximado.

| arquivo | linhas | em quantos consertos | por mil linhas |
|---|---|---|---|
| `main.ts` | 5.370 | 132 (41%) | 25 |
| `sim/mapa/grama_chunk.ts` | 1.257 | 23 | 18 |
| `cenario_vivo_view.ts` | 985 | 17 | 17 |
| `agua_relevo_view.ts` | 1.837 | 25 | 14 |
| `mundo_chunks.ts` | 2.976 | 28 | 9 |
| `sim/corpo.ts` | 3.882 | 24 | 6 |
| `sim/mapa/hidrografia.ts` | 5.044 | 24 | 5 |

- **O arquivo central é o ponto fraco:** 218 imports e 116 variáveis soltas. Nem todo conserto nasce ali, mas quase todo sistema novo obriga a mexer nele. É o que não escala.
- **Tamanho sozinho não é defeito:** os rios e o corpo erram menos por linha que a média destes. Dividi-los só pelo tamanho seria risco sem ganho.
- **Documentos:** quatro guias estão no teto de linhas, e o guardião confere forma, não verdade.
- **A dívida que só desce** ([regras](../../guias/sistema.md#guardião)), da abertura até hoje: CENTRAL 697 → 507, ESTADO 110 → 109, DONO 84 → 83, CICLO 56 → 53, LEQUE 6 → 5, ESPECIE 148 → 113, TESTE 1.024 → 966; MUNDO nasce com 11. O `main.ts`, de 4.100 linhas de código para 3.028.

## As sessões

Uma por lote, cada uma publica sozinha e prova que o jogo ficou igual. As que mexem no `main.ts` são em série. Todas antes do esqueleto, nesta ordem: **7**, que espera a decisão do operador ([a régua](#o-que-a-régua-mediu)); **6 e 5**.

- **Como abrem** (operador): Opus, esforço alto; com ultracode só na mais arriscada (**7**). Ele só liga quando o operador digita a palavra na própria sessão; por isso ela abre parada, com o pedido pronto, e espera o aval dele. As outras começam sozinhas.

| nº | sessão | o que entrega | pronto quando |
|---|---|---|---|
| 5 | **Guias** | cada guia conferido contra o código, no mesmo esqueleto; água e criatura divididas por assunto; tetos revistos | cada afirmação errada achada foi corrigida e contada |
| 6 | **Testes** | nome pelo comportamento, índice de regra para teste, repetidos fora | a mesma cobertura, provada por `quebra.mjs` |
| 7 | **Central, parte 2** | água, clima, flora, fauna e medição no formato novo | o central só monta e percorre a lista |

- **Rios e corpo:** `hidrografia.ts` não se divide: os bugs da água não têm causa comum, e nenhum pede isso; `corpo.ts` se refaz na etapa das formas (E6b), como corpo comum.
- **Os guias por último:** cada sessão corrige o que tocou, e a 5 confere tudo com o código já no lugar. **Acabada a última, abrem o CM1 ([contornos macios](../contornos-macios/README.md)) e o CM2 ([água cristalina](../agua-cristalina/README.md)), e só depois a E6a.**

### O que cada uma precisa saber

- **5:** o esqueleto do guia é o que é, regras, arquivos, armadilhas, como conferir; um assunto por guia, com teto que caiba. Ela acrescenta ao guardião a seção de guia sem `Conferir`.
- **5, 7 — água:** o nível perto da água tem duas contas, com e sem a planície seca (`AguaPerto.lamina`). A largura da água na borda da cachoeira é uma só, `bordaDaQueda`, da folha, da soleira e da lâmina; `LaminaAgua.tetoNaBorda` a leva ao desenho e não vale na simulação.
- **7 — jogo meio migrado:** `jogo` é um objeto só, de leitura viva, feito dentro de uma função do `main.ts` (no topo, cada campo contaria no CENTRAL).
  O que ainda é do central já entra na forma que o dono vai ter (`clima: { get chuva() { … } }`), e o migrado lê o que nasceu; migrar troca essa linha.
  O que o central ainda guarda chega à lista por `linhasDoCentral` e a `jogo` por `partesDoCentral`, e não ouve avisos: quem migra passa a ouvir.
- **7 — avisador, preparador e marcas de fase** ficam fora da pasta dos sistemas, que o guardião cobra inteira. Cada parte de `jogo` que ganha dono ganha linha em `DONO_DA_PARTE`, e o sistema da tela, em `DONOS_DA_PAGINA`; `janela.mundo` é do chão, e a água de hoje escreve em peças da grama.
- **7 — mover:** o bloco vira função no lugar onde está, e só depois muda de arquivo. O teste que lê o texto do trecho vira antes teste de comportamento, verde no código velho. Nome e ordem mudam em outro lote.
- **7 — atrasos de um quadro que ficam:** o fogo lê água, tiros e janela deste quadro, e clima, vento, neve e câmera do anterior; o abalo de cratera, fogo e água chega aos bichos no quadro seguinte.
- **7 — prova de jogo igual:** dois builds no mesmo navegador, relógio e sorteio fixos, comparando quadro a quadro o que vai à placa de vídeo e o estado. O laço cortado em 18 linhas deu 0 de 150 quadros diferentes.
  Ela é cega a quase toda troca de linhas vizinhas (acusou 3 de 17): pede roteiros mais ricos e um teste que trave a ordem. Depois de uma cratera ela varia sozinha se a fita não esperar o Worker: 400 ms de silêncio (`sossegar`), não 80.
- **7 — chão:** o que é de cada chunk já saiu da cena (`montagem_chunk`, `cache_chunks`, `chunks_refeitos`, `passo_chunks`, `fila_descarte`). Fica em `mundo_chunks.ts` só a janela: luz, materiais, troca e boot.
- **7 — contas do chão:** o sistema que migra pergunta a `jogo.chao`, porque na pasta a regra MUNDO não tem dívida; a pergunta que falta nasce no `chao.ts`. Quem importa a conta hoje: `node tools/codigo.mjs --divida MUNDO`.
- **Segundo corpo (E6b):** `CorpoView` e `VistaDela` servem. Ainda são de um corpo só o terreno (`criatura.nascer`), a água que o corpo sente (`profNado`, em `chao.ts`) e `pegadas.passo`, que marca, desbota e desenha de uma vez. A 7 não os resolve.
- **Ordem da 7:** som; clima e vento; chão; flora; fogo; fauna; água; tela e sombra; save; medição; por último, o coordenador e o boot.
- **Rascunhos que servem**, no ramo `claude/organizacao-1-papel`, que não vai ao `main`, na pasta `prototipo/`: os scripts da prova e da régua e, em `papel_v2/`, os tipos, a lista com o laço inteiro e fogo, água e fauna no formato, compilados juntos. `AJUSTES.md` diz o que o papel ensinou.

## O que o jogo novo aproveita da sobrevivência

O guardião não deixa no jogo código que só o teste lê; por isso as peças saem, e se leem no git: `git show 63d5c7ef:<caminho>`. A sessão 5 leva esta lista ao roadmap antes de a pasta sair.

| etapa | peça | onde estava |
|---|---|---|
| E6a | comida ao alcance da boca (`procurarNoBuffer`) e a planta que fica comida e volta (`COMIDOS`) | `web/src/sim/comer.ts` |
| E6c | motivo que se lê no corpo: agachado e rastejando, rodeando, alto diante da cria, pata cavando (`postura`, `escolherMotivo`) | `web/src/perigo_view.ts`, `web/src/sim/cacadores.ts` |
| E6c | bicho grande que contorna obstáculo, some e aparece só fora da vista, com grupo e filhotes (`moverContornando`) | `web/src/sim/perigo.ts`, `web/src/sim/cacadores.ts` |
| E6d, E6g | barra que aparece aos poucos: rastro do que se perdeu, forma e símbolos (`passoRastro`, `geometriaBarra`, `svgDoSimbolo`) e o tom do lugar | `web/src/sim/barra.ts`, `web/src/barra_tom.ts` |
| E6g | golpe com preparo e brecha (`Zona`, `zonaAcerta`); afastar sem matar: intimidar, ceder a comida, obstáculo no meio (`chanceIntimidar`, `barreira`) | `web/src/sim/cacadores.ts` |
| E6g | comida de cada um (`dieta.ts`), pegar o bicho miúdo no bote ou na corrida (`capturaDe`, `alvoDoBote`), fogo que fere | `web/src/sim/dieta.ts`, `microfauna.ts` e `necessidades.ts` |
| E6h | chão da volta refeito pelo clima dos dias que passaram, com a neve da copa (`superficieNaVolta`, `neveDaCopaNaVolta`), e o chão firme mais perto se o mundo mudou (`chaoFirmePerto`) | `web/src/sim/superficie_volta.ts`, `web/src/sim/chao_firme.ts` |
| E6h | dormir e acordar: quando pode, o ritmo do sono, o abrigo (`podeDormirPorToque`, `decidirDormir`, `ritmoDoSono`) | `web/src/sim/frio_sono.ts` |
| E6h | guardar lugar, rumo e hora com faixa em cada campo (`salvar_vida.ts`) | `web/src/sim/salvar_vida.ts` |

**Já no jogo, sem uso ainda:** no corpo, perseguir e acertar um alvo, empurrar, levar golpe e o porte por fase (`sim/alvos.ts`, `sim/corpo.ts`), para E6b e E6g; os sons de comer, beber, ofegar e dormir, que só o TESTAR SONS toca. A temperatura por lugar está no [GL2](../../conceito/biomas.md#a-conta-da-temperatura-gl2).

## Como saber que deu certo

- **Defeitos** (operador), 14 dias depois: dos 77 consertos que eram defeito de verdade, 27 eram esquecimento ou dois donos, e a meta é a metade; 16 repetiam a mesma pergunta, e a meta é no máximo 1 em 20.
  A parte do central nos consertos não é meta: cai só de mover código. Só informa: arquivos por conserto, mediana de 4 hoje.

### O que a régua mediu

*Medido* com o mesmo conteúdo fictício no código de antes do formato e no de hoje, rodando no navegador: arquivos do jogo tocados e, entre parênteses, só os **de sistema editados**, cuja meta é zero. Teste à parte. Microfauna e animal do cenário só mudam na 7, que os mede do mesmo jeito.

| conteúdo | antes | hoje | de sistema editado, hoje |
|---|---|---|---|
| sistema (poeira do galope) | 4 (1) | 5 (0) | — |
| o mesmo, com botão em ⚙ | 5 (1) | 8 (1) | `main.ts`, uma linha que liga o botão a `testes` |
| e com outro sistema que o pergunta (só compilado) | 5 (1) | 9 (2) | o de cima e quem pergunta |
| habilidade (tremor no pouso do bote) | 7 (1) | 8 (0) | — |
| a mesma, que derruba os frutos, de dono ainda no central | 7 (1) | 10 (1) | `main.ts`, uma linha em `partesDoCentral` |
| segundo corpo por roteiro, com cópia de código | 4 (1) | 4 (0) | — (o guardião recusa a cópia) |
| o mesmo, sem cópia e com terreno, nado e pegada certos | 4 (1) | 9 (3) | `criatura.ts`, `chao.ts` e `pegadas.ts`, uma vez só |

- **O total não diminuiu:** ficou igual ou subiu, porque o que era trecho no `main.ts` virou arquivo próprio e linha de índice. **O que diminuiu foi mexer em sistema:** de 1 a 0 nos três casos simples, e o `main.ts`, que recebia de 20 a 54 linhas por conteúdo, não muda neles.
- **Decisão do operador, pendente:** o combinado era a 7 não abrir se os arquivos tocados não diminuíssem. Pelo total, não diminuíram; pela meta da régua (zero de sistema editado), sim. A 7 só abre se ele decidir.

Nenhum padrão garante zero defeito. O que ele garante é que o defeito fique num lugar só e que o guardião barre o tipo que já aconteceu.
