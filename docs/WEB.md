# Versão web — como rodar, testar e publicar

> **A versão oficial do Galápago é esta.** O Godot foi removido como engine e
> como produto em 2026-11-29. O mundo antigo (`?mundo=antigo`, cena exportada
> `cena.json`) foi removido em 2026-12-02 por decisão do operador; a flora
> detalhada (`flora.json`) ficou como asset-fonte.

Método de trabalho, aceite e autorizações: [PROTOCOLO-AGENTES](<PROTOCOLO-AGENTES.md>).
Estrutura das camadas: [ARQUITETURA](<ARQUITETURA.md>). Este guia descreve
execução e estado técnico; não substitui conceito/GDD nem aprova publicação.

## Estado técnico — 2026-12-02, base 4c17907

- [main](<../web/src/main.ts>) abre por padrão a janela procedural em chunks
  por [mundo_chunks](<../web/src/mundo_chunks.ts>) e pelo
  [kernel do mapa](<../web/src/sim/mapa/>). A semente/origem vêm da URL.
- É o **único caminho**: o mundo antigo (`?mundo=antigo`, que carregava
  `cena.json` pelo construtor de [world](<../web/src/world.ts>)) foi removido em
  2026-12-02 por decisão do operador. O jogo reutiliza partes de
  [world_gen](<../web/src/world_gen.ts>), os materiais de
  [world](<../web/src/world.ts>) e a
  [flora exportada](<../web/public/data/flora.json>), que é agora o asset-fonte
  da flora detalhada. A cena completa sai do histórico do git quando preciso
  (cabeçalho de `tools/gerar-flora.mjs`).
- O [estudo procedural](<gdd/mapa-procedural.md>) mistura diagnóstico anterior,
  propostas e registros de implementação. “Implementado” não significa que
  todas as metas visuais e de desempenho foram medidas/aceitas.
- O [plano de migração](<MIGRACAO-WEB.md>) guarda o escopo de preservação do port;
  a remoção do Godot não comprova, por si, paridade integral.

### Estabilização do trabalho — escopo, não nova fila

As etapas **1 método de trabalho, 2 ferramentas, 3 garantia do jogo** são
sequência desta estabilização, **não** os pacotes P1/P2/P3 históricos.
- **Etapa 1 — método** (commit `c437897`): documentação; não alterou
  implementação, design, assets ou autorizações anteriores.
- **Etapa 2 — ferramentas** (2026-12-02): CI único, carimbo do SHA publicado,
  `tools/estado.sh` que separa clone, CI e site, e prova da ordem do gate no
  teste do guardião. Não mexe no código do jogo.
- **Etapa 3 — garantia do jogo:** depende de pedido. Ficam para ela, por
  mexerem no comportamento do jogo: FPS/autoqualidade, cache do service worker,
  testes de navegador e remoção do mundo antigo — esta última **feita** em
  2026-12-02 por decisão do operador (`?mundo=antigo`, `cena.json` e o código
  só dele saíram; o mundo em chunks é o caminho único). O inventário de
  funções com prova e lacunas (checklist de "nada se perde") está em
  [FUNCOES](<FUNCOES.md>).

## Rodar local

```bash
cd web
pnpm install      # só se necessário e autorizado; não em toda tarefa
pnpm dev          # http://localhost:5173, recarga imediata
pnpm test         # suíte Vitest, sem contagem fixa neste guia
pnpm build        # typecheck + bundle em web/dist
```

Para documentação, na raiz: `tools/docs.sh` e `git diff --check`. Para iterar
na simulação, dentro de `web/`: `pnpm exec vitest run tests/<arquivo>.test.ts`;
para tipos: `pnpm exec tsc --noEmit`. Fechamento de código, na raiz:
`tools/testes.sh`. Substituir o marcador pelo teste existente afetado.
O guardião cria temporários; escopo da prova em [DOCUMENTACAO](<DOCUMENTACAO.md>).
Teste lógico, typecheck e build não equivalem a teste no aparelho, aceite visual
ou medição de desempenho.

O servidor de produção local pode ser aberto com qualquer servidor estático
apontando para `web/dist` — por exemplo:

```bash
python3 -m http.server 4176 --bind 0.0.0.0 --directory web/dist
```

## Publicação

Um só workflow, [Web](<../.github/workflows/web.yml>) (etapa 2, 2026-12-02):

1. **verificar** — instala com o lockfile, roda o gate `tools/testes.sh`
   (guardião documental → testes → build) **uma vez** e grava
   `web/dist/version.json` com o SHA e o número do run.
2. **publicar** — só em `main` (push ou `workflow_dispatch`): publica no Pages
   **o mesmo build** que passou no gate. Pull request só verifica.

Gatilhos de push: `web/`, `dados/`, `docs/`, `tools/`, Markdown da raiz e
`.github/`. Push só de documentação também roda o gate e republica (o jogo não
muda; o carimbo passa a ser o SHA novo). Publicar é push em `main`: só quando
autorizado. O endereço configurado é:

**https://jonathasptbr-gh.github.io/Projeto-Galapago/**

Se o Pages ainda não estiver habilitado no repositório, o dono precisa ir em
**Settings → Pages → Build and deployment → Source: GitHub Actions** uma vez.

### Como provar o que está publicado

`tools/estado.sh --ci` (na raiz) imprime, sem escrever nada:

- **clone:** HEAD, distância do `origin/main` local (sem fetch) e árvore suja;
- **CI do HEAD:** os runs daquele SHA exato, não o último run global;
- **último deploy do Pages:** SHA e estado, pela API de deployments;
- **site serve:** o SHA lido no `version.json` publicado, comparado ao HEAD.

**Publicado = o site serve o SHA.** Run verde ou endereço configurado não
bastam; o CDN pode levar minutos para trocar. Deploys anteriores à etapa 2 não
têm `version.json`: aí a revisão servida é **desconhecida** (o último deploy
registrado é o indício). CI vermelho: `node tools/ci-log.mjs <run_id>` mostra
os passos que falharam; diagnosticar antes de repetir push.

`--metricas` resume os runs recentes (verde/vermelho, duração). O último
registro do [HISTORICO](<HISTORICO.md>) (`v0.48.1`) é do ciclo Godot e não é
versão da web: a web é identificada por SHA.

## Estrutura

| pasta | papel |
|---|---|
| `web/src/sim/` | simulação pura, determinística e testável (sem DOM/three) |
| `web/src/` | apresentação: cena, câmera, HUD, overlays, entrada |
| `web/public/data/flora.json` | subconjunto de flora da cena antiga (2,2 MB), gerado por `tools/gerar-flora.mjs`; asset-fonte da flora detalhada desde a remoção do `cena.json` (2026-12-02) |
| `web/public/models/Lobo.glb` | modelo do lobo |
| `dados/` | dados de design (fonte; cópia em `web/src/data/`) |
| `docs/` | conceito, GDD, arte, histórico e guias |

## O que veio do Godot

- `sim/` e `jogo/` GDScript: **removidos**.
- `Lobo.glb`: mantido como asset visual. `cena.json` (a cena exportada
  completa, 8 MB) foi **removido** em 2026-12-02 com o mundo antigo
  (`?mundo=antigo`), por decisão do operador; o jogo baixa só `flora.json`
  (subconjunto de troncos, folhas, samambaias, sub-bosque, rochas e troncos
  caídos), agora o asset-fonte da flora detalhada. Fonte recuperável:
  `git show 4c17907:web/public/data/cena.json`.
- Documentos Godot (`GODOT.md`, `ORACULO.md`, `BUILD.md`, `AMBIENTE.md`,
  `ROLLBACK.md`, `RESIDUOS.md`): mantidos como **histórico**; não são o fluxo
  atual.
- Documentos universais (`CONCEITO.md`, `gdd/`, `ARTE.md`, `MODELOS-3D.md`,
  `PIXELLAB.md`, `OTIMIZACAO.md`, `HISTORICO.md`, protocolo de agentes):
  preservados.
