# Sombra do sol mais barata, com a mesma cara

Estado: aberto
Destino: o operador responde às [decisões](#decisões); o escolhido vira linha do [roadmap](../../ROADMAP.md), e o aprendido vai ao [desenho](../../guias/render.md#sombra-do-sol).

O que o operador quer: baixar o custo da sombra em floresta, árvore, nascer e pôr do sol, sem perder a qualidade **percebida**. A régua é o olho, não o pixel igual.

**Como ler a prova:** *aparelho*, medido no S24 Ultra; *contado*, no contêiner, no quadro de verdade; *imagem*, foto ou sequência do jogo no contêiner; *fonte*, publicado por outro; *conta*, calculado; *suposição*, sem prova.

## Em seis frases

1. A sombra pesa porque o mapa inteiro é **refeito vezes demais**, não porque é grande: em todo quadro com o sol abaixo de ~17,5° e com folha caindo no outono, e de 15 a 60 vezes por segundo no resto do dia. *Contado e conta.*
2. A saída é refazer umas **7,5 vezes por segundo e passar de um mapa ao outro aos poucos**: a sombra anda sem salto. *Imagem.*
3. No jogo, com o shader de verdade e as mesmas leituras de hoje, ela muda de quadro a quadro no ritmo da sombra atual, na grama clara, sob galho fino e com a câmera andando. *Imagem.*
4. Deve levar o pior caso de 58 para **62 a 72 FPS**; sozinha, provavelmente não chega aos 75 da meta. *Conta.*
5. Sombra de pedra e de coisa simples em baixa resolução rende menos de 1 ms: **não vale**.
6. Reduzir pela distância não se aplica: a câmera não tem perspectiva, e tudo na tela tem o mesmo tamanho.

## O que pesa

| o quê | quanto | prova |
|---|---|---|
| FPS do caso `sombra`, em economia de energia | 59,1 e 57,5 (meta: 75) | *aparelho* |
| um mapa refeito no outono, relógio pleno | ~9 ms, um terço deles envio na CPU | *aparelho e conta* |
| parte do quadro que é sombra, só no JavaScript | 23% | *contado* |
| mapa refeito com sol baixo, ou folha caindo | todo quadro, 60 por segundo | *contado* |
| com o sol alto, copa de 18 u | 35 por segundo na primavera e no verão, 42 no outono e no inverno | *conta* |
| horas de sol baixo | 21 a 31% do dia claro | *conta* |

Duas causas diferentes, que pedem a mesma saída:

- **Sol alto:** a sombra da copa mais alta não pode atrasar mais de 1 px (`ATRASO_MAX_PX`), e numa árvore de 18 u isso vence em um ou dois quadros.
- **Sol baixo:** a regra `SOL_BAIXO` refaz sempre. Tirar só ela não poupa nada na mata: ali a copa já anda 3,5 px por quadro.

## A proposta: dois mapas que se misturam

O jogo guarda o mapa anterior e o novo. A cada ~133 ms desenha um, e nesse intervalo o peso passa do velho ao novo. Cada ponto continua com as leituras de hoje, só que repartidas entre os dois; onde a leitura é uma só (grama, folha e pedrinha do chão), um ruído fino escolhe o mapa.

A densidade de 4096, o desfoque e a copa rendada **não mudam**. A sombra fica 0,13 a 0,27 s atrás do sol, sempre igual, o que ninguém tem como ver.

### O que a imagem mostrou

Cena parada e só o sol andando, contra a sombra refeita em todo quadro. *Imagem*, 720 × 1600, 7,5 mapas por segundo, outono.

| cena | sol | mudança por quadro, mistura | na virada do mapa | salto sem mistura | erro médio: mistura; sem ela |
|---|---|---|---|---|---|
| campo, copa alta sobre grama clara | 27° | 0,99× | 1,10× | 2,2× | 0,67; 1,07 |
| beira da mata | 18° | 0,94× | 1,06× | 1,7× | 0,59; 0,94 |
| árvore sem folha | 16° | 1,01× | 1,06× | 1,7× | 0,58; 0,96 |
| campo, sol quase no chão | 8° | 0,84× | 1,26× | 1,6× | 0,53; 0,76 |
| campo, câmera andando | 27° | 1,00× | 1,01× | — | 0,67; — |

- **1,00× é o ritmo de hoje.** *Sem mistura* é o mapa parado que troca de uma vez: ele congela e dá um tranco, 7,5 vezes por segundo.
- O erro médio vai de 0 a 255: 0,6 não se vê. Nos recortes ampliados, a mistura e a de hoje não se distinguem.
- A 8° a virada ainda dá 1,26×. A causa não foi achada; é a primeira coisa a limpar na construção.
- **Falta provar:** o lobo correndo e pulando, o balanço do vento, a sombra da lua e o olho do operador no aparelho.

### Quem já faz

- **Hogwarts Legacy** congela o sol por 12 s, refaz a sombra distante um pedaço por quadro e mistura com a posição nova ([GDC 2024](https://media.gdcvault.com/gdc2024/Slides/GDC+slide+presentations/Hall_Rob_OpenWorldRendering.pdf)). *Fonte.*
- **Cyberpunk 2077** reparte a sombra distante por vários quadros ([SIGGRAPH 2021](https://history.siggraph.org/wp-content/uploads/2022/06/2021-Talks-Dybisz_Shadows-Optimizations-in-Cyberpunk-2077.pdf)); **Far Cry 5** refaz a dele a cada ~2.500 quadros ([GPU Zen 2](http://gpuzen.blogspot.com/2019/05/gpu-zen-2-parallax-corrected-cached.html)). *Fonte.*
- **Contra:** o suporte da Epic diz que repartir a sombra do sol no tempo não ficou bom nos testes deles ([fórum](https://forums.unrealengine.com/t/virtual-shadows-and-dynamic-time-of-day/2509500)). O sol aos trancos do Skyrim é queixa conhecida: é o que acontece **sem** a mistura.
- Repartir as leituras entre os dois mapas, sem ler a mais, é ideia daqui: não achei jogo que a use.

### O ganho

*Conta*, sobre os 17,2 ms do pior caso: só a CPU caindo, 62 a 74 FPS; só a GPU, 66 a 72. As duas trabalham em paralelo, e o quadro só cai se as duas caírem. Centro em ~67.

O que come parte do ganho, e por isso não prometo a divisão por oito:

- o lobo é redesenhado nos **dois** mapas em todo quadro; hoje, com sol baixo, ele vai de graça no mapa inteiro;
- a conferência da cena (quem mudou, quem saiu) custa perto do próprio desenho e tem de sair do quadro comum;
- todo material com sombra passa a receber dois mapas.

### Como construir

- **Dois mapas bastam**, sem prever o sol: desenha-se com o de agora e sobe-se o peso. O intervalo é em **tempo**, não em quadros, para o S20 FE a 30.
- **Sem repartir um mapa em fatias:** pede um terceiro e desliga os blocos 2×2. O quadro que refaz custa o que hoje se paga em todos. Só se o ritmo sair irregular no aparelho.
- **Nunca pior que hoje:** no máximo um mapa por quadro. Se a vista sai do mapa velho, o peso pula para o novo; se sai dos dois, refaz na hora. A folga do contorno (1 u) sobe para 2 a 3 u, senão a corrida anula o ganho.
- **Folha, fogo, árvore que cai e janela nova** esperam o próximo mapa e entram pela mistura. Teleporte e troca de faixa de zoom derrubam os dois.
- **Caminho de hoje** com o ACELERADOR ligado e na troca entre sol e lua.
- **Leem os dois mapas:** as duas leituras do material (`sombra_amostras.ts`), os feixes de luz (`render.ts`) e a luz da noite no vértice (`luz_dos_elementos.ts`).
- **Armadilha:** a leitura de 1 se acha pelo texto do three; trocar a de 5 antes faz a grama ler 5, sem erro.
- **Memória:** hoje, ~153 MB nas duas faixas de zoom. Dois mapas do tamanho da faixa perto, sem a cor que ninguém lê, servem todo zoom com ~143. *Conta.* Só vale se o custo seguir a área desenhada, o que o corte 1 responde.

## O que mais rende

**Corte 1, imagem idêntica (sem decisão, já liberado):** limpar só a região desenhada, em vez do mapa inteiro, e soltar a cor de 8 bits que acompanha a profundidade e ninguém lê.

- O tempo que rende é incerto: a etapa `sombra` menos `sombra-objetos` dá o teto. A memória cai ~51 MB (*conta*).
- Limpar a região antiga **e** a nova, para nunca sobrar resto velho.

**Reserva, se ainda faltar:**

- **Um buffer por janela na sombra:** num ensaio, juntar tronco, sub-bosque e rocha tirou 41 a 49% das chamadas da sombra e baixou o JavaScript dela de 1,5–1,8 para 0,8–1,0 ms (*contado*), com a mesma imagem. Primeira da fila se faltar CPU; obra grande, que mexe em fogo, cratera e árvore derrubada.
- **Miolo opaco e recorte mais leve na copa:** as copas são ~8% do mapa refeito no outono. Mexe nos furos da sombra rendada, então pede imagem.
- **Um cartão por árvore, virado para o sol:** troca a copa inteira por uma figura pronta e é o maior corte de CPU possível. Obra grande; a tentativa parecida já caiu no papel uma vez.

## O que não vale

| ideia | por quê |
|---|---|
| pedra e coisa simples em baixa resolução | tirar **de todo** tronco, sub-bosque e rocha do mapa poupou menos de 1 ms por quadro (*aparelho*); baixar a resolução rende menos ainda, e pede outro mapa |
| resolução menor longe, ou em cascatas | sem perspectiva, longe e perto têm o mesmo tamanho na tela |
| 2048 com o desfoque corrigido | recusado antes com o desfoque dobrado sem querer; corrigido, erra bem menos, mas ainda é o dobro do 3072. Fica o 4096 |
| 3072 com o desfoque corrigido | quase igual na foto (0,28% dos pixels mudam), rende ~3 ms por mapa refeito (*aparelho*). A 7,5 por segundo, isso vira ~0,4 ms por quadro |
| refazer menos vezes **sem** misturar | o tranco da tabela acima; a cada 2 quadros já dá 1,2 a 1,35× |
| corrigir a sombra velha pela altura | piorou na maioria das cenas: cada altura pede uma correção |
| máscara de sombra em meia resolução na tela | grama e folha têm detalhe do tamanho do pixel, e a borda vaza |
| sol que para mais alto no fim do dia | [abaixo](#o-sol-baixo) |

### O sol baixo

A luz já para a 5,7° do horizonte. Subir para 12° derruba a velocidade da ponta da sombra de 33 para 3,4 a 3,9 px por quadro, mas **sozinho não poupa um mapa sequer** e encurta a sombra comprida do entardecer, de 10 para 4,7 vezes a altura. 

A mistura aguentou o sol a 8° sem isso; de 8° a 5,7°, os segundos em que a ponta mais corre, não foi vista. Se aparecer defeito ali, encurta-se primeiro o intervalo entre mapas, que não muda a imagem.

## Decisões

1. **Refazer a sombra ~7,5 vezes por segundo, com a mistura.** Reabre três escolhas suas: *a cada 2 quadros parado* retirada, *sem pular quadro* e *no máximo 1 px de atraso*. A regra do 4096 fica.
   - **a)** construir, num merge que se reverte sozinho *(recomendada)*;
   - **b)** construir com intervalo menor, ~15 por segundo: ganho menor, passo menor;
   - **c)** não mexer, e a sombra fica só com o corte 1.
2. **A sombra comprida do entardecer.**
   - **a)** fica como está *(recomendada)*;
   - **b)** encurta, com a luz parando a 9° ou 12°.

Sem resposta: sai só o corte 1.

## Ordem

1. Base: o TESTE DE LIMITES novo, no S24 em economia de energia, que o roadmap já espera.
2. Corte 1, e a etapa `sombra` antes e depois.
3. A mistura, com a decisão 1: vídeo do lobo correndo e pulando antes de publicar, e o TESTE DE LIMITES depois.
4. A reserva, só com o que faltar para 75.

## Limites do estudo

- Nenhum ms novo do aparelho: os do S24 vêm de testes anteriores, e a etapa `sombra` mistura CPU e GPU. O ganho em FPS é *conta*.
- As imagens são do contêiner, sem vento, com o lobo parado e meio segundo por cena.
- Não achei estudo que diga quantas vezes por segundo a sombra precisa mudar para o olho não notar. O juiz é o operador.
