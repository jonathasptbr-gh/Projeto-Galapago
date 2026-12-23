# Projeto Galápago

Jogo mobile sobre uma criatura e o desenvolvimento dela num ecossistema vivo,
para sobreviver e explorar. Hoje o trabalho está no esqueleto jogável: o núcleo
da criatura em versão crua, sobre o mundo que já existe.

- **Jogar:** **https://jonathasptbr-gh.github.io/Projeto-Galapago/**
- **Código:** [`web/`](web/) — TypeScript + three.js, PWA.
- **Conceito:** [`docs/conceito/`](docs/conceito/README.md).
- **O que já existe:** [guias do código](docs/guias/web.md).
- **O que vem a seguir:** [`docs/ROADMAP.md`](docs/ROADMAP.md).
- **Para quem desenvolve:** [AGENTS](AGENTS.md) e o
  [protocolo](docs/PROTOCOLO-AGENTES.md).

## Desenvolvimento local

```bash
cd web
pnpm install
pnpm dev      # jogo local com recarga imediata
pnpm test     # testes (Vitest)
pnpm build    # typecheck + bundle em web/dist
```

Na raiz: `tools/testes.sh` (docs + testes + build) e `tools/docs.sh` (só docs).
O push em `main` publica no GitHub Pages pelo
[workflow Web](.github/workflows/web.yml); `tools/estado.sh --ci` mostra qual
revisão o site serve.

Todos os direitos reservados.
