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
- **Etapa 3 — garantia do jogo** (2026-12-02, cada lote publicado com CI
  verde e SHA servido conferido):
  - remoção do mundo antigo (`8d41acb`), decisão do operador: `?mundo=antigo`,
    `cena.json` e o código só dele saíram; o mundo em chunks é o caminho único;
  - grupo A: [inventário de funções](<FUNCOES.md>), coordenador da troca de
    janela extraído e testado, com o preparo obsoleto do fallback corrigido,
    FPS real com p95/p99 e testes de caracterização;
  - grupo C: smoke de navegador no CI (`5ff0395`);
  - B4, cache do PWA por versão e rede primeiro para os dados (`1446900`);
  - B3, autoqualidade com FPS real (`c963f22`);
  - B2, toque interrompido anula a ação (`ad4a7b1`, teste ajustado em `609be86`);
  - B1, a área que continua visível herda seu estado na troca (`536b91c`,
    publicado em `62e64d9`).

- **Revisão do carregamento do mapa** (2026-12-03, pedido do operador; cada
  etapa com teste no aparelho):
  - etapa 0, medição (`8707c44`): cada troca registra os quadros reais do
    preparo e dos 30 seguintes (`preparo`, `pos`), `sim` e `clone`;
  - etapa 1, grama fixa no mundo (`f14d049`, `2ea2f5a`): sorteio por célula de
    mundo, densidade de projeto sem o teto por janela (decisão do operador),
    desenho por balde de 16×16 com descarte da câmera;
  - correções achadas no teste (`ec7f110`, `c2c5146`): o rebase movia duas
    vezes o ponto compartilhado entre traço e rota; a janela anda a 24 células
    da borda (a câmera via ~20,6 à frente);
  - etapa 2, cache de chunks: a cena guarda cada chunk montado (terreno +
    casca, flora, grama, POIs) e cada troca monta só os 5 novos; o Worker só
    prepara a grama deles. Chunks fora da janela ficam guardados até
    `RETENCAO_CHUNKS` de distância. A simulação continua na janela 80×80.

  Falta conferir no aparelho (não é prova automática): visual, FPS real,
  instalação/atualização da PWA, interrupção real do toque e a neve
  atravessando a troca de janela. Lacunas restantes em [FUNCOES](<FUNCOES.md>).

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

## Navegador — smoke Playwright (C)

Runner [Playwright](<../web/playwright.config.mjs>), dependência exata
`@playwright/test@1.65.1`; teste [smoke](<../web/e2e/smoke.spec.mjs>) separado
em `web/e2e/` (Vitest continua só em `web/tests/`). Dentro de `web/`:

```bash
pnpm build                         # ou o build já aprovado por tools/testes.sh
pnpm run test:e2e                   # usa dist existente; NÃO refaz o build
pnpm exec playwright test --list    # só configuração e descoberta, sem browser
```

Em máquina nova/CI, instalar antes o navegador com
`pnpm exec playwright install --with-deps chromium` (instalação/gasto exigem
sua autorização própria). O lote C não baixa navegador no telefone: Chromium
1255 já estava instalado. Não abrir servidor manual para o teste: o runner
abre/encerra `vite preview` em `127.0.0.1`, porta livre compartilhada com os
workers, `strictPort`, sem reutilizar servidor existente (inclusive no CI).
Chromium headless usa SwiftShader, `--no-sandbox` e `--disable-dev-shm-usage`.

O smoke exige seed 42 com debug, respostas 200 dos assets de flora/lobo,
corpo/modelo/terreno/grama presentes, draw calls/triângulos reais e contexto
WebGL não perdido; nenhum `pageerror`, `console.error`, erro HTTP/rede ou
`GALAPAGO_PREFETCH_ERRO` é aceito. Abre/fecha opções da HUD e usa `page.mouse`
para gerar traço/pontos pelo caminho de entrada real.

O streaming é um **cenário preparado, não percurso humano completo**: pelo
gancho existente `__GALAPAGO__`, pausa a autonomia enquanto o Worker conclui
o prefetch real, escolhe uma faixa andável na mesma cota, reposiciona o corpo
antes do limiar da borda preparada e comanda `Corpo.tracar`. O laço de main
move o corpo e aplica a troca: exige origem nova e log `GALAPAGO_JANELA` com
`prefetch=true`. Não chama diretamente coordenador, `atualizarJanela`,
`aplicarPrevisto` ou `cena.aplicar`, nem substitui Worker/render/simulação.

**Prova (2026-12-02):** smoke completo aprovado no CI Ubuntu x86
([run 70](https://github.com/jonathasptbr-gh/Projeto-Galapago/actions/runs/47015124123),
SHA `5ff0395`, servido pelo site). Localmente há gate Node/build, sintaxe e
listagem; o probe no telefone/proot com Chromium 1255 + SwiftShader falhou
antes do boot em `OES_packed_depth_stencil support is required`. É limitação
do WebGL local; não há skip ou tolerância no CI para escondê-la. Smoke verde
não aprova estética/qualidade visual nem desempenho no aparelho, e não cobre
save ou todos os gestos. Atualização/offline tem o teste PWA separado abaixo.

Na falha, Playwright conserva screenshot, trace e diagnóstico de console/rede/
streaming em `web/test-results/` e relatório em `web/playwright-report/`
(ignorados pelo Git); o CI publica essas evidências por 7 dias. O teste roda
antes de qualquer upload/deploy do build; falha bloqueia a publicação.

## PWA — atualização e offline (B4)

O [build](<../web/build/service_worker.ts>) carimba o [service worker](<../web/public/sw.js>)
com hash dos bytes do código **e** dos assets públicos (flora/modelo/ícones).
Cada revisão tem seu próprio cache; a instalação só termina após obter a
cópia offline completa. Bundles de nome hasheado usam cache primeiro; HTML,
dados, modelo e demais URLs estáveis usam rede primeiro, com reserva offline.
Respostas HTTP de erro não substituem uma cópia boa. O carimbo SHA do CI
continua separado deste hash de conteúdo.

**Sem interromper partida:** não forçar ativação nem recarregar uma aba em
uso. Fechar todas as abas/janelas/PWA antigas e reabrir conectado permite
ativar a versão nova. Na primeira atualização a partir do cache antigo,
esse fechamento também é necessário. Só então os caches Galápago anteriores
são removidos; caches de outros projetos, preferências e dados locais não
são apagados. Offline mantém a última versão instalada por completo.

O [teste PWA](<../web/e2e/pwa.spec.mjs>) roda com Service Worker/CacheStorage
reais e um servidor fixture sob subpasta, sem WebGL: A offline → rede B →
instalação B aguardando fechar A → B offline; confere dados, modelo, bundle
e preservação de cache alheio. O [teste do build](<../web/tests/service_worker_build.test.ts>)
prova que mudar dado/modelo/código muda o hash e confere o manifest. A fixture
não é uma aprovação visual nem substitui conferir a instalação no aparelho.

```bash
cd web
pnpm run test:e2e -- e2e/pwa.spec.mjs   # também executável no proot sem WebGL
```

## Publicação

Um só workflow, [Web](<../.github/workflows/web.yml>) (etapa 2, 2026-12-02):

1. **verificar** — instala com o lockfile, roda o gate `tools/testes.sh`
   (guardião documental → testes → build) **uma vez**, instala Chromium e roda
   `pnpm run test:e2e` sobre esse build; só após aprovação grava
   `web/dist/version.json` com o SHA e o número do run. Falha do navegador
   guarda screenshot/trace/relatório por 7 dias e impede uploads do build.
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
