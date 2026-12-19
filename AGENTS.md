# Projeto Galápago — o contrato

> Revisão de 2026-12-04, feita a partir do questionário do operador. Vale até
> o operador mudar. O método de trabalho está no
> [protocolo](docs/PROTOCOLO-AGENTES.md); o que fazer a seguir, no
> [roadmap](docs/ROADMAP.md).

## O produto

- Jogo web: TypeScript + three.js, mobile-first, PWA. O Godot saiu e não volta.
- **Visão:** um jogo sobre uma criatura e o desenvolvimento dela num
  ecossistema, para sobreviver e explorar. O mundo base já existe; **o foco
  agora é o esqueleto jogável** — o núcleo de jogo em versão crua sobre o
  mundo de hoje, antes de mais mundo e acabamento (operador, 2026-12-16;
  [conceito](docs/CONCEITO.md), [roadmap](docs/ROADMAP.md)).
- Código em `web/`: simulação pura em `web/src/sim/`, desenho e entrada em
  `web/src/`. Dados de design em `dados/` (cópias em `web/src/data/`).
- Rodar: `cd web && pnpm install && pnpm dev`. Fechamento: `tools/testes.sh`
  (guardião dos docs + testes + build). Só docs: `tools/docs.sh`.
- Publicação: o push em `main` roda o workflow `.github/workflows/web.yml`
  (gate + smoke de navegador) e publica no GitHub Pages; o site serve o SHA em
  `version.json`. Conferir: `tools/estado.sh --ci`.

## Como trabalhamos

- **O roadmap é a lista única do que fazer.** O operador aprova um item; o
  agente executa até o fim, faz commit e publica, sem pedir licença a cada
  etapa. Para e pergunta só em **decisão de design**, **gasto** ou **mudança de
  escopo**.
- **Teste guiado no fechamento de lote** (operador, 2026-12-17; [T1](docs/guias/web.md#testes-guiados)):
  toda sessão, ao terminar, prepara no mesmo commit o teste guiado do que o
  operador precisa avaliar — um arquivo em `dados/testes_guiados/` (lugar ou
  momento, o que observar, pergunta de 2 a 4 opções com a recomendada, campo
  livre). O teste sai dos dados quando o resultado do operador chega e é
  aplicado. **Quem aplica um resultado tira, no mesmo commit, o teste (ou os
  passos aprovados) e o liga/desliga do que foi aprovado** (operador,
  2026-12-17; [T1b](docs/guias/web.md#testes-guiados)): o aprovado fica fixo,
  sem botão, chave guardada nem parâmetro na URL. O operador faz todos os
  pendentes numa sessão só e manda um resultado único, por lote.
- **Teste no aparelho:** o agente diz o que dá para conferir no celular, mas o
  item conta como pronto. Só volta a ser problema quando o operador relatar um
  erro ou o resultado de um teste. Nada fica "pendente de aceite".
- **Relatório:** bem curto — o que foi feito, como testar, próximo passo.
  Toda entrega cita a **versão publicada** (`0.S.P`, a que aparece no canto
  do jogo), para o operador conferir se está jogando a atualização.
  Sem resumo de consumo ou desempenho (tokens, custos, ferramentas, duração,
  FPS ou benchmarks), salvo pedido explícito; isso não dispensa as verificações.
  Sempre incluir o link normal do jogo para testes:
  https://jonathasptbr-gh.github.io/Projeto-Galapago/ — sem parâmetros de debug
  por padrão. O operador já tem o PWA instalado; não prometer que o Android
  encaminhará o link ao PWA, pois isso depende da configuração do aparelho.
- **Ritmo da sessão:** uma sessão fecha um item. Ao passar de ~120 chamadas de
  ferramenta, parar, relatar e continuar em sessão nova (ou delegar a fatia
  restante): contexto relido é o maior custo e sessão longa degrada a decisão.
  Item fechado ou tarefa nova: o agente pergunta se o operador tem
  observações sobre a sessão e, com o sinal verde, abre a sessão nova; a nova
  arquiva a anterior ([encerramento de ciclo](docs/PROTOCOLO-AGENTES.md#fechar)).
- **Autoavaliação:** `tools/reavaliar.sh` mede o método (dias sem entrega,
  peso da documentação, vaivém no mesmo arquivo, retrabalho declarado) e dá um
  veredito. Rodar ao fechar marco e pelo menos a cada 7 dias; **vermelho exige
  decisão do operador** antes de abrir item novo.
- O operador fala português, usa o celular e decide o design. O agente faz o
  código e nunca pede que ele mexa no repositório.

## Regras do código

- **Editar texto:** `edit` (ferramenta) ou `tools/patch.sh <arquivo> <antigo>
  <novo>` — `--check` simula e a troca é recusada se o texto antigo faltar ou
  aparecer mais de uma vez. Nunca cirurgia de string com `python3 - <<'PY'` ou
  `sed -i`: corrompe em silêncio e não confere unicidade.
- Repositório **público**: nenhum segredo, token ou credencial em commit,
  documento ou chat.
- **Duas camadas:** `web/src/sim/` é lógica pura e determinística, sem DOM,
  `three` nem `Math.random`; regra nova de jogo mora ali e ganha teste.
- **Preservação:** limpeza e refatoração não reduzem funções, mecânicas,
  assets nem qualidade visual sem decisão do operador.
- **Git:** `git add <caminhos>` explícitos, nunca `-A`; commits seriais; não
  usar `checkout`, `reset`, `stash` ou `clean` para desfazer trabalho.
- Teste lógico não prova imagem nem FPS: diga o que não foi verificado.

## Documentação

- Documentação do produto tem três tipos: **guias do que existe** no código
  (curtos, atualizados junto com o código), **conceito** (ideias ainda não
  implementadas) e o **roadmap**. O protocolo documenta apenas o método de
  trabalho. Não há histórico, fila de resíduos nem registro de pedidos
  feitos: o git guarda o passado. Bug relatado pelo operador entra na
  seção [Bugs](docs/ROADMAP.md#bugs) do roadmap, agrupado em lote, e sai de
  lá quando o lote é publicado (operador, 2026-12-13).
- **Gerência:** uma sessão de gerência mantém as seções
  [Frentes em paralelo](docs/ROADMAP.md#frentes-em-paralelo) e Bugs do
  roadmap e abre as sessões de trabalho; ela não escreve código.
- **Direção:** uma sessão de direção, aberta pelo operador ao lado da
  gerência (não acima), mantém o foco, as camadas do roadmap (esqueleto,
  músculo, pele), o Estacionamento e o conceito; também não escreve código.
  O que ela fecha chega à gerência pelo operador (2026-12-16), e nada entra
  na fila sem o conceito polido com o operador.
- Ao terminar um item, atualizar o guia afetado e o roadmap; não escrever
  diário de sessão.
- Fora do produto, e fora dos três tipos acima: o manual da **máquina**
  ([ambiente](docs/AMBIENTE.md) — bootstrap, credenciais por caminho, o que fica
  fora do clone, limites) e o [modelo de prompt de sessão](docs/PROMPT-DE-SESSAO.md).
  Não descrevem estado: estado se mede com `tools/estado.sh`.

### Mapa documental

- Direção e método: [conceito](docs/CONCEITO.md), [estudo narrativo](docs/ESTUDO-CONCEITO-NARRATIVO.md), [estudo da folhagem T3](docs/ESTUDO-T3-FOLHAGEM.md), [estudo da beira viva R7](docs/ESTUDO-R7-BEIRA-VIVA.md), [estudo das montanhas M0](docs/ESTUDO-M0-MONTANHAS.md), [estudo PX do estilo de imagem](docs/ESTUDO-PX-ESTILO.md), [estudo ESTILO2 (pixel com borda, aquarela, chão pintado)](docs/ESTUDO-ESTILO2.md), [estudo do modo Artístico (pintura e cortes)](docs/ESTUDO-ARTISTICO.md), [estudo GEO da geometria](docs/ESTUDO-GEOMETRIA.md), [estudo WEB das capacidades gráficas](docs/ESTUDO-WEB-GRAFICO.md), [estudo AC14 da flora e das sombras](docs/estudos/flora-sombra/README.md), [estudo AC16 da água](docs/estudos/agua/README.md), [estudo AC20 da visibilidade](docs/estudos/visibilidade/README.md), [roadmap](docs/ROADMAP.md), [histórico do roadmap](docs/ROADMAP-HISTORICO.md), [protocolo de agentes](docs/PROTOCOLO-AGENTES.md).
- Guias do que existe: [web](docs/guias/web.md), [mundo](docs/guias/mundo.md), [água](docs/guias/agua.md), [clima, vento e fogo](docs/guias/clima.md), [flora](docs/guias/flora.md), [criatura e controles](docs/guias/criatura.md), [arte e modelos](docs/guias/arte.md).
- Conceitos por decidir: [ecossistema](docs/conceito/ecossistema.md), [elementos e destruição](docs/conceito/elementos.md), [calibração do mundo](docs/conceito/mundo.md), [biomas com lógica de globo](docs/conceito/biomas.md), [montanha](docs/conceito/montanha.md), [núcleo do jogo](docs/conceito/nucleo.md), [tabela de elementos da criatura](docs/conceito/tabela-elementos-criatura.md), [estilo visual](docs/conceito/estilo.md), [água](docs/conceito/agua.md), [áudio](docs/conceito/audio.md).
- Máquina e sessão: [ambiente e credenciais](docs/AMBIENTE.md), [modelo de prompt de sessão](docs/PROMPT-DE-SESSAO.md).
- Revisão completa de 2026-12-19 (temporária, apagada no último lote): [decisões e lotes](docs/revisao/2026-12-19.md), [apêndice com todos os achados](docs/revisao/2026-12-19-achados.md).
- Revisão depois da Fase 1 (relatórios de levantamento): [RV-Doc documentação](docs/revisao/RV-Doc-documentacao.md), [RV-C reciclagem e coesão](docs/revisao/RV-C-reciclagem.md), [RV-M método](docs/revisao/RV-M-metodo.md), [RV-B bugs](docs/revisao/RV-B-bugs.md), [RV-D desempenho](docs/revisao/RV-D-desempenho.md).
