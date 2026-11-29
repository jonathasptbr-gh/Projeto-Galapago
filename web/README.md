# Galápago — web

Fatia vertical do **Capítulo 1** em TypeScript + three.js. Não é o port do
build Godot: o mundo, a criatura e a comunicação são novos.

## Rodar

```bash
pnpm install
pnpm dev        # servidor local
pnpm test       # simulação pura (Vitest)
pnpm build      # typecheck + bundle em dist/
```

No celular, abra `http://<ip-do-celular>:5173/` (o `dev` já escuta em 0.0.0.0)
ou sirva o `dist` com `pnpm serve`.

## Controles

- **Arrastar no chão:** laser (estímulo visual).
- **Arrastar a barra do topo:** girar a câmera.
- **Pinça / roda:** aproximar e afastar.
- **CHIRP / CLICK / CALMA:** sons do drone.
- **SCANNER:** aproxima e mostra a leitura biológica.
- **SOM:** liga/desliga o áudio.

## Arquitetura

```
src/sim/      lógica pura e determinística (sem DOM/three)
src/render/   three.js: câmera, ilha, slime, drone, laser, HUD
src/main.ts   laço fixo 60 Hz, entrada e ponte sim → render
tests/        Vitest da simulação
```

A simulação usa `Rng` com semente; nunca `Math.random`. `render/` não decide
regra. O `HUD` lê o estado.

## Estado atual

- Ilha procedural, floresta instanciada, água, slime, drone, laser.
- Comunicação: afinidade baixa/média/alta, medo/curiosidade/estresse,
  personalidade, repetição/teimosia, eco diegético.
- PWA básica: manifest, ícones e service worker.
- Sem combate, evolução, resgate, Capítulo 2 ou venda interna (próximas fatias).

## Decisões de design

Ver [`../docs/CONCEITO.md`](../docs/CONCEITO.md),
[`../docs/gdd/comunicacao.md`](../docs/gdd/comunicacao.md) e
[`../docs/MIGRACAO-WEB.md`](../docs/MIGRACAO-WEB.md).
