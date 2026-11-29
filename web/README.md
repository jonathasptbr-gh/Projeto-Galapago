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

**Núcleo puro já portado** (`src/sim/`, 57 testes):

- `mundo` (células, altura, andar/pular/escavar), `trajetoria` (amostragem,
  RDP, desconto inicial, amontoados), `gestos` (um dedo, toque/duplo/segurar,
  recomeço), `comandos`, `camera3d` (ortográfica orbital, snap do Pixel Pass),
  `direcao` (8 setores), `visibilidade`, `natureza` (mapa NATUREZA: rio,
  trilha, clareiras, árvores, troncos; RNG próprio, layout não idêntico),
  `afinidade` (temperamento × humor × vínculo → obedece/hesita/reinterpreta/
  desobedece; Sincronia × Autonomia), `alvos` (alvos do mapa e do adversário)
  e `adversario` (passeio, hostilidade, bote/esbarrão/cuspe/esconder).

Ainda **não** portado: `corpo` (o maior), `vento`, `agua`; o HUD do jogo, os
shaders de paridade e o gerador de malhas. O `cena.json` é temporário até o
port de `jogo/mundo3d/natureza/malhas.gd`.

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
