# Projeto Galápago — o contrato

> Revisão de 2026-12-04, feita a partir do questionário do operador. Vale até
> o operador mudar. O método de trabalho está no
> [protocolo](docs/PROTOCOLO-AGENTES.md); o que fazer a seguir, no
> [roadmap](docs/ROADMAP.md).

## O produto

- Jogo web: TypeScript + three.js, mobile-first, PWA. O Godot saiu e não volta.
- **Visão:** um jogo sobre uma criatura e o desenvolvimento dela num
  ecossistema, para sobreviver e explorar. Como o ambiente é o que define a
  criatura, **o foco agora é construir o mundo**; o núcleo de jogo será
  desenhado depois ([conceito](docs/CONCEITO.md)).
- Código em `web/`: simulação pura em `web/src/sim/`, desenho e entrada em
  `web/src/`. Dados de design em `dados/` (cópias em `web/src/data/`).
- Rodar: `cd web && pnpm install && pnpm dev`. Fechamento: `tools/testes.sh`
  (guardião dos docs + testes + build). Só docs: `tools/docs.sh`.
- Publicação: o push em `main` roda o workflow `.github/workflows/web.yml`
  (gate + smoke de navegador) e publica no GitHub Pages; o site serve o SHA em
  `version.json`. Conferir: `tools/estado.sh --ci`.

## Como trabalhamos

- **O roadmap é a lista única do que fazer.** O operador aprova um item; o
  agente executa até o fim, faz commit e publica, sem pedir licença a cada
  etapa. Para e pergunta só em **decisão de design**, **gasto** ou **mudança de
  escopo**.
- **Teste no aparelho:** o agente diz o que dá para conferir no celular, mas o
  item conta como pronto. Só volta a ser problema quando o operador relatar um
  erro ou o resultado de um teste. Nada fica "pendente de aceite".
- **Relatório:** bem curto — o que foi feito, como testar, próximo passo.
- O operador fala português, usa o celular e decide o design. O agente faz o
  código e nunca pede que ele mexa no repositório.

## Regras do código

- Repositório **público**: nenhum segredo, token ou credencial em commit,
  documento ou chat.
- **Duas camadas:** `web/src/sim/` é lógica pura e determinística, sem DOM,
  `three` nem `Math.random`; regra nova de jogo mora ali e ganha teste.
- **Preservação:** limpeza e refatoração não reduzem funções, mecânicas,
  assets nem qualidade visual sem decisão do operador.
- **Git:** `git add <caminhos>` explícitos, nunca `-A`; commits seriais; não
  usar `checkout`, `reset`, `stash` ou `clean` para desfazer trabalho.
- Teste lógico não prova imagem nem FPS: diga o que não foi verificado.

## Documentação

- `docs/` tem três tipos, e só três: **guias do que existe** no código (curtos,
  atualizados junto com o código), **conceito** (ideias ainda não
  implementadas) e o **roadmap**. Não há histórico, fila de resíduos nem
  registro de pedidos feitos: o git guarda o passado.
- Ao terminar um item, atualizar o guia afetado e o roadmap; não escrever
  diário de sessão.

### Mapa documental

- Produto: [conceito](docs/CONCEITO.md), [história](docs/gdd/historia.md), [comunicação](docs/gdd/comunicacao.md), [versão web](docs/WEB.md), [funções](docs/FUNCOES.md), [fila antiga](docs/PEDIDOS-EM-ESPERA.md).
- Contratos de jogo: [gestos e ações](docs/gdd/gestos-e-acoes.md), [mapa](docs/gdd/mapa.md), [vento](docs/gdd/vento.md), [água](docs/gdd/agua.md).
- Estudos: [mapa procedural](docs/gdd/mapa-procedural.md), [relevo orgânico](docs/gdd/relevo-organico.md), [ecossistema](docs/gdd/ecossistema.md), [habitat](docs/gdd/habitat.md), [clima](docs/CLIMA.md).
- Código e arte: [arquitetura](docs/ARQUITETURA.md), [ambiente](docs/AMBIENTE.md), [arte](docs/ARTE.md), [modelos 3D](docs/MODELOS-3D.md).
- Método e plano: [protocolo de agentes](docs/PROTOCOLO-AGENTES.md), [roadmap](docs/ROADMAP.md).
