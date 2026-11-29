# Projeto Galápago

Jogo indie mobile de vínculo e comunicação entre uma IA e uma criatura que
evolui pela vivência. **Capítulo 1:** uma ilha simulada, um drone, um slime.
**Capítulo 2:** a cidade real, o robô humanoide, os aliados e o clone.

- **Motor:** web pura — TypeScript + three.js, mobile-first, PWA.
- **Conceito:** [`docs/CONCEITO.md`](docs/CONCEITO.md) (v2, 2026-11-29).
- **História:** [`docs/gdd/historia.md`](docs/gdd/historia.md).
- **Comunicação:** [`docs/gdd/comunicacao.md`](docs/gdd/comunicacao.md).
- **Migração:** [`docs/MIGRACAO-WEB.md`](docs/MIGRACAO-WEB.md).
- **Para quem desenvolve:** [`AGENTS.md`](AGENTS.md).

```bash
cd web
pnpm install
pnpm dev      # abre o jogo no navegador
pnpm test     # testes da simulação
pnpm build    # typecheck + bundle
```

O build Godot antigo (v0.48.1) continua no repositório como referência e
oráculo visual até a paridade; ele **não recebe features novas** e não é o
produto. O APK não é mais o alvo de distribuição.

Todos os direitos reservados.
