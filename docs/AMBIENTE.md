# Ambiente e credenciais — o que não é documentação do jogo

> **Escopo:** como esta máquina executa o Galápago, o que instalar em outra, onde
> moram as credenciais (só caminho, nunca valor) e o que fica fora do clone de
> propósito. Regras do produto: [contrato](../AGENTS.md). Método de trabalho:
> [protocolo](PROTOCOLO-AGENTES.md). Medido em **2026-12-12**; instruções do
> runtime atual e os números de `tools/estado.sh` vencem qualquer linha daqui.

## Máquina de referência (a que o operador usa hoje)

| fato | valor |
|---|---|
| sistema | Ubuntu 24.04 em **proot** no Android, root, sem `systemd` |
| sandbox | **não há backend** (nem bubblewrap nem Landlock): o perfil roda em `danger-full-access` com aprovação `never` — pedir `sandbox_permissions` é recusado sozinho |
| toolchain | node v24.22.1 · pnpm 11.28.5 · python 3.12.15 · git 2.43.0 · gcc 13.3 |
| utilitários | `rg`, `jq`, `zstd`, `zip`; `gh` instalado **sem login** (o token é lido de arquivo) |
| navegador | Playwright com Chromium 1255 (+ headless shell) e Firefox: render por **software**, ~2–5 s por quadro |
| Android SDK / Gradle | **ausentes** — não há APK local; o app é a versão web publicada |
| armazenamento | `/sdcard` montado (celular); arquivos para o operador vão em `/sdcard/Download/DSH-Go` |
| clone | `/root/workspaces/Projeto-Galapago`, branch `main` |

No proot o JIT do SwiftShader só executa com o shim
[`jitfix.c`](../tools/captura/jitfix.c) por `LD_PRELOAD`, compilado sob demanda
em `~/.cache/galapago-captura`; é o que [`tools/captura.sh`](../tools/captura.sh)
faz. Detalhe e limites no [guia web](guias/web.md).

## Sessão na nuvem (Claude Code)

Desde 2026-12-12 o operador também abre sessões no ambiente de nuvem
**Projeto-Galapago** (pessoal, pelo app). Medido no mesmo dia: `pnpm install`
~1 s, `tools/testes.sh` ~71 s, smoke de navegador ~3,8 min, captura ~32 s.

| fato | valor |
|---|---|
| sistema | container Linux **efêmero** (4 núcleos, 15 GB); clone em `/home/user/Projeto-Galapago` |
| preparo | script do ambiente, a cada container novo: completa o histórico (`git fetch --unshallow`, sem ele o `reavaliar.sh` mede errado e avisa) e roda `pnpm install` em `web/` |
| GitHub | `gh` e `GITHUB_TOKEN` já autenticados pelo proxy do ambiente — **sem arquivo de token**. `estado.sh` e `ci-log.mjs` usam a variável e ligam `NODE_USE_ENV_PROXY` sozinhos |
| rede | lista limitada do ambiente + `jonathasptbr-gh.github.io` (o `estado.sh --ci` lê o `version.json` do site) |
| navegador | Chromium do container. A variável `GALAPAGO_CHROMIUM` (do ambiente) aponta para ele, porque a revisão difere da fixada pelo `@playwright/test`; vale para o smoke e para `tools/captura.sh`. Sem shim: o `jitfix` é só do proot |
| publicação | o operador **autorizou push direto em `main`** nestas sessões (2026-12-12); o branch `claude/*` que a sessão cria não publica nada |
| fora do clone | nada persiste entre sessões: kit `~/.dsh-github`, backups e `/sdcard` não existem; arquivo para o operador vai pelo app |
| Node | o contêiner traz o **Node 22** no PATH e o **24** em `/opt/node24`; o CI roda o da [`.nvmrc`](../.nvmrc) (24, também em `engines` de `web/package.json`). O último bit do Float64 das `Math.*` muda entre versões maiores do V8, então [`tools/testes.sh`](../tools/testes.sh) compara a versão maior com a `.nvmrc` e, se diferir, põe na frente do PATH o `/opt/node<N>/bin` (ou a versão do nvm) e avisa; sem ela, só avisa. Fora do gate (`pnpm test` solto), o Node é o 22 |
| janela de contexto | a padrão do app: **400k no Opus 5.5**, com resumo automático perto do fim. O operador confirmou em 2026-12-15 que basta; o repositório não fixa janela (a chave de 1M em `.claude/settings.json` saiu) |

Aqui o smoke e a captura rodam antes do push, em vez de esperar o CI.
O container desenha **mais rápido** que o runner (smoke ~2,7 min aqui, 5–9
min lá): o que no CI ainda está em preparo aqui já terminou. Até 2026-12-17 o
passo do prefetch do smoke caía só aqui ("espera 16, recebe 32"): lia a
última janela pronta, e aqui a seguinte (W2) ficava pronta antes do passo; o
teste agora escolhe a próxima janela (W1) pelo que ela é. Teste de navegador
não deve depender da ordem em que trabalhos assíncronos terminam.
Se o clone vier **raso** (`git rev-parse --is-shallow-repository` = `true`),
o build sai `v0.1.dev` e o smoke cai logo no boot: `git fetch --unshallow`
antes de `pnpm build`. Tokens
de terceiros (Sketchfab etc.) não estão no ambiente: pedir ao operador como
segredo do ambiente, com o host liberado, quando um item precisar.

## Bootstrap em outra máquina

```bash
git clone https://github.com/jonathasptbr-gh/Projeto-Galapago.git
cd Projeto-Galapago
git config user.name  jonathasptbr-gh
git config user.email 292565593+jonathasptbr-gh@users.noreply.github.com

# credencial: cofre do harness, ou arquivo reserva (600)
mkdir -p ~/.dsh-github && chmod 700 ~/.dsh-github
printf '%s' 'TOKEN_AQUI' > ~/.dsh-github/token && chmod 600 ~/.dsh-github/token

# git autentica por host; NUNCA credential.helper (o SHELL_PATH do git deste
# aparelho não existe e todo helper quebra com "cannot exec")
T=$(cat ~/.dsh-github/token)
H="Authorization: Basic $(printf '%s' "jonathasptbr-gh:$T" | base64 -w0)"
git config --global http.https://github.com/.extraHeader "$H"

pnpm install          # dentro de web/ (o lockfile é web/pnpm-lock.yaml)
npx playwright install chromium   # opcional: só para captura local
tools/estado.sh --ci  # confirma clone, CI e o SHA que o site serve
tools/testes.sh       # confirma o gate
```

## Credenciais (por caminho, nunca por valor)

- **Cofre do harness:** `~/.dsh/.credentials.yaml`, em `refs:`:
  `GITHUB_TOKEN` (push e Actions), `SKETCHFAB_TOKEN`
  ([`tools/sketchfab.mjs`](../tools/sketchfab.mjs)), `PIXELLAB_TOKEN`,
  `NVIDIA_API_KEY`. A antiga `GALAPAGO_KEYSTORE_SENHA` (assinatura de APK da
  fase Godot) não é usada: o operador autorizou apagá-la do cofre em
  2026-12-12; a próxima sessão no aparelho remove a entrada se ela ainda
  estiver lá.
- **Reserva:** `~/.dsh-github/token` (600). A ordem cofre → arquivo é a de
  [`tools/estado.sh`](../tools/estado.sh) e [`tools/ci-log.mjs`](../tools/ci-log.mjs);
  nenhum script imprime o token.
- **Escopos do token:** *Contents RW* (push) e *Actions RW* (consultar runs).
- Repositório **público**: nenhum token, segredo ou credencial em commit,
  documento ou chat. Nunca rodar `git config --list` (expõe o header).

## O que fica fora do clone de propósito

| caminho | o que é | papel |
|---|---|---|
| `~/.dsh-github/` | kit de scripts da máquina (`uso.mjs`, `watch.mjs`, `lastrun.mjs`, `joblog.mjs`, `check-ota.mjs`, `dispatch-release.mjs`) | **opcional**; o gate não depende dele. `dispatch-release` só com `--confirmar` |
| `~/galapago-visao/` | cópia antiga de captura + `jitfix.so` | **não usar**: a versão canônica é `tools/captura/` |
| `~/tmp/continuidade/` | backups de guias locais e prompts de sessão antigos | antes de editar arquivo **sem Git**, guardar cópia aqui |
| `~/.cache/galapago-captura/` | `jitfix.so` compilado | artefato de build, recriado pelo `captura.sh` |
| `web/node_modules/`, `web/dist/` | dependências e build | artefatos; nunca versionados |

Estado **nunca** é escrito em documento: mede-se com `tools/estado.sh` (clone,
CI, SHA servido) e `tools/reavaliar.sh` (saúde do método).

## Limites da máquina proot

- Sem Android SDK/Gradle: build de app é no CI, não aqui.
- O smoke de navegador (`pnpm run test:e2e`) é do CI; local é lento demais.
- Captura local (`tools/captura.sh`) é opcional e lenta — não é portão.
- Tela pequena: relatório curto, uma decisão por vez.
