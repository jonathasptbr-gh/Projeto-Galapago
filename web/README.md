# Galápago — web (versão oficial)

A versão oficial do jogo: TypeScript + three.js, mobile-first e PWA. O Godot
foi removido como engine/produto; a cena detalhada exportada ficou como asset.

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

**Núcleo puro** (`src/sim/`, **181 testes no total**):

- `mundo`, `trajetoria`, `gestos`, `comandos`, `camera3d`, `direcao`,
  `visibilidade`, `natureza` (mapa NATUREZA; RNG próprio, layout equivalente),
  `afinidade`, `alvos`, `adversario`, `vento`, `agua` e `corpo` (rota/estrada,
  marcha, rampa, inércia, marcas, tiro carregado, batida/embalo, pulo,
  escavar, sprint/energia, atordoamento, autonomia, eventos e depósitos).

A `sim/` está **portada por inteiro** e o `main` já a usa:

- `corpo` (rota, tiro, pulo, sprint, cavar, atordoamento) e `adversario`
  (passeio/hostil) no laço fixo de 60 Hz;
- `alvos` sincronizados, gestos (`Gestos`), comandos, HUD mínima com energia, hostilidade, pulo auto e câmera automática;
- cena da mata + lobo + adversário provisório.

Já integrados: overlays de marca/tiro/carga e as áreas de perigo do adversário;
vento da sim nos shaders das folhas; campo de água (`aguaMapa`) avançando,
recebendo os depósitos dos tiros e desenhado por textura (rio/poças); PWA
(manifest, ícones e service worker).

A **cena detalhada** do Godot (mata, instâncias, cores e água) é a padrão:
`cena.json` + `world.ts`. O `world_gen.ts` (terreno/mata low-poly a partir da
sim) fica como alternativa experimental, **não** é o caminho do `main`.

A apresentação cobre marca, carga, tiros, perigos, impacto, vento, água,
câmera automática e PWA. O `world_gen.ts` é alternativa experimental; a cena
detalhada é a padrão.

## Arquitetura

```
src/
  controls.ts   câmera ortográfica, mola do foco e toque
  render.ts     Pixel Pass (sem contorno)
  world.ts      cena exportada da mata + lobo
  hud.ts        HUD mínima (topo, opções, energia)
  main.ts       laço, gestos, câmera e comandos
  data.ts       leitura da cena detalhada
  types.ts      formato da cena
public/data     cena exportada (asset padrão)
public/models   Lobo.glb
tests/          testes da simulação e da cena
```

## Godot

Código e build antigos foram removidos. A cena exportada, o `Lobo.glb` e os
documentos históricos em `../docs/` ficam como referência. Ver
[`../docs/WEB.md`](../docs/WEB.md).
