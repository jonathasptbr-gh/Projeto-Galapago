# Projeto Galápago — ponteiro

O contrato de trabalho está em [`AGENTS.md`](AGENTS.md). O produto é a versão
web em [`web/`](web/); o guia de execução é
[`docs/guias/web.md`](docs/guias/web.md).

Sessão na nuvem (Claude Code): o operador autorizou, em 2026-12-12, **push
direto em `main`** — é assim que se publica, como manda o contrato; o branch
`claude/*` da sessão não publica. Ambiente, ferramentas e limites:
[`docs/AMBIENTE.md`](docs/AMBIENTE.md#sessão-na-nuvem-claude-code).
A janela de contexto de **1M tokens** (Opus 5.5) é pedido do operador e mora
em [`.claude/settings.json`](.claude/settings.json), versionado — o
`/autocompact` sozinho se perde com o container. Não remover.
