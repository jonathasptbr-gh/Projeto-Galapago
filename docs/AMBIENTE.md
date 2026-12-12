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
  `NVIDIA_API_KEY` e `GALAPAGO_KEYSTORE_SENHA` — esta última **não é lida pelo
  repositório hoje** (provável resíduo da assinatura de APK da fase Godot);
  conferir antes de apagar do cofre.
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

## Limites desta máquina

- Sem Android SDK/Gradle: build de app é no CI, não aqui.
- O smoke de navegador (`pnpm run test:e2e`) é do CI; local é lento demais.
- Captura local (`tools/captura.sh`) é opcional e lenta — não é portão.
- Tela pequena: relatório curto, uma decisão por vez.
