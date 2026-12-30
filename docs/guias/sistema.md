# Sistema — o formato do código do jogo

Como um sistema novo entra sem mexer nos outros. Vale para todo sistema novo; os de hoje ainda moram no `main.ts` e migram nas sessões 4 e 7 da [organização](../estudos/organizacao/README.md).

A sessão 4 cria a pasta dos sistemas e os tipos citados aqui; até lá, o que sai do central vai para um arquivo próprio em `web/src/`, com o estado fechado numa fábrica.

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
- **Só quem precisa:** `preparar(em)` (a parte dele na janela seguinte, uma etapa por quadro, só se faltar), `rebase` (quem guarda px locais), `tela` (tamanho e MODO, sempre antes de `aquecer`), `aquecer(raiz)` (compila o desenho: boot, chunk novo, troca de MODO), `save: { chave, gravar, ler }`.
- **O que os outros perguntam e pedem** é uma interface escrita à mão nos tipos, e `jogo` só mostra ela. `ReturnType` da fábrica fecha em círculo quando dois sistemas se leem. Botão de ⚙ é pedido também: sai junto, em `testes`.
- **A fábrica nasce antes do mundo:** na hora, só usa o que é da casca (cena, câmera, medição); o resto lê de `jogo` dentro das funções. Não desestruturar `jogo` nem `jogo.janela` na fábrica, nem copiar com `{ ...jogo }`: a referência envelhece.
- Mais de 10 campos no `Pick` é sinal de dois estados juntos. Se um pedaço lê no quadro o que o outro escreveu, fica inteiro, e o arquivo diz por quê (a fauna).

## Lista e quadro

A lista (`web/src/sistemas/lista.ts`) só cria e chama; cada sistema fica no nome da fábrica (`const flores = criarFlores(jogo)`). O `main.ts` guarda relógio, entrada (o gesto decide a câmera lenta), saídas antecipadas, render e o fim da medição.

- **Nascer:** primeiro a casca (tela, câmera, HUD, medição), depois o mundo, com o mapa pronto: nascem todos, `save.ler`, `preparar`, a cena, `tela`, o aviso `copas`, `aquecer`. A ordem da lista é a de `preparar` e a de ouvir os avisos.
- **O quadro:** uma chamada por linha, com `fase(F.x)` e `etapa(E.y)` entre elas, sem condição, conta nem estado. O que só vale no quadro vai por argumento (`const fatos = corpo.fatos()`): fora de ordem, não compila. A ordem entre momentos do mesmo sistema pede teste.
- **`q`** é um objeto só, reescrito, que ninguém guarda: `real` (s), `dt` (com a câmera lenta), `tempo` (soma de `dt`), `calendario` (segundos dele no quadro, sempre positivos) e `agora` (relógio do navegador).

## Dono único

- Só o sistema muda o próprio estado. Os outros **perguntam** (`fogo.queimando(x, z)`) ou **pedem** (`fogo.acender(x, z)`), em metros de mundo: célula e px envelhecem na troca de janela.
- **O pedido fica na fila do dono.** Se outros a leem (o abalo), ele a esvazia depois do último leitor; se só ele a lê, no começo do passo dele. Nunca no fim do quadro.
- Pedido cuja resposta decide a linha seguinte se faz na hora (o golpe que atordoa).
- **Quem muda o mundo avisa** por `jogo.avisar.<tipo>(dado)`. Todos ouvem; aviso feito dentro de aviso espera o atual acabar.
- **A resposta** copia os números e não guarda o aviso, que prenderia a janela velha na memória.
- **Na troca de janela:** `rebase` de todos, a janela nova no lugar, `janela` de todos e só então `salto`. As copas vêm num quadro seguinte.
- **`jogo.janela`** é o que troca junto (origem, mapa, mundo, superfície, água, fogo); refaz-se da semente e nunca vai ao save. **`jogo.mudancas`** é o que o jogo fez ao mundo, em metros, e vai ao save.
- **`jogo.chao`:** cada pergunta tem nome e uma resposta só (chão, leito, lâmina para o corpo, lâmina para os bichos, topo com laje). O mesmo assunto com outro número é outra pergunta: juntar as duas é mudar o jogo.
- **Corpos:** não escrever nada novo que suponha um corpo só; o fato diz quem e onde, e o que o sistema guarda sobre a criatura fica junto num objeto.

## Conteúdo é dado

- **Animal:** um bloco em `dados/` e as peças dele (instinto e golpes na simulação; forma e voz no desenho), com uma linha em cada índice `Record<Codigo, …>`. `Codigo` sai do dado (`keyof typeof`), não de lista à mão: bloco sem peça não compila.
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
| SISTEMA | na pasta dos sistemas, sem dívida: cada arquivo exporta a sua fábrica `criar<Nome>` (ou só tipos), nada de estado no topo, outro sistema só por `import type`, nenhuma escrita na parte alheia de `jogo` (`DONO_DA_PARTE`), momento que ninguém chama, lista que decide |

- **Subir** é decisão do operador: `Divida-sobe: REGRA n motivo` numa linha do commit, com o motivo em três palavras ou mais. Para consertar defeito a sessão pode, e diz no relatório. O que um `git revert` devolve só avisa.
- **Não vê** (é da [revisão](../PROTOCOLO-AGENTES.md#revisar), pergunta 8): estado num `Map`, num `new` ou num objeto `_x` do topo, método que muda chamado por quem não é dono, objeto passado a uma função que escreve ou guardado depois num `let`, tabela `{ peixe: true }`,
  recado por evento ou `localStorage`, ordem errada dentro do quadro.

## Conferir

`node --test tools/padrao.test.mjs` tem um caso errado e um certo de cada regra. Clone raso não alcança a versão estável: o guardião para e diz o comando.
