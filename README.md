# Projeto Galápago

Jogo indie mobile de vínculo e comunicação entre uma IA e uma criatura que
evolui pela vivência. **Capítulo 1:** uma ilha simulada, um drone, um slime.
**Capítulo 2:** a cidade real, o robô humanoide, os aliados e o clone.

- **Versão oficial:** web pura — TypeScript + three.js, mobile-first, PWA.
- **Jogar:** **https://jonathasptbr-gh.github.io/Projeto-Galapago/**
- **Código do jogo:** [`web/`](web/)
- **Conceito:** [`docs/CONCEITO.md`](docs/CONCEITO.md) (v2, 2026-11-29).
- **História:** [`docs/gdd/historia.md`](docs/gdd/historia.md).
- **Comunicação:** [`docs/gdd/comunicacao.md`](docs/gdd/comunicacao.md).
- **Arquitetura web:** [`docs/WEB.md`](docs/WEB.md).
- **Eficiência de execução:** [`docs/OTIMIZACAO.md`](docs/OTIMIZACAO.md)
  (histórico Godot + medição web).
- **Para quem desenvolve:** [`AGENTS.md`](AGENTS.md).

## Desenvolvimento local

```bash
cd web
pnpm install
pnpm dev      # jogo local com recarga imediata
pnpm test     # 215 testes da simulação
pnpm build    # typecheck + bundle em web/dist
```

A cópia local (`pnpm dev`) é o caminho normal de programação; o GitHub Pages
recebe o `main` já construído pelo workflow `pages.yml`. Não é preciso esperar
publicação para iterar.

O build Godot 4.7.2 (v0.48.1) foi **removido** como produto e como código. A
cena detalhada exportada (`web/public/data/cena.json`) e o `Lobo.glb` continuam
como assets visuais; os documentos Godot que restaram em `docs/` são
**históricos** e estão marcados como tal.

Todos os direitos reservados.
