# Galápago — web (versão oficial)

A versão oficial do jogo: TypeScript + three.js, mobile-first e PWA. O Godot
foi removido como engine/produto. O mundo antigo (`?mundo=antigo`, cena
exportada `cena.json`) foi removido em 2026-12-02 por decisão do operador; a
flora detalhada (`public/data/flora.json`, agora o asset-fonte dela) e o
`Lobo.glb` ficaram como assets.

## Rodar

```bash
pnpm install
pnpm dev        # servidor local
pnpm test       # testes (Vitest)
pnpm build      # typecheck + bundle
```

No celular: `pnpm dev --host 0.0.0.0` e abra `http://<ip>:5173/`.

## Estado

> Retrato do port (2026-11-29). Estado técnico atual: [`../docs/WEB.md`](../docs/WEB.md).

Base fiel da cena:

- geometria/instâncias reais da mata exportadas do Godot (`public/data/cena.json`,
  removido em 2026-12-02; dele ficou só a flora em `public/data/flora.json`);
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

O jogo tem **um caminho só**: o mundo procedural em chunks
(`mundo_chunks.ts`, com partes do `world_gen.ts` e a flora detalhada de
`public/data/flora.json`). A cena detalhada do Godot (`cena.json` + o
construtor do `world.ts`) foi a padrão até a integração em chunks (F6) e foi
removida em 2026-12-02 por decisão do operador.

A apresentação cobre marca, carga, tiros, perigos, impacto, vento, água,
câmera automática e PWA.

## Arquitetura

```
src/
  controls.ts   câmera ortográfica, mola do foco e toque
  render.ts     Pixel Pass (sem contorno)
  mundo_chunks.ts  cena da janela procedural (caminho único)
  world.ts      contrato World + geometria e materiais de casca/folha
  hud.ts        HUD mínima (topo, opções, energia)
  main.ts       laço, gestos, câmera e comandos
  types.ts      formato das malhas exportadas (MeshData)
public/data     flora.json (flora detalhada, asset)
public/models   Lobo.glb
tests/          testes da simulação e da cena
```

## Godot

Código e build antigos foram removidos. A flora exportada (`flora.json`), o
`Lobo.glb` e os documentos históricos em `../docs/` ficam como referência; a
cena exportada completa saiu em 2026-12-02 (recuperável do histórico do git). Ver
[`../docs/WEB.md`](../docs/WEB.md).
