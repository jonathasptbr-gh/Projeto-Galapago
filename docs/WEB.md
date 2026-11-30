# Versão web — como rodar, testar e publicar

> **A versão oficial do Galápago é esta.** O Godot foi removido como engine e
> como produto em 2026-11-29; a cena detalhada exportada ficou como asset.

## Rodar local

```bash
cd web
pnpm install
pnpm dev          # http://localhost:5173, recarga imediata
pnpm test         # 231 testes (Vitest)
pnpm build        # typecheck + bundle em web/dist
```

O servidor de produção local pode ser aberto com qualquer servidor estático
apontando para `web/dist` — por exemplo:

```bash
python3 -m http.server 4176 --bind 0.0.0.0 --directory web/dist
```

## Publicação

O workflow [`.github/workflows/pages.yml`](../.github/workflows/pages.yml)
roda os testes, faz o build e publica `web/dist` no GitHub Pages a cada push em
`main` (ou por `workflow_dispatch`). O endereço é:

**https://jonathasptbr-gh.github.io/Projeto-Galapago/**

Se o Pages ainda não estiver habilitado no repositório, o dono precisa ir em
**Settings → Pages → Build and deployment → Source: GitHub Actions** uma vez.

## Estrutura

| pasta | papel |
|---|---|
| `web/src/sim/` | simulação pura, determinística e testável (sem DOM/three) |
| `web/src/` | apresentação: cena, câmera, HUD, overlays, entrada |
| `web/public/data/cena.json` | cena detalhada exportada do Godot (asset) |
| `web/public/models/Lobo.glb` | modelo do lobo |
| `dados/` | dados de design (fonte; cópia em `web/src/data/`) |
| `docs/` | conceito, GDD, arte, histórico e guias |

## O que veio do Godot

- `sim/` e `jogo/` GDScript: **removidos**.
- `cena.json`, `Lobo.glb`: mantidos como assets visuais.
- Documentos Godot (`GODOT.md`, `ORACULO.md`, `BUILD.md`, `AMBIENTE.md`,
  `ROLLBACK.md`, `RESIDUOS.md`): mantidos como **histórico**; não são o fluxo
  atual.
- Documentos universais (`CONCEITO.md`, `gdd/`, `ARTE.md`, `MODELOS-3D.md`,
  `PIXELLAB.md`, `OTIMIZACAO.md`, `HISTORICO.md`, protocolo de agentes):
  preservados.
