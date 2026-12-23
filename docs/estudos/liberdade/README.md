# Liberdade criativa: linguagem, análise e modelo de revisão

Estado: aberto
Destino: aprovado, os princípios vão ao [estilo](../../conceito/estilo.md), os níveis ao [contrato](../../../AGENTS.md) e os itens ao [roadmap](../../ROADMAP.md).

O operador quer revisar recomendações em vez de pedir cada coisa. Este estudo diz com que gosto criar, o que está fraco hoje e até onde o agente vai sozinho. Os biomas estão no [estudo irmão](../liberdade-biomas/README.md).

## Linguagem de design

Dez princípios. Se um falha, a peça não está pronta.

| # | princípio | como conferir | exemplo do jogo | erro que evita |
|---|---|---|---|---|
| 1 | **Tudo tem causa** | dizer em uma frase por que está ali | a cachoeira cai de uma laje; o rio corre no fundo do vale | água, pedra ou flor que surge do nada |
| 2 | **Nasce do lugar, não pousa nele** | base enterrada, mesma rocha do chão | na montanha, a rocha grande é a parede que sobressai | esfera solta, planta flutuando |
| 3 | **O lugar escolhe a planta** | sombra, umidade, altura e frio decidem | junco só em água lenta | samambaia no campo ao sol |
| 4 | **Zonas, não sorteio por igual** | a tela tem cheio, vazio e borda | moitas em touceiras, urze em manchas | pontilhado uniforme |
| 5 | **Cheio de perto, legível de longe** | chão coberto; três massas de valor na tela | gramado cheio com copa clara e sombra funda | chão nu ou tudo no mesmo verde |
| 6 | **Reage a ela, e volta** | cada elemento novo tem ao menos uma reação | capim que abre, pedra empurrada, bicho que foge | cenário de papelão |
| 7 | **Efeito discreto** | sem o efeito, sente-se falta; com ele, não se repara | vento como vapor, tronco submerso sem espuma | vento ilustrativo, som que ensurdece, câmera que sacode |
| 8 | **Uma família, muitos indivíduos** | mesma espécie, tamanhos coerentes, forma e idade variam | muda a anciã na mesma mata | cópias iguais ou versões de tamanhos sem relação |
| 9 | **O tempo passa por tudo** | conferir quatro estações, noite, chuva, neve e fogo | queda e cor por espécie | planta que só funciona na primavera |
| 10 | **A criatura e a consequência se leem** | achar a criatura em 1 segundo; o lugar dá comida, abrigo ou perigo | junco esconde, tronco vira ponte | beleza que esconde o jogo |

**Destaque se faz com cor e lugar, não com tamanho:** inseto grande e contorno foram recusados. A lista do que foi recusado está nas Armadilhas dos guias, e se lê antes de propor.

## O que existe hoje

Vi o jogo em capturas, em pé e deitado, semente 42 (área da serra medida em mais 4 sementes). **Falta conferir:** brilho no aparelho, FPS, som e neve cheia no chão, que não consegui formar (a revisão da neve já é o item 5b).

**Está bom, e é a régua:** beira de rio e lago, salgueiro, outono com folhas caídas (RT6), urze e pé dos paredões na montanha, a tela deitada ao entardecer.

![A serra de hoje, com o relevo novo, e a montanha](1-serra-vazia.jpg)

![Campo, o lugar que o botão chama de meio da mata, e o pântano](2-campo-mata-pantano.jpg)

![A criatura na mata, no inverno e à noite](4-criatura-some.jpg)

| área | o que fazer | evidência | prioridade | custo |
|---|---|---|---|---|
| **Serra** | **adicionar:** ela é de 18 a 24% do mundo e o lugar mais vazio: chão liso, sem capim, sem pedra e quase sem árvore (0,2 por tela). Relevo novo (RT8) e urze ligados pouco mudam | captura 1; 54 mil triângulos contra 340 a 590 mil nos outros lugares | alta | médio |
| **Criatura** | **corrigir:** cinza-esverdeada sobre verde, some na mata, no inverno e à noite; o [estilo](../../conceito/estilo.md) já pede contraste | captura 3 | alta | pequeno |
| **Pântano** | **ajustar:** é um gramado vivo com rios; falta solo encharcado, poça escura, árvore de pé na água. O conceito pede "úmido o tempo todo" | captura 2, no ponto de peso máximo | alta | médio |
| **Mata** | **ajustar:** a média é de 6 árvores por tela, espalhadas; o trecho fechado existe e é bonito, mas é raro. Concentrar as mesmas árvores em bosque, borda e clareira | captura 2; `DENSIDADE_ARVORE` em `sim/mapa/vegetacao.ts` | alta | médio |
| **Noite** | **ajustar:** com lua cheia, a tela tem 1/6 da luz do dia e não se vê a criatura. Lua cheia clara, lua nova escura | captura 3; `luz_minima_noite` 0,26. Conferir no aparelho | alta | pequeno |
| **Plantas fora do lugar** | **corrigir:** samambaia e folha larga têm a mesma chance em mata e campo; no cume, flores cor-de-rosa em rocha nua | captura 2; `SUB_BOSQUE` em `sim/flora_plano.ts`, sem olhar o bioma | média | pequeno |
| **Terra exposta** | **ajustar:** clareiras são manchas lisas de borda recortada; no barranco e na ravina (RT8), listras paralelas e laranja leem como desenho | ramo do RT8 | média | pequeno |
| **Cachoeira** | **ajustar:** o ramo MA4b dá a rocha que justifica a queda, mas em blocos facetados e soltos; o MA4c tem a rocha certa. Unir: a queda do primeiro com a rocha do segundo | os dois ramos, mesmo lugar | média | pequeno |
| **Cume** | **adicionar:** hoje é uma rampa bege igual. Falta recompensa: líquen, neve presa na fenda, vento, ninho, vista | ramo MA4c | média | pequeno |
| **Cor da água** | **ajustar:** o mesmo turquesa e a mesma rede de linhas claras em rio, lago e pântano | capturas de 4 lugares | média | médio, opção |
| **Inverno sem neve** | **ajustar:** uma cor parda só; faltam geada, capim deitado e fruto vermelho que contraste | captura 3 | baixa | pequeno |
| **Fauna grande** | nada novo: já são os itens 7 a 9 do roadmap | | | |

**Remover:** nada do jogo. O que sobra é decisão parada: há 16 botões de liga e desliga em TESTES DA VERSÃO, e cada um espera um sim.

**O que está perto dela vale mais.** A mata fria começa a ~1,5 h de trote e a tundra, a ~5,6 h: quase ninguém os verá. Por isso taiga, turfeira e tundra devem estrear em **bolsões frios** da serra e da montanha, com as mesmas peças que depois preenchem as faixas.

## Modelo de liberdade

O operador aprova uma vez a linguagem e o cardápio de itens. Daí em diante o agente escolhe, faz e mostra.

| nível | o que entra | como chega a ele |
|---|---|---|
| **Verde:** faz e publica | planta, pedra ou bicho pequeno novo em bioma que existe; variação, cor, posição e reação de peça existente; planta fora do lugar; som CC0 no volume de hoje | publicado, no relatório com antes e depois |
| **Amarelo:** faz e deixa desligado | bioma ou zona nova; água; relevo; luz, noite e cor geral; aparência da criatura; árvore nova; regra nova de comida, abrigo ou perigo | uma opção por pacote em ⚙, com lugar no TELEPORTE |
| **Vermelho:** pergunta antes | gasto; remover algo; densidade da grama e metas de desempenho; controles e câmera; premissa e narrativa; mudança que perde save; algo já recusado; este contrato | DECISÃO com opções e recomendação |

**Limites do verde:** cumpre os dez princípios; gate e revisão verdes; no máximo 5% a mais de triângulos ou chamadas no lugar mais pesado; um elemento por commit. Na dúvida entre dois níveis, vale o mais restrito.

**Exemplos:** tirar a samambaia do campo é verde. Encher a serra é amarelo. Rarear a grama para caber mais árvore é vermelho.

### Como ele revisa

1. Cada lote traz até **6 cenas** com imagem antes e depois, numeradas, legíveis no chat.
2. No jogo, um botão **REVISÃO** em ⚙ passa por essas cenas e troca antes e depois no mesmo lugar. É uma peça nova, pequena, feita uma vez.
3. Ele responde só números: "1 3 4 sim, 2 não, 5 menos". "Menos" vale uma rodada de ajuste; o segundo "menos" vira conversa.
4. **Sem resposta, o amarelo fica desligado.** Silêncio nunca é sim.
5. **Freio:** no máximo 3 pacotes amarelos à espera e 10 mudanças verdes não olhadas. No teto, o agente só corrige bug.

### Como desfazer

- **Verde:** "desfaz 3" vira a reversão daquele commit, publicada no mesmo lote.
- **Amarelo:** desligar a opção basta; recusado, o código sai e o motivo vai às Armadilhas do guia.
- **Dois "não" pelo mesmo motivo** viram um princípio novo ou mais claro na linguagem.

### O que mudaria no contrato

| hoje | proposta |
|---|---|
| "O operador aprova um item" do roadmap | aprova o cardápio; dentro dele, verde e amarelo não pedem novo sim |
| "Conceito antes da fila", polido com o operador | vale para vermelho e bioma; no verde, o conceito é a linguagem |
| "Só para em decisão de design" | para só no vermelho |
| "O que ele precisa testar ganha um botão" | um botão por pacote amarelo, com o limite de 3 |
| "Desejo novo vai para o Estacionamento" | segue assim, salvo o verde dentro do lote em curso |

Não mudam: água sempre como opção, qualidade e densidade, papéis, ordem de publicação da gerência, repositório público. Começo sugerido: dois lotes de teste, um verde e um amarelo, e só então mudar o contrato.
