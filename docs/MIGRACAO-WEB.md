# Migração para web pura — plano e estado

> **Criado em 2026-11-29.** A decisão do operador é migrar o produto para
> **web pura (TypeScript + three.js)**, mobile-first, **link/PWA** e **venda
> interna**. O Godot não recebe features novas; fica como referência e oráculo
> visual até a paridade. Conceito novo: [`CONCEITO`](CONCEITO.md).
>
> **Isto não é um port do build Godot.** É uma reescrita guiada pelo conceito
> v2. O que não serve ao conceito não é portado.

## 1. Por que a web (evidência do spike)

O spike de 2026-11-29 rodou no Galaxy S24 Ultra (Adreno 750, Chrome 158,
WebGL2) com a mata exportada do Godot, 1.466 instâncias, ~621 mil triângulos,
MSAA 4× e sombra 4096:

| teste | resolução | fps médio | mínimo | 1% low | calls | triângulos |
|---|---|---|---|---|---|---|
| DPR 2 | 822×1596 | 60,1 | 59,5 | 59,9 | 629 | 1,16 M |
| DPR 3 | 1233×2394 | 60,1 | 59,5 | 59,9 | 359 | 697 k |

O teto de 60 fps é vsync; a resolução de DPR 3 é ~66% dos pixels do APK nativo
(1440×3120). O spike **não** prova celular médio, nem térmica sustentada, nem
paridade visual; prova que o caminho WebGL2 é viável e que o gargalo não é
"web não roda 3D". O spike foi descartável: a produção é `web/`, com mundo,
criatura e comunicação novos.

## 2. Arquitetura

```
web/
  index.html
  package.json          Vite + TypeScript estrito + three + Vitest
  src/
    sim/                lógica pura, determinística, sem DOM/three
      rng.ts            sorteio com semente explícita
      world.ts          ilha procedural (altura, água, árvores, pedras)
      comunicacao.ts    sinais, interpretação, afinidade, humor
      criatura.ts       estado e movimento do slime
    render/             three.js: cena, câmera, terreno, floresta, slime,
                        drone, laser, água, HUD
    main.ts             laço fixo, entrada, ponte sim → render
  tests/                Vitest da sim
  public/               manifest, ícones, áudio procedural (sem asset pago)
```

Regras:

- `sim/` não importa three, DOM, `window` ou `Math.random`; usa `Rng` com
  semente. Todo sistema novo nasce com teste.
- `render/` não decide regra; lê a sim e desenha.
- Dados de design em JSON quando forem tabela (afinidade, personalidade,
  famílias); constantes de código só quando forem matemática.
- **Sem contorno** em nenhuma camada. Pixel Pass não é requisito.
- mobile-first: retrato, toque, `pointer-events`, sem hover como única via.

## 3. Fatias

| fatia | entrega | estado |
|---|---|---|
| **0. Conceito** | conceito v2, história, comunicação, este plano, GDDs antigos marcados como legado | **nesta sessão** |
| **1. Fundação** | `web/` com Vite/TS/three/Vitest, CI web, PWA básica, ilha procedural, drone, slime, laser, chirp/click/buzz, afinidade | **em andamento** |
| **2. Núcleo de comunicação** | interpretação completa (personalidade, estresse, telegrafia), testes, ajuste de sensação | próximo |
| **3. Cap. 1 jogável** | ciclo de cuidado (fome/curiosidade/medo), evolução inicial do slime, resgate do filhote, chat mínimo | depois |
| **4. Taxonomia** | 5 arquétipos, famílias, 2 elementos, dados e ferramentas | depois |
| **5. Combate/ecossistema** | destruição, arena, robô degradado, morte/segunda rota | depois |
| **6. Cap. 2** | cidade geométrica, aliados, clone, clímax | depois |
| **7. Produto** | PWA offline, venda interna, save/export, telemetria, deploy | depois |

Cada fatia fecha com testes verdes, build, e uma revisão visual no chat. Não se
abre a fatia seguinte sem a anterior aprovada.

## 4. O que NÃO será portado

- `sim/gestos.gd`, `sim/corpo.gd`, `sim/comandos.gd`: o combate/gesto antigo não
  é o novo contrato. A sensação de desenhar no chão pode ser reutilizada como
  **laser**, não como tiro/pulo/correr.
- `jogo/mundo3d/natureza/malhas.gd` e o pipeline de MultiMesh do Godot: a nova
  natureza é procedural e estilizada; a geometria antiga é referência visual,
  não código a portar.
- `Lobo.glb` e o rig/pele: a criatura começa slime; modelos de arquétipo vêm
  depois.
- `contorno_tela.gdshader`, `casca.gdshader`, `pixel_pass.gdshader`: contorno
  está fora; os outros dois não são requisito.
- `atualizador.gd`, keystore, preset Android, CI de APK, templates de 1,2 GB.
- Os GDDs antigos como especificação; ficam como legado.

## 5. Comandos

```bash
cd web
pnpm install
pnpm dev       # servidor local
pnpm test      # Vitest da sim
pnpm build     # typecheck + bundle
pnpm preview   # serve o dist
```

O servidor de teste no celular: `pnpm dev --host 0.0.0.0` ou
`python3 -m http.server 4173 --directory dist`. O link é `http://<ip-do-celular>:<porta>/`.

## 6. CI

`.github/workflows/web.yml` roda em mudanças de `web/**`:

1. `pnpm install --frozen-lockfile`
2. `pnpm test`
3. `pnpm build`
4. upload do `web/dist` como artefato (deploy fica para quando houver domínio).

O CI antigo (`ci.yml`, Godot/APK) continua rodando para o legado até a remoção
do Godot. Um push que mexe só em `web/` não deve publicar APK.

## 7. Decisões pendentes (bloqueiam apenas o que citam)

1. Estilo visual final (o slice usa 3D estilizado, sem contorno).
2. Quarta parede/chat dos pesquisadores.
3. Como o jogador age no combate (o conceito diz o que o combate gera, não o
   controle).
4. Escopo do Cap. 2 e das 30 famílias.
5. Modelo comercial/preço.
6. Save/nuvem.
7. Idioma.

## 8. Critério para aposentar o Godot

Só depois de:

- Cap. 1 jogável na web com a comunicação, o ciclo de cuidado e a primeira
  evolução;
- desempenho aceitável no celular médio (a definir com o operador);
- PWA/save estáveis;
- uma publicação web revisada no chat.

Até lá, o Godot fica no repositório como referência e o APK não é o produto.
