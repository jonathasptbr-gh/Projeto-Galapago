# Medição confiável: o que os testes do aparelho ainda não respondem

Estado: aberto
Destino: o operador aprova cada etapa; a aprovada vira linha do [roadmap](../../ROADMAP.md), e o que fica pronto vai à [medição](../../guias/medicao.md).

O operador quer dois testes (27/12): o [TESTE GERAL](../../guias/medicao.md#teste-geral), da qualidade da jogatina, e o [TESTE DE LIMITES](../../guias/medicao.md#teste-de-limites), do peso do jogo no aparelho. Os dois existem. Este estudo guarda o que a pesquisa e o aparelho já disseram e o que falta.

**Como ler a prova:** *fonte* é o que a documentação e os artigos dizem; *contado* é contagem no contêiner; *aparelho* é medida do S24 Ultra. A ordem do que falta é palpite informado.

## Por que os números de hoje enganam

- **O aparelho segura o relógio de propósito** (*fonte*): o regulador mantém a CPU perto de 80% de uso e a GPU perto de 87%. Com o jogo preso em 60, os milissegundos medidos dizem onde o regulador parou, não quanto o aparelho aguenta.
- **Ler um pixel mede a fila, não o desenho** (*fonte*): o tempo até o `readPixels` voltar é a latência de ponta a ponta. Por isso o FPS potencial saiu dos dois testes.
- **Esconder uma parte da cena é a pior forma de saber quanto ela custa** (*fonte*): na GPU em blocos do Adreno, tirar um objeto muda o que os outros pintam. É o que as etapas da GPU fazem, e por isso as etapas somam só 15 a 40% do quadro (*aparelho*).
- **O calor tira até metade** (*fonte*: 41 a 53% em 20 min no S24 Ultra): uma rodada só não separa a mudança do aquecimento. Tocar na tela acelera a CPU por uns 2 s.
- **O lugar mudava com o caminho** (*contado*): a mesma estação desenhava até 30 chamadas a menos na sombra conforme o lugar de onde se chegava. A janela agora cai sempre no mesmo ponto.

## O que já vale

- **FPS sem limite, com o aparelho quente** (operador, 27/12): o aquecimento até a carga fixa da GPU parar, e cada visita medida até firmar, no mesmo degrau do relógio. Solto da tela, o jogo não leva a GPU ao relógio cheio, ao contrário do que a pesquisa prometia ([modo normal](#no-modo-normal)).
- **Pior caso por tipo de peso**, num mapa só, com a cena conferida a cada visita.
- **Rodadas em ordens diferentes** e a margem tirada do que sobra depois de separar a estação da rodada: o calor de cada rodada sai da conta e aparece à parte.

## Em economia de energia

É o modo em que a meta vale (operador). Os números são do teste antigo, de 4 rodadas quentes, feito duas vezes com ~30 min entre uma e outra, sem mudar o jogo (*aparelho*, S24 Ultra):

| caso | FPS sem limite, 1ª vez | 2ª vez |
|---|---|---|
| sombra | 59,1 | 57,5 |
| grama e copas | 65,3 | 65,1 |
| tudo junto | 68,7 | 68,6 |
| montanha | 77,3 | 73,7 |
| noite | 77,0 | 76,8 |
| lago | 78,3 | 77,7 |
| incêndio | 88,2 | 86,4 |

- **Três casos abaixo da meta de 75:** sombra, copas e tudo junto. A montanha fica na linha.
- **O aquecimento é curto:** em ~15 s a GPU cai a 0,37 do relógio pleno e fica ali. Por isso ele espera ao menos 50 s, e não 120.
- **No mesmo degrau o número repete:** entre as duas vezes, menos de 1% nos casos que mais esperam a GPU e até ~2,7% nos outros (sombra, incêndio, montanha).
- **Fora do degrau é que ele erra:** 2 das 56 visitas, as duas na montanha, pegaram a GPU em 0,55 e 0,43, e fizeram quase toda a margem (±3,4% e ±1,9%; sem a montanha, ±0,8%). Com 2 rodadas isso pesaria o dobro: a visita agora espera o degrau, e a tela avisa se ele não vem.
- **A passada fria não se compara:** variou até 14% entre as duas vezes. Saiu do teste.

## No modo normal

Outro teste de 27/12, com o aparelho na capacidade máxima e a primeira rodada fria. **Não se compara com a tabela de cima.** O que vale guardar:

- **A CPU faz a maior parte do quadro:** de 54 a 81% do tempo é trabalho da thread do jogo, e de 9 a 42%, espera pela GPU.
- **A sombra é o pior caso, e é de CPU:** 357 chamadas, a sombra refeita em todo quadro, e o maior trabalho por quadro.
- **O relógio da GPU anda em degraus,** com a troca no meio da visita: na última rodada, 5 das 7 já estavam a 42% do pleno, e o FPS caía a cada rodada. Ali a margem foi de ±11%.
- **Dividir pelo relógio não salvou:** zera o efeito do calor, mas o ruído fica em 9 a 10%, porque o quadro mistura CPU e GPU.

## O que falta

Cada etapa se publica sozinha. A ordem é a sugerida.

0. **Conferir as 2 rodadas no S24, em economia de energia.** O operador quer enxergar 10% entre o antes e o depois; abaixo de 5% não se confia. Se a margem passar de ±5%, ou se o aquecimento não firmar em ~50 s, mudam os números do JSON.
1. **Antes e depois, com veredito.** O ruído entre dois testes seguidos está na [tabela](#em-economia-de-energia); entre dias e temperaturas diferentes, não se sabe.
   - As cargas fixas da GPU e da CPU como porteiro: rodada com o aparelho em outro estado não se compara.
   - A tela diz **mudou**, **igual** ou **não dá para saber**. *Decisão do operador:* a diferença que importa (sugestão: 3%).
2. **Dono para o quadro inteiro**, no lugar de esconder partes. Responde aos 60 a 85% sem dono.
   - Desenhar cada alvo (cena, sombra, espelho, água) em tamanhos diferentes e ver quanto o tempo muda.
   - Um alvo de 1 pixel separa o que é vértice do que é pixel; o desenho sem GPU separa a CPU.
   - Nos casos do TESTE DE LIMITES, em blocos alternados.
3. **FPS de quebra.** Subir uma carga fixa até os 60 quebrarem: diz a folga real com a tela ligada, que o FPS sem limite não diz.
4. **Uma nota no TESTE GERAL.** Ele já diz se segurou, os quadros perdidos e as travadas; falta o que reprova uma versão. *Decisão do operador:* os limites.
5. **Cronômetro da GPU.** O Chrome tem um, atrás de uma opção (`chrome://flags/#enable-webgl-developer-extensions`). Se ela funcionar no S24, cada passe ganha o tempo exato e a etapa 2 fica mais simples. *Depende do operador:* abrir esse endereço no Chrome do celular e dizer se a opção existe.

## O que não se sabe

- Se a opção do cronômetro existe no Chrome do S24 (a prova que há é de um Pixel 6).
- Quanto do ruído entre sessões é o perfil de desempenho da Samsung, que também vale para o Chrome.
- Se as 7 estações são mesmo as piores no aparelho: saíram de contagem (chamadas, triângulos, camadas por pixel) e de medidas do S24 nos mesmos lugares. Trocar uma é mudar uma linha do JSON.
- O fogo varia de uma rodada para outra (de 18 a 90 focos acesos, *contado*): as duas estações com fogo devem sair com mais ruído que as outras.
