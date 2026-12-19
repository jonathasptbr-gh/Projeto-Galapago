# Ambiente — onde e com que se roda

Máquina, não produto: como o Galápago roda, onde moram as credenciais (só caminho, nunca valor) e os limites de cada lugar. Regras: [contrato](../AGENTS.md); método: [protocolo](PROTOCOLO-AGENTES.md). Estado não se escreve aqui: mede-se com `tools/estado.sh`.

## Sessão na nuvem (Claude Code)

| fato | valor |
|---|---|
| sistema | container Linux efêmero; clone em `/home/user/Projeto-Galapago`; nada persiste entre sessões |
| preparo | o script do ambiente completa o histórico (`git fetch --unshallow`) e roda `pnpm install` em `web/`. Clone raso: a versão sai `.dev` e o smoke cai no boot |
| GitHub | `gh` e `GITHUB_TOKEN` autenticados pelo proxy, sem arquivo de token; `tools/estado.sh` e `tools/ci-log.mjs` usam a variável |
| rede | lista do ambiente, mais o site do jogo (o `tools/estado.sh --ci` lê o `version.json`) |
| navegador | Chromium do container; `GALAPAGO_CHROMIUM` aponta para ele (o smoke e `tools/captura.sh` o usam) |
| Node | o 22 no PATH e o 24 em `/opt/node24`; o CI roda o da [`.nvmrc`](../.nvmrc). `tools/testes.sh` troca para a versão certa e avisa, porque o último bit do Float64 das `Math.*` muda entre versões maiores do V8 |
| publicação | push direto em `main` ([§Publicar](PROTOCOLO-AGENTES.md#publicar)) |

- Aqui o smoke e a captura rodam antes do push. O container desenha mais rápido que o runner do CI: teste de navegador não pode depender da ordem em que trabalhos assíncronos terminam.
- Token de terceiros (Sketchfab etc.) não está no ambiente: pedir ao operador como segredo do ambiente, com o host liberado, quando um item precisar.

## Bootstrap em outra máquina

```bash
git clone https://github.com/jonathasptbr-gh/Projeto-Galapago.git
cd Projeto-Galapago/web && pnpm install && cd ..
tools/estado.sh --ci   # clone, CI e o SHA que o site serve
tools/testes.sh        # o gate
```

O token de push vem do cofre do harness ou do segredo do ambiente; o git autentica por `http.https://github.com/.extraHeader`, nunca por `credential.helper`.

## Credenciais (por caminho, nunca por valor)

- **Nuvem:** segredo do ambiente (`GITHUB_TOKEN`). **Proot:** cofre do harness `~/.dsh/.credentials.yaml` (`refs:` `GITHUB_TOKEN`, `SKETCHFAB_TOKEN`), com reserva em `~/.dsh-github/token` (600).
  A ordem cofre → arquivo → variável é a de `tools/estado.sh` e `tools/ci-log.mjs`; nenhum script imprime o token.
- Escopos do token: Contents RW (push) e Actions RW (consultar runs).
- Repositório público: nenhum segredo em commit, documento ou chat. Nunca rodar `git config --list` (expõe o header).

## Apêndice: proot no Android

- Ubuntu em proot, root, sem `systemd` nem sandbox; clone em `/root/workspaces/Projeto-Galapago`.
- Sem Android SDK: build de app só no CI. O e2e de navegador é lento demais aqui: confiar no CI e conferir com `tools/estado.sh --ci`.
- O JIT do SwiftShader só roda com o shim `tools/captura/jitfix.c` por `LD_PRELOAD`, compilado sob demanda em `~/.cache/galapago-captura`; é o que `tools/captura.sh` faz.
- Arquivo para o operador vai em `/sdcard/Download/DSH-Go`. O kit `~/.dsh-github/` é opcional; o gate não depende dele.
- Antes de editar arquivo sem Git, guardar cópia em `~/tmp/continuidade/`.
