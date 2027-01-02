# Sistema — o formato do código do jogo

Como um sistema novo entra sem mexer nos outros. Os de antes do formato ainda moram no `main.ts` ([como passam](#migrar-um-sistema-antigo)); já estão nele o [chão](../../web/src/sistemas/chao.ts), a [criatura](../../web/src/sistemas/criatura.ts), a [câmera](../../web/src/sistemas/camera.ts), o [caminho](../../web/src/sistemas/caminho.ts), a [entrada](../../web/src/sistemas/entrada.ts), a [silhueta](../../web/src/sistemas/silhueta.ts), as [pegadas](../../web/src/sistemas/pegadas.ts), o [vento](../../web/src/sistemas/vento.ts), o [fogo](../../web/src/sistemas/fogo.ts), o [corte](../../web/src/sistemas/corte.ts), a [chama](../../web/src/sistemas/chama.ts), o [que está solto na terra](../../web/src/sistemas/terra_solta.ts) e o [que o vento leva](../../web/src/sistemas/no_ar.ts).

Arquivos: `nucleo.ts`, `sistemas/tipos.ts`, `sistemas/lista.ts`, `sistemas/chao.ts`

Os [tipos](../../web/src/sistemas/tipos.ts) descrevem o quadro, os avisos, as faces e o `jogo`; o [núcleo](../../web/src/nucleo.ts) monta o `jogo`, entrega os avisos e marca o tempo de cada fase e etapa; a [lista](../../web/src/sistemas/lista.ts) cria e chama.

## Formato

Até três arquivos: a regra pura em `web/src/sim/`, o desenho em `*_view.ts` e a **ligação**, `web/src/sistemas/<nome>.ts`. Um sistema é um estado e um ritmo, não um assunto (a água são três: grade, contato e desenho).

```ts
export function criarFlores(jogo: Pick<Jogo, 'janela' | 'chao'>) {
  const alturas = new Map<string, number>();   // o estado: ninguém de fora alcança
  return {
    mudou: { janela: () => alturas.clear(), relevo: (a) => { /* … */ }, salto: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso' },
    passo(q: Quadro): void { /* … */ },
  } satisfies Sistema & FaceDasFlores & Record<string, unknown>;   // retorno anotado recusaria `passo`
}
```

- **`mudou` é obrigatório**, com uma resposta por aviso: `janela` (trocou), `salto` (ela apareceu em outro lugar), `relevo`, `queimada` (e rebrota), `copas`, `lajes`. A resposta é uma função ou um destes motivos: `'não o afeta'` (também para quem avisa) ou `'relê a cada uso'`.
- **Só quem precisa:** `preparar(em)` (a parte dele na janela seguinte), `rebase` (quem guarda px locais), `tela` (tamanho e MODO, sempre antes de `aquecer` e de os alvos do `pipeline` mudarem de tamanho), `aquecer(raiz)` (compila o desenho: boot, chunk novo, troca de MODO).
  O `preparar` vem antes da troca ou, na feita às pressas, no quadro dela. O momento do `save` ainda não existe: nasce com quem o migrar.
- **O que os outros perguntam e pedem** é uma interface escrita à mão nos tipos, e `jogo` só mostra ela. `ReturnType` da fábrica fecha em círculo quando dois sistemas se leem. Botão de ⚙ é pedido também: fica na face, em `testes`, e o `main.ts` o liga.
- **A fábrica nasce antes do mundo:** na hora, só usa o que é da casca (`palco`, `pipeline`, `medicao`); o resto lê de `jogo` dentro das funções. Não desestruturar `jogo` nem `jogo.janela` na fábrica, nem copiar com `{ ...jogo }`: a referência envelhece.
- Mais de 10 campos no `Pick` é sinal de dois estados juntos. Se um pedaço lê no quadro o que o outro escreveu, fica inteiro, e o arquivo diz por quê.

## Lista e quadro

A lista só cria e chama; cada sistema fica no nome da fábrica (`const flores = criarFlores(jogo)`).

**Sistema novo:** o arquivo dele, a linha em que nasce, o nome em `sistemas` (sem ele não ouve avisos), a linha do quadro e, se outro o pergunta ou há botão em ⚙, a face em `Nascidos`.
O `main.ts` só liga esse botão e o pedido a dono ainda no central; guarda relógio, decisão do gesto, saídas antecipadas, render e fim da medição.

- **Nascer:** todos quando a página carrega, e logo a primeira `tela`, ainda sem mundo; com o mapa pronto, `preparar`, a cena, o aviso `copas`, `tela` de novo, `aquecer`. A ordem da lista é a de `preparar` e a de ouvir os avisos.
- **O quadro:** uma chamada por linha, com `fase(F.x)` e `etapa(E.y)` entre elas, sem condição, conta nem estado. O que só vale no quadro vai por argumento (`const fatos = criatura.fatos()`): fora de ordem, não compila.
  A ordem inteira está também em `tests/ordem_do_quadro.test.ts`, que cobra linha por linha: a nova entra nos dois.
- **O que ainda é do central** chega à lista em `r`, pelo dono que vai ter (`r.agua.passo(q)`; `linhasDoCentral`), e ao `jogo` já na forma dele (`partesDoCentral`). Migrar troca essas linhas; quem lê não muda.
- **`q`** é um objeto só, reescrito, que ninguém guarda: `real` (s), `dt` (com a câmera lenta), `tempo` (soma de `dt`), `calendario` (segundos dele no quadro, nunca negativos) e `agora` (relógio do navegador).

## Dono único

- Só o sistema muda o próprio estado. Os outros **perguntam** (`fogo.queimando(x, z)`) ou **pedem** (`fauna.abalar(tipo, x, z)`), em metros de mundo: célula e px envelhecem na troca de janela. Pedido cuja resposta decide a linha seguinte se faz na hora (o golpe que atordoa).
- **O pedido fica na fila do dono.** Se outros a leem (o abalo), ele a esvazia depois do último leitor; se só ele a lê, no começo do passo dele. Nunca no fim do quadro.
- **Quem muda o mundo avisa** por `jogo.avisar.<tipo>(dado)`. Todos ouvem; aviso feito dentro de aviso espera o atual acabar. **A resposta** copia os números e não guarda o aviso, que prenderia a janela velha na memória.
- **Na troca de janela:** `rebase` de todos, a janela nova no lugar, `janela` de todos e só então `salto`. As copas vêm depois, quase sempre num quadro seguinte.
- **`jogo.janela`** é o que troca junto (origem, mapa, mundo, superfície, água); refaz-se da semente e nunca vai ao save. A grade do fogo é só dele: ele a troca ao ouvir `janela`. **`jogo.mudancas`** é o que o jogo fez ao mundo (hoje, só os selos do relevo), em metros, e vai ao save.
- **`jogo.chao`:** cada pergunta tem nome e uma resposta só (o que se vê, o leito, a lâmina, onde o corpo se sustenta). O mesmo assunto com outro número é outra pergunta: juntar as duas é mudar o jogo.
- **Corpos:** não escrever nada novo que suponha um corpo só; o fato e a vista dizem de quem são, e o que se guarda de um corpo de um quadro ao outro fica junto num objeto, um por corpo (`CorpoView`, em [`corpo_view.ts`](../../web/src/corpo_view.ts)).
  Ainda são de um corpo só: o terreno, posto só em `criatura.nascer`; a água que o corpo sente (`profNado`, em `chao.ts`); e `pegadas.passo`, que marca, desbota e desenha de uma vez.

## Migrar um sistema antigo

O que ainda mora no central passa ao formato quando um item do jogo o refizer, não como obra à parte (operador). O `hidrografia.ts` não se divide: os bugs da água não têm causa comum, e nenhum pede isso.

- **Mover, depois mudar:** o bloco vira função no lugar onde está e só então muda de arquivo; nome e ordem mudam em outro lote. O teste que lê o texto do trecho vira antes teste de comportamento, verde no código velho.
- **O `jogo` é um objeto só**, de leitura viva, feito dentro de uma função do `main.ts`: no topo, cada campo contaria no CENTRAL. O que o central guarda não ouve avisos; quem migra passa a ouvir.
- **No guardião** (`tools/padrao.mjs`): a parte de `jogo` que ganha dono entra em `DONO_DA_PARTE`; o sistema da tela, do save ou da medição, em `DONOS_DA_PAGINA`. A `janela.mundo` é do chão.
- **Conta do chão:** na pasta não há dívida de MUNDO, então se pergunta a `jogo.chao`; a pergunta que falta nasce no `chao.ts`. Quem importa a conta hoje: `node tools/codigo.mjs --divida MUNDO`.
- **O chão que falta:** em `mundo_chunks.ts` fica a janela (luz, materiais, troca e boot). O de cada chunk já saiu: `montagem_chunk.ts`, `cache_chunks.ts`, `chunks_refeitos.ts`, `passo_chunks.ts`, `fila_descarte.ts`.
- **A água escreve na grama:** a cheia, as ondas e os toques do que boia são uniformes dela.
- **Atrasos de um quadro que ficam:** o fogo lê água, tiros e janela deste quadro, e clima, vento, neve e câmera do anterior; o abalo de cratera e fogo chega aos bichos no quadro seguinte.
- **Prova de jogo igual:** dois builds no mesmo navegador, relógio e sorteio fixos, comparando quadro a quadro o que vai à placa de vídeo e o estado do corpo.
  - É cega a quase toda troca de linhas vizinhas: pede roteiro rico e um teste que trave a ordem. Depois de uma cratera ela varia sozinha se não esperar 400 ms de silêncio do Worker (a do rascunho espera 80: pedir 400).
- **Rascunhos**, em ramos que não vão ao `main`: `claude/organizacao-1-papel`, pasta `prototipo/` do estudo de então: a prova, em `igual/`; fogo, água e fauna no formato, em `papel_v2/`, com o que o papel ensinou.
  Em `claude/organizacao-4e-rascunhos`, `regua/`: quantos arquivos um conteúdo novo toca.

## Conteúdo é dado

- **Animal:** um bloco em `dados/` e as peças dele (instinto e golpes na simulação; forma e voz no desenho), com uma linha em cada índice `Record<Codigo, …>`. `Codigo` sai do dado (`keyof typeof`), não de lista à mão: bloco sem peça não compila. A microfauna e o cenário vivo ainda têm lista à mão.
  O bloco pede ainda um teste dos campos: a conversão do JSON não acusa.
- **Habilidade:** código próprio, fora do animal. A regra recebe porte e posição de quem usa, nunca a espécie, e pede aos donos; o efeito visual só lê.
- O sistema pergunta por uma qualidade (voa, nada), não pelo nome do bicho.

## Guardião

Roda em `node tools/codigo.mjs`. **A dívida herdada só desce:** ele conta cada regra agora, na última versão estável e no ponto do `main` de onde o lote saiu, e reprova o total que subiu. `--divida REGRA` lista onde ela está.

| regra | o que conta |
|---|---|
| CENTRAL | no topo do `main.ts`: nome, campo de objeto e instrução solta; e o teto de linhas de código (`CENTRAL_LINHAS`, que também só desce: regra TETO) |
| ESTADO | no topo de outro arquivo fora da simulação, `let` e objeto ou lista que ele muda; e escrita em `window` |
| DONO | escrita em campo de objeto importado, também por apelido |
| CICLO, LEQUE | importação de valor que fecha círculo; arquivo que importa mais de 30 do jogo |
| ESPECIE, TESTE | comparação com nome de bicho, ou lista deles para comparar; título ou arquivo de `web/tests` com código de lote |
| MUNDO | conta por ponto de altura, leito, lâmina ou borda da água (`CONTAS_DO_CHAO`) importada fora do `chao.ts` e da simulação: ela é só um pedaço da resposta (falta a cratera, a poça ou a laje). Na pasta dos sistemas, sem dívida. A que o jogo não desmente (serra, clareira), qualquer um importa |
| TELA | na pasta dos sistemas, sem dívida: quem, além da entrada (`DONOS_DA_PAGINA`), fala com a página do navegador: ouvir, procurar, medir, guardar |
| SISTEMA | na pasta dos sistemas, sem dívida: cada arquivo exporta a sua fábrica `criar<Nome>` (ou só tipos), nada de estado no topo, outro sistema só por `import type`, nenhuma escrita na parte alheia de `jogo` (`DONO_DA_PARTE`), momento que ninguém chama, lista que decide |

- **Subir** é decisão do operador: `Divida-sobe: REGRA n motivo` numa linha do commit, com o motivo em três palavras ou mais. Para consertar defeito a sessão pode, e diz no relatório. O que um `git revert` devolve só avisa.
- **Não vê** (é da [revisão](../PROTOCOLO-AGENTES.md#revisar), pergunta 8): estado num `Map`, num `new` ou num objeto `_x` do topo, método que muda chamado por quem não é dono, objeto passado a uma função que escreve ou guardado depois num `let`, tabela `{ peixe: true }`,
  conta do chão embrulhada, fora de `CONTAS_DO_CHAO` ou tirada de lá, novo uso da que o arquivo já importa, ouvinte da página num arquivo que o sistema importa, recado por evento ou `localStorage` fora da pasta, ordem errada dentro do quadro.

## Conferir

`node --test tools/padrao.test.mjs` tem um caso errado e um certo de cada regra.
Os testes `nucleo` e `ordem_do_quadro` provam avisos, momentos e ordem; `sistema_chao`, `sistema_criatura`, `sistema_camera` e `sistema_entrada`, os donos.
Clone raso não alcança a versão estável: o guardião para e diz o comando.
