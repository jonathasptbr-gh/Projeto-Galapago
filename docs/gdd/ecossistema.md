# Ecossistema — fauna, flora, geografia e memória do mapa

> **Estudo · 2026-12-03, base `56c8cea`.** Pedido do operador: combinar e
> esclarecer o ecossistema do conceito (arquétipos, os 6 animais base,
> micro-cosmo, estações, migração) antes de fechar os itens 3D do mapa e os
> modelos de animais. **Não é contrato, não autoriza implementação e não entra
> na fila por existir.** Onde há decisão do operador, ela está marcada como
> tal; o resto é proposta. Complementa o [conceito](../CONCEITO.md), o
> [estudo do mapa procedural](mapa-procedural.md) e o
> [estudo do relevo orgânico](relevo-organico.md).
>
> **Plano derivado (2026-12-03):** [habitat](habitat.md) — geografia, flora
> e microfauna em fatias, também sem autorização própria.

## 1. Ponto de partida

O conceito do ecossistema (entregue em conversa, 2026-12-03, ainda não
consolidado no [conceito](../CONCEITO.md)) define:

- **Paz Armada:** abundância com atrito; comida e água fáceis de achar, mas
  custam energia e tempo; morte só por erro do jogador.
- **Hierarquia de tensão:** insetos/pássaros (ambiente) → coelho/cervo
  (presas) → lobo/cobra/águia (predadores) → búfalo (catástrofe).
- **Predador saciado não ataca:** a IA tem fome; o lobo saciado dorme.
- **Micro-cosmo:** pássaros pequenos (caros de caçar, alarme em bando) e
  insetos (exigem Scanner: inofensivo, venenoso, alucinógeno, energético).
- **Estações e depleção** com migração em cadeia (herbívoros, depois
  predadores, depois o jogador).
- **Animal raro:** matar (ganho imediato, extinção) ou proteger e observar.
- **Teoria do Observador:** nada existe pronto; a observação do drone
  materializa o mundo procedural.
- **O drone não tem corpo físico:** só observa e comunica; não puxa, não
  empurra, não resgata.

O que o projeto já tem e que decide o ecossistema:

- **Clima temperado frio:** 4 estações, inverno com base de 1 °C e neve,
  outono com folha caindo, latitude −30°
  ([calendario.json](../../dados/calendario.json),
  [clima.json](../../dados/clima.json),
  [folhagem.json](../../dados/folhagem.json)).
- **Biomas atuais:** praia, planície, floresta e montanha, com mar na borda de
  um mundo finito ([mapa procedural §7](mapa-procedural.md)).
- **Flora detalhada:** mata, figueira, emergente, arvoreta, palmeira,
  samambaias, sub-bosque e rochas (`web/public/data/flora.json`).
- **Água no relevo:** lagos e afluentes procedurais desde a T5
  ([relevo orgânico](relevo-organico.md)).

**Conclusão:** com neve e outono, o ecossistema coerente é o temperado
holártico (referência: Yellowstone e matas mistas da Europa). Lobo, cervo,
coelho, águia e cobra já pertencem a ele; o leão não (savana, sem neve).

## 2. Decisões do operador nesta conversa

1. **Sem mar.** Sem fauna marinha, um corpo d'água tão grande ficaria vazio.
   A água do mundo é de rios, lagos menores e pântanos.
2. **Sem bordas.** O mundo não tem limite geográfico; não há anel de serras nem
   oceano no fim.
3. **A memória do mapa é apagada pelo tempo e pela distância** — é a natureza
   fazendo o que sabe fazer, não uma limitação técnica (ver §4).
4. **O que é do mundo vivo e da história não se apaga:** espécies extintas,
   população estimada de cada espécie e fatos da história permanecem.
5. **Sem primata por agora.** O arquétipo Primata não ganha animal de
   referência neste momento (ver §5.3).

## 3. Geografia

### 3.1 Ciclo regional da água

Sem mar e sem borda, a água não precisa chegar a lugar nenhum. Cada região
tem o seu ciclo:

> serra → nascente → riacho → rio → lago ou pântano → campo seco → serra

- **Serras espalhadas** são as caixas d'água de cada região.
- **Bacias fechadas:** o rio termina em lago, pântano ou banhado que evapora e
  infiltra; não há foz. Isso é real (bacias endorreicas) e é local, o que
  combina com o chunk puro.
- **Gradiente de umidade:** alto e seco (rocha, campo), baixo e úmido (mata
  ciliar, banhado). O bioma sai desse gradiente, não de uma linha.

### 3.2 Biomas propostos

| bioma | papel no jogo |
|---|---|
| serras e encostas | ninho da águia, mirante, pedra quente da cobra, pasto de verão |
| campo aberto | bisão, coelho, águia caçando, capim alto da cobra |
| floresta densa | toca do lobo, cervo, cogumelos, larvas em tronco |
| borda da mata | emboscada do lobo, frutas silvestres |
| margem de rio e lago | todos vêm beber: trégua e tensão no mesmo lugar |
| pântano | cobra, sapos, mosquitos, andar lento, neblina |

A regra de ecótono do [mapa procedural §6.5](mapa-procedural.md) continua:
bioma nunca é muro; só água e falésia barram.

### 3.3 Migração pela altitude

- **Verão:** herbívoros sobem à serra mais próxima (pasto fresco).
- **Inverno:** descem ao vale e ao pântano; predadores vão atrás.
- O jogador segue a cadeia. Num mundo sem borda sempre há outra região para
  onde ir, o que reforça o efeito dominó.

## 4. Memória do mapa e memória do mundo

| apaga com tempo e distância | nunca apaga |
|---|---|
| crateras e aterros | espécies extintas |
| árvores derrubadas, buracos cavados | população estimada de cada espécie |
| pegadas, trilhas, carcaças | animais raros protegidos |
| frutas colhidas, comida esgotada no local | história, afinidade, traumas da criatura |

- **Três camadas:** a **base** (relevo, rios, biomas) volta sempre igual porque
  nasce da semente; as **marcas** do mapa envelhecem e somem; a **memória** do
  mundo vivo é um registro pequeno e permanente.
- **Ligação com a Teoria do Observador:** quando uma região se materializa de
  novo, a densidade de cada espécie sai da população salva. Espécie extinta
  não aparece mais; espécie caçada demais aparece pouco em qualquer região. A
  natureza apaga as marcas, mas a teia sente o que o jogador fez.
- **Tempo de recuperação:** maior que a estadia normal do jogador num lugar,
  para que a comida esgotada ainda force a migração e a região se recupere
  depois que ele parte. Número a calibrar.

### 4.1 Divergências com o estado atual (só registro)

- **O save guarda edições do mapa para sempre:** escavação, árvore removida e,
  desde a T6 (`06d9aa0`), crateras e aterros
  ([save.ts](../../web/src/sim/mapa/save.ts)). Pela decisão 3 elas deveriam
  envelhecer e sumir.
- **O mundo é finito com mar fora da borda**
  ([campo.ts](../../web/src/sim/mapa/campo.ts)); o estudo do mapa procedural
  diz que o infinito não é o padrão. As decisões 1 e 2 mudam isso.
- **Praia e início na costa:** a praia vira praia de rio (areia e cascalho) e
  o início passa para a margem de um lago.
- **Palmeira ligada à praia:** perde o nicho (ver §6).

Nenhuma dessas mudanças está autorizada por este estudo.

## 5. Fauna

### 5.1 Os 6 animais base

| animal | proposta | por quê |
|---|---|---|
| coelho | manter | toca na terra fofa, que já é escavável |
| cervo | manter | galhada cai no inverno; cio agressivo no outono |
| búfalo | **trocar por bisão** | búfalo é tropical; bisão vive na neve, em manada, migra, encara e investe |
| lobo | manter | leão não combina (savana, sem neve); matilha pequena de 2–4 ou solitário |
| cobra | **víbora com chocalho** | o chocalho é o aviso antes do bote (Paz Armada); hiberna no inverno |
| águia | **águia-real** | caça coelho, cobra e filhote de cervo; ninho em paredão |

Ajustes de comportamento:

- **Águia:** quase não bebe água na natureza (tira da presa). A janela de
  vulnerabilidade fica quando pousa para comer a presa ou no banho raso da
  margem.
- **Javali:** não substitui o tanque (foge mais que encara, não migra em
  manada), mas encaixa como **7º animal opcional** no pântano e na floresta:
  fuça raízes, chafurda, é onívoro e concorre com a criatura do jogador.
- **Corvos (opcional):** circulando no céu indicam carcaça ou presa do lobo; é
  sinal legível e real.

### 5.2 Fauna de ambiente

- **Pássaros pequenos:** alarme em bando; seguem o bisão comendo os insetos que
  ele levanta.
- **Insetos:** §7.
- **Aquática mínima:** sapos e girinos, peixinhos em cardume, libélulas. Um
  lago sem vida repetiria em escala menor o problema do mar. O sapo é comida da
  cobra e já tem modelo catalogado em [MODELOS-3D](../MODELOS-3D.md).

### 5.3 Arquétipos e referência de observação

| arquétipo | referência na teia |
|---|---|
| Quadrúpede | coelho, cervo, bisão, lobo |
| Serpente | víbora |
| Ave | águia-real e pássaros pequenos |
| Inseto | insetos |
| Primata | **nenhuma por agora** (decisão do operador) |

Pela Teoria do Observador, cada arquétipo precisa de um animal para observar.
Se o Primata voltar, a proposta registrada é o macaco-japonês (vive na neve).

### 5.4 Teia alimentar

- **Bisão:** capim.
- **Cervo:** folhas, bolotas, maçã.
- **Coelho:** capim, trevo, raízes.
- **Lobo:** cervo, coelho, bisão fraco ou filhote.
- **Águia:** coelho, cobra, pássaro, filhote de cervo.
- **Víbora:** coelho jovem, sapo, ovo, pássaro.
- **Pássaros:** insetos e frutinhas.
- **Javali (opcional):** raízes, bolotas, frutas, insetos, ovos.

## 6. Flora que serve de comida

Critério: cor que contrasta com o verde, silhueta legível de cima, estação
certa e algum atrito para pegar.

| planta | onde · quando | atrito |
|---|---|---|
| maçã silvestre | borda da mata · outono | o cervo disputa |
| cerejeira | borda, encosta · flor na primavera, fruta no verão | fruta no alto |
| carvalho (bolotas) | floresta · outono | muitas e pequenas; candidata à árvore dominante |
| castanheiro | floresta · outono | ouriço com espinho, quebrar |
| amora silvestre | borda · fim do verão | espinhos custam energia |
| framboesa | clareira · verão | — |
| mirtilo (azul) | serra · verão | longe; azul é raro e chama atenção |
| morango silvestre | campo · primavera | pequeno, no chão |
| rosa-mosqueta | campo, borda · outono e inverno | comida da escassez |
| butiá | campo, margem · verão e outono | reaproveita a palmeira; aguenta geada; real na latitude −30° |
| figueira (existe) | encosta abrigada · verão | — |
| cenoura-selvagem | campo · raiz o ano todo | cavar |
| taboa | pântano · rizoma no inverno | água rasa |
| nenúfar | lago | água |
| agrião | nascente · ano todo | — |
| cogumelos | floresta úmida · outono, após chuva | Scanner: comestível, venenoso ou alucinógeno |
| mel | oco de árvore · verão e outono | abelhas picam; muita energia |
| azevinho e afins | borda, sub-bosque | bagas bonitas e tóxicas: planta-armadilha do Scanner |

A palmeira existente vira **butiazeiro** em vez de sair: preserva o asset e
ganha nicho sem praia.

## 7. Insetos

Regra visual proposta (aposematismo): laranja, vermelho ou listrado avisa
perigo; marrom ou verde é seguro. Algumas exceções que imitam a cor de outro
mantêm o Scanner necessário.

| classe | exemplos | onde |
|---|---|---|
| inofensivo | gafanhoto, rola-bosta (segue o bisão) | campo |
| energético | larva em tronco podre, cigarra, libélula (difícil de pegar) | floresta, campo no verão, margem |
| venenoso | borboleta laranja tipo monarca, besouro-de-óleo, vespa; vaga-lume levemente | campo, floresta, noite de verão |
| alucinógeno | mel-louco de abelhas do rododendro (serra); inseto alucinógeno seria criação da simulação | serra |
| ambiente | mosquitos (não são comida), mariposas atraídas pela luz do drone | pântano, noite |

Insetos alucinógenos reais quase não existem; as fontes críveis são o
mel-louco e os cogumelos. Um inseto alucinógeno fica marcado como fictício.

## 8. Divergência com o conceito registrado

O [conceito §2 e §5](../CONCEITO.md) ainda diz que o drone usa uma garra e
resgata o filhote fisicamente. A correção do operador (o drone não tem corpo
físico) contradiz isso; o conceito precisa ser atualizado quando for
consolidado. Este estudo não o altera.

## 9. Decisões em aberto

1. Bisão no lugar do búfalo.
2. Javali como 7º animal opcional.
3. Víbora com chocalho e águia-real como espécies da cobra e da águia.
4. Fauna aquática mínima (sapo, peixinhos, libélula) e corvos.
5. Palmeira vira butiá; carvalho como árvore dominante da floresta.
6. Lista de frutas, plantas e insetos da primeira fatia.
7. Tempo de recuperação da memória do mapa e como o save passa a envelhecer
   as edições.
8. Mundo infinito sem mar: quando e em que fatia o gerador muda.
