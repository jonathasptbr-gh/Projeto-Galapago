# Medição confiável: o que os testes do aparelho ainda não respondem

Estado: aberto
Destino: o operador aprova cada etapa; a aprovada vira linha do [roadmap](../../ROADMAP.md), e o que fica pronto vai à [medição](../../guias/medicao.md).

O operador pediu dois testes (27/12): o longo, que imita a jogatina, e o de estresse, que serve à otimização, os dois confiáveis e detalhados. O longo é o MAPA DE TESTES. O de estresse existe: o [MAPA DE ESTRESSE](../../guias/medicao.md#fps-real-sem-limite). Este estudo guarda o que a pesquisa achou e o que falta.

**Como ler a prova:** *fonte* é o que a documentação e os artigos dizem; *contado* é contagem no contêiner; *aparelho* é medida do S24 Ultra. Nada daqui foi medido no aparelho depois da pesquisa: a ordem das etapas é palpite informado.

## Por que os números de hoje enganam

- **O aparelho segura o relógio de propósito** (*fonte*): o regulador mantém a CPU perto de 80% de uso e a GPU perto de 87%. Com o jogo preso em 60, os milissegundos medidos dizem onde o regulador parou, não quanto o aparelho aguenta.
- **Ler um pixel mede a fila, não o desenho** (*fonte*): o tempo até o `readPixels` voltar é a latência de ponta a ponta. O FPS potencial depende dele.
- **Esconder uma parte da cena é a pior forma de saber quanto ela custa** (*fonte*): na GPU em blocos do Adreno, tirar um objeto muda o que os outros pintam. É o que o TESTE DE GPU faz, e por isso as etapas somam só 15 a 40% do quadro (*aparelho*).
- **O calor tira até metade** (*fonte*: 41 a 53% em 20 min no S24 Ultra): uma rodada só não separa a mudança do aquecimento. Tocar na tela acelera a CPU por uns 2 s.
- **O lugar mudava com o caminho** (*contado*): a mesma estação desenhava até 30 chamadas a menos na sombra conforme o lugar de onde se chegava. A janela agora cai sempre no mesmo ponto.

## O que já vale

- **FPS sem limite, com o aparelho quente** (operador, 27/12): uma rodada fria, o aquecimento até a carga fixa da GPU parar, e cada visita medida até firmar. Solto da tela, o jogo não leva a GPU ao relógio cheio, ao contrário do que a pesquisa prometia ([a primeira rodada](#a-primeira-rodada-no-s24)).
- **Pior caso por tipo de peso**, num mapa só, com a cena conferida a cada visita.
- **Rodadas em ordens diferentes** e a margem tirada do que sobra depois de separar a estação da rodada: o calor de cada rodada sai da conta e aparece à parte.

## A primeira rodada no S24

MAPA DE ESTRESSE de 27/12 (*aparelho*, fora do carregador, bateria de 100 a 96%): 28 visitas em 11 minutos, nenhuma cena errada, e as contagens de cada estação iguais nas 4 rodadas (1%).

| estação | FPS sem limite, rodada 1 → 4 | a CPU trabalha (ms por quadro) | espera a GPU |
|---|---|---|---|
| sombra | 89 → 63 | 8,6 → 12,4 | 12 a 19% |
| grama e copas | 144 → 78 | 4,6 → 6,7 | 29 a 42% |
| tudo junto | 130 → 79 | 5,7 → 8,6 | 15 a 27% |
| montanha | 118 → 90 | 6,2 → 8,2 | 18 a 21% |
| noite | 143 → 90 | 5,1 → 7,1 | 21 a 31% |
| lago | 135 → 94 | 5,4 → 7,7 | 19 a 24% |
| incêndio | 134 → 111 | 5,6 → 7,7 | 9 a 20% |

- **A margem saiu ±11%** (cada visita varia 10,5%): serve para ordenar o pior, não para ver uma otimização de 5%.
- **O calor tirou 32% em 11 minutos** (cada rodada contra a primeira: −17%, −27%, −32%). O próprio teste esquenta o aparelho.
- **O relógio da GPU anda em degraus.** A carga fixa, de 9 ms no pleno, levou de 10 a 15 ms na primeira rodada e parou em 21,4 ms (42% do pleno) em 5 das 7 visitas da última. O degrau troca no meio da visita, e a conta por rodada não o tira.
- **No degrau de baixo o número repete:** as visitas inteiras a 42% deram trechos a 0,1 a 5% um do outro, e a mata, 77,0 e 78,4 em duas rodadas.
- **A CPU faz a maior parte do quadro:** de 54 a 81% do tempo é trabalho da thread do jogo, e de 9 a 42%, espera pela GPU. Tirar todo o custo da GPU daria de +10% a +70%; o resto é CPU. O rótulo "quem limita: GPU" sai em toda visita (basta esperar 5%) e não informa.
- **A sombra é o pior caso, e é de CPU:** 357 chamadas, a sombra refeita em todo quadro, e o maior trabalho por quadro. Quente, 63 FPS.
- **Dividir pelo relógio não salvou:** quadro sobre a carga fixa da GPU zera o efeito do calor (0, +2, −3, −3%), mas o ruído fica em 9 a 10%, porque o quadro mistura CPU e GPU. As sondas de hoje são piores que o FPS: a rajada da GPU varia 14 a 20%, e a carga fixa da CPU, uma amostra só, de 2 a 8 ms.
- **Não se sabe** se os 60% do relógio na primeira visita, com o aparelho frio, são calor da carga da bateria ou escolha do regulador.

## O que falta

Cada etapa se publica sozinha. A ordem é a sugerida.

0. **Conferir a medida quente no S24.** O operador quer enxergar 10% entre o antes e o depois: a margem de cada estação tem de ficar perto de ±5%. Se ficar bem abaixo, o teste cai de 4 para 2 rodadas (de ~15 para ~10 min); se o aquecimento não firmar, os tempos dele mudam no JSON.
1. **Antes e depois, com veredito.** Hoje a margem vale dentro de uma rodada do teste; entre duas sessões, não se sabe.
   - Rodar duas vezes sem mudar nada (teste A/A), para achar o ruído entre sessões.
   - As cargas fixas da GPU e da CPU como porteiro: rodada com o aparelho em outro estado não se compara.
   - A tela diz **mudou**, **igual** ou **não dá para saber**. *Decisão do operador:* a diferença que importa (sugestão: 3%).
2. **Dono para o quadro inteiro**, no lugar de esconder partes. Responde aos 60 a 85% sem dono.
   - Desenhar cada alvo (cena, sombra, espelho, água) em tamanhos diferentes e ver quanto o tempo muda.
   - Um alvo de 1 pixel separa o que é vértice do que é pixel; o desenho sem GPU separa a CPU.
   - Nas estações do estresse, em blocos alternados.
3. **FPS de quebra.** Subir uma carga fixa até os 60 quebrarem: diz a folga real com a tela ligada, que o FPS sem limite não diz.
4. **Travadas no teste longo.** O MAPA DE TESTES passa a dizer a fluidez: quadros acima de 16,7 e de 33,3 ms, travadas acima de 50 ms, o pior segundo, e a queda pelo calor ao longo dos 10 minutos. *Decisão do operador:* os limites que reprovam.
5. **Cronômetro da GPU.** O Chrome tem um, atrás de uma opção (`chrome://flags/#enable-webgl-developer-extensions`). Se ela funcionar no S24, cada passe ganha o tempo exato e a etapa 2 fica mais simples. *Depende do operador:* abrir esse endereço no Chrome do celular e dizer se a opção existe.

## O que não se sabe

- Se a opção do cronômetro existe no Chrome do S24 (a prova que há é de um Pixel 6).
- Quanto do ruído entre sessões é o perfil de desempenho da Samsung, que também vale para o Chrome.
- Se as 7 estações são mesmo as piores no aparelho: saíram de contagem (chamadas, triângulos, camadas por pixel) e da rodada do S24 nos mesmos lugares. A primeira rodada do estresse no aparelho responde, e trocar uma estação é mudar uma linha do JSON.
- O fogo varia de uma rodada para outra (de 18 a 90 focos acesos, *contado*): as duas estações com fogo devem sair com mais ruído que as outras.
