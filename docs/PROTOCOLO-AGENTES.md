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
- **Um escritor por clone por vez.** Leitura pode ser paralela; escrita, não. Trabalhador não redelega; correção relacionada volta ao mesmo agente. Conferir o diff e a evidência do trabalhador, não só o relato.
- **Modelo e esforço** (operador): quem abre a sessão escolhe os dois pela tarefa e os escreve sempre no `create_session` (`model` e `effort`; o esforço só se escolhe na abertura). Na dúvida entre dois, o de cima. Só Sonnet e Opus: **nunca o Fable**, nem em agente de dentro da sessão.
  - **Sonnet, médio:** lote mecânico e bem descrito (tirar espécie, trocar cor ou valor, limpeza, só documentos). **Opus, médio:** lote comum, publicação, avaliação.
  - **Opus, médio, com ultracode:** a gerência abre a sessão com a ordem de não começar e avisa o operador; ele liga o ultracode lá, e só então ela trabalha. Nunca esforço alto. Para investigação, estudo, desempenho, sombra e luz, água, geração do mundo, revisão visual ou lote que mexe em muitos sistemas.

## Verificar

| mudança | comando |
|---|---|
| só documentação | `tools/docs.sh` (roda `tools/docs.mjs`, os testes dele e a conferência do índice de provas) |
| edição de texto | `tools/patch.sh --check <arquivo> <antigo> <novo>` antes de gravar (`tools/patch.mjs`); o lote (`-`) é atômico |
| iteração da simulação (em `web/`) | `pnpm exec vitest run tests/<arquivo>.test.ts` |
| sobras, chaves, comentários, pureza, cópias e [padrão de sistema](guias/sistema.md#guardião) | `node tools/codigo.mjs` ([guia web](guias/web.md#guardião-do-código)) |
| que teste prova a regra, e o contrário; ele percebe o erro? | `node tools/regras.mjs <guia#seção \| teste \| "palavras">`; `node tools/quebra.mjs`, em correção de bug com `--desfaz` ([guia web](guias/web.md#testes-que-provam)) |
| tipos (em `web/`) | `pnpm exec tsc --noEmit` |
| fechamento de código | `tools/testes.sh enxuto`, o que segura a publicação; sem argumento, a suíte inteira |
| pode ir ao `main`? | `node tools/completo.mjs trava` (§Publicar) |
| e2e local (nuvem) | `pnpm exec playwright test e2e/<spec>` em `web/`: só os specs do que mudou |
| tempo da simulação; custo nos piores lugares | `tools/bench.sh` (no CI, aviso que não bloqueia); `node bench/piores_lugares.mjs comparar` em `web/` ([guia](guias/medicao.md#trocar-uma-estação)) |
| captura de tela | `tools/captura.sh` ([guia web](guias/web.md#captura-de-tela)) |
| juntar lotes; publicado? | `node tools/juntar.mjs` (§Publicar); `tools/estado.sh --ci`; log de falha: `node tools/ci-log.mjs <run_id>` |
| saúde do método (opcional) | `tools/reavaliar.sh` (`tools/reavaliar.mjs`, `tools/reavaliar_contas.mjs`) |
| a divisão do código rende? | `tools/reavaliar.sh --registro` (`tools/registro.mjs`), com a base de antes refeita do git |
| modelo do Sketchfab; clipes do lobo servido | `node tools/sketchfab.mjs`; `node tools/lobo.mjs` ([guia de arte](guias/arte.md)) |

**Código primeiro** (regra do operador): o problema se acha e a correção se prova pela leitura do código e por contadores exatos (triângulos, chamadas, geometrias, hashes, tempo de CPU em Node).
O contêiner não tem GPU: o SwiftShader leva 1–2 s por quadro e seus tempos não dizem nada do aparelho. Ordem, parando no primeiro degrau que prova o item:

1. **Teste de lógica** (vitest) do que mudou.
2. **Assinatura dos dados:** hash ou comparação de buffers, alturas, instâncias e grafo de cena antes × depois prova "mesmo resultado" para mudança que não mexe no desenho.
3. **Simulação sem desenho** (Node ou navegador com o render desligado) para trajetos, carregamento e tempo de CPU por fase: muitos trajetos em vez de uma corrida.
4. **Print no SwiftShader** só quando a mudança mexe no desenho: tela pequena, poucos quadros, relógio virtual, uma rodada antes e uma depois; nunca medição de tempo.
5. **Desempenho real** só no aparelho do operador (registro, TESTE GERAL, TESTE DE LIMITES).

O guardião (`tools/docs.mjs`) diz a regra, o arquivo e a linha do que falta. A seção dona que ele cobra de cada TypeScript de `web/src` e JSON de `dados/` é a linha `Arquivos:` ou `Dados:` de um guia.

## Reparar

- Cada tentativa parte de uma hipótese e termina com evidência nova. Falha externa (rede, runner) não pede mudança especulativa de código.
- **Teto: 3 tentativas ou 20 minutos no mesmo erro.** Trocar de agente não zera o teto. Conta como o mesmo erro o que volta depois de consertado ou muda de lugar a cada conserto.
- **No teto, olhar novo** (operador): a sessão para de consertar e passa o trabalho a outra, sem o preconceito dela.
  1. **Estabilizar:** ramo empurrado no último ponto bom, tentativa que falhou fora dele; o que ela já publicou quebrado se reverte.
  2. **Relatar** à gerência (avulsa: ao operador, no chat) em duas partes: **fatos** (como reproduzir, comando, erro, medidas, sha bom) e, separadas, as hipóteses e o que já tentou.
  3. **Sessão nova** (quem abre é a gerência): o prompt leva só os fatos e diz onde estão as hipóteses. Ela reproduz o erro, acha a causa por conta própria, só então lê as hipóteses, e conclui o lote.
  4. Se a nova também bater no teto, para e a decisão vai ao operador.
- **Engasgo ou lentidão sem causa provada** ganha uma sessão só; depois dela, espera uma rodada nova do teste no aparelho (operador).

## Git

- O que é proibido está no [contrato](../AGENTS.md#regras-do-código). Conferir o diff antes do commit. Mudança alheia ou inesperada: parar e perguntar, não absorver nem descartar.
- Conflito em pull ou push: mostrar o trecho e pedir decisão. Só no roadmap, vale o `main`, e a sessão edita as próprias linhas sem parar.
- **Registro** (operador; diz se dividir o código rende): no corpo do commit, conserto de defeito leva `Causa:` (esquecimento, dois donos, pergunta repetida, conta errada ou outra) e conteúdo novo leva `Conteúdo:` (sistema, habilidade, corpo, bicho ou planta).
  O detalhe vem depois da palavra: `Causa: esquecimento, da divisão` se o defeito nasceu de dividir o código; `Conteúdo: sistema, poeira do galope`, com o mesmo nome em todos os commits dele.
  O gancho `tools/ganchos/commit-msg` recusa, antes de o commit existir, mudança do jogo sem nenhuma das duas linhas (menos o `git revert`); se não é defeito nem conteúdo, `Causa: não é defeito`. O que escapar dele, o relatório conta contra a divisão.

## Documentar

No mesmo commit do código. O que nasce e morre em cada tipo de doc está no [contrato](../AGENTS.md#documentação). Guia: um assunto; o que é, regras, arquivos, armadilhas, como conferir.

- O guia do sistema que mudou descreve o presente, sem data, versão, "antes/era" nem medição de sessão. O porquê fica no commit; o "por que não" que vale guardar vira até 5 linhas em §Armadilhas da seção dona.
- **Sobra vista** (código morto, cópia, defeito antigo) vira linha de uma frase no roadmap ou descarte com motivo no relatório, antes de fechar o lote. Defeito vai para §Bugs, e o resto, para o Estacionamento; a linha registra, não aprova.
- Parte do item que faltou sempre vira linha nova, na seção do item, e segue aprovada.
- Lista que o código mantém não se copia: o doc dá o nome da constante. **Reler os guias contra o código:** `git log -1 --grep="Guias conferidos até"` diz o sha de cada um; relê-se só a seção cujo código mudou desde ele.

## Revisar

Com o gate verde e **antes de publicar**, a sessão do lote chama um ou mais agentes (Opus) que não escreveram o código. Eles recebem o diff, a linha do item e esta seção; não a conclusão do autor. Não editam o clone.
A pergunta 3 começa pela saída de `node tools/quebra.mjs` (em correção de bug, também `--desfaz`), que a sessão roda antes e entrega junto. Lote só de documentação ou trivial (texto, número, uma linha) dispensa a revisão.

1. **Funciona?** O pedido vale no caso vizinho: duas coisas juntas, dedo ainda na tela, outra semente? Executar.
2. **Irmãos:** quem mais lê, guarda, copia, limpa, desloca ou redimensiona o que mudou? Qual ficou de fora?
3. **Prova:** que mudança faz cada teste novo falhar? Ele exige o que o guia diz?
4. **Já existe?** Procurar pela constante e pela forma, não só pelo nome.
5. **Sobra:** o que perdeu o último uso no jogo? Que opção não pode mais ter outro valor?
6. **Custo:** o que passou a rodar por quadro, por troca de janela ou na suíte?
7. **Texto:** comentário e guia dos arquivos tocados ainda são verdade?
8. **Lugar:** o estado novo tem dono ([sistema](guias/sistema.md)), ou só mudou de arquivo? O que este passo lê já foi escrito neste quadro ou é do anterior? O próximo animal entraria sem tocar neste arquivo?

- O revisor aponta também regressão, pedido que faltou e regra do contrato ferida; sugestão de estilo não vira fila. Defeito que já existia vem à parte e é sobra vista (§Documentar).
- A sessão corrige cada achado ou o descarta com motivo no relatório. Código mudado depois da revisão pede nova olhada, com o mesmo rigor: revisor parado há mais de 5 minutos não se chama de novo; abre-se outro, só com os achados e o diff da correção.
- **Bug:** a sessão primeiro reproduz e mostra a causa (teste, medida ou registro); correção sem causa provada não publica. No relatório, o que só o aparelho confirma fica marcado como pendente do aparelho.

## Publicar

- Gate enxuto verde (`tools/testes.sh enxuto`), revisão feita (§Revisar) e, na nuvem, o e2e local dos specs que exercitam a mudança, uma vez. Teste pesado fica para o completo: um bug pode ir ao ar antes dele, e o uso do operador também é teste (operador).
- **Completo** (suíte inteira e e2e lentos): roda sozinho depois de cada publicação de código. Verde, marca a versão estável ([guia web](guias/web.md#versão-do-jogo)); vermelho, os outros lotes **seguem publicando** enquanto a dona conserta ou reverte (operador).
- **Fila parada:** só por defeito grave (o jogo não abre, trava ou perde a imagem). Quem o acha põe em §Agora do roadmap a linha `**Fila parada:** <motivo>` e avisa a gerência; só o conserto entra, e a linha sai com ele.
  - Antes de todo push de código: `node tools/completo.mjs trava`. Ela lê essa linha no `main` de agora e recusa (o conserto usa `--conserto`); completo vermelho é só aviso: a sessão publica e diz isso no relatório.
- **Depois de um rebase:** repetir o gate; se só entrou documentação, basta `tools/docs.sh`. O e2e local, só se o conflito foi em código que ele exercita.
- **CI vermelho**, enxuto ou completo, tem dono: a sessão que publicou (num conjunto, a do lote culpado). Ela acompanha o completo até o fim (`tools/estado.sh --ci`) e conserta ou reverte. Rodada que cedeu: vale a do commit mais novo.
- **Espera única** depois do último push do lote: em segundo plano, para o Web, o Completo e o e2e local juntos, acordando no fim de todos ou na primeira falha.
- **Cada lote publica sozinho, assim que fica pronto** (operador): a própria sessão, sem esperar os outros, sempre que o `main` novo entra no ramo sem conflito de código. Push de outra ainda no Web: esperar o site dela, e só então o seu.
- **Juntar lotes é de uma sessão nova,** nunca de uma que já fez um deles (operador). Nos mesmos arquivos, um lote por vez (operador). Se há conflito, ou o mundo recomeça, a gerência abre a sessão de publicação, as outras entregam ramo verde, revisado e o sha, e ela leva os prontos **num push só**.
  - `node tools/juntar.mjs conferir <ramo>…` acusa conflito cedo; `juntar <destino> <ramo>…` faz um merge por lote, com os commits de cada um.
  - no conjunto rodam o gate enxuto uma vez e só os testes e a revisão do que **os dois** tocam; o resto é do completo (operador). O `juntar` já diz como está o completo. Se o `main` andar, juntar de novo com outro destino, nunca `rebase` (desmancha os merges);
  - conflito de código é dela: pergunta às donas e revisa a junção. Conjunto que falha: `culpado <ramo>… -- <comando do teste>` acha o lote, que sai e volta à dona; os outros seguem. Publicado, um lote sai com `git revert -m 1 <merge>` e só volta num ramo refeito a partir do `main`.
- Na sessão na nuvem o operador autorizou push direto em `main`; o branch `claude/*` da sessão não publica. Clone raso: `git fetch --unshallow` antes do build (senão a versão sai `.dev`).
- Lote sozinho: sempre `git pull --rebase origin main` antes do push; conjunto: `git fetch origin main`. Depois, `git push origin HEAD:main`, num comando sozinho e exatamente assim: é o único que o operador liberou (`.claude/settings.json`); forçar fica de fora.
- No roadmap, mexer só na linha do próprio item e nas das sobras do lote; bug novo leva o próximo número livre, conferido depois desse `pull`.
- Conferir com `tools/estado.sh --ci` que o site serve o jogo do HEAD. Push só de documentação roda só o guardião e não publica: o site segue no último código aprovado. Reverter: `git revert` do commit e novo push em `main` (republica o anterior).

## Relatar

Mensagens ao operador, em português, marcadas no início:
- **DECISÃO**: só o que o agente não pode escolher; numerada, com opções, a recomendada e o que acontece sem resposta. O operador responde numa linha ("1a 2b").
- **ENTREGA**: até ~5 linhas: o que muda para o operador, a versão publicada ([como se calcula](guias/web.md#versão-do-jogo)), commit e link do jogo; nunca onde olhar nem o que ficou sem verificar (falha conhecida vai como AVISO); risco só se for real e específico; achado ou sobra descartada, com o motivo, se houver.
- **AVISO**: o que mudou o plano (atraso, bloqueio, limite de uso). **ESTADO**: quadro geral, quando o operador pedir.

Fora sempre: seção vazia, pedido óbvio ("teste no aparelho"), número que não muda decisão e repetição. O link do jogo vai sem debug; o PWA já está instalado, e o encaminhamento do link ao app depende do Android.

Sessão aberta pela gerência manda o relatório inteiro por `send_message` (`@parent`) neste formato: **entregue** (uma ou duas frases), **commit e versão**, **como testar** (com o link), **sem verificar**, **descartado** (achado ou sobra, com o motivo; se houver), **decisão pendente** (ou "nenhuma").
Lote que não cabe na sessão, ou sessão pesada ([sessão limpa](#papéis)): commit e push no ramo, e o relatório diz o que está pronto, o que falta e traz preenchido o prompt de [§Abrir uma sessão](#abrir-uma-sessão) para a próxima. No chat da sessão, uma linha só. A gerência traduz para o operador.

## Papéis

O que cada papel faz e quem abre sessões está no [contrato](../AGENTS.md#como-trabalhamos); aqui, o detalhe.

- **Gerência:** transforma itens em lotes, abre as sessões, recolhe os relatórios e arquiva. Junta o que chegou na rodada num só commit de roadmap. Mudança no contrato ou no protocolo chega ao operador como proposta, não como commit.
  - **Arquivar** (operador): cada sessão, assim que a entrega dela estiver conferida ou o trabalho passar a outra.
- **Sessão limpa** (operador, sem perguntar), com rigor em erro, retrabalho e limite, sem exceção por pressa. A gerência se mede e mede cada sessão (`context_usage` e `cost_usd` do `get_session`) a cada entrega e antes de cada pedido.
  - **Gerência:** na primeira metade do contexto, compacta (pede ao operador `/compact`); na segunda, ou se já compactou sozinha uma vez, troca de sessão na hora ou no fim de um ciclo (tema publicado).
  - **De trabalho:** trocar só entre etapas, com o sha entregue; no meio de uma, só aos 40 pontos (`cost_usd` do `get_session`) ou no [teto](#reparar). Ela se mede a cada commit, para nele e entrega a passagem; só segue se faltar apenas gate e entrega.
  - **De publicação** (conjunto): sessão nova a cada ciclo de 5 h em que publicou, ou depois de 4 publicações.
  - **Dividir antes de abrir:** item que não cabe nisso (cenário, mundo, água) vira etapas escritas pela gerência, cada uma com aceite próprio, ramo que possa ser publicado sozinho e sessão nova.
- **Direção:** aberta pelo operador ao lado da gerência, não acima: fecha o conceito com o operador antes de um item entrar na fila. O que ela fecha chega à gerência pelo operador.
- **Correção que o operador pede vai a sessão nova** (operador), nunca a uma carregada; pedido novo também, se a antiga passou da metade do contexto ou de 25 pontos, ou se o erro voltou. Só o retoque pequeno, logo depois da entrega, volta a quem fez.

### Rotina da gerência

Regra do operador: toda gerência cumpre a lista inteira ao abrir, venha ou não na passagem, e a mantém até a troca.
1. **Ler** o que o [contrato](../AGENTS.md#como-trabalhamos) manda e, no artefato privado "Consumo por ciclo" (`list_artifacts`), o `dados.json`: consumo de cada ciclo e `experimentos` (ajustes de método em prova, que seguem valendo).
2. **Assumir:** avisar as sessões vivas do seu id, arquivar a gerência anterior e dizer ao operador, em poucas linhas, o que corre e o que espera por ele.
3. **Avaliação do ciclo** (consumo): ter sempre uma, e só uma, marcada nesta sessão (`list_triggers`, `send_later`), 3 minutos depois do reinício do limite de 5 h (`resetsAt`, no `get_session`).
   - Ao disparar: marcar a seguinte; se alguma sessão de trabalho ou publicação gastou no ciclo, abrir `📊 Avaliação do ciclo` (Opus, médio), com o pedido de executar o `briefing.md` do mesmo artefato, o id da gerência e as horas do ciclo.
   - Conferir que ela gravou o consumo no `dados.json`; adotar até 2 ajustes de método e anotá-los em `experimentos`. Contrato, metas e revisão seguem com o operador.
4. **A cada sessão aberta:** `model` e `effort` escolhidos pela tarefa ([níveis](#executar-ou-delegar)) e escritos no `create_session`, sem exceção (a trava de `.claude/settings.json` recusa sem os dois); conferir no `get_session` que valeram.
5. **Regra nova que o operador der à gerência** entra no protocolo no mesmo dia, com aviso a ele: não é proposta, e regra só na passagem se perde.

## Sessão avulsa

O operador abre uma sessão, conta um problema com as palavras dele, e ela resolve sozinha: do pedido ao site, sem gerência e sem outra sessão. É avulsa toda sessão que ele abriu e que não recebeu um papel nem o prompt de [§Abrir uma sessão](#abrir-uma-sessão). Onde outra seção disser diferente, para ela vale esta.

**O pedido direto já é a aprovação.** Passa à frente da fila e da prioridade do roadmap, sem linha, conceito nem prompt preenchido.
Só sistema novo de jogo ou cenário novo ou redesenhado pede antes conceito ou imagem; mudar o valor do que existe (mais chuva, outra cor) não pede. Pergunta sem pedido de mudança se responde, sem mexer no código.

1. **Situar-se:** `git fetch origin main` e `tools/estado.sh --ci` (site, CI, trava). Na nuvem, `list_sessions` e os ramos `claude/*` recentes dizem se alguém mexe nos mesmos arquivos ou publica agora.
   - Lote vivo nos mesmos arquivos: avisar o operador numa linha e seguir; esperar só se for o mesmo trecho.
2. **Entender:** procurar o assunto no [roadmap](ROADMAP.md), no [Estacionamento](conceito/README.md#estacionamento) e no mapa do [contrato](../AGENTS.md#mapa-documental); ler o guia do sistema e o código que ele aponta. Do protocolo: de §Verificar a §Relatar.
   - Dizer em duas linhas o que entendeu e o que vai fazer, e seguir. Falta um dado (celular, lugar)? Perguntar numa linha e adiantar o resto. Parar só em decisão de design, gasto ou escopo.
3. **Medir o tamanho:** cabe numa sessão, faz inteiro. Não cabe: fazer a primeira etapa que se publica sozinha e pôr o resto no roadmap. Vários pedidos: um de cada vez, um merge por assunto.
4. **Achar a causa antes de corrigir:** reproduzir em teste, medida ou registro ([§Revisar](#revisar), Bug). Sem causa provada, não publica palpite: diz o que tentou e qual teste no aparelho decide. O pedido direto reabre o engasgo que já teve a sua sessão ([§Reparar](#reparar)).
5. **Fazer** num ramo `claude/<assunto>` que nasce de `origin/main`: código, teste que falha sem o conserto, guia e roadmap no mesmo commit. Empurrar o ramo a cada commit, porque o contêiner some.
6. **Provar:** `tools/testes.sh enxuto`, `quebra.mjs`, o e2e do que mudou e a [revisão](#revisar) por um agente de dentro da sessão (ferramenta Agent), que não é outra sessão. Só dispensa o que §Revisar dispensa; estar sozinha não é motivo.
7. **Publicar ela mesma** ([§Publicar](#publicar)) e ficar até o fim: o site servindo o sha e o completo verde. Vermelho seu: conserta ou reverte.
   - Depois do `pull --rebase`, vai direto ao `main`; o ramo não se empurra de novo (pediria forçar). Conflito de código ela resolve, repetindo gate e revisão; ao operador só leva escolha de design.
   - Sessão `🚀 Publicação` só leva o lote se estiver **trabalhando agora** (`status_bucket` `working`) ou com push cujo CI corre: manda o sha por `send_message` e acompanha até ir ao ar. Parada não conta.
   - Completo vermelho por outro lote não a segura ([§Publicar](#publicar)). Com a **fila parada**, a dona é a do rodapé `Claude-Session` do commit; sem resposta nem commit dela em 30 minutos, a avulsa conserta ou reverte, num commit à parte, e avisa o operador.
8. **Relatar no chat**, ao operador ([§Relatar](#relatar)): não há `@parent`. Em bug, uma linha diz o que só o aparelho confirma. Com gerência viva, mandar a ela uma linha com o que publicou, sem esperar resposta.

- **Modelo e esforço** são os que o operador escolheu ao abrir; se o trabalho pede mais ([níveis](#executar-ou-delegar)), ela avisa numa linha e segue.
- **Passar adiante** é exceção: só no [teto](#reparar) ou aos 40 pontos com muito por fazer. Aí o ramo fica empurrado, e o prompt da próxima vai no chat, pronto para copiar.
- **Acabou** quando está no ar, provado, documentado e relatado. "Pronto no ramo" não é entrega, salvo se ele pediu para não publicar.

## Abrir uma sessão

Para quem abre (gerência ou operador). Na nuvem, `create_session` (mesmo ambiente e repositório, com [`model` e `effort`](#executar-ou-delegar)) com o prompt abaixo; sem a ferramenta, o prompt vai na resposta, num bloco de código para copiar.
Na troca, a passagem leva o que o roadmap não diz: promessas e perguntas em aberto ao operador, sessões vivas com id e ramo, erros já achados. A nova cumpre a [rotina da gerência](#rotina-da-gerência); a sessão de trabalho, quem arquiva (`archive_session`) é a gerência.
O prompt preenchido é efêmero: não vai ao repositório, não repete o contrato (aponta o trecho), não leva token nem dado pessoal e descreve o estado atual do clone, não o plano antigo. Título (operador): `⭐ GERÊNCIA`, `🚀 Publicação`, `🧭 DIREÇÃO`, `🔨 <assunto> (<item>)`; parada, `💤`.
```md
# Projeto Galápago — <item> (sessão nova)

Executar só **<item>** do roadmap (docs/ROADMAP.md#<âncora>): <resultado aceitável>. Decisões já tomadas pelo operador: <...>. O que não presumir: <...>.
Estado medido: HEAD <sha>, site serve <sha>, CI <verde/vermelho>; confirmar com `tools/estado.sh --ci`.
A cada commit, medir-se (`get_session` sem id): aos 40 pontos, parar e passar adiante; antes disso, trocar só entre etapas.

Ler: AGENTS.md; protocolo §Começar, §Verificar, §Documentar, §Revisar, §Publicar; guia <sistema> §<seções>; <arquivos de código>. Não ler: acervo inteiro, material passado.

Armadilhas já achadas:
- <o que quebrou, causa e contorno>

Fechar: `tools/testes.sh enxuto`, revisão conforme §Revisar, push conforme §Publicar, `tools/estado.sh --ci`, relatório conforme §Relatar.
```

## Consultar o passado

O git guarda o que saiu dos docs: `git log --oneline -- <arquivo>` acha o commit, e `git show <commit>:<arquivo>` mostra o texto de então (material apagado: o commit anterior ao que o apagou). A lista do que saiu, com o commit de cada um: `git log --diff-filter=D --no-renames --name-only -- docs/`.
