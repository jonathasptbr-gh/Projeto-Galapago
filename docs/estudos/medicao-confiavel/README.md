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

- **FPS sem limite** como número principal: o jogo solto da tela satura o aparelho, e o regulador sobe o relógio sozinho.
- **Pior caso por tipo de peso**, num mapa só, com a cena conferida a cada visita.
- **Rodadas em ordens diferentes** e a margem tirada do que sobra depois de separar a estação da rodada: o calor de cada rodada sai da conta e aparece à parte.

## O que falta

Cada etapa se publica sozinha. A ordem é a sugerida.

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
