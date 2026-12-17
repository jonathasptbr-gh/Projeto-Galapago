# Protocolo de agentes — método de trabalho

> Revisão de 2026-12-04. O [contrato](../AGENTS.md) diz o que vale no
> projeto; aqui fica só o como.

## Começar

1. Confirmar clone e estado numa chamada: `tools/estado.sh --resumo` (HEAD,
   árvore e distância do origin; com `--ci`, também o que o site serve). Não
   repetir a consulta a cada etapa.
2. Ler o item do [roadmap](ROADMAP.md) a fazer e só os guias e o código que
   ele toca. Não reler o acervo inteiro.
3. Item aprovado é executado até o fim: implementar, testar, atualizar guia e
   roadmap, commit, push. Perguntar só em decisão de design, gasto ou mudança
   de escopo.

## Escolher caminho

- Estudo ou protótipo que não entrega resultado aceitável **não vira
  implementação**: a decisão de método é tomada com evidência, não por
  impressão ao fim do trabalho.
- Frente que troca de stack ou de abordagem começa por **spike com prazo
  declarado** (máximo 1 dia) e critério de aceite escrito no roadmap. Ao fim
  do prazo: seguir, ajustar ou trocar — e o motivo fica no roadmap.
- Trocar de stack depois de já ter implementado é decisão do operador; o
  agente leva o número (o que existe, o que se perde) e não decide sozinho.

## Executar ou delegar

- Fazer direto o que é pequeno ou depende do contexto da conversa.
- Delegar uma fatia autocontida quando houver independência real ou ganho de
  contexto. O briefing traz: objetivo e aceite, caminhos, invariantes, limites,
  comando de verificação e o retorno esperado.
- **Um escritor por clone por vez.** Leitura pode ser paralela; escrita, não.
  Trabalhador não redelega; correção relacionada volta ao mesmo agente.
- Conferir o diff e a evidência do trabalhador, não só o relato.

## Verificar

| mudança | comando |
|---|---|
| só documentação | `tools/docs.sh` |
| edição de texto/documento | `tools/patch.sh --check <arquivo> <antigo> <novo>` antes de gravar; o lote (`-`) é atômico e se encadeia em memória, também no `--check` |
| saúde do método (marco, ou a cada 7 dias) | `tools/reavaliar.sh` |
| iteração da simulação (em `web/`) | `pnpm exec vitest run tests/<arquivo>.test.ts` |
| tipos (em `web/`) | `pnpm exec tsc --noEmit` |
| fechamento de código | `tools/testes.sh` |
| publicado? | `tools/estado.sh --ci`; log de falha: `node tools/ci-log.mjs <run_id>` |

**Código primeiro** (operador, 2026-12-14; reforçado em 2026-12-15 depois
de lotes de desempenho gastarem horas em corridas desenhadas): o problema se
acha e a correção se prova pela **leitura do código** e por **contadores
exatos** (triângulos, chamadas, geometrias, hashes, tempos de CPU em Node).
O contêiner não tem GPU: o SwiftShader leva 1–2 s por quadro na ALTA e seus
tempos não dizem nada do aparelho. Ordem obrigatória, parando no primeiro
degrau que prova o item:

1. **Teste de lógica** (vitest) do que mudou.
2. **Assinatura dos dados** no lugar do print: hash ou comparação dos
   buffers, alturas, instâncias e grafo de cena antes × depois prova
   "mesmo resultado" para mudança que não mexe no desenho.
3. **Simulação sem desenho** (Node ou navegador com o render desligado) para
   trajetos, carregamento ao correr (o pedaço visto já estava pronto?) e
   tempo de CPU por fase: muitos trajetos e velocidades em vez de uma corrida.
4. **Print no SwiftShader** só quando a mudança mexe no desenho (shader,
   material, ordem de desenho, sombra): tela pequena, poucos quadros, relógio
   virtual, uma rodada antes e uma depois; nunca medição de tempo.
5. **Desempenho real** só no aparelho do operador (registro detalhado,
   TESTE DE GPU, `?perf=1`).

O tempo que iria para corridas desenhadas vai para mais casos dos degraus
1–3. Workflow ou agente que precise do degrau 4 diz por quê no relatório.

- O guardião ([docs.mjs](../tools/docs.mjs)) confere links locais (inline,
  com texto quebrado em linhas, de referência e `<a href>`), âncoras, o
  mapa documental do contrato e o ponteiro do `CLAUDE.md`. Nada além disso.
  A igualdade entre `dados/` e `web/src/data/` é teste do jogo
  (`tests/dados_copias.test.ts`).
- O CI também roda o smoke de navegador (`pnpm run test:e2e`), lento demais
  no celular: ali, confiar no CI e conferir com `tools/estado.sh --ci`. Na
  [sessão na nuvem](AMBIENTE.md#sessão-na-nuvem-claude-code) ele roda antes
  do push.
- Teste lógico, typecheck e build não provam imagem nem FPS. Mudança visível:
  dizer ao operador o que olhar no aparelho; o item conta como pronto até ele
  relatar um erro.

## Reparar

- Cada tentativa parte de uma hipótese e termina com evidência nova.
- **Teto: 3 tentativas ou 20 minutos no mesmo erro.** Trocar de agente não
  zera o teto. No limite, parar e devolver comando, erro, hipóteses e a
  decisão necessária.
- Falha externa (rede, runner) não pede mudança especulativa de código.

## Reavaliar

`tools/reavaliar.sh` (janela padrão de 14 dias; `--dias N`, `--json`) lê só o
git, não escreve nada e imprime um veredito com o motivo. Commit só de
`tools/`, `web/public/` ou `arte/` conta como "outros", fora da parcela de
documentação. Limites:

| sinal | amarelo | vermelho |
|---|---|---|
| dias sem commit no produto (`web/`, `dados/`) | 6 | 11 |
| commits que mexem em documentação | 55% | 70% |
| um só arquivo na fração dos commits | 45% | 60% |
| commits que declaram refazer/consertar | 3 | 6 |
| arquivos modificados sem commit | 6 | — |

- **Verde:** manter o método. **Amarelo:** revisar escopo e ritmo antes do
  próximo item. **Vermelho:** parar e decidir com o operador entre retomar,
  cortar escopo ou trocar de método.
- A decisão é tomada com o número na mão, não por impressão; mexer no limite é
  mudar o contrato, então é decisão do operador.

## Git

- `git add <caminhos>` explícitos; nunca `-A`, `.` ou `commit -a`. Conferir o
  diff antes do commit; commits seriais.
- Não usar `checkout`/`reset`/`stash`/`clean`/`restore` para apagar trabalho.
  Mudança alheia ou inesperada: parar e perguntar, não absorver nem descartar.
- Conflito em pull/push: mostrar o trecho e pedir decisão.

## Fechar

- Atualizar o guia do sistema que mudou e marcar o item no roadmap.
- Preparar, no mesmo commit, o **teste guiado** do que o operador precisa
  avaliar (`dados/testes_guiados/`, [formato](guias/web.md#testes-guiados));
  quando o resultado dele chega e é aplicado, quem aplica tira no mesmo
  commit o teste (ou os passos aprovados) e o liga/desliga do que foi
  aprovado (T1b).
- Fechando marco: rodar `tools/reavaliar.sh` e citar o veredito no relatório.
- **Mensagens ao operador** (operador, 2026-12-15), em português, cada uma
  marcada no início:
  - **DECISÃO**: só o que o agente não pode escolher; numerada, com a
    recomendação e o que acontece sem resposta. É a única que pede resposta;
    várias acumulam e o operador responde numa linha ("1 sim, 2 não").
  - **ENTREGA**: algo publicado, sem pedir resposta; até ~5 linhas: o que
    muda para o operador (1–3 itens perceptíveis), **a versão publicada**
    (`0.S.P`, a do canto do jogo; [como se calcula](guias/web.md#versão-do-jogo)),
    commit e link do jogo;
    **onde ver** só quando não é visível (comando escondido, parâmetro de
    endereço — botão nas configurações não conta); **risco** só se for real
    e específico.
  - **AVISO**: o que mudou o plano (atraso, bloqueio, limite de uso).
  - **ESTADO**: quadro geral, quando o operador pedir.
  Nada fica em fila escondida: entrega chega quando fica pronta. Rodapé de
  uma linha só quando houver algo (`Rodando: … · Esperando você: …`).
  Fora sempre: seção vazia ("o que deu errado: nada"), pedido óbvio ("teste
  no aparelho", "avise se algo estiver errado"), número de diário que não
  muda decisão e repetição do já dito.
  Tudo vai no chat da gerência. Uma página de cartões ("mesa do operador")
  foi tentada em 2026-12-15 e abandonada pelo operador no mesmo dia: não
  recriar.
- **Sessões novas só com o "sim" do operador** (operador, 2026-12-15, perto
  do limite de uso semanal): a gerência não abre sessão filha nem amplia o
  escopo de uma que já roda sem pedido explícito; DECISÃO que abriria sessão
  tem como padrão "não abro". Sessões que já rodam terminam o escopo que têm.
  **Fila de desempenho** (operador, 2026-12-15): lote 9b → lote 12 (itens
  baratos do [estudo WEB](ESTUDO-WEB-GRAFICO.md) + caixa da sombra) → lote 10
  (só a sombra presa ao mundo), **uma sessão por vez**; depois
  da ENTREGA de cada lote, a gerência pede autorização para abrir o próximo e
  espera o "sim".
- Sem resumo de consumo ou desempenho ao fechar (tokens, custos, ferramentas,
  duração, FPS ou benchmarks), salvo pedido explícito. Medições e verificações
  técnicas continuam quando necessárias; não precisam virar rodapé do relatório.
- Sempre incluir o link normal para testar o jogo:
  https://jonathasptbr-gh.github.io/Projeto-Galapago/ (sem debug por padrão).
  O operador já tem o PWA instalado; o encaminhamento do link ao aplicativo
  depende do Android/navegador, não é garantido pelo relatório.
- **Passagem para sessão nova** (padrão do operador, 2026-12-09; modelo no
  repositório desde 2026-12-12): quando o ritmo da sessão pedir continuar em
  outra conversa, preencher o [modelo de prompt](PROMPT-DE-SESSAO.md) — estado
  medido, item a fazer, o que ler e pular, armadilhas já achadas — e gravar o
  texto preenchido fora do repositório, em
  `~/workspace/estudos/<frente>/PROMPT-NOVA-SESSAO.md` (artefato efêmero; na
  nuvem nada persiste, então o arquivo vai ao operador pelo app).
  **Com gerência** (operador, 2026-12-13): a sessão de trabalho aberta pela
  sessão de gerência entrega e **para** — não abre a sessão seguinte nem
  arquiva outra. O último relatório segue o formato fixo: **entregue** (uma ou
  duas frases), **commit**, **como testar** (com o link do jogo), **não
  verificado**, **decisão pendente** (ou "nenhuma") — enviado inteiro à
  gerência por `send_message` (`@parent`), não só um aviso. Esse relatório
  interno é completo (a gerência confere com ele); ao operador vai só a versão
  condensada, no formato das mensagens acima. A gerência recolhe o
  relatório, atualiza o roadmap, arquiva a sessão e abre a próxima; pergunta
  de design também passa por ela. O encerramento de ciclo abaixo vale só
  para sessão aberta fora da gerência.
  **Uma sessão = um lote** (operador, 2026-12-14): cada sessão de trabalho
  leva um lote só — um objetivo curto e testável —, publica, relata e
  para; o próximo lote do mesmo sistema só abre depois que o operador
  testa no aparelho. Sessões com vários lotes demoravam, misturavam assuntos e
  escondiam qual etapa causou um problema.
  **Paralelo sem teto fixo** (operador, 2026-12-15): podem rodar várias
  sessões ao mesmo tempo; o limite é não haver duas mexendo nos mesmos
  arquivos e cada etapa ter a autorização do operador.
  **Modelo híbrido** (operador, 2026-12-13): item que escreve código,
  roda o gate e publica vai em **sessão própria** (máquina, CPU e clone
  isolados; sobrevive à gerência; o operador pode abrir e intervir). Tarefa
  leve e só de leitura — investigar a causa provável de um bug para o
  briefing, conferir CI, revisar relatório contra o código — vai em
  **agente em segunda plano** da gerência, que não escreve no repositório.
  Toda sessão de trabalho é filha direta da gerência e não abre outra, para
  a cadeia de sessões não crescer (o limite observado é de ~8 em
  sequência). **Rodízio da gerência:** só quando o contexto pesar; a
  gerência abre a sucessora com o estado no prompt (custa um nível da
  cadeia, então no máximo 5 ou 6 rodízios assim) ou entrega ao operador uma
  linha para abrir a nova à mão, o que zera a cadeia.
  **Encerramento de ciclo** (operador, 2026-12-12): na sessão na nuvem, ao
  fechar um item ou ao trocar de tarefa, o agente **primeiro pergunta** ao
  operador se há observações ou ajustes sobre o que foi feito na sessão
  (operador, 2026-12-12): o relatório termina com essa pergunta e nada é
  aberto nem arquivado antes da resposta. Com o sinal verde, o agente **abre
  ele mesmo a sessão nova** (`create_session`, mesmo ambiente e repositório)
  com o prompt preenchido no corpo, e a sessão nova **arquiva a anterior**
  (`archive_session`) logo que começa. Se houver ajuste, ele é feito na
  sessão atual antes da passagem. Se a sessão nova não puder ser aberta
  (ferramenta ausente ou limite de linhagem), o prompt preenchido vai
  **por escrito na própria resposta**, num bloco de código para copiar: o
  arquivo na nuvem fica no container desta sessão e a sessão nova não o
  lê (operador, 2026-12-13). Com a sessão nova aberta normalmente, o
  relatório **não** cita nem mostra o prompt; só quando a cadeia de sessões
  abertas pelo agente bate o limite (8 em sequência) o agente avisa o
  operador e entrega o prompt para ele seguir à mão (operador, 2026-12-13).
  Onde não houver essas ferramentas (proot, celular),
  terminar o relatório com **um bloco de código de uma linha** para o operador
  colar numa conversa nova: `Leia <caminho do arquivo> e execute-o.`
