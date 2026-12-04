# Projeto Galápago — o contrato

> **A versão oficial é a web.** O Godot foi removido como engine e como
> produto em 2026-11-29. O mundo antigo (`?mundo=antigo`, cena exportada
> `cena.json`) foi removido em 2026-12-02 por decisão do operador; ficam como
> assets a flora detalhada (`web/public/data/flora.json`, agora o asset-fonte
> dela) e o `Lobo.glb`. Documentos Godot que restaram em `docs/` são
> **histórico**, não fluxo atual.

## O produto

- Jogo web puro: TypeScript + three.js, mobile-first, PWA, venda interna.
- Código: `web/`. Simulação pura em `web/src/sim/`; apresentação em
  `web/src/`; um caminho só, o mundo procedural em chunks; flora detalhada em
  `web/public/data/flora.json`.
- Rodar local: `cd web && pnpm install && pnpm dev`.
- Testes: `cd web && pnpm test`; build: `pnpm build`.
- Publicação: GitHub Pages pelo workflow único `.github/workflows/web.yml`
  (gate completo → mesmo build publicado, com o SHA em `version.json`).
  Provar o que o site serve: `tools/estado.sh --ci`. Endereço no
  [`README`](README.md) e em [`docs/WEB`](docs/WEB.md).
- Conceito e conteúdo futuro: [`CONCEITO`](docs/CONCEITO.md) e
  [`gdd/`](docs/gdd/historia.md).

## Antes de trabalhar

1. Parta do pedido autorizado e deste contrato. O método atual tem uma fonte:
   [PROTOCOLO-AGENTES](<docs/PROTOCOLO-AGENTES.md>); execução e estado técnico
   datado ficam em [WEB](<docs/WEB.md>). Leia os trechos pertinentes à tarefa,
   não todos os guias a cada sessão.
2. Conceito/GDD quando tocar narrativa, design ou comportamento; código e guia
   técnico afetados quando implementar; [DOCUMENTACAO](<docs/DOCUMENTACAO.md>)
   quando editar docs. O mapa abaixo é inventário, não lista de leitura.
3. **Regra atual, estado datado, estudo e histórico são coisas distintas.**
   Estudo não autoriza implementação; histórico não dita o fluxo web atual.
   Decisões específicas antigas mantêm seu escopo; não são licença geral.
4. A fila [PEDIDOS-EM-ESPERA](<docs/PEDIDOS-EM-ESPERA.md>) só é lida no pacote
   escolhido. Nada está autorizado por estar nela; pedido direto claro dispensa
   perguntar de novo pelo mesmo escopo. Só o operador adiciona/remove planos
   confirmados; não converter estudo ou manutenção em pacote por conta própria.

## Regras de desenvolvimento

- Repositório **público**: nenhum segredo, token, chave ou credencial em
  commit, documento ou chat.
- **Duas camadas:** `web/src/sim/` é lógica pura, determinística, sem DOM,
  `three` ou `Math.random`; `web/src/` lê entrada e desenha. Regra nova de
  jogo mora na simulação e ganha teste.
- **Preservação:** funções, princípios de design, mecânicas, assets e qualidade
  visual não podem ser reduzidos por limpeza, refatoração ou economia.
- **Verificação proporcional:** fechamento de código com `tools/testes.sh`
  (guardião + testes + build); só docs com `tools/docs.sh` (cria temporários).
  Iteração seletiva e teto de reparo seguem o [protocolo](<docs/PROTOCOLO-AGENTES.md>).
  Teste lógico não substitui aceite visual nem medição de desempenho.
- **Execução:** direta quando pequena/contextual; delegação por independência e
  custo total, sem redelegação por padrão. Um escritor por clone e correções
  relacionadas no mesmo agente, conforme o protocolo.
- **Permissões distintas:** editar, commit, push e gasto não se implicam.
  **Commit específico**, quando autorizado: `git add <caminhos>`, nunca
  `git add -A`; commits seriais; sem `checkout`/`reset` para desfazer.
- **Não reintroduza o Godot** como engine/produto. Os assets exportados e os
  documentos históricos podem ser consultados, mas não são o caminho de build.
- **Não apague documentos universais** (conceito, GDD, arte, eficiência,
  histórico, protocolo de agentes) ao limpar legado. Documentos Godot ficam
  marcados como históricos.
- **Mudança visível:** teste no aparelho ou peça ao operador; o ambiente local
  não rasteriza WebGL de forma confiável.
- **Operador:** fala em português, usa celular, quer relatório curto e decide
  design. O agente faz o código e não pede que ele mexa no repositório.
- **Versão/publicação:** o Pages publica `main`; não é preciso esperar deploy
  para programar localmente.

## Estrutura

```
web/                 jogo web (Vite + TypeScript + three.js)
  src/sim/           simulação pura e testes
  src/               main, cena, câmera, HUD, overlays
  public/data/       flora.json (flora detalhada congelada) e flora_f1.json (árvores F1)
  public/models/     Lobo.glb
dados/               dados de design (fonte)
docs/                conceito, GDD, arte, histórico e guias
tools/               docs.sh, testes.sh, estado.sh, ci-log.mjs, arte
.github/workflows/   web.yml (gate completo + publicação no Pages)
```

### Mapa documental

- Produto e conceito: [conceito](docs/CONCEITO.md), [história](docs/gdd/historia.md), [comunicação](docs/gdd/comunicacao.md), [versão web](docs/WEB.md), [migração](docs/MIGRACAO-WEB.md), [funções](docs/FUNCOES.md).
- Contratos de jogo: [gestos e ações](docs/gdd/gestos-e-acoes.md), [mapa](docs/gdd/mapa.md), [vento](docs/gdd/vento.md), [água](docs/gdd/agua.md).
- Estudo em aberto (não é contrato): [mapa procedural](docs/gdd/mapa-procedural.md), [relevo orgânico](docs/gdd/relevo-organico.md), [ecossistema](docs/gdd/ecossistema.md).
- Plano em aberto (não autoriza): [habitat — geografia, flora e microfauna](docs/gdd/habitat.md).
- Clima e calendário (plano): [clima](docs/CLIMA.md).
- Código e ambiente: [arquitetura](docs/ARQUITETURA.md), [ambiente](docs/AMBIENTE.md), [otimização](docs/OTIMIZACAO.md), [Godot histórico](docs/GODOT.md).
- Verificação e entrega: [oráculo histórico](docs/ORACULO.md), [build histórico](docs/BUILD.md), [rollback histórico](docs/ROLLBACK.md), [guardião documental](docs/DOCUMENTACAO.md).
- Arte: [pipeline](docs/ARTE.md), [modelos 3D](docs/MODELOS-3D.md), [PixelLab](docs/PIXELLAB.md), [catálogo](docs/pixellab/CATALOGO.md).
- Continuidade: [fila](docs/PEDIDOS-EM-ESPERA.md), [feitos](docs/PEDIDOS-FEITOS.md), [histórico](docs/HISTORICO.md), [resíduos](docs/RESIDUOS.md).
- Agentes: [protocolo](docs/PROTOCOLO-AGENTES.md), [multi-sessão](docs/MULTI-AGENTE.md).
