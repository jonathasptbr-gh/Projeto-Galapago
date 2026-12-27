# S20 FE a 30 quadros firmes: o que pesa e o que dá para cortar

Estado: aberto
Destino: o operador escolhe os cortes; o escolhido vira linha do [roadmap](../../ROADMAP.md), e o aprendido vai ao [desenho](../../guias/render.md) e à [medição](../../guias/medicao.md).

Segundo aparelho do jogo: Galaxy S20 FE (Adreno 650), modo Natural, 720 × 1444, tela de 60 Hz. A meta é 30 **firmes**, não de média: quadro pronto em 33 ms sempre, o que pede uns 28 de placa de vídeo. O S24 não muda.

**Como ler a prova:**

- *Aparelho:* medido no S20 FE, numa rodada do MAPA DE TESTES. O outono, o único lugar repetido, variou 12 ms em rajada.
- *Contado:* contado no contêiner, no quadro de verdade dos 13 lugares do MAPA. Contagem vale; tempo do contêiner não aparece aqui.
- *Conta:* milissegundos calculados, juntando o contado com o medido ([como](#a-conta)). É estimativa.
- *Suposição:* sem prova ainda.

## Em cinco frases

1. Quem segura o aparelho é a placa de vídeo, no desenho da cena; o processador cabe em 30 quadros (12 a 17 ms; no outono, 21 a 30, quase no limite). *Aparelho.*
2. Nos lugares com água, o peso é o programa da água e, depois, o do chão: cada pixel deles faz uma conta enorme. *Contado, e bate com o aparelho.*
3. Na mata, é o recorte das folhas das copas, feito em média 10 vezes por pixel. *Contado.*
4. Com a mesma imagem, não dá para prometer 30 firmes nos lugares com água: os cortes mais prováveis são pequenos ali, e o grande ninguém provou. *Conta.*
5. Um teste curto no aparelho diz se o corte grande rende; ele vem antes de qualquer obra na água.

## O que pesa

*Na tela* é a média do quadro; *em rajada*, o custo da placa refazendo tudo a cada quadro, mais alto que o do jogo. As três últimas colunas são ms da rajada, pela *conta*.

| lugar | na tela (*aparelho*) | em rajada (*aparelho*) | água | chão | recorte das copas |
|---|---|---|---|---|---|
| vagalumes | 64,8 | 76,6 | 37 | 14 | 3 |
| lago | 59,3 | 69,6 | 31 | 6 | 2 |
| alto | 52,8 | 64,8 | 26 | 8 | 3 |
| pedras | 49,1 | 59,8 | 17 | 9 | 4 |
| margem (tempestade) | 41,3 | 52,1 | 25 | 0 | 2 |
| outono | 39,4 e 31,7 | 42,0 e 54,4 | 9 | 0 | 8 |
| ravina | 35,0 | 44,9 | 6 | 7 | 9 |
| mata | 32,4 | 45,1 | 0 | 0 | 18 |
| encosta | 30,8 | 39,7 | 5 | 6 | 2 |
| incêndio | 29,1 | 44,3 | 0 | 1 | 15 |
| urze | 23,2 | 30,6 | 0 | 1 | 1 |
| neve | 20,2 | 31,6 | 0 | 0 | 2 |
| campo | 16,7 | 20,7 | 0 | 1 | 0 |

- **O programa deles é gigante.** No compilador aberto da Adreno 650, a água do rio tem 8.135 instruções, a poça 6.509 e o chão 4.714; a laje tem 981, e a casca de lama e neve, 1.204. *Contado.*
- **E cada conta deles sai mais cara:** ~4 vezes a dos outros materiais na água e ~2,7 no chão, em rajada; na tela, ~6 e ~3,7. *Conta.*
- **Por quê?** O programa talvez não caiba na memória rápida de instruções (16 KB no compilador aberto; a água pede 54, o chão 30), e a placa trabalha com menos pixels ao mesmo tempo. *Suposição.*
- **Por isso esconder a laje piorou o quadro:** apareceu chão, que custa mais que ela. A conta dá +8,3, e o aparelho mediu +8,5; o ajuste não usou esse teste, mas foi por ele que o chão ganhou preço próprio. Nas moitas ela exagera: +6 na margem (medido +3,1) e +6 no alto (+2,1, sem conclusão).
- **O recorte das copas** roda 9,9 vezes por pixel na mata, 8,4 no incêndio, 5,2 na ravina e 4,5 no outono. Quase toda a conta dele é o furo aberto nas folhas em volta dela, e no máximo um décimo desses pixels está no furo. *Contado.*
- **O que não explica a lentidão:** camadas por pixel, leituras de textura, triângulos e a cópia do fundo da água. *Contado e conta.*
- **Espelho das plantas:** 5,5 a 7,4 ms em cada quadro que o refaz. **Sombra:** 0,5 a 12, refeita em quase todo quadro. **Passe final:** 2,1. *Aparelho.* A conta erra nesses três; vale o medido.
- **"3 vezes o S24 aqui, 5 a 6 ali"** não prova nada sobre a placa do S24: o piso dele é o pior entre processador e placa e quase não varia (9 a 13 ms).

**O ritmo:** a placa enche a fila; um quadro sai em 17 ms, outro em 33, até ela travar e um levar 100.
**Com o limite de 30 (DS45),** correndo: 80 s a 29,3–30,1 no primeiro trecho, que passa pela planície; na montanha, 24 e, no fim, 17. Acerta o passo onde a placa cabe e não substitui os cortes. *Aparelho, uma corrida só; não separa o lugar do calor.*

## 1. Cortes com a mesma imagem

Ganho em ms, do quadro na tela ao quadro em rajada, pela *conta*. "Mesma imagem" vem da leitura do código; falta comparar as fotos. No S24 o trabalho também cai, mas não se sabe quanto: lá quem segura pode ser o processador.

| nº | corte | ganho | risco | arquivos | S24 |
|---|---|---|---|---|---|
| 1 | **Copas: a conta do furo só perto dele**, decidida no vértice, com 2 u de folga; no resto, 59 instruções em vez de 328 | mata 6–10, incêndio 6–9, ravina 4–6, outono 3–4, resto 0–2 | baixo: folga curta faria a borda do furo piscar | `copa_t3_view.ts`, `oclusao_view.ts` | sim |
| 2 | **Água em programa enxuto**, só com o que está ligado ali; e o chão sem a montanha, longe dela | **de 0 a 28** nos vagalumes, 24 no lago, 20 no alto, 19 na margem, 13 nas pedras ([teto](#o-corte-2)) | alto: pode não render nada; mais programas a compilar, e a troca pode engasgar | `agua_relevo_view.ts`, `agua_correnteza.ts`, `terreno_relevo_view.ts` | talvez |
| 3 | **Pré-passe nas moitas da beira**, como na grama: hoje rodam 5 vezes por pixel na margem para ficar menos de 1 | margem 4–6, lago 2–3, pedras 2, resto ~1 | baixo: empate de profundidade; o vértice roda duas vezes | `grama_view.ts` | sim |
| 4 | **Anéis da água** (peixe, mergulho) só perto do anel | até 4 nos vagalumes e 3 no lago, só com anel vivo; dentro do ruído da contagem | baixo | `agua_correnteza.ts`, `sim/agua_rastro.ts` | sim |
| 5 | **Casca de lama:** decidir onde ela não existe antes de pintar | até 3 nos vagalumes, 2 no alto e nas pedras | médio: a placa pode já parar cedo sozinha | `relevo_view.ts` | sim |
| 6 | **Pré-passe na urze, nas folhas e nas pedrinhas** | urze 2–3; neve, encosta, alto, pedras e outono 1–2 | como o 3 | `flora_detalhada.ts`, `folhas_chao_view.ts`, `chao_pedras_view.ts` | sim |

### O corte 2

- O que está desligado (chuva, rastro, pedra longe) **já não roda** hoje. Só há ganho se o tamanho do programa for a causa.
- O teto supõe a água com o preço dos programas pequenos. Provavelmente não se alcança: enxuta, a do rio ainda tem 31 KB e a poça, 19, mais que os 16 da memória.
- **A imagem é a mesma:** com os contatos (anéis e pedras) zerados nas duas versões, nenhum pixel mudou no lago, nos vagalumes, no alto e na margem. O trabalho contado também não mudou (no lago, 0,7 %). *Contado.*
- **No jogo rende menos:** onde há pedra ou anel vivo, a versão enxuta guarda essa parte e fica maior. O teste mede o teto.
- **No chão sobra pouco:** quase todo o que se vê nos lugares com água é beira, e tirá-la muda a imagem. Só dá para tirar a montanha longe dela (idêntico nos vagalumes e no lago): de 30 para 22 KB, com teto de 9 e 4 ms a mais.

## 2. O que mudaria a imagem, só no aparelho fraco

Nada daqui se faz sem foto e sem o sim do operador. Ganho em rajada.

| letra | mudança | ganho | quanto se nota |
|---|---|---|---|
| A | **Espelho das plantas desligado** (a água reflete o céu) | 5,5 a 7,4 no quadro que o refaz (*aparelho*); com ela parada, um quadro em quatro | bastante, no lago calmo |
| B | **Água sem refração** | até 5 na margem, 4 nos vagalumes, 3 no lago (*conta*, com o resto do que o `media` tira da água) | o fundo raso deixa de ondular |
| C | **Sombra em 2048** | incerto: até 4 na mata pela *conta*, que erra na sombra | a borda da sombra fica mais grossa; já recusado para o S24 |
| D | **Sem feixes nem fundo desfocado** | até 1 (*conta*) | some o raio de sol na mata |

- **O perfil `media`, em 720p,** junta os quatro e tira anéis de chuva, respingos e contato de pedras na água. Rende 1 a 6 ms pela *conta*, e até ~6 a mais no quadro que refaria o espelho. Não leva a 30 nenhum dos lugares pesados com água.
- **Recusado pelo operador:** baixar a resolução, em qualquer aparelho. O lado curto fica em 720p.

## 3. Dá 30 firmes com a mesma imagem?

**Em todos os lugares, não dá para prometer.** Média do quadro na tela, em ms, pela *conta*; firme pede ~28. O corte 4 ficou fora, porque só vale com anel vivo.

| lugar | hoje | cortes 1, 3, 5 e 6 | com o teto do 2 na água |
|---|---|---|---|
| vagalumes | 65 | 61 | 32 |
| lago | 59 | 56 | 32 |
| alto | 53 | 49 | 29 |
| pedras | 49 | 44 | 31 |
| margem | 41 | 37 | 17 |
| outono | 39 (32 na repetição) | 35 (28) | 28 |
| ravina | 35 | 30 | 25 |
| mata | 32 | 26 | 26 |
| encosta | 31 | 29 | 25 |
| incêndio | 29 | 22 | 22 |

- **Provável:** urze, neve e campo. **Na risca:** incêndio, mata, encosta, ravina e outono; em rajada, com tudo refeito, eles ainda passam de 33.
- **Não:** margem, pedras, alto, lago e vagalumes, que hoje fazem de 15 a 24 quadros. No melhor caso do corte 2, só a margem entra com folga, e os outros quatro ficam perto da linha. A lista 2 também não os leva lá.
- São médias: o pico ainda depende do ritmo (DS45) e das paradas na troca de janela (B115). Aparelho mais quente piora tudo.

### E o Artístico, a 60?

- **Os cortes:** 1, 2, 4 e 5 servem, mas rendem perto de 1/9, porque ali a cena tem 1/9 dos pixels. O 3 e o 6 não: os [cortes do Artístico](../../conceito/estilo.md#cortes-do-modo-artístico) tiram os pré-passes.
- **Falta processador:** ele gasta 12 a 17 ms por quadro no Natural (*aparelho*), e 60 quadros pedem 16,7. Sobram 5 no melhor lugar e falta ~0,5 no pior; no outono, com 21 a 30, faltam de 4 a 13. O Artístico não foi medido neste aparelho.

## 4. O teste no aparelho: a receita

Uma rodada só: ⚙ › MEDIÇÃO E TESTES › **TESTE DA ÁGUA, DO CHÃO E DAS COPAS** ([medição](../../guias/medicao.md#mapa-de-testes)). Espera o resultado do aparelho. Ele responde três perguntas: quanto rendem, no máximo, o corte 2 na água e o corte 1 nas copas, e quanto poupa cada valor da opção [ÁGUA](../../guias/agua.md#em-menos-pixels)?

### As etapas

| etapa | o que faz | imagem |
|---|---|---|
| `agua-contato` | zera os pontos de contato: `uAguaObstN` e `uAguaEpicentrosN`; o programa é o inteiro | perde anéis e contato |
| `agua-enxuta` | o mesmo, com o programa enxuto | igual à de cima |
| `agua-lastro` | a enxuta com 60 blocos que nunca rodam, até o tamanho da inteira | igual à de cima |
| `agua-1-3`, `agua-1-4` | a água em menos pixels; as outras etapas partem da água cheia | muda pouco |
| `agua-troca` | a água cheia, mais a ida e volta a um alvo vazio: o preço da troca | igual à de hoje |
| `copa-sem-furo` | o recorte das copas sem a conta do furo | muda só dentro do furo |
| `agua`, `chao`, `copas`, `chao-sem-pedra` | o custo de cada um, para conferir a conta | muda, menos a última |

- **Onde está a água:** as malhas `lago_rio` (rio e lago) e `pocas_relevo` (poça e cheia), material `agua_contorno`, em [`agua_relevo_view.ts`](../../../web/src/agua_relevo_view.ts).
- **Como se enxuga** ([`agua_enxuta.ts`](../../../web/src/agua_enxuta.ts)): troca por constante o uniform que está zerado (chuva, anéis, sol, lua, câmera aberta) e as chaves do perfil, e larga o laço das pedras. A conta é a mesma com o mesmo número; por isso a imagem não muda.
- **O lastro** fica com os registradores e as ondas da enxuta e cresce no tamanho. Também faz 60 comparações a mais por pixel, e o driver da Qualcomm pode rodar o que devia pular.
- **As copas:** no material das gêmeas (`prepasse:flora:Folhas_*`), sai o trecho de `vec3 oclusaoEixo =` até o `discard` do sumiço. O programa cai de 328 para 59 instruções.
- **O chão:** é a malha `terreno_gerado`. `chao-sem-beira` não serve de versão enxuta: muda a imagem em todo lugar com água.

| água do rio, no compilador aberto | instruções | tamanho | registradores | ondas |
|---|---|---|---|---|
| inteira | 8.135 | 54 KB | 21 | 6 |
| enxuta (lago) | 4.194 | 31 KB | 16 | 8 |
| lastro (lago) | 8.456 | 59 KB | 16 | 8 |

### Como ler

Cada `dif_ms` é quanto a etapa poupa. O que vale é a diferença entre elas:

| resultado | o que quer dizer | corte 2 |
|---|---|---|
| enxuta poupa bem mais que contato, e lastro ≈ contato | combina com o tamanho como causa | vale tentar |
| enxuta poupa bem mais que contato, e lastro ≈ enxuta | passar de 31 para 59 KB não pesa; o ganho vem dos registradores, das ondas ou dos laços | vale tentar |
| enxuta poupa bem mais, e lastro fica no meio | os dois juntos | vale tentar |
| enxuta ≈ contato | enxugar até 31 KB não rende | morre |
| lastro poupa menos que contato | o lastro custa por si; só vale a comparação da enxuta | pela enxuta |

- **A suposição do tamanho:** lastro ≈ enxuta derruba que o tamanho pese acima de 31 KB. Não diz nada sobre um programa que coubesse nos 16 da memória, e nenhuma versão testada com a mesma imagem chega lá.
- **Se o corte 2 morrer,** o caminho mais provável para a água ficar barata é fazer menos conta, e isso muda a imagem.
- **`agua` confere a conta:** ela prevê ~31 ms de água no lago e ~37 nos vagalumes, **mais** o espelho e a cópia do fundo, que somem junto (o espelho custou 5,5 a 7,4). Se vier menos da metade, a conta está errada, e o estudo se refaz antes de qualquer corte.

### Onde, quanto e a diferença mínima

| lugar | etapas |
|---|---|
| lago | `agua`, `agua-contato`, `agua-enxuta`, `agua-lastro` |
| vagalumes | as quatro do lago, `chao` e `chao-sem-pedra` |
| mata | `copas`, `copa-sem-furo` |

- **Blocos:** `blocos` 32 em cada lugar, o dobro do padrão, e `teto_s` de ~70 no lago, ~110 nos vagalumes e ~25 na mata. Sem o teto maior, as últimas etapas ficam em `nao_medidas`.
- **O ruído:** na rodada medida, com o padrão, a faixa teve 1,6 ms no lago e 7 nos vagalumes: o lago decide, e os vagalumes confirmam.
- **Conta como resposta** na água: 5 ms ou mais entre duas etapas no lago, com as faixas sem se cruzar. Menos de 3 é "igual". Entre 3 e 5, repetir. Abaixo de 5 o corte 2 não paga o risco.
- **Nas copas:** a conta prevê até 14 ms em rajada na `copa-sem-furo`; com 5 ou mais, o corte 1 vale, e rende uns dois terços do que ela mostrar.
- **Tempo:** 12 etapas e três viagens, uns 5 minutos, dos quais ~2 min e 40 s são desenho (*conta*). **Aparelho** frio e sem carregar; anotar a `carga_plena_ms` do começo e do fim.
- **Fica para outra rodada:** o perfil `media` em 720p, com foto (lista 2).

### O resultado

*Aparelho*, frio, fora do carregador e com a GPU no relógio cheio. Em ms de rajada; entre parênteses, a faixa.

| medida | lago (quadro de 61) | vagalumes (66) | mata (39) |
|---|---|---|---|
| água inteira | 31,7 | 33,5 | |
| enxuta além do contato | **8,4** (6,9 a 10,6) | **9,6** (6,9 a 11,5) | |
| lastro além do contato | 4,2 | 7,6 | |
| chão; só a pedra dele | | 10,2; 1,1, não conclusivo | |
| copas; copa sem furo | | | 11,6; **1,9** (1,4 a 2,7) |

- **Corte 1 (copas): morre.** Rende menos de 3 ms, contra os até 14 previstos: a conta erra nas copas. No S24, 2,1 ms (0,8 a 3,4).
- **Corte 2 (água enxuta): rende,** e o lastro não deixou clara a causa. No S24 ficou sem resposta: 1,6 ms no lago, com a faixa passando pelo zero.
- **Mas a água menor (DS47) vem antes e come o ganho dele:** em 1/3 roda um nono dos pixels, e sobraria ~1 ms; em 1/4, um dezesseis avos, e sobraria ~0,5. *Conta.*

**Recomendação:** publicar a água menor, medir de novo e só então decidir o corte 2. O 3 segue possível, com ganho pequeno e só pela *conta*, que errou nas copas.

## A conta

- **O que se conta:** [`custo_fragmento.mjs`](../../../web/bench/custo_fragmento.mjs) abre cada lugar no tamanho do aparelho e soma, por material, quantos pixels rodam e o peso das contas de cada um ([`pesos_fragmento.mjs`](../../../web/bench/pesos_fragmento.mjs)).
- **Como vira ms:** quatro números ajustados aos 13 tempos em rajada: 15,7 ms fixos e, por bilhão de contas, 38,8 na água, 23,6 no chão e 8,9 no resto. Com os tempos na tela, uns 36, 21 e 5,7: é daí a faixa dos ganhos.
- **Erro:** escondendo um lugar de cada vez, 2,6 ms em média; 3,7 com a outra medida do outono. Um preço só para tudo erra 10,7.
- **Quão firme:** com a água no meio dos outros materiais, nenhum agrupamento testado erra menos de 3,9. O preço do chão é frouxo (de 10 a 33): juntá-lo ao da água erra até menos, 2,3, mas daria +13 na laje, contra os +8,5 medidos.
- **Limites:** 13 pontos de um aparelho, com os grupos escolhidos depois de ver os números, e um compilador que não é o da Qualcomm. O peso segue contando depois do descarte, o que infla os cortes 3, 5 e 6.
- **Ruído:** a água se mexe, e a contagem dela varia até 15 %. Na margem, o WebGL do contêiner recusou um dos desenhos.
