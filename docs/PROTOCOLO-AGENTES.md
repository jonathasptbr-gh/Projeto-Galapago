# Protocolo de agentes — método de trabalho

O [contrato](../AGENTS.md) diz o que vale; aqui fica o como.

## Começar

1. Confirmar clone e estado numa chamada: `tools/estado.sh --resumo` (HEAD, árvore, distância do origin; com `--ci`, também o que o site serve). Não repetir a cada etapa.
2. Ler a linha do item no [roadmap](ROADMAP.md) e só os guias e o código que ele toca. Não reler o acervo.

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
| sobras, chaves, comentários, pureza e cópias | `node tools/codigo.mjs` ([guia web](guias/web.md#guardião-do-código)) |
| o teste percebe o erro? | `node tools/quebra.mjs`; em correção de bug, `--desfaz` ([guia web](guias/web.md#testes-que-provam)) |
| tipos (em `web/`) | `pnpm exec tsc --noEmit` |
| fechamento de código | `tools/testes.sh` |
| e2e local (nuvem) | `pnpm exec playwright test e2e/<spec>` em `web/`: só os specs do que mudou |
| tempo da simulação; custo nos piores lugares | `tools/bench.sh` (no CI, aviso que não bloqueia); `node bench/piores_lugares.mjs comparar` em `web/` ([guia](guias/medicao.md#trocar-uma-estação)) |
| captura de tela | `tools/captura.sh` ([guia web](guias/web.md#captura-de-tela)) |
| juntar lotes; publicado? | `node tools/juntar.mjs` (§Publicar); `tools/estado.sh --ci`; log de falha: `node tools/ci-log.mjs <run_id>` |
| saúde do método (opcional) | `tools/reavaliar.sh` (`tools/reavaliar.mjs`, `tools/reavaliar_contas.mjs`) |
| modelo do Sketchfab | `node tools/sketchfab.mjs` ([guia de arte](guias/arte.md)) |

**Código primeiro** (regra do operador): o problema se acha e a correção se prova pela leitura do código e por contadores exatos (triângulos, chamadas, geometrias, hashes, tempo de CPU em Node).
O contêiner não tem GPU: o SwiftShader leva 1–2 s por quadro e seus tempos não dizem nada do aparelho. Ordem, parando no primeiro degrau que prova o item:

1. **Teste de lógica** (vitest) do que mudou.
2. **Assinatura dos dados:** hash ou comparação de buffers, alturas, instâncias e grafo de cena antes × depois prova "mesmo resultado" para mudança que não mexe no desenho.
3. **Simulação sem desenho** (Node ou navegador com o render desligado) para trajetos, carregamento e tempo de CPU por fase: muitos trajetos em vez de uma corrida.
4. **Print no SwiftShader** só quando a mudança mexe no desenho: tela pequena, poucos quadros, relógio virtual, uma rodada antes e uma depois; nunca medição de tempo.
5. **Desempenho real** só no aparelho do operador (registro detalhado, TESTE DE GPU, MAPA DE TESTES).

O guardião (`tools/docs.mjs`) diz a regra, o arquivo e a linha do que falta. A seção dona que ele cobra de cada TypeScript de `web/src` e JSON de `dados/` é a linha `Arquivos:` ou `Dados:` de um guia.

## Reparar

- Cada tentativa parte de uma hipótese e termina com evidência nova.
- **Teto: 3 tentativas ou 20 minutos no mesmo erro.** Trocar de agente não zera o teto. No limite, parar e devolver comando, erro, hipóteses e a decisão necessária.
- Falha externa (rede, runner) não pede mudança especulativa de código.

## Git

O que é proibido está no [contrato](../AGENTS.md#regras-do-código).

- Conferir o diff antes do commit. Mudança alheia ou inesperada: parar e perguntar, não absorver nem descartar.
- Conflito em pull ou push: mostrar o trecho e pedir decisão. Só no roadmap, vale o `main`, e a sessão edita as próprias linhas sem parar.

## Documentar

No mesmo commit do código. O que nasce e morre em cada tipo de doc está no [contrato](../AGENTS.md#documentação).

- O guia do sistema que mudou descreve o presente, sem data, versão, "antes/era" nem medição de sessão. O porquê fica no commit; o "por que não" que vale guardar vira até 5 linhas em §Armadilhas da seção dona.
- **Sobra vista** (código morto, cópia, defeito antigo) vira linha de uma frase no roadmap ou descarte com motivo no relatório, antes de fechar o lote. Defeito vai para §Bugs, e o resto, para o Estacionamento; a linha registra, não aprova.
- Parte do item que faltou sempre vira linha nova, na seção do item, e segue aprovada.
- Lista que o código mantém não se copia: o doc dá o nome da constante.

## Revisar

Com o gate verde e **antes de publicar**, a sessão do lote chama um ou mais agentes (Opus) que não escreveram o código. Eles recebem o diff, a linha do item e esta seção; não a conclusão do autor. Não editam o clone.
A pergunta 3 começa pela saída de `node tools/quebra.mjs` (em correção de bug, também `--desfaz`), que a sessão roda antes e entrega junto.
Lote só de documentação ou trivial (texto, número, uma linha) dispensa a revisão.

1. **Funciona?** O pedido vale no caso vizinho: duas coisas juntas, dedo ainda na tela, outra semente? Executar.
2. **Irmãos:** quem mais lê, guarda, copia, limpa, desloca ou redimensiona o que mudou? Qual ficou de fora?
3. **Prova:** que mudança faz cada teste novo falhar? Ele exige o que o guia diz?
4. **Já existe?** Procurar pela constante e pela forma, não só pelo nome.
5. **Sobra:** o que perdeu o último uso no jogo? Que opção não pode mais ter outro valor?
6. **Custo:** o que passou a rodar por quadro, por troca de janela ou na suíte?
7. **Texto:** comentário e guia dos arquivos tocados ainda são verdade?

- O revisor aponta também regressão, pedido que faltou e regra do contrato ferida; sugestão de estilo não vira fila. Defeito que já existia vem à parte e é sobra vista (§Documentar).
- A sessão corrige cada achado ou o descarta com motivo no relatório. Código mudado depois da revisão pede nova olhada.
- **Bug:** a sessão primeiro reproduz e mostra a causa (teste, medida ou registro); correção sem causa provada não publica. No relatório, o que só o aparelho confirma fica marcado como pendente do aparelho.

## Publicar

- Gate verde (`tools/testes.sh`), revisão feita (§Revisar) e, na nuvem, o e2e local dos specs que exercitam a mudança, uma vez. O resto é do CI: o site espera gate, suíte, build e o e2e rápido; os e2e lentos correm depois, no mesmo commit.
- **Depois de um rebase:** repetir o gate; se só entrou documentação, basta `tools/docs.sh`. O e2e local, só se o conflito foi em código que ele exercita.
- **CI vermelho** tem dono, a sessão que publicou (num conjunto, a do lote culpado): conserta ou reverte antes de o próximo entrar. Lento vermelho não segura o site, mas ela o resolve antes do seu lote seguinte (`tools/estado.sh --ci`). Rodada que cedeu: vale a do commit mais novo.
- **Fila:** com mais de uma sessão, a gerência dá a ordem. Com sessão de publicação aberta, as outras entregam o ramo verde e revisado, com o sha, e ela leva os prontos **num push só**; o relatório sai com a versão do conjunto. Sem ela, cada sessão publica o seu.
  - `node tools/juntar.mjs conferir <ramo>…` acusa conflito cedo; `juntar <destino> <ramo>…` faz um merge por lote, com os commits de cada um. Nele rodam o gate uma vez e os e2e que os lotes tocam. Se o `main` andar, juntar de novo com outro destino, nunca `rebase` (desmancha os merges);
  - conflito de código volta às donas dos ramos. Conjunto que falha: `culpado <ramo>… -- <comando do teste>` acha o lote, que sai e volta à dona; os outros seguem. Publicado, um lote sai com `git revert -m 1 <merge>` e só volta num ramo refeito a partir do `main`.
- Na sessão na nuvem o operador autorizou push direto em `main`; o branch `claude/*` da sessão não publica. Clone raso: `git fetch --unshallow` antes do build (senão a versão sai `.dev`).
- Lote sozinho: sempre `git pull --rebase origin main` antes do push; conjunto: `git fetch origin main`. Depois, `git push origin HEAD:main`.
- O push vai num comando sozinho, exatamente assim: é o único que o operador liberou para todas as sessões (`.claude/settings.json`); forçar fica de fora.
- No roadmap, mexer só na linha do próprio item e nas das sobras do lote; bug novo leva o próximo número livre, conferido depois desse `pull`.
- Conferir com `tools/estado.sh --ci` que o site serve o jogo do HEAD. Push só de documentação roda só o guardião e não publica: o site segue no último código aprovado.
- Reverter: `git revert` do commit e novo push em `main` (republica o anterior).

## Relatar

Mensagens ao operador, em português, marcadas no início:

- **DECISÃO**: só o que o agente não pode escolher; numerada, com opções, a recomendada e o que acontece sem resposta. O operador responde numa linha ("1a 2b").
- **ENTREGA**: até ~5 linhas: o que muda para o operador, a versão publicada ([como se calcula](guias/web.md#versão-do-jogo)), commit e link do jogo; onde ver só quando não é visível; risco só se for real e específico; achado ou sobra descartada, com o motivo, se houver.
- **AVISO**: o que mudou o plano (atraso, bloqueio, limite de uso). **ESTADO**: quadro geral, quando o operador pedir.

Fora sempre: seção vazia, pedido óbvio ("teste no aparelho"), número que não muda decisão e repetição. O link do jogo vai sem debug; o PWA já está instalado, e o encaminhamento do link ao app depende do Android.

Sessão aberta pela gerência manda o relatório inteiro por `send_message` (`@parent`) neste formato: **entregue** (uma ou duas frases), **commit e versão**, **como testar** (com o link), **sem verificar**, **descartado** (achado ou sobra, com o motivo; se houver), **decisão pendente** (ou "nenhuma").
Lote que não cabe na sessão, ou sessão pesada ([sessão limpa](#papéis)): commit e push no ramo, e o relatório diz o que está pronto, o que falta e traz preenchido o prompt de [§Abrir uma sessão](#abrir-uma-sessão) para a próxima. No chat da sessão, uma linha só. A gerência traduz para o operador.

## Piloto da liberdade criativa

Só nos lotes que a gerência marcar, por dois lotes de teste; o [contrato](../AGENTS.md) só muda depois do sim do operador. A peça cumpre os [princípios](conceito/estilo.md#princípios); na dúvida entre dois níveis, vale o mais restrito.
- **Verde, faz e publica:** planta, pedra ou bicho pequeno em bioma que existe; variação, cor, posição ou reação; som CC0 no volume de hoje. Um elemento por commit e até 5% a mais de triângulos ou chamadas no lugar mais pesado.
- **Amarelo, faz e deixa desligado** (uma opção por pacote em ⚙, com TELEPORTE): bioma, água, relevo, luz, noite, cor geral, aparência da criatura, árvore nova, regra nova de comida, abrigo ou perigo.
- **Vermelho, pergunta antes:** gasto, remoção, densidade da grama, metas de desempenho, controles, câmera, premissa, narrativa, perda de save, algo já recusado, contrato.
- **Revisão:** até 6 cenas numeradas, com antes e depois. Ele responde números ("1 3 sim, 2 não, 5 menos"); "menos" vale uma rodada, e o segundo vira conversa. Silêncio nunca é sim: o amarelo segue desligado.
- **Desfazer e freio:** no verde, reverter o commit; no amarelo recusado, tirar o código e pôr o motivo nas Armadilhas. Com 3 pacotes amarelos à espera ou 10 verdes não olhados, só se corrige bug.

## Papéis

O que cada papel faz e quem abre sessões está no [contrato](../AGENTS.md#como-trabalhamos); aqui, o detalhe.

- **Gerência:** transforma itens em lotes, abre as sessões, recolhe os relatórios e arquiva. Junta o que chegou na rodada num só commit de roadmap. Mudança no contrato ou no protocolo chega ao operador como proposta, não como commit.
- **Sessão limpa** (operador, sem perguntar): reler conversa longa é o maior gasto. A gerência troca de sessão quando fecha um ciclo (tema publicado, série de decisões, análise grande) ou perto de metade do contexto.
  - **De trabalho:** trocar ao passar de 200 mil tokens ou 40 pontos (`context_usage` e `cost_usd` do `get_session`), compactar ou bater no [teto](#reparar). Ela se mede a cada commit, para nele e entrega a passagem; só segue se faltar apenas gate e entrega.
  - **Dividir antes de abrir:** item que não cabe nisso (cenário, mundo, água) vira etapas escritas pela gerência, cada uma com aceite próprio, ramo que possa ser publicado (opção desligada, se preciso) e sessão nova.
  - **Avaliação do ciclo** (operador): a cada reinício do limite de 5 h, a gerência marca o seguinte e abre uma sessão que mede as outras. Ajuste de método ela adota e põe à prova; contrato, metas e revisão seguem com o operador. Na troca, a gerência nova remarca.
- **Direção:** aberta pelo operador ao lado da gerência, não acima: fecha o conceito com o operador antes de um item entrar na fila. O que ela fecha chega à gerência pelo operador.
- Retoque no mesmo assunto, pouco depois da entrega e com contexto moderado, volta à sessão que fez o lote; com muito tempo, contexto grande ou outros lotes nos mesmos arquivos, sessão nova.

## Abrir uma sessão

Para quem abre (gerência ou operador). Na nuvem, `create_session` (mesmo ambiente e repositório) com o prompt abaixo; sem a ferramenta, o prompt vai na resposta, num bloco de código para copiar.
Na troca, a passagem leva o que o roadmap não diz: promessas e perguntas em aberto ao operador, sessões vivas com id e ramo, erros já achados. A nova gerência avisa as sessões vivas do seu id e só então arquiva a anterior (`archive_session`); a de trabalho, quem arquiva é a gerência.
O prompt preenchido é efêmero: não vai ao repositório. Título (operador): `⭐ GERÊNCIA`, `🚀 Publicação`, `🧭 DIREÇÃO`, `🔨 <assunto> (<item>)`; parada, `💤`.
```md
# Projeto Galápago — <item> (sessão nova)

Executar só **<item>** do roadmap (docs/ROADMAP.md#<âncora>): <resultado aceitável>.
Decisões já tomadas pelo operador: <...>. O que não presumir: <...>.
Estado medido: HEAD <sha>, site serve <sha>, CI <verde/vermelho>; confirmar com `tools/estado.sh --ci`.
A cada commit, medir-se (`get_session` sem id): 200 mil tokens, 40 pontos ou compactou, parar e passar adiante.

Ler: AGENTS.md; protocolo §Começar, §Verificar, §Documentar, §Revisar,
§Publicar; guia <sistema> §<seções>; <arquivos de código>. Não ler: acervo inteiro, material passado.

Armadilhas já achadas:
- <o que quebrou, causa e contorno>

Fechar: `tools/testes.sh`, revisão conforme §Revisar, push conforme §Publicar,
`tools/estado.sh --ci`, relatório conforme §Relatar.
```

O prompt não repete o contrato (aponta o trecho), não leva token nem dado pessoal e descreve o estado atual do clone, não o plano antigo.

## Consultar o passado

O git guarda o que saiu dos docs: `git log --oneline -- <arquivo>` acha o commit, e `git show <commit>:<arquivo>` mostra o texto de então. Material apagado na limpeza da revisão (estudos, relatórios, histórico do roadmap) se lê assim, a partir do commit anterior ao que o apagou.
A lista do que saiu, com o commit de cada um: `git log --diff-filter=D --no-renames --name-only -- docs/`.
