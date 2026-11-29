# Galápago — web (porte fiel)

Porte do **build Godot v0.48.1** para TypeScript + three.js. O conceito v2 é o
norte narrativo, mas o port preserva o jogo que já existe.

## Rodar

```bash
pnpm install
pnpm dev        # servidor local
pnpm test       # testes (Vitest)
pnpm build      # typecheck + bundle
```

No celular: `pnpm dev --host 0.0.0.0` e abra `http://<ip>:5173/`.

## Estado

Base fiel da cena:

- geometria/instâncias reais da mata exportadas do Godot (`public/data/cena.json`);
- câmera ortográfica orbital, barra de giro, pinça e desenho de caminho;
- `Lobo.glb` (ator provisório do build);
- Pixel Pass opcional; **sem contorno**;
- HUD de diagnóstico/benchmark provisório.

Ainda **não** portado (próximas fases): `sim/` (gestos, corpo, adversário, vento,
água, afinidade), combate, HUD do jogo, shaders de paridade e gerador de malhas.
O `cena.json` é temporário até o port de `sim/natureza.gd` +
`jogo/mundo3d/natureza/malhas.gd`.

## Arquitetura

```
src/
  controls.ts   câmera ortográfica + toque (base do port)
  render.ts     Pixel Pass (sem contorno)
  world.ts      cena exportada da mata + lobo
  hud.ts        painel provisório
  main.ts       laço e entrada
  data.ts       leitura da cena
  types.ts      formato da cena
public/data     cena exportada (temporária)
public/models   Lobo.glb
tests/          testes do port (começando pela câmera)
```

## O que não vai para a web

Só plataforma/obsoleto: atualizador de APK, keystore, preset Android, CI de APK,
editor/import do Godot. O contorno está fora por decisão do operador.

Ver [`../docs/MIGRACAO-WEB.md`](../docs/MIGRACAO-WEB.md).
