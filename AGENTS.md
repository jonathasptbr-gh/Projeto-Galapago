# Projeto Galápago — o contrato

O que vale sempre. O como está no [protocolo](docs/PROTOCOLO-AGENTES.md); o que fazer, no [roadmap](docs/ROADMAP.md). Mudar uma regra daqui é decisão do operador.

## O produto

- Jogo web: TypeScript + three.js, mobile-first, PWA. O Godot saiu e não volta.
- **Visão:** um jogo sobre uma criatura e o desenvolvimento dela num ecossistema, para sobreviver e explorar. **Foco: o esqueleto jogável** — o núcleo em versão crua sobre o mundo de hoje, antes de mais mundo e de acabamento ([conceito](docs/CONCEITO.md)).
- Código em `web/`: simulação pura em `web/src/sim/`, desenho e entrada em `web/src/`. Dados de design em `dados/` (cópias em `web/src/data/`).
- Rodar: `cd web && pnpm install && pnpm dev`. Gate: `tools/testes.sh` (guardião dos docs, testes e build); só docs: `tools/docs.sh`.
- Publicação: o push em `main` roda o gate e os e2e (`.github/workflows/web.yml`) e publica no GitHub Pages; o site serve o SHA em `version.json` (`tools/estado.sh --ci`).

## Regras do produto

Cada uma só muda com o operador (regra do operador).

- **Tudo é procedural:** o mapa nasce por chunks conforme o jogador explora; item de mundo é regra que se repete com variação, e o teste prova a regra em várias sementes, não numa coordenada.
- **Qualidade:** otimizar busca a mesma qualidade visual, não o mesmo pixel. Não reduzir a densidade da grama. O mapa de sombra fica no 4096 (3072 e 2048 recusados); a sombra a cada 2 quadros parado foi retirada.
- **Desempenho:** resolução travada em 720p no lado curto; pré-passe da grama é padrão. A meta de ~250 mil triângulos e menos de 150 chamadas por quadro é do modo Artístico; o Natural não tem teto, só a melhor otimização sem perder qualidade.
- **Água:** toda mudança na água entra como opção desligada até o operador aprovar.
- **Testes do operador:** o que ele precisa testar ganha um botão em ⚙ (MEDIÇÃO E TESTES; lugar ou momento no TELEPORTE) no mesmo commit; aprovado, o liga/desliga sai e o valor fica fixo, sem chave guardada nem parâmetro na URL. As seções de ⚙ abrem recolhidas.
- **Testes guiados** foram abandonados: nenhum teste novo; o sistema sai do código na limpeza da revisão. O TELEPORTE e o MAPA DE TESTES ficam.
- **PC** só testa desempenho e movimento, sem teclas novas para ações. **Esqueleto:** sem arte nova; tudo atrás da opção SOBREVIVÊNCIA em ⚙, desligada por padrão (desligada, o jogo e o lobo são os de sempre).

## Como trabalhamos

- **O roadmap é a lista única.** O operador aprova um item; o agente executa até o fim (código, teste, guia, roadmap, commit e publicação) e só para em **decisão de design**, **gasto** ou **mudança de escopo**.
- **Conceito antes da fila:** nenhum item entra sem o conceito polido com o operador; versão crua é execução barata de um conceito sólido, não conceito raso.
- **Camadas** esqueleto → músculo → pele: detalhe que aparece no meio vai para o Estacionamento do roadmap com uma linha, e o trabalho segue.
- **Uma sessão = um lote:** publica, relata e para. Passando de ~120 chamadas de ferramenta, relata e [passa a sessão](docs/PROTOCOLO-AGENTES.md#passagem).
- **Papéis** ([detalhe](docs/PROTOCOLO-AGENTES.md#papéis)):

| papel | faz | lê ao abrir |
|---|---|---|
| trabalho | executa um lote, publica e relata | este contrato, §Começar e §Verificar do protocolo, a linha do item, o guia do sistema |
| gerência | mantém §Agora e §Bugs do roadmap e abre sessões; não escreve código | roadmap, §Papéis e §Relatar |
| direção | mantém foco, camadas, Estacionamento e conceito; não escreve código | conceito e roadmap |
| revisor | confere o diff de um lote publicado e manda os achados; não edita | §Revisar, o diff e o guia |

- **Até o fim da limpeza da revisão, só o operador abre sessões, uma por vez.** Depois, a gerência abre até o número que ele puser no §Agora do roadmap.
- **Teste no aparelho:** o agente diz o que olhar no celular, mas o item conta como pronto; só volta a ser problema quando o operador relatar um erro.
- **Relatório:** curto — o que mudou, a **versão publicada** (`0.S.P`, a do canto do jogo) e o link https://jonathasptbr-gh.github.io/Projeto-Galapago/ (sem parâmetro de debug); formato em [§Relatar](docs/PROTOCOLO-AGENTES.md#relatar). Sem resumo de consumo ou desempenho, salvo pedido.
- O operador fala português, usa o celular e decide o design. O agente faz o código e nunca pede que ele mexa no repositório.

## Regras do código

- **Editar texto:** `edit` (ferramenta) ou `tools/patch.sh <arquivo> <antigo> <novo>` — `--check` simula, e a troca é recusada se o texto antigo faltar ou aparecer mais de uma vez. Nunca cirurgia de string com `python3 - <<'PY'` ou `sed -i`: corrompe em silêncio e não confere unicidade.
- Repositório **público**: nenhum segredo, token ou credencial em commit, documento ou chat.
- **Duas camadas:** `web/src/sim/` é lógica pura e determinística, sem DOM, `three` nem `Math.random`; regra nova de jogo mora ali e ganha teste.
- **Preservação:** limpeza e refatoração não reduzem funções, mecânicas, assets nem qualidade visual sem decisão do operador.
- **Git:** `git add <caminhos>` explícitos, nunca `-A`; commits seriais; não usar `checkout`, `reset`, `stash` ou `clean` para desfazer trabalho.
- Teste lógico não prova imagem nem FPS: diga o que ficou sem verificar.

## Documentação

Seis tipos, cada um com nascimento e morte ([§Documentar](docs/PROTOCOLO-AGENTES.md#documentar)):

- **Guia** do que existe (`docs/guias/`): presente, sem diário; muda no mesmo commit do código.
- **Conceito** (`docs/conceito/`): ideia ainda não implementada; a seção sai no commit que a implementa.
- **Estudo aberto** (`docs/estudos/<id>/README.md`): morre com a decisão; o feito vai ao guia e o que falta vira linha do roadmap.
- **Roadmap:** só o vivo; a linha sai no commit que publica.
- **Método** (este contrato e o protocolo) e **máquina** (ambiente): não descrevem estado; estado se mede com `tools/estado.sh`. Não há histórico, diário, relatório nem fila de resíduos: o git guarda. Bug relatado pelo operador vai para [Bugs](docs/ROADMAP.md#bugs).

### Mapa documental

#### Método, máquina e roadmap

- [Protocolo](docs/PROTOCOLO-AGENTES.md) (≤170), [ambiente](docs/AMBIENTE.md) (≤60), [roadmap](docs/ROADMAP.md) (≤130).

#### Guias

- [web](docs/guias/web.md), [mundo](docs/guias/mundo.md), [água](docs/guias/agua.md), [clima, vento e fogo](docs/guias/clima.md), [flora](docs/guias/flora.md), [criatura e controles](docs/guias/criatura.md), [arte e modelos](docs/guias/arte.md).

#### Conceito

- [Índice](docs/CONCEITO.md), [núcleo do jogo](docs/conceito/nucleo.md), [ecossistema](docs/conceito/ecossistema.md), [elementos e destruição](docs/conceito/elementos.md), [tabela de elementos](docs/conceito/tabela-elementos-criatura.md), [calibração do mundo](docs/conceito/mundo.md), [biomas](docs/conceito/biomas.md), [montanha](docs/conceito/montanha.md), [estilo visual](docs/conceito/estilo.md), [água](docs/conceito/agua.md), [áudio](docs/conceito/audio.md).

#### Estudos abertos

- [Visibilidade](docs/estudos/visibilidade/README.md).

#### Legado (sai na limpeza da revisão)

- Estudos decididos: [narrativo](docs/ESTUDO-CONCEITO-NARRATIVO.md), [folhagem T3](docs/ESTUDO-T3-FOLHAGEM.md), [beira viva R7](docs/ESTUDO-R7-BEIRA-VIVA.md), [montanhas M0](docs/ESTUDO-M0-MONTANHAS.md), [PX](docs/ESTUDO-PX-ESTILO.md), [ESTILO2](docs/ESTUDO-ESTILO2.md), [Artístico](docs/ESTUDO-ARTISTICO.md), [geometria](docs/ESTUDO-GEOMETRIA.md), [WEB](docs/ESTUDO-WEB-GRAFICO.md), [flora e sombras](docs/estudos/flora-sombra/README.md), [água](docs/estudos/agua/README.md).
- [Histórico do roadmap](docs/ROADMAP-HISTORICO.md).
- Revisão completa, lista de trabalho temporária: [decisões e lotes](docs/revisao/2026-12-19.md), [apêndice](docs/revisao/2026-12-19-achados.md).
- Relatórios da revisão depois da Fase 1: [documentação](docs/revisao/RV-Doc-documentacao.md), [reciclagem](docs/revisao/RV-C-reciclagem.md), [método](docs/revisao/RV-M-metodo.md), [bugs](docs/revisao/RV-B-bugs.md), [desempenho](docs/revisao/RV-D-desempenho.md).
