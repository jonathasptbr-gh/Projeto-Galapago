# Água em resolução menor, com a borda no pixel cheio

Estado: aberto
Destino: o operador aprova a imagem e o teste no aparelho; aprovado, vira linha do [roadmap](../../ROADMAP.md), e o aprendido vai à [água](../../guias/agua.md) e ao [desenho](../../guias/render.md).

A água é o que mais pesa no S20 FE ([estudo dele](../s20fe-30/README.md)). Aqui ela é desenhada com menos pixels e ampliada; o resto da cena fica em 720p. O protótipo roda, fora do jogo: [`agua_meia.mjs`](../../../web/bench/agua_meia.mjs).

**Como ler a prova:** as palavras são as do estudo do S20 FE.

- *Aparelho:* medido no S20 FE, naquele estudo. Nada deste foi medido em aparelho.
- *Contado:* pixels e peso das contas, no quadro de verdade do MAPA, em 720 × 1444.
- *Conta:* milissegundos tirados do contado, pelos preços daquele estudo. É estimativa.
- *Suposição:* sem prova ainda.

## Em cinco frases

1. Em 1/2, a borda contra margem, pedra, planta, criatura, cachoeira e corredeira continua no pixel cheio, sem degrau nem halo. *Visto nas imagens.*
2. O que amolece é o miolo: a linha fina de espuma, a rede de luz e o contorno do reflexo. O fundo, visto através da água, segue nítido.
3. A água passa a rodar em 26 a 36 % dos pixels de hoje. *Contado.*
4. Isso daria 12 a 26 ms a menos em rajada, já com o custo da montagem. *Conta.*
5. Recomendação: **seguir com 1/2**, mas medir no aparelho antes de pôr no jogo.

## As imagens

À esquerda, hoje; à direita, 1/2. É o mesmo quadro parado, no tamanho do S20 FE.

- [Lago](lago.webp), [vagalumes](vagalumes.webp), [margem na tempestade](margem.webp) e [alto da montanha](alto.webp).
- [As bordas, ampliadas 3 vezes](bordas.webp): margem, pedra, planta, criatura na água, boca da cachoeira e corredeira, em hoje, 2/3, 1/2 e 1/3.

| pixels que mudam (de 1.039.680) | 2/3 | 1/2 | 1/3 |
|---|---|---|---|
| lago: mais de 8 níveis em 255 | 9.257 | 17.919 | 32.853 |
| lago: mais de 24 | 207 | 362 | 1.803 |
| alto: mais de 8 | 7.207 | 12.208 | 20.622 |
| pedras: mais de 8 | 7.979 | 12.090 | 18.214 |
| corredeira: mais de 8 | 7.463 | 13.678 | 23.272 |
| margem: mais de 8 | 367 | 626 | 1.336 |
| vagalumes: mais de 8 | 1.449 | 1.788 | 4.781 |

- **2/3** quase não se distingue de hoje. **1/2** amolece e clareia as linhas finas; na corredeira, os riscos da água viram borrão. **1/3** já mostra degrau nos riscos da corredeira, na espuma e no reflexo da criatura, justamente o que o operador recusou.
- **O controle:** em 1/1, com a montagem inteira, 1.483 pixels do lago passam de 8 níveis e 45 de 24. É o arredondamento das cores guardadas no caminho; nos vagalumes, ele é quase toda a diferença.
- **Também conferido em 1/2:** a câmera próxima, em perspectiva, e a meia cheia, quando a água do rio e a da cheia se misturam.

## Como funciona

A cor da água de hoje é uma soma: a parte que é só dela, mais o fundo filtrado por ela (`A + K × fundo`). Só essa última conta precisa do fundo.

1. **`agua_prof`:** a profundidade da cena vai para o alvo menor. Cada pixel dele guarda a mais **longe** do bloco, para a pedra não apagar a água do lado.
2. **`agua_baixa`:** o programa inteiro da água roda no alvo menor e guarda A, K, o desvio da refração e a distância à margem, em três texturas.
3. **`agua_compor`:** a mesma malha da água se desenha outra vez em 720p, com um programa curto. Ela lê as três texturas com filtro e o fundo em 720p.

De onde vem a borda nítida:

- **Pedra, planta, criatura:** quem corta é o teste de profundidade da cena, em 720p. Não há borda a adivinhar.
- **Margem:** o que se amplia é a *distância* até a linha d'água, que é lisa; o corte se faz depois, em 720p.
- **Halo:** a cor da pedra nunca entra no alvo menor, porque o fundo fica fora dele. O pixel vazio não pesa no filtro.

Rio, lago, poça e cheia aceitam o mesmo método: é um material só, em duas versões. A folha da cachoeira é outro material e segue em 720p.

## O custo

Em rajada, com o preço de 38,8 ms por bilhão de contas na água e 8,9 no resto, que vale para `agua_compor` e `agua_prof`.

| lugar | água hoje: pixels | ms | em 1/2: pixels | ms | montagem, ms | poupa em 2/3 | **poupa em 1/2** | poupa em 1/3 |
|---|---|---|---|---|---|---|---|---|
| vagalumes | 583 mil | 36,9 | 153 mil | 10,0 | 0,4 | 19 | **26** | 32 |
| lago | 441 mil | 30,9 | 127 mil | 9,1 | 0,4 | 14 | **21** | 26 |
| alto | 300 mil | 26,0 | 83 mil | 7,3 | 0,3 | 13 | **18** | 22 |
| margem | 500 mil | 25,2 | 179 mil | 9,2 | 0,4 | 8 | **16** | 21 |
| pedras | 209 mil | 17,1 | 60 mil | 4,9 | 0,2 | 8 | **12** | 15 |

*Contado:* pixels e pesos. *Conta:* os ms.

- **Por que não cai a 25 %:** entre as moitas, o bloco que tem só um pixel de água também roda. Na margem, onde a água aparece picada, sobe a 36 %.
- **Vértices:** a malha roda duas vezes, mas tem só 3 a 6 mil vértices. Não pesa.
- **O que fica igual:** o espelho das plantas, a cópia do fundo, o reflexo do animal e a sombra.
- **Memória:** o alvo de 1/2 ocupa 4 MB.

**Fora da conta** (*suposição*): gravar três cores por pixel e trocar de alvo no meio da cena.

- Numa placa de ladrilhos a troca é cara, mas a cópia do fundo já parte a cena nesse mesmo ponto hoje.
- O passe novo entra logo depois dela, antes de a cena recomeçar; talvez não some outra parada.

### Leva a 30 quadros?

Média do quadro na tela, em ms; firme pede ~28. Tudo *conta*, com os preços da tela (36 e 5,7).

| lugar | hoje (*aparelho*) | com 1/2 | com 1/2 e os cortes 1, 3, 5 e 6 |
|---|---|---|---|
| vagalumes | 65 | 40 | 36 |
| lago | 59 | 39 | 36 |
| alto | 53 | 36 | 32 |
| pedras | 49 | 38 | 33 |
| margem | 41 | 27 | 22 |

- **Sozinha, só a margem chega.** Os outros quatro sobem de 15 a 20 quadros para uns 25 a 28.
- **Soma com o corte 2** daquele estudo (água em programa enxuto): um baixa o número de pixels, o outro baixa o preço de cada um. Os dois juntos podem levar o lago e os vagalumes à linha; nenhum leva sozinho.
- **Erro:** o preço da água vem de um ajuste a 13 tempos, com 2,6 ms de erro médio.

## O que quebrou e o contorno

- **A cópia do material perdeu a beira viva e o espelho:** o `copy` do three não leva os `defines`. É preciso copiá-los à parte.
- **Recorte e descarte da margem:** no alvo menor o descarte fica dois pixels para fora da linha d'água; senão o filtro não acha vizinho na borda.
- **Pegar um pixel de folga na profundidade** custou até 12 % a mais de água e deu a mesma imagem. Saiu.
- **Um medo que não se confirmou:** a água não está entre os opacos. Ela é transparente e não grava profundidade; a ordem dos opacos, os pré-passes e o `EqualDepth` não mudam em nada.

## Riscos

| risco | o que se sabe |
|---|---|
| **Placa de ladrilhos** | a troca de alvo e a leitura da profundidade no meio do quadro não têm preço medido. É o que pode matar a ideia |
| **Preço por pixel** | a conta supõe que ele não muda no alvo menor. O programa é o mesmo, grande |
| **Cintilação ao andar** | medida com a câmera a 1 pixel por quadro. Os pixels que mudam mais de 8 níveis sobem uns 10 mil no lago (de 24 para 34 mil) e 6 mil no alto; os de mais de 24 sobem só 5 a 11 %. Fica nas linhas finas |
| | se incomoda aos olhos, só o aparelho diz. O conserto seria prender a grade do alvo ao mundo, como o espelho já faz |
| **Refração** | o fundo é lido em 720p; só o desvio vem do alvo menor. Sem perda vista, na corredeira também. O alvo guarda desvio de até 0,8, e a onda da corredeira pede uns 0,5 (*conta*) |
| **Água que chega andando** | o protótipo só troca as malhas presentes. No jogo, o material novo tem de nascer com a malha, em cada chunk |
| **Espelho** | já é desenhado em 1/3; amolece um pouco mais |
| **Anéis, chuva e espuma** | saem do alvo menor e amolecem; na tempestade, quase não se nota |
| **Névoa da cachoeira** | lê a cópia da profundidade, que continua igual |
| **Meia cheia** | onde as duas águas se misturam, o alvo guarda a mistura delas, e não cada uma. Sem erro visto |
| **Artístico (Pixel 1/3)** | lá a cena já tem 1/9 dos pixels: pouparia ~2 ms, e o pixel grosso é o estilo. Não ligar |
| **MÉDIA e BAIXA** | sem refração a conta é outra; o protótipo só vale na ALTA, a do jogo |
| **Programas a compilar** | cinco novos no lugar de dois; compilar no boot |

## O teste no aparelho: a receita

Descrito, não construído. Entra no mesmo teste do DS46 (se a rodada dele já tiver saído, vale outra, com a etapa `agua` de régua), no [roteiro](../s20fe-30/README.md#4-o-teste-no-aparelho-a-receita) dele.

| etapa nova | o que faz | para quê |
|---|---|---|
| `agua-meia` | a água em 1/2 | o ganho de verdade |
| `agua-terco` | a água em 1/3 | se o ganho segue os pixels; não é candidata |
| `agua-troca` | a água de hoje, mais a ida e volta a um alvo de 1/2 vazio (`agua_prof` e a limpeza das três cores) | o preço só da troca de alvo; o quadro fica mais lento, com a mesma imagem |

- **Como:** levar `preparar`, de [`agua_meia.mjs`](../../../web/bench/agua_meia.mjs), para [`teste_gpu_jogo.ts`](../../../web/src/teste_gpu_jogo.ts). Ela troca o material das malhas `lago_rio` e `pocas_relevo`. A `agua-troca` pede uma entrada nova: só a limpeza do alvo e a `agua_prof`, sem trocar material.
- **Montar uma vez só:** `ligar()` e o desfazer rodam a cada bloco; `soltar()`, só no fim do teste, como já se faz com os mapas de sombra guardados. Refazer alvo e programas a cada bloco mediria a compilação, não a água.
- **Onde:** lago e vagalumes, `blocos` 32, com uns 60 s a mais de `teto_s` em cada um (*conta*, pelo ritmo daquele roteiro).
- **Também:** as três entram em `PARTE_DE` (`sim/mapa_testes.ts`); no e2e das etapas, a `agua-troca` é das que não mudam a imagem.
- **O que o teste não vê:** a cintilação, porque nele o jogo fica parado. Ela se julga andando, com a água já no jogo; o merge se reverte sozinho.
- **No S24 Ultra:** rodar também, se a escolha for levar a mudança a ele.

| no lago, `agua-meia` poupa | quer dizer | fazer |
|---|---|---|
| 12 ms ou mais | a conta vale (ela prevê 21) | pôr no jogo, em 1/2 |
| menos de 12, e `agua-troca` custa mais de 3 | a troca de alvo come o ganho | tentar o passe antes da cena, e medir de novo |
| de 5 a 12, com a troca barata | rende menos que o contado | somar com o corte 2 |
| menos de 5, com a troca barata, e `agua-terco` igual à `agua-meia` | o preço não está nos pixels | largar |

**O passe antes da cena,** a saída de reserva: nada em A, K e margem depende do fundo. A água pode ir ao alvo menor antes de tudo, como o espelho, sem trocar de alvo no meio.

- Perde o corte pela profundidade: roda de 15 a 35 % mais pixels (*contado* em 1/2, nos cinco lugares).
- Uma água atrás de outra precisa de cuidado.

## Recomendação

**Seguir com 1/2**, em dois passos: as três etapas na rodada do DS46; depois, com 12 ms ou mais no lago e o sim do operador para as imagens, pôr no jogo, na ALTA do modo Natural.

**Em que aparelho é decisão do operador.** A água fica um pouco mais mole, e o contrato diz que o S24 não perde imagem por causa do S20 FE:

- **a (recomendada):** só no S20 FE; o S24 segue com a água de hoje. São dois desenhos de água para manter;
- **b:** nos dois, se o operador gostar mais dela assim. Um desenho só.

Linha proposta para o roadmap: **Água em meia resolução** — o miolo da água em 1/2, com a borda em 720p; primeiro as etapas `agua-meia`, `agua-terco` e `agua-troca` no TESTE DE GPU, com o DS46.

## Repetir

Em `web/`, depois de `pnpm build`:

- **Imagens e diferença:** `node bench/agua_meia.mjs --estacoes lago --fatores 1.5,2,3 --saida pasta`; na corredeira, `--ir corredeira` no lugar de `--estacoes`.
- **Contagem:** `node bench/custo_fragmento.mjs --estacoes lago --pesos pesos.json --antes "$(node bench/agua_meia.mjs --codigo 2)"`. O arquivo de pesos sai como no estudo do S20 FE, com os programas do protótipo junto.
- **Limites:** a água se mexe, e a contagem varia até 15 %. Na margem, o WebGL do contêiner recusa um dos desenhos, hoje também.
- **Defeito que já existe hoje,** visto nas imagens dos dois lados: um degrau reto de tom na água, como um quadrado da grade, na `encosta` (logo acima da soleira), nos vagalumes e, mais fraco, no lago. Causa desconhecida; não vem do protótipo.
