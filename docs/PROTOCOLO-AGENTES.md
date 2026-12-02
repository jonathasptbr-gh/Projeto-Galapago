# Protocolo de agentes — método de trabalho

> **Regra atual · 2026-12-02.** Fonte do método operacional. Reestruturação do
> protocolo de 2026-11-22: execução direta é normal; delegação depende de
> independência e custo. Não altera design nem revoga ou amplia autorizações
> específicas anteriores.

## Hierarquia e leitura por tarefa

- O pedido autorizado delimita a tarefa; o [contrato](<../AGENTS.md>) reúne
  invariantes e o mapa completo. Este protocolo define o método; o
  [guia web](<WEB.md>) reúne execução e estado técnico datado.
- **Regra atual** orienta trabalho; **estado** descreve uma revisão/data, não
  garante funcionamento; **estudo** propõe e não autoriza; **histórico** conserva
  decisões e provas de outra época, não fornece o rito atual.
- Leia só o necessário: conceito/GDD afetado para design, guia técnico e código
  afetados para implementação, pacote escolhido para fila. Não reler todo o
  acervo nem toda a conversa. Se regra, código e estado divergirem, explicite a
  diferença; código existente não autoriza mudar o design para justificá-lo.
- Decisões específicas do operador continuam no próprio escopo, inclusive as
  restrições do [P25](<OTIMIZACAO.md>). Este método não as reautoriza nem revoga.

## Execução direta ou delegação

- Faça diretamente tarefas pequenas, contextuais ou cujo briefing custaria mais
  que a execução. A sessão responsável coordena, mas não precisa terceirizar.
- Delegue uma fatia autocontida quando houver independência real, competência
  útil ou economia provável de tempo/custo **total**, dentro da autorização.
  Não delegue por reflexo, para trocar contexto sem necessidade ou por ranking
  de modelos. Leitura independente pode ser paralela; escrita, não.
- Trabalhador **não redelega por padrão** e não decide design pelo operador.
  Correção relacionada volta ao **mesmo agente**, com erro e evidência novos;
  trocar de agente só com motivo, transferência curta e o orçamento já gasto.
- **Um escritor por clone**, inclusive gerente e trabalhadores. Coordenação e
  passagem de controle em [MULTI-AGENTE](<MULTI-AGENTE.md>).

## Briefing mínimo

O pedido direto também pode servir de briefing; não criar formulário duplicado.
Antes de executar ou delegar, deixar claros:

1. **Objetivo e aceite observável:** o resultado verificável; para mudança
   visível, o que o operador deve conseguir ver/fazer e como comparar.
2. **Invariantes:** funções, comportamento, princípios, assets e qualidade que
   precisam continuar. Refatoração não é autorização para redesenhar o jogo.
3. **Escopo e não escopo:** caminhos a ler/editar, fontes relevantes, o que não
   ler/tocar, escritor responsável e limites de autorização.
4. **Verificação:** comando existente, diretório, resultado esperado e limites
   da prova. Não prometer cobertura visual ou desempenho com teste lógico.
5. **Retorno curto:** arquivos, decisão, comandos/resultados, limites e próxima
   ação autorizada; explicitar se editar, commit, push ou gasto estão permitidos.

## Verificações proporcionais

Na raiz do clone, salvo os comandos indicados dentro de `web/`:

| mudança/etapa | verificação existente |
|---|---|
| documentação | `tools/docs.sh` e `git diff --check` |
| iteração da simulação, dentro de `web/` | `pnpm exec vitest run tests/<arquivo>.test.ts` (substituir pelo teste pertinente existente) |
| tipos, dentro de `web/` | `pnpm exec tsc --noEmit` |
| fechamento de código | `tools/testes.sh` (documentação + testes + build) |

Não repetir a suíte inteira em cada ajuste sem motivo. Inspecione os scripts
antes de executá-los: a verificação documental cria e remove fixtures em clone
sintético temporário sob `~/tmp/`; não é estritamente sem escrita. Consulte os
[limites do guardião](<DOCUMENTACAO.md>). Se uma verificação não puder rodar,
registre a lacuna, não declare sucesso. Testes lógicos/typecheck/build **não**
são aceite visual, funcional completo no aparelho ou medição de desempenho.
Mudança visível exige comparação no aparelho ou revisão pelo operador; melhoria
de desempenho exige medição comparável, preservando qualidade visual.

## Critério de aceite e teto de reparo

- Cada reparo começa com **hipótese explícita** e a evidência que a sustenta;
  depois da tentativa, obtenha **nova evidência** pelo comando/cenário afetado.
  Repetir a mesma mudança/comando sem informação nova não é investigação.
- **Teto: 3 tentativas ou 20 minutos no mesmo erro, o que vier primeiro.**
  Conte gerente, filhos e retomadas juntos. Não zerar o teto trocando agente,
  modelo ou nome do lote. Ao atingir o limite, parar e devolver comando,
  erro relevante, hipóteses tentadas e decisão necessária.
- Falha externa (rede, runner, artefato) não pede alteração especulativa de
  código nem novo push automático. Identifique a causa e a revisão afetada
  (`tools/estado.sh --ci`, `node tools/ci-log.mjs <run_id>`; ver
  [guia web](<WEB.md#como-provar-o-que-está-publicado>)).
- Briefing insuficiente ou descoberta fora do escopo: parar essa parte e
  esclarecer, sem remover função, teste, asset ou qualidade para fazer passar.

## Autorizações e preservação

- **Editar, commitar, fazer push e gastar são permissões distintas.** Instalação,
  download pago, publicação e mudanças de CI não são consequências automáticas
  de editar. Pedido direto claro dispensa pergunta ritual sobre o mesmo escopo;
  ambiguidade, expansão ou decisão nova exigem esclarecimento.
- A fila não é autorização. Não iniciar o próximo pacote ou etapa ao terminar.
  As etapas de melhoria **1 método, 2 ferramentas, 3 garantia do jogo** não são
  os pacotes históricos P1/P2/P3. Cada etapa tem autorização própria: aprovar
  uma não libera a seguinte, nem commit/push dela (estado em [WEB](<WEB.md>)).
- Preservar funções, princípios, mecânicas, assets e qualidade visual. Não
  reduzir qualidade nem mudar design em nome de custo, limpeza ou refatoração.
  Exceções específicas já decididas permanecem limitadas ao escopo original.

## Continuidade e retorno

- Ao pausar, deixe passagem curta: **objetivo/escopo autorizado; decisão e fonte;
  arquivos e estado do diff; prova e limite; bloqueio ou próximo passo**. Reuse
  o guia afetado para estado durável e o retorno da sessão para o transitório.
- Registre decisão **só na fonte afetada** e faça ponteiros onde necessário.
  Não criar novos guias de sessão, copiar logs, recontar conversa ou manter
  contagens voláteis de testes. Histórico e fila não são diário operacional.
- O trabalhador devolve o que mudou, como provou e o que não fez. O gerente
  confere diff e evidência reproduzível (comando, resultado, revisão quando
  aplicável), sem repetir automaticamente toda prova. Relato sem prova não
  fecha aceite. Ao operador: português curto, efeito concreto e limite claro.

## Economia medida por entrega aceita

- Compare custo/tempo **por entrega aceita**, incluindo leitura, briefing,
  execução do gerente (parent), trabalhadores (child), revisão e reparos.
  Menos tokens de um filho ou um primeiro passe barato não prova economia.
- Quando disponíveis, registrar no retorno: modelo/versão, tokens de entrada e
  saída, cache (leitura/gravação conforme o provedor), tempo e fonte/data do
  preço. Se consumo, cache ou preço não forem observáveis, marcar
  **desconhecido**, sem inferir gasto zero nem inventar moeda.
- Escolha modelo por experimento comparável de tarefa e aceite, incluindo
  falhas/retrabalho, não por ranking isolado. Não há ganho medido nesta revisão
  documental. Não é necessário criar script novo para aplicar o método.
