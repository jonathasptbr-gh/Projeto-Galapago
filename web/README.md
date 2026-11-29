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

**Núcleo puro portado** (`src/sim/`, **175 testes**):

- `mundo`, `trajetoria`, `gestos`, `comandos`, `camera3d`, `direcao`,
  `visibilidade`, `natureza` (mapa NATUREZA; RNG próprio, layout equivalente),
  `afinidade`, `alvos`, `adversario`, `vento`, `agua` e `corpo` (rota/estrada,
  marcha, rampa, inércia, marcas, tiro carregado, batida/embalo, pulo,
  escavar, sprint/energia, atordoamento, autonomia, eventos e depósitos).

A `sim/` está **portada por inteiro** e o `main` já a usa:

- `corpo` (rota, tiro, pulo, sprint, cavar, atordoamento) e `adversario`
  (passeio/hostil) no laço fixo de 60 Hz;
- `alvos` sincronizados, gestos (`Gestos`), comandos, HUD mínima com energia,
  carga, hostilidade, pulo auto e slider;
- cena da mata + lobo + adversário provisório.

Já integrados: overlays de marca/tiro/carga e as áreas de perigo do adversário;
vento da sim nos shaders das folhas; campo de água (`aguaMapa`) avançando,
recebendo os depósitos dos tiros e desenhado por textura (rio/poças); PWA
(manifest, ícones e service worker).

A **cena detalhada** do Godot (mata, instâncias, cores e água) é a padrão:
`cena.json` + `world.ts`. O `world_gen.ts` (terreno/mata low-poly a partir da
sim) fica como alternativa experimental, **não** é o caminho do `main`.

Falta: HUD completa do Godot (diagnóstico/config/legenda) e efeitos de
impacto; a apresentação já cobre marca, carga, tiros, perigos, vento, água e PWA.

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
