# Migração para web pura — porte fiel do build atual

> **Nota de estado · 2026-12-02 (base `4c17907`):** plano/registro do port de
> 2026-11-29, não roteiro de execução atual. O Godot já foi removido como
> engine/produto; as condições de aposentadoria da seção 7 e os estados
> “nesta sessão”, “quase” e “depois” abaixo são históricos. A web abre em chunks,
> o caminho único: a cena exportada (`cena.json`, `?mundo=antigo`) foi removida
> em 2026-12-02 por decisão do operador, e a flora detalhada (`flora.json`) é
> agora o asset-fonte; as menções ao `cena.json` abaixo são do plano original
> (a fonte sai do histórico do git: `git show 4c17907:web/public/data/cena.json`).
> Execução e estado técnico
> atual: [WEB](<WEB.md>). Preservam-se o escopo do porte e as decisões do
> operador; remoção do Godot, exportação da cena e testes verdes **não provam
> paridade visual integral aceita**. A expressão “garante paridade visual” do
> plano abaixo não é evidência de aceite nem promessa vigente.

> **Correção de rota (2026-11-29, operador):** o objetivo é **portar tudo o que
> já existe no build Godot v0.48.1** para web. O conceito v2 é o norte
> narrativo; o port não joga fora mecânicas, arte ou sistemas atuais. Só fica
> de fora o que é **plataforma/obsoleto** — e o contorno, que o operador já
> havia removido.
>
> A fatia de slime anterior era um experimento do conceito novo; foi
> substituída pela base fiel do jogo atual.

## 1. Regra do porte

- **Porta o build, não o conceito futuro.** O que está em `sim/`, `jogo/`,
  `dados/`, `arte/` e `testes/` é o contrato do port, salvo o que for
  estritamente de plataforma.
- **O conceito v2** ([`CONCEITO`](CONCEITO.md)) decide a narrativa e o rumo do
  conteúdo; ele **não** autoriza remover sistemas existentes.
- **O lobo é o ator provisório do build atual.** Ele entra no port como está;
  a criatura slime/arquétipos/famílias do conceito é conteúdo futuro, não
  desculpa para não portar o que existe.
- **Contorno não volta** (decisão do operador). Pixel Pass é opcional e será
  portado como opção.
- **O Godot não recebe features novas.** Ele fica como referência/oráculo até
  a paridade.

## 2. O que fica de fora (só plataforma/obsoleto)

| item | por quê | substituto web |
|---|---|---|
| `jogo/atualizador.gd`, APK, keystore, `export_presets.cfg` | instalação Android | service worker/PWA |
| CI de APK, templates de 1,2 GB, SDK Android | pipeline Godot | CI web (`web.yml`) |
| `tools/quadros.sh`/oráculo Godot | render headless do Godot | screenshots Playwright + teste no aparelho |
| `contorno_tela.gdshader`, `casca.gdshader` | decisão do operador | nenhum |
| `jogo/diagnostico.gd` como tela Godot | ferramenta do build antigo | painel web equivalente (quando útil) |

**Todo o resto é para portar**, inclusive gestos, caminho, tiro carregado,
pulo, corrida, adversário, vento, água, HUD, câmera ortográfica, mapa NATUREZA,
testes e o `Lobo.glb`.

## 3. Arquitetura do port

```
web/
  src/
    sim/          porte 1:1 de sim/*.gd (puro, determinístico)
    render/       porte de jogo/* em three.js (câmera, mata, ator, HUD)
    data/         cópia de dados/*.json
    main.ts       porte de jogo/main.gd (laço, toque, ponte)
  public/
    data/cena.json  TEMPORÁRIO: cena exportada do Godot (até portar malhas/mapa)
    models/Lobo.glb ator provisório do build
  tests/          porte de testes/test_*.gd para Vitest
```

O `cena.json` é uma ponte: contém a geometria/instâncias reais da mata
exportadas do Godot. Ele será substituído pelo port de
`sim/natureza.gd` + `jogo/mundo3d/natureza/malhas.gd`; até lá, garante
paridade visual e destrava o port da `sim/`.

## 4. Ordem do porte

| fase | entrega | estado |
|---|---|---|
| **1. Base fiel** | cena da mata, câmera ortográfica, caminho, lobo, build/CI | **nesta sessão** |
| **2. Núcleo puro** | `mundo`, `trajetoria`, `gestos`, `comandos`, `camera3d`, `direcao`, `visibilidade`, `natureza`, `afinidade`, `alvos`, `adversario`, `vento`, `agua`, `corpo` + testes (175) | **completo** |
| **3. Combate** | `corpo` + testes; integrar ao laço | **sim pronta e ligada** ao laço/HUD mínima |
| **4. Apresentação** | HUD, barra, mira, trilha, perigos, efeitos, água, vento, shaders, Pixel Pass | **quase**; overlays/vento/água gerados, falta HUD completa/impacto |
| **5. Gerador** | portar `malhas.gd`/`mapa.gd` e remover `cena.json` | depois |
| **6. Produto** | PWA, save, venda interna, CI/deploy | PWA básica feita; save/venda depois |

Cada fase fecha com testes verdes, build e revisão no chat. A `sim/` portada é
a prioridade: sem ela, a cena é só um visualizador.

## 5. Comandos

```bash
cd web
pnpm install
pnpm dev
pnpm test
pnpm build
```

Servidor no celular: `pnpm dev --host 0.0.0.0` ou
`python3 -m http.server 4173 --directory dist`.

## 6. O que já foi feito

- `web/` com Vite + TypeScript + three.js + Vitest.
- Cena da mata exportada do Godot (1466 instâncias, 32 malhas, cores e
  transformações reais), câmera ortográfica, desenho de caminho e `Lobo.glb`.
- Pixel Pass e contorno desligados; contorno fora.
- CI `.github/workflows/web.yml` verde.
- Conceito v2, história, comunicação futura e este plano.

## 7. Critério para aposentar o Godot

- `sim/` portada e com a suíte de testes equivalente verde (núcleo já em 44 testes).
- Combate e laço jogável no navegador.
- HUD/água/vento com paridade visual aceita pelo operador.
- PWA/save estáveis e uma revisão no chat.

Até lá, o Godot é a referência e o APK não é o produto.
