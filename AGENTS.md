# Projeto Galápago — o contrato

> **A versão oficial é a web.** O Godot foi removido como engine e como
> produto em 2026-11-29. A cena detalhada exportada (`web/public/data/cena.json`)
> e o `Lobo.glb` continuam como assets. Documentos Godot que restaram em
> `docs/` são **histórico**, não fluxo atual.

## O produto

- Jogo web puro: TypeScript + three.js, mobile-first, PWA, venda interna.
- Código: `web/`. Simulação pura em `web/src/sim/`; apresentação em
  `web/src/`; cena detalhada em `web/public/data/cena.json`.
- Rodar local: `cd web && pnpm install && pnpm dev`.
- Testes: `cd web && pnpm test`; build: `pnpm build`.
- Publicação: GitHub Pages por `.github/workflows/pages.yml`; endereço no
  [`README`](README.md) e em [`docs/WEB`](docs/WEB.md).
- Conceito e conteúdo futuro: [`CONCEITO`](docs/CONCEITO.md) e
  [`gdd/`](docs/gdd/historia.md).

## Antes de trabalhar

1. Leia [`docs/WEB.md`](docs/WEB.md) e o [`README`](README.md).
2. Leia o conceito quando a tarefa tocar narrativa/design:
   [`CONCEITO`](docs/CONCEITO.md).
3. A fila de conteúdo é [`PEDIDOS-EM-ESPERA`](docs/PEDIDOS-EM-ESPERA.md), mas
   **nada está autorizado por estar na fila**; pergunte ao operador o que
   seguir.
4. Para documentação, arte e histórico, use o mapa abaixo.

## Regras de desenvolvimento

- Repositório **público**: nenhum segredo, token, chave ou credencial em
  commit, documento ou chat.
- **Duas camadas:** `web/src/sim/` é lógica pura, determinística, sem DOM,
  `three` ou `Math.random`; `web/src/` lê entrada e desenha. Regra nova de
  jogo mora na simulação e ganha teste.
- **Gate do commit:** `tools/testes.sh` (guardião documental + testes + build).
  Só documentação: `tools/docs.sh`.
- **Commit específico:** `git add <caminhos>`, nunca `git add -A`. Um escritor
  por repositório; commits seriais; sem `checkout`/`reset` para desfazer.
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
  public/data/       cena detalhada exportada (asset)
  public/models/     Lobo.glb
dados/               dados de design (fonte)
docs/                conceito, GDD, arte, histórico e guias
tools/               docs.sh, testes.sh, estado.sh, arte
.github/workflows/   web.yml (testes/build) e pages.yml (publicação)
```

### Mapa documental

- Produto e conceito: [conceito](docs/CONCEITO.md), [história](docs/gdd/historia.md), [comunicação](docs/gdd/comunicacao.md), [versão web](docs/WEB.md), [migração](docs/MIGRACAO-WEB.md).
- Contratos de jogo: [gestos e ações](docs/gdd/gestos-e-acoes.md), [mapa](docs/gdd/mapa.md), [vento](docs/gdd/vento.md), [água](docs/gdd/agua.md).
- Estudo em aberto (não é contrato): [mapa procedural](docs/gdd/mapa-procedural.md).
- Clima e calendário (plano): [clima](docs/CLIMA.md).
- Código e ambiente: [arquitetura](docs/ARQUITETURA.md), [ambiente](docs/AMBIENTE.md), [otimização](docs/OTIMIZACAO.md), [Godot histórico](docs/GODOT.md).
- Verificação e entrega: [oráculo histórico](docs/ORACULO.md), [build histórico](docs/BUILD.md), [rollback histórico](docs/ROLLBACK.md), [guardião documental](docs/DOCUMENTACAO.md).
- Arte: [pipeline](docs/ARTE.md), [modelos 3D](docs/MODELOS-3D.md), [PixelLab](docs/PIXELLAB.md), [catálogo](docs/pixellab/CATALOGO.md).
- Continuidade: [fila](docs/PEDIDOS-EM-ESPERA.md), [feitos](docs/PEDIDOS-FEITOS.md), [histórico](docs/HISTORICO.md), [resíduos](docs/RESIDUOS.md).
- Agentes: [protocolo](docs/PROTOCOLO-AGENTES.md), [multi-sessão](docs/MULTI-AGENTE.md).
