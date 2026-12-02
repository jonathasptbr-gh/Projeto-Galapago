# Guardião da documentação

## Como rodar

- `tools/docs.sh`: verificação offline + testes do próprio guardião; só Bash,
  Git e Node.js (sem npm install, rede ou credenciais).
- `tools/testes.sh`: começa pelo comando acima; falha documental encerra a
  suíte com código não zero antes dos testes/build web. É o fechamento local
  de código; iteração proporcional em [PROTOCOLO](<PROTOCOLO-AGENTES.md>).
- **Estado em 2026-12-02, base `4c17907`:** os workflows
  [Web](<../.github/workflows/web.yml>) e [Pages](<../.github/workflows/pages.yml>)
  chamam testes/build diretamente, sem o guardião. O CI web não garante este
  gate; a lacuna fica registrada para a etapa 2, não corrigida nesta revisão.
- Implementação: [docs.mjs](<../tools/docs.mjs>). Testes:
  [docs.test.mjs](<../tools/docs.test.mjs>): fixtures em memória e integração
  em clone sintético temporário sob `~/tmp/` (removido ao terminar).
  A leitura do guardião não altera docs; **a suíte cria arquivos temporários**,
  portanto não é uma operação inteiramente sem escrita. A integração confere
  código de saída e que a falha documental encerra a suíte web; não executa
  um ciclo completo de jogo/build nem usa Godot falso. Saída:
  `arquivo:linha: [REGRA] motivo` e resumo.

## O que é verificado

1. **Links locais Markdown inline**, inclusive imagens: arquivo/diretório
   existente; fragmentos para títulos ATX (`# Título`) em Markdown. Respeita
   Unicode, caminhos relativos, escapes URL, destinos entre `< >`, títulos
   repetidos, código inline e blocos cercados por crases ou tils. Destinos com
   vários níveis de parênteses devem usar `< >`. Links externos não são
   consultados.
2. **Histórico:** um único `# Histórico` na primeira linha; títulos no formato
   `## vX.Y.Z — título (AAAA-MM-DD)`, versões únicas em ordem decrescente.
   Exceção: `## Não publicado` (notas dos commits comuns), só como a PRIMEIRA
   seção e uma vez. A primeira `## vX.Y.Z` é a versão registrada no histórico,
   ainda usada por [estado.sh](<../tools/estado.sh>); não identifica, por si,
   o deploy web atual. O guardião não consulta o CI nem exige que o título do
   commit já exista.
3. **Resíduos:** existe registro da primeira versão `## vX.Y.Z` do histórico,
   inclusive quando é "nenhum". Não decide se o resíduo está resolvido nem
   prova ausência de regressão no jogo atual.
4. **Fila:** correspondência um a um entre `| Pn |` no índice e
   `## Pn — título` no corpo; sem IDs repetidos. Não escolhe o próximo pacote
   nem converte a fila em autorização.
5. **Mapa documental:** cada Markdown de `docs/` aparece uma única vez na
   seção `### Mapa documental` do [`AGENTS.md`](../AGENTS.md). Use links com
   caminho completo a partir da raiz do repo, sem abreviar nomes. As cópias
   externas em `docs/pixellab/recursos/` ficam fora desse inventário, pois o
   [`catálogo`](pixellab/CATALOGO.md) já as lista; seus links continuam sendo
   verificados. Novos arquivos não ignorados entram na verificação mesmo
   antes do `git add`; caches/ignorados não entram.
6. **Ponteiro:** [`CLAUDE.md`](../CLAUDE.md) contém link para o contrato.
7. **Revisão do GDD de gestos:** seu marcador `**vX.Y.Z.**` nas primeiras
   seis linhas pertence ao histórico e não é anterior às versões citadas
   no documento. Patch só de documentação não obriga revisar design.
8. **Toques simples/duplo — verificação desativada.** Até a migração web, o
   guardião comparava o resumo dos toques no conceito e no
   [GDD](<gdd/gestos-e-acoes.md>) com [gestos.json](<../dados/gestos.json>).
   O conceito v2 deixou de trazer esse resumo e a regra saiu de
   [docs.mjs](<../tools/docs.mjs>) (estado em 2026-12-02, base `4c17907`).
   Hoje **nenhuma** coerência entre texto de design e dados é verificada;
   reavaliar na etapa 2, sem alterar o guardião nesta etapa 1.

## Limites deliberados

Não é um interpretador geral de Markdown: não valida links de referência
(`[texto][id]`), HTML, títulos Setext ou âncoras HTML manuais. Para navegação
local use links inline e títulos ATX, como os guias deste projeto. Não faz
checagem gramatical nem prova que frases de design correspondem ao código ou
aos dados: não há verificação de significado ativa. Não examina toda a
árvore de código a partir do desenho livre da seção Estrutura; o inventário
validado é o mapa documental explícito. API externa, assinatura do APK,
conflitos entre agentes e regressões visuais não são verificados aqui.

O guardião só lê o clone e devolve erro; nunca corrige, regrava o inventário,
commita ou publica por conta própria. Uma falha não autoriza mudar o design:
confira a fonte da regra e pergunte ao operador quando houver decisão nova.
