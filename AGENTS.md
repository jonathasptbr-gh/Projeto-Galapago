# Projeto Galápago — o contrato

O que vale sempre. O como está no [protocolo](docs/PROTOCOLO-AGENTES.md); o que fazer, no [roadmap](docs/ROADMAP.md). Mudar uma regra daqui é decisão do operador.

## O produto

- Jogo web: TypeScript + three.js, mobile-first, PWA. O Godot saiu e não volta.
- **Visão:** um jogo sobre manter o equilíbrio de um mundo vivo, explorando-o na forma dos animais e descobrindo o que cada um faz com cada elemento. **Foco: o esqueleto jogável** — o núcleo em versão crua sobre o mundo de hoje, antes de mais mundo e de acabamento ([conceito](docs/conceito/README.md)).
- Código em `web/`: simulação pura em `web/src/sim/`, desenho e entrada em `web/src/`. Dados de design em `dados/`: animal, elemento e habilidade novos entram por ali e por peças próprias, sem mexer nos sistemas.
- Rodar: `cd web && pnpm install && pnpm dev`. Gate: `tools/testes.sh` (guardiões dos docs e do código, testes e build); só docs: `tools/docs.sh`.
- Publicação: o push em `main` roda o gate enxuto (`.github/workflows/web.yml`) e publica no GitHub Pages; o completo (`lentos.yml`) roda em seguida e marca a versão estável. O site serve o SHA em `version.json` (`tools/estado.sh --ci`).

## Regras do produto

Cada uma só muda com o operador (regra do operador).

- **Rumo ao coop e à venda só de cosméticos** ([conceito](docs/conceito/online.md)): aparência separada do corpo, efeito separado da regra, código fixo por animal, habilidade e item; o jogo roda local, sem servidor.
- **Tudo é procedural:** o mapa nasce por chunks conforme o jogador explora; item de mundo é regra que se repete com variação, e o teste prova a regra em várias sementes, não numa coordenada.
- **Qualidade:** otimizar busca a mesma qualidade visual, não o mesmo pixel. Não reduzir a densidade da grama. O mapa de sombra fica no 4096 no Natural (3072 e 2048 recusados); ele se refaz ~7,5 vezes por segundo, misturando dois mapas (de uma vez, só se a vista sai dele ou a luz salta).
- **Desempenho:** resolução travada em 720p no lado curto, em todo aparelho (não baixa nem no S20 FE); pré-passe da grama é padrão. A meta de ~250 mil triângulos e menos de 150 chamadas por quadro é do modo Artístico; o Natural não tem teto de triângulos.
- **Exceção dos 720p, só a água:** desenhada em 1/3, com a borda no pixel cheio.
- **Quadros por segundo, estáveis:** S24 Ultra, 60 no Natural e 60 com folga no Artístico; S20 FE, 30 no Natural e 60 no Artístico. O S24 não perde imagem por causa do S20 FE.
- **Meta de folga:** no S24 Ultra, já quente e com a economia de energia ligada, FPS potencial (o pior entre CPU e GPU) de 90 ou mais no jogo comum e de 75 ou mais nos piores lugares do teste. O FPS a mais fora desse modo é bônus e não entra na avaliação.
- Entrega que estoura a meta não sai sem otimizar, sem perder qualidade visual.
- **Sem retrocompatibilidade até a primeira versão oficial:** save, mundo, edição e cratera podem se perder a cada atualização. Nada de migração nem código para save antigo; o velho é descartado e não trava o jogo. Quem muda o mundo sobe a `VERSAO_GERADOR` no próprio lote, sem esperar outro.
- **Versão nova sempre fixa:** toda mudança, na água também, entra já valendo, sem opção de voltar nem comparação de duas versões no jogo. O que ele não gostar se reverte; por isso cada mudança visível sai num merge que se reverte sozinho.
- **Testes do operador:** o que ele precisa testar ganha um botão em ⚙ (MEDIÇÃO E TESTES; momento no TELEPORTE) no mesmo commit, que nunca liga e desliga a mudança. O TELEPORTE leva por bioma ou região, não a ponto fixo de um teste. As seções de ⚙ abrem recolhidas.
- **PC** joga com teclado e mouse, com as mesmas ações do celular ([controles](docs/conceito/controles.md)). **Esqueleto:** sem arte nova; o jogo é um só, sem opção que ligue ou desligue a SOBREVIVÊNCIA, e cada etapa entra já valendo. **Na gameplay, sem calendário nem hora:** o tempo se percebe pelo mundo.

## Como trabalhamos

- **O roadmap é a lista única.** O operador aprova um item; o agente executa até o fim (código, teste, guia, roadmap, commit e publicação) e só para em **decisão de design**, **gasto** ou **mudança de escopo**.
- **Conceito antes da fila:** nenhum item entra sem o conceito polido com o operador; versão crua é execução barata de um conceito sólido, não conceito raso.
- **Imagem antes de construir:** cenário novo ou redesenhado começa por uma imagem do resultado num lugar só, tirada do jogo ou de ensaio; o operador aprova, e só então o lote se espalha.
- **Camadas** esqueleto → músculo → pele: detalhe que aparece no meio vai para o Estacionamento do roadmap com uma linha, e o trabalho segue.
- **Uma sessão = um lote:** entrega o ramo verde e revisado, relata e para. Com sessão de publicação aberta, quem publica é ela; sem ela, a própria sessão. **Erro que se repete:** a sessão para, estabiliza o trabalho e passa a uma nova, que investiga do zero ([como](docs/PROTOCOLO-AGENTES.md#reparar)).
- **Sessão avulsa:** a que o operador abre sem papel nem prompt preenchido. O pedido dele é a aprovação, e ela resolve sem gerência nem outra sessão.
- **Papéis** ([detalhe](docs/PROTOCOLO-AGENTES.md#papéis)):

| papel | faz | lê ao abrir |
|---|---|---|
| trabalho | executa um lote, passa-o pela [revisão](docs/PROTOCOLO-AGENTES.md#revisar), entrega o ramo (ou publica, sem sessão de publicação) e relata | este contrato, §Começar, §Verificar, §Documentar, §Revisar e §Publicar do protocolo, a linha do item, o guia do sistema |
| avulsa | aberta direto pelo operador: resolve o pedido sozinha, do problema ao site ([passos](docs/PROTOCOLO-AGENTES.md#sessão-avulsa)) | este contrato e §Sessão avulsa, que diz o resto |
| gerência | mantém §Agora e §Bugs do roadmap e abre sessões; não escreve código | roadmap, §Executar ou delegar, §Publicar, §Relatar, §Papéis e §Abrir uma sessão |
| direção | mantém foco, camadas, Estacionamento e conceito; não escreve código | conceito e roadmap |

- **Quem abre sessões:** a gerência, só para o que o operador pediu ou já está em andamento (**a fila não anda sozinha**), até o número do §Agora do roadmap, sem contar gerência e direção; sem número, só ele. Nunca duas nos mesmos arquivos. A de trabalho não abre outra; pode chamar agentes.
- **Modelo e esforço pela tarefa** (operador): Sonnet médio no mecânico, Opus médio no comum, e Opus médio com o ultracode, que o operador liga, no pesado; nunca esforço alto. Quem abre a sessão escreve sempre os dois ([níveis](docs/PROTOCOLO-AGENTES.md#executar-ou-delegar)).
- **Teste no aparelho:** o item conta como pronto, e só volta a ser problema quando o operador relatar um erro.
- **Relatório:** curto — o que mudou, a **versão publicada** (`0.S.P`, a do canto do jogo) e o link https://jonathasptbr-gh.github.io/Projeto-Galapago/ (sem parâmetro de debug); formato em [§Relatar](docs/PROTOCOLO-AGENTES.md#relatar). Sem resumo de consumo ou desempenho, salvo pedido.
- O operador fala português, usa o celular e decide o design. O agente faz o código e nunca pede que ele mexa no repositório.

## Regras do código
- **Editar texto:** `edit` (ferramenta) ou `tools/patch.sh <arquivo> <antigo> <novo>` — `--check` simula, e a troca é recusada se o texto antigo faltar ou aparecer mais de uma vez. Nunca cirurgia de string com `python3 - <<'PY'` ou `sed -i`: corrompe em silêncio e não confere unicidade.
- Repositório **público**: nenhum segredo, token ou credencial em commit, documento ou chat.
- **Duas camadas:** `web/src/sim/` é lógica pura e determinística, sem DOM, `three` nem `Math.random`; regra nova de jogo mora ali e ganha teste. A ligação é um arquivo por sistema ([formato](docs/guias/sistema.md)), o único que muda o próprio estado; o `main.ts` não ganha estado nem regra.
- **Preservação:** limpeza e refatoração não reduzem funções, mecânicas, assets nem qualidade visual sem decisão do operador.
- **Procurar antes de escrever**, pela constante e pela forma, não só pelo nome. Se já existe e é privado, exportar; quem extrai migra os usos.
- **Git:** `git add <caminhos>` explícitos, nunca `-A`, `.` ou `commit -a`; commits seriais; não usar `checkout`, `reset`, `stash`, `clean` ou `restore` para apagar ou desfazer trabalho.
- Teste lógico, typecheck e build não provam imagem nem FPS: diga a quem recebe o relatório o que ficou sem verificar.

## Documentação

Seis tipos, cada um com nascimento e morte; o fechamento do lote está em [§Documentar](docs/PROTOCOLO-AGENTES.md#documentar):

- **Guia** do que existe (`docs/guias/`): presente, sem diário; muda no mesmo commit do código.
- **Conceito** (`docs/conceito/`): ideia ainda não implementada; a seção sai no commit que a implementa.
- **Estudo aberto** (`docs/estudos/<id>/README.md`): morre com a decisão, e a pasta é apagada; o feito vai ao guia e o que falta vira linha do roadmap.
- **Roadmap:** só o vivo; a linha sai no commit que publica.
- **Método** (este contrato e o protocolo) e **máquina** (ambiente): não descrevem estado; estado se mede com `tools/estado.sh`. O que o gate cobra não se escreve no método: a mensagem de erro ensina.

Não há histórico, diário, relatório nem fila de resíduos: o git guarda. Bug relatado pelo operador vai para [Bugs](docs/ROADMAP.md#bugs).

### Mapa documental
#### Método, máquina e roadmap

- [Protocolo](docs/PROTOCOLO-AGENTES.md) (≤205), [ambiente](docs/AMBIENTE.md) (≤60), [roadmap](docs/ROADMAP.md) (≤130).

#### Guias

- [web](docs/guias/web.md) (≤220), [sistema](docs/guias/sistema.md) (≤105), [desenho](docs/guias/render.md) (≤225), [sombra](docs/guias/sombra.md) (≤85), [medição](docs/guias/medicao.md) (≤180), [mundo](docs/guias/mundo.md) (≤230), [rios e chuva](docs/guias/rios.md) (≤220), [água na tela](docs/guias/agua.md) (≤290), [beira](docs/guias/beira.md) (≤160), [clima, vento e fogo](docs/guias/clima.md) (≤350), [flora](docs/guias/flora.md) (≤290), [árvores](docs/guias/arvores.md) (≤125), [criatura e comandos](docs/guias/criatura.md) (≤250), [câmera](docs/guias/camera.md) (≤80), [fauna](docs/guias/fauna.md) (≤280), [arte, modelos e som](docs/guias/arte.md) (≤215).
- [golpes do corpo](docs/guias/golpes.md) (≤90), [força do corpo](docs/guias/forca.md) (≤70), [pedra solta](docs/guias/pedras.md) (≤50), [percepção e camuflagem](docs/guias/percepcao.md) (≤45), [desvio na corrida](docs/guias/desvio.md) (≤50), [peso do corpo](docs/guias/peso.md) (≤60), [elemento do animal](docs/guias/elemento.md) (≤45).

#### Conceito

- [Índice e Estacionamento](docs/conceito/README.md) (≤80), [núcleo do jogo](docs/conceito/nucleo.md) (≤160), [habilidades](docs/conceito/habilidades.md) (≤250), [combate, builds e raros](docs/conceito/combate.md) (≤80), [coop e live service](docs/conceito/online.md) (≤50), [controles](docs/conceito/controles.md) (≤60), [desafios](docs/conceito/desafios.md) (≤120), [narrativa](docs/conceito/narrativa.md) (≤80), [ecossistema](docs/conceito/ecossistema.md) (≤40), [biomas](docs/conceito/biomas.md) (≤80), [montanha](docs/conceito/montanha.md) (≤420), [estilo visual](docs/conceito/estilo.md) (≤90), [ideias](docs/conceito/ideias.md) (≤80), [mundo reativo](docs/conceito/mundo-reativo.md) (≤90).

#### Estudos abertos

- [Biomas que faltam](docs/estudos/liberdade-biomas/README.md) (≤220), [desempenho no navegador](docs/estudos/desempenho-navegador/README.md) (≤200), [S20 FE a 30 quadros](docs/estudos/s20fe-30/README.md) (≤200), [medição confiável](docs/estudos/medicao-confiavel/README.md) (≤80), [reaproveitamento](docs/estudos/reaproveitamento/README.md) (≤200), [cena e copas](docs/estudos/cena-e-copas/README.md) (≤140).
