# Protocolo de agentes — método de trabalho

O [contrato](../AGENTS.md) diz o que vale; aqui fica o como.

## Começar

1. Confirmar clone e estado numa chamada: `tools/estado.sh --resumo` (HEAD, árvore, distância do origin; com `--ci`, também o que o site serve). Não repetir a cada etapa.
2. Ler a linha do item no [roadmap](ROADMAP.md) e só os guias e o código que ele toca. Não reler o acervo.
3. Item aprovado é executado até o fim: implementar, testar, atualizar guia e roadmap, commit, publicar. Perguntar só em decisão de design, gasto ou mudança de escopo.

## Escolher caminho

- Estudo ou protótipo que não entrega resultado aceitável não vira implementação: a decisão de método se toma com evidência, não por impressão.
- Frente que troca de stack ou de abordagem começa por spike com prazo declarado (no máximo 1 dia) e critério de aceite escrito no roadmap. No fim do prazo: seguir, ajustar ou trocar, com o motivo no roadmap.
- Trocar de stack depois de implementado é decisão do operador; o agente leva o número (o que existe, o que se perde).

## Executar ou delegar

- Fazer direto o que é pequeno ou depende do contexto da conversa.
- Delegar fatia autocontida quando há independência real ou ganho de contexto. O briefing traz objetivo e aceite, caminhos, invariantes, limites, comando de verificação e retorno esperado.
- **Um escritor por clone por vez.** Leitura pode ser paralela; escrita, não. Trabalhador não redelega; correção relacionada volta ao mesmo agente.
- Conferir o diff e a evidência do trabalhador, não só o relato.
- Modelo: lote mecânico e bem descrito (tirar espécie, trocar cor ou valor, limpeza) vai no Sonnet; investigação, estudo, água, desempenho ou lote que mexe em muitos sistemas, no Opus. Quem abre a sessão diz o modelo.

## Verificar

| mudança | comando |
|---|---|
| só documentação | `tools/docs.sh` (roda `tools/docs.mjs` e os testes dele) |
| edição de texto | `tools/patch.sh --check <arquivo> <antigo> <novo>` antes de gravar (`tools/patch.mjs`); o lote (`-`) é atômico |
| iteração da simulação (em `web/`) | `pnpm exec vitest run tests/<arquivo>.test.ts` |
| tipos (em `web/`) | `pnpm exec tsc --noEmit` |
| fechamento de código | `tools/testes.sh` |
| e2e local (nuvem) | `pnpm run test:e2e` em `web/`, antes do push |
| tempo da simulação | `tools/bench.sh` (no CI, aviso que não bloqueia) |
| captura de tela | `tools/captura.sh` ([guia web](guias/web.md#captura-de-tela)) |
| publicado? | `tools/estado.sh --ci`; log de falha: `node tools/ci-log.mjs <run_id>` |
| saúde do método (opcional) | `tools/reavaliar.sh` (`tools/reavaliar.mjs`, `tools/reavaliar_contas.mjs`) |
| modelo do Sketchfab | `node tools/sketchfab.mjs` ([guia de arte](guias/arte.md)) |

**Código primeiro** (regra do operador): o problema se acha e a correção se prova pela leitura do código e por contadores exatos (triângulos, chamadas, geometrias, hashes, tempo de CPU em Node).
O contêiner não tem GPU: o SwiftShader leva 1–2 s por quadro e seus tempos não dizem nada do aparelho. Ordem, parando no primeiro degrau que prova o item:

1. **Teste de lógica** (vitest) do que mudou.
2. **Assinatura dos dados:** hash ou comparação de buffers, alturas, instâncias e grafo de cena antes × depois prova "mesmo resultado" para mudança que não mexe no desenho.
3. **Simulação sem desenho** (Node ou navegador com o render desligado) para trajetos, carregamento e tempo de CPU por fase: muitos trajetos em vez de uma corrida.
4. **Print no SwiftShader** só quando a mudança mexe no desenho: tela pequena, poucos quadros, relógio virtual, uma rodada antes e uma depois; nunca medição de tempo.
5. **Desempenho real** só no aparelho do operador (registro detalhado, TESTE DE GPU, MAPA DE TESTES).

- O guardião (`tools/docs.mjs`) confere links, âncoras, o Mapa do contrato, a estrutura de `docs/`, os caminhos de docs citados no código, as ferramentas documentadas aqui, tamanho, linhas, diário e nomes em crase. Todo doc do Mapa leva teto `(≤N)`.
  Cada arquivo TypeScript de `web/src` e cada JSON de `dados/` tem uma seção de guia dona, nas linhas `Arquivos:` e `Dados:`: arquivo novo entra numa delas no mesmo commit.
  Nomes de fora do repositório que o doc pode citar: `tools/docs_externos.txt`.
- Teste lógico, typecheck e build não provam imagem nem FPS. Mudança visível: dizer ao operador o que olhar; o item conta como pronto até ele relatar um erro.

## Reparar

- Cada tentativa parte de uma hipótese e termina com evidência nova.
- **Teto: 3 tentativas ou 20 minutos no mesmo erro.** Trocar de agente não zera o teto. No limite, parar e devolver comando, erro, hipóteses e a decisão necessária.
- Falha externa (rede, runner) não pede mudança especulativa de código.

## Git

- `git add <caminhos>` explícitos; nunca `-A`, `.` ou `commit -a`. Conferir o diff antes do commit; commits seriais.
- Não usar `checkout`/`reset`/`stash`/`clean`/`restore` para apagar trabalho. Mudança alheia ou inesperada: parar e perguntar, não absorver nem descartar.
- Conflito em pull ou push: mostrar o trecho e pedir decisão.

## Documentar

Checklist do fechamento, no mesmo commit do código:

- O guia do sistema que mudou descreve o presente: sem data, versão, "antes/era" nem medição de sessão. O porquê fica no commit; o "por que não" que vale guardar vira até 5 linhas em §Armadilhas da seção dona.
- A seção de conceito implementada sai do conceito.
- A linha do item sai do roadmap no commit que publica; o que sobrou vira uma linha nova de uma frase.
- Estudo decidido: o feito vai ao guia, o que falta vira linha do roadmap, e a pasta é apagada.
- Lista que o código mantém não se copia: o doc dá o nome da constante.

## Publicar

- Gate verde (`tools/testes.sh`) e, na nuvem, o e2e local antes do push.
- Na sessão na nuvem o operador autorizou push direto em `main`; o branch `claude/*` da sessão não publica. Clone raso: `git fetch --unshallow` antes do build (senão a versão sai `.dev`).
- Sempre `git pull --rebase origin main` antes do push; depois `git push origin HEAD:main`. No roadmap, mexer só na linha do próprio item.
- Conferir com `tools/estado.sh --ci` que o site serve o HEAD. Push só de documentação roda só o guardião e republica o mesmo jogo.
- Reverter: `git revert` do commit e novo push em `main` (republica o anterior).

## Relatar

Mensagens ao operador, em português, marcadas no início:

- **DECISÃO**: só o que o agente não pode escolher; numerada, com opções, a recomendada e o que acontece sem resposta. O operador responde numa linha ("1a 2b").
- **ENTREGA**: até ~5 linhas: o que muda para o operador, a versão publicada ([como se calcula](guias/web.md#versão-do-jogo)), commit e link do jogo; onde ver só quando não é visível; risco só se for real e específico.
- **AVISO**: o que mudou o plano (atraso, bloqueio, limite de uso).
- **ESTADO**: quadro geral, quando o operador pedir.

Fora sempre: seção vazia, pedido óbvio ("teste no aparelho"), número que não muda decisão e repetição. O link do jogo vai sem debug; o PWA já está instalado, e o encaminhamento do link ao app depende do Android.

Sessão aberta pela gerência manda o relatório inteiro por `send_message` (`@parent`) neste formato: **entregue** (uma ou duas frases), **commit e versão**, **como testar** (com o link), **sem verificar**, **decisão pendente** (ou "nenhuma").
No chat da sessão, uma linha só. A gerência traduz para o operador.

## Revisar

O revisor é uma sessão separada (Opus) que confere o diff de cada lote **antes da publicação**: requisitos ausentes, regressões, regra do contrato, testes que provam o que dizem e guia contra o código; sugestão de estilo não vira fila. Não edita.

- A sessão do lote, com o gate verde, faz push só no próprio branch `claude/*` (não publica) e relata à gerência; o revisor lê `origin/main...origin/<branch>` e manda os achados à gerência, que os passa à sessão do lote.
- Com o ok do revisor, a sessão leva o commit ao `main` (§Publicar). Lote só de documentação ou trivial (texto, número, uma linha) dispensa o revisor.
- **Bug:** a sessão primeiro reproduz e mostra a causa (teste, medida ou registro); correção sem causa provada não publica. No relatório, o que só o aparelho confirma fica marcado como pendente do aparelho.

## Papéis

- **Trabalho:** executa um lote, publica, relata e para. Não abre outra sessão.
- **Gerência:** mantém §Agora e §Bugs do roadmap, transforma itens em lotes, abre as sessões de trabalho e o revisor, recolhe os relatórios e arquiva. Não escreve código.
- **Gerência, limites:** troca de sessão perto de 60 % do contexto, com o roadmap como passagem; mudança no contrato ou no protocolo chega ao operador como proposta, não como commit.
- **Direção:** aberta pelo operador ao lado da gerência, não acima: mantém o foco, as camadas, o Estacionamento e o conceito, e fecha o conceito com o operador antes de um item entrar na fila. Não escreve código; o que ela fecha chega à gerência pelo operador.
- **Revisor:** ver §Revisar.
- Quem abre sessões: até o fim da limpeza da revisão, só o operador, uma por vez. Depois, a gerência abre até o número que ele puser no §Agora, sem duas sessões nos mesmos arquivos.
- Retoque no mesmo assunto, pouco depois da entrega e com contexto moderado, volta à sessão que fez o lote; com muito tempo, contexto grande ou outros lotes nos mesmos arquivos, sessão nova.

## Passagem

Quando a sessão passa de ~120 chamadas de ferramenta, ou ao fechar o item e trocar de tarefa: relatar, perguntar ao operador se há observações e, com o sinal verde, passar.
Na nuvem, `create_session` (mesmo ambiente e repositório) com o prompt abaixo, e a sessão nova arquiva a anterior (`archive_session`); sem essas ferramentas, o prompt vai na resposta, num bloco de código para copiar.
O prompt preenchido é efêmero: não vai ao repositório.

```md
# Projeto Galápago — <item> (sessão nova)

Executar só **<item>** do roadmap (docs/ROADMAP.md#<âncora>): <resultado aceitável>.
Decisões já tomadas pelo operador: <...>. O que não presumir: <...>.
Estado medido: HEAD <sha>, site serve <sha>, CI <verde/vermelho>, árvore <limpa/suja>.
Confirmar com `tools/estado.sh --ci`: medição anterior não é verificação.

Ler: AGENTS.md; protocolo §Começar, §Verificar, §Publicar; guia <sistema> §<seções>;
<arquivos de código>. Não ler: acervo inteiro, material passado.

Armadilhas já achadas:
- <o que quebrou, causa e contorno>

Fechar: `tools/testes.sh`, push conforme §Publicar, `tools/estado.sh --ci`,
relatório conforme §Relatar.
```

O prompt não repete o contrato (aponta o trecho), não leva token nem dado pessoal e descreve o estado atual do clone, não o plano antigo.

## Consultar o passado

O git guarda o que saiu dos docs: `git log --oneline -- <arquivo>` acha o commit, e `git show <commit>:<arquivo>` mostra o texto de então. Material apagado na limpeza da revisão (estudos, relatórios, histórico do roadmap) se lê assim, a partir do commit anterior ao que o apagou.
A lista do que saiu, com o commit de cada um: `git log --diff-filter=D --no-renames --name-only -- docs/`.
