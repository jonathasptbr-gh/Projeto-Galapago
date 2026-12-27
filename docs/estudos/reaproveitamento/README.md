# Reaproveitamento: o mesmo jogo com menos código e processo repetidos

Estado: aberto
Destino: o operador escolhe os lotes; o escolhido vira linha do [roadmap](../../ROADMAP.md), e o aprendido vai ao guia do sistema ([web](../../guias/web.md), [mundo](../../guias/mundo.md), [criatura](../../guias/criatura.md)).

Nada foi mudado no jogo. Seis leitores varreram o código por família, e um cético tentou derrubar as 14 propostas principais.

**Como ler a prova:** *contado* saiu de contador no jogo rodando no contêiner ou de contagem no código. *Lido* está no código, sem rodar. *Suposto* é estimativa. Nenhum tempo daqui vale para o celular.

## Em cinco frases

1. O jogo já divide a maior parte do que podia: vento, água, relevo, sorteio, sombra e recortes têm dono único. Não há uma grande sobra escondida.
2. No quadro, as contas repetidas no mesmo ponto somam no máximo 1 a 2%: criar um dono que calcula uma vez custaria quase o que poupa.
3. O processo repetido que pesa está fora do quadro: o jogo joga fora pedaços de mundo já prontos e os pede de novo quando ela vira.
4. Onde a repetição já causou defeito é na SOBREVIVÊNCIA: regras escritas em vários lugares, em que uma cópia ficou para trás. Isso espera ela ser refinada.
5. Tudo junto tira umas 200 a 300 linhas de 120 mil (*suposto*). O ganho é menos erro e menos trabalho repetido, não um jogo muito menor nem mais FPS.

## As oportunidades, por valor

| nº | o que é | ganho | risco | tamanho |
|---|---|---|---|---|
| 2 | **Guardar o pedaço de mundo pronto** em vez de pedir de novo | andando em curva, de 74 para 30 pedidos ao Worker em 35 s | médio | M |
| 3 | **Uma memória de grade** no lugar de quatro caseiras, na geração | ~170 mil objetos temporários a menos por troca de janela; ~50 linhas | baixo | M |
| 4 | **O fogo para de revistar a cena** depois que tudo rebrotou | 3 revistas da cena inteira por segundo a menos, para sempre | baixo | P |
| 5 | **Pacote miúdo:** material nunca desenhado, quatro listas iguais, fruto e chão lidos em dobro | um programa a menos na abertura; ~45 linhas | baixo | P |
| 6 | **Limpeza da geração:** chão, recorte e normais refeitos à toa | código mais simples; tempo quase igual | baixo | P |
| 8 | **Moradores por célula** guardados, em vez de recriados a cada segundo | some um pico periódico, se ele existir: medir antes | médio | M |
| 9 | **Peças do desenho** (cortes, remendo, texturas, espelho) | ~100 linhas; nada de FPS | baixo a médio | só de carona |
| 1 | *Só SOBREVIVÊNCIA.* **Uma regra só** para "posso pular?", "que freio o chão põe?" e "alcanço a fruta?" | três defeitos provados somem; regra nova vale em todo lugar | baixo | M, junto dos consertos |
| 7 | *Só SOBREVIVÊNCIA.* **"Em que está apoiado?"** com um dono, para ela e os bichos | o bicho para de saltar de altura no tronco-ponte | médio: muda o jogo | P |

P: até meia sessão. M: uma sessão. O número é só o nome da proposta; a ordem é a da tabela.

**SOBREVIVÊNCIA no fim (operador, 27/12):** ela ainda não foi refinada, e mexer nela agora não tem valor. O ganho das propostas 1 e 7 está todo nela: sede, fruta marcada, perseguir o alvo marcado, caçador e presa não existem com a opção desligada.

## Detalhe

### 2. Guardar o pedaço de mundo que já ficou pronto

- **O que acontece:** o jogo prepara de antemão até 3 janelas para onde ela pode ir. Quando ela muda de rumo, a mais antiga é jogada fora já montada, e muitas voltam a ser pedidas em menos de 1 s.
- **Onde:** `coordenador_fila.ts` (`removerJanela`, `manterJanelas`, `criarJanela`). O comentário diz que os dados não se perdem se o alvo voltar; com o teto de 3, perdem-se.
- **Como ficaria:** o que é expulso deixa os dados em `orfas`, lista que já existe para outro caso, e a janela que volta os reaproveita.

| 35 s de caminhada, *contado* | janelas distintas | pedidos hoje | com a guarda |
|---|---|---|---|
| em curva, semente 42 | 24 a 26 | 74 | 30 |
| em curva, semente 7 | 21 a 24 | 48 | 21 |
| na montanha | 14 a 15 | 47 | 38 |
| em linha reta | 21 | 22 | 22 |

- **Uma corrida por caso:** sem a guarda, os pedidos já variam de 50 a 74 na mesma rota.
- **Quanto vale:** repetir um pedido custa de 10 a 35 ms do Worker no campo e de 320 a 585 na montanha. O Worker já guarda parte da conta. É trabalho fora da tela, sem ganho mostrado no quadro.
- **Custo:** de 4 a 22 MB para três guardadas. O teto e o descarte entram no lote.
- **Condições:** guardar o número de edições do momento do pedido, e não o atual, senão uma cratera nova some; montar de novo a superfície, senão volta neve velha.
- **Como provar:** ir e voltar (A, B, C, A), com cratera no meio e com neve, e comparar a janela reusada com a refeita, byte a byte. **Ainda não foi feito.** O teste de `orfas` em `fila_por_chunk.test.ts` muda.
- **Antes de aprovar o ganho:** contar, num registro do aparelho, quantas janelas são pedidas de novo em jogo livre.

### 3. Uma memória de grade só, na geração do mundo

- **Onde:** o dono já existe, `sim/mapa/grade_memo.ts`. Refazem à mão: `mata_zonas.ts` (`doCapim`), `margem_montanha.ts` (`beiraNoNo`) e `cobertura_montanha.ts` (`abrigo` e `porteDaGrama`).
- **Igual:** guardar a conta em nós de uma grade e misturar os quatro vizinhos, na mesma ordem. **De propósito:** o passo da grade e o que cada nó guarda.
- **Ganho contado:** numa troca de 5 chunks, a do capim é chamada 203 mil vezes; em 173 mil (85%) ela cria um objeto e faz quatro buscas. O dono lê o nó direto num bloco: sem objeto, e só busca ao mudar de bloco.
- **Tempo:** com a parte do chão (nº 6), o preparo caiu de 5 a 16% na mediana de 4 voltas alternadas, mas de −10% a +5% no melhor tempo. É indício.
- **Prova que já existe:** mundo idêntico, por hash de tudo que o preparo devolve, em 36 janelas de 4 sementes (início, campo e montanha), 8 delas com cratera e aterro. Falta a suíte.
- **Condições:** duas funções leem o nó mais perto, e não a mistura (`margemPodeChegar`, `temAguaPerto`). Conferir a memória: até ~10 MB em cada lado, no teto.

### 4. O fogo que nunca para de procurar

- **Onde:** `fogo_view.ts` (`malhasQueQueimam`, `aplicarMalha`, `houveFogo`).
- **O que acontece:** depois do primeiro incêndio, o jogo percorre a cena inteira 3 vezes por segundo e a cada chunk novo, e indexa toda planta, até fechar. *Lido.*
- **De propósito:** a planta que estava fora de cena na rebrota se acerta ao voltar. Não basta desligar.
- **Como ficaria:** malha sem marca não é indexada quando nada está queimado; a passada que não acha marca nenhuma desliga a procura, e chunk novo a religa.
- **Limite:** árvore leva 28 dias de jogo para rebrotar; até lá, a revista continua.
- **Como provar:** matrizes e cores iguais em queimar, rebrotar, tirar o chunk e devolver, com a sombra das moitas na conta.

### 5. Pacote miúdo

Quatro trocas sem relação entre si, cada uma num commit:

- **Material nunca desenhado:** o `copaCaida` de `flora_detalhada.ts` é compilado na abertura e trocado antes do primeiro desenho. Um programa e ~15 linhas a menos. Prova: `renderer.info.programs` cai 1.
- **Quatro listas iguais:** `mundo_chunks.ts` escreve quatro vezes a mesma memória (caídas, obstáculos da água, colisores, abrigos). Uma `listaDosChunks(campo)`; ~50 linhas viram ~18.
- **Fruto copiado duas vezes:** em `frutos_view.ts`, no quadro em que ele muda. Só o recorte copia. Cuidado: com zero frutos, apagar a malha à mão.
- **Vento que lê o chão duas vezes:** `sim/ar_vento.ts` e `sim/anel_pulo.ts` já têm a umidade e o `main.ts` a busca de novo. Até 48 leituras a menos por pulo.

### 6. Limpeza da geração

Vale pela simplicidade; o cético mediu o tempo do primeiro ponto, sozinho, e ficou no ruído.

- **Chão:** `relevo_formas.ts` calcula a altura inteira, guarda só uma parte e `relevo.ts` refaz o resto. A memória `lisas` nunca acertou nas janelas medidas e sai, com ~1 MB por lado. O mundo sai idêntico (a prova do nº 3).
- **Recorte por chunk:** `mundo_chunks.ts` (`regiaoDoChunk`) o monta sempre, e só a reserva sem Worker o lê. Fazer sob demanda; as duas guardas que dependem dele mudam junto, senão o chunk não nasce.
- **Normais do chão:** o Worker as calcula (`relevo_chunk.ts`) e não as manda. No chunk sem blocos a página usa as dela, então ali o trabalho só muda de lugar. Cinco testes as leem.


### 8. Moradores por célula

- **Onde:** `sim/cenario_vivo.ts` (`refazerSeres`), a cada segundo; `sim/microfauna.ts` (`refazer`) faz parecido, já repartido entre quadros.
- **O que acontece:** a lista de quem mora em cada célula em volta (~80 a 90, *suposto*) é refeita num quadro só, e quem já existe é descartado.
- **Como ficaria:** guardar a receita por célula, refeita só se mudam hora, estação, flores ou água. Não juntar os dois sistemas.
- **Espera:** nada, se ficar em `sim/cenario_vivo.ts`; o B120 mexe em `sim/microfauna.ts`.
- **Primeiro passo:** medir o pico. O estudo de [desempenho](../desempenho-navegador/README.md) viu um de 27,7 ms da microfauna, que é o outro sistema. Sem pico, não se faz.

### 9. Peças do desenho, só quando alguém já for mexer ali

- **Cortes da tela:** quatro sistemas se encadeiam na mão, e a ordem só existe num comentário do `main.ts`. Uma lista de etapas a garante (~50 linhas).
- **Remendo de shader com chave viva:** escrito à mão em quatro arquivos; caberia em `remendo.ts` (~30 linhas).
- **Texturas da janela** (`poca_grama.ts`, `queima_grama.ts`, `queima_chao.ts`): a mesma vida escrita três vezes. O cético contou: descontada a classe nova, sobram ~15 linhas.
- **Espelho da água:** pode ler a esfera de cada planta que o recorte da flora já fez, uma conta a menos por malha nova. A sombra não pode: usa outra folga.
- **Juntas da sombra:** `sombra_blocos.ts` e `sombra_juntas.ts` têm o mesmo gerente (~70 linhas), com risco de a sombra piscar.
- **Cartão e lâmina da grama:** 64 linhas iguais no shader. O molde teria tantas opções para só dois usos que ler ficaria pior; juntar só o gradiente e a passagem.

### 1. Uma regra só para o que ela pode fazer (só SOBREVIVÊNCIA)

- **Onde:** tudo em `sim/corpo.ts` e `main.ts`.
  - *Posso pular agora?* Escrita à mão em `_tentarPuloAuto`, `_tentarPuloObstaculo`, `_tentarPuloEncosta` e `_pulinhoPonte`. A primeira esqueceu a sede (`bloqueio.pular`).
  - *Que freio o chão põe?* O traço, o teclado e o passeio aplicam neve, vau e encosta. A perseguição (`_perseguir`) não.
  - *Alcanço a fruta?* Quatro perguntas no `main.ts`, com raios de 0,08, 0,3 e 0,9 e alturas diferentes.
- **De propósito:** cada pulo tem condições a mais, só dele; o dedo procura mais longe que a boca. Isso fica.
- **Como ficaria:** `_podePularSozinha()`, com o que é comum aos quatro; `_freioDoChao()`, chamado uma vez por quadro, porque guarda estado; e uma pergunta de fruta com os raios num lugar só.
- **Ganho:** os defeitos 2C-11, 2C-13 e 2C-14 da caça a bugs (ramo `claude/caca-bugs-2`) nascem daqui. *Provado lá por teste; as cópias foram conferidas aqui.*
- **Risco e prova:** só pode mudar onde há defeito. Trajetória igual, por hash, nos outros casos; teste vermelho sem o conserto. O cético não viu esta proposta.
- **Quando:** com os defeitos da SOBREVIVÊNCIA, que estão só registrados no roadmap (SB1 a SB3), e depois do B119, que mexe em `sim/corpo.ts`.

### 7. Em que está apoiado, e a que altura (só SOBREVIVÊNCIA)

- **Onde:** `main.ts`, `alturaDoApoio` (ela) e `mundoDoPerigo` (caçador e presa).
- **Diferente:** o bicho nunca responde "ponte", e responde "laje" mesmo com o chão mais alto. As duas parecem acidente. *Lido, sem reproduzir.*
- **Como ficaria:** `apoioEm(x, z, prof, saida)`, sem criar objeto; o salto entre pedras e o mergulho seguem só dela.
- **Atenção:** para ela nada muda; para os bichos muda, e por isso vai num commit à parte, como correção.

## Poderiam sair, e ficam

| o que sairia | por que pergunta |
|---|---|
| Ajuste automático das partículas (`particulas_view.ts`, ~40 linhas e ~106 de teste) | nenhum modo do jogo o usa hoje, mas é uma função pronta |
| Passada de reserva para animal sem osso nas patas (`sim/pegadas.ts`, ~120 linhas) | o lobo não precisa; outro corpo, no futuro, talvez |
| Vento antigo em pedra, tronco caído, galho e raiz (`world.ts`, ~15 linhas) | muda a imagem: hoje eles mexem até ~2 cm com o vento |

Decidido pelo operador: os três ficam como estão.

## O que parece repetido e não vale juntar

- **Altura, água e vento no mesmo ponto do quadro:** ~1.000 consultas por quadro, a maioria em pontos diferentes. A repetida é leitura de tabela, tão barata quanto a memória que a evitaria.
- **Folha solta, folha do vento e folha do pulo:** a parte comum já é dividida; o voo e o sorteio são de cada uma, e juntar muda o movimento.
- **Quique da pedra e do fruto:** a pedra rola na encosta; o fruto segue uma curva fechada.
- **Dobra da árvore, da planta baixa e da grama:** cada uma tem memória e teto próprios, por decisão anterior.
- **Conta do shader repetida em TypeScript:** é o gabarito do teste ou serve ao jogo na CPU.
- **Laços que semeiam plantas e pedras:** o comum são duas linhas de sorteio. Sal, folga e recusa são de cada peça, e trocar muda o mundo.
- **Hashes, luminâncias e ruídos parecidos:** constantes diferentes de propósito; juntar muda o mundo ou a imagem.
- **As cinco perguntas de água da geração:** larguras e saídas diferentes; juntar põe chamada a mais em laço quente ou muda o último bit.
- **Malhas de raiz, tronco, junco e pedra:** o traço é parecido, a saída não.
- **Fuga do peixe, saída da rota e travessia; caçador que contorna e ela que desvia:** ponto livre num caso, corpo com largura e memória do traço no outro.
- **Memória do chão e da elevação no Worker:** pedidas ~2 vezes por ponto; o ensaio deu de 85 a 114% do tempo de hoje.
- **Botões de ⚙:** cada opção tem 3 a 6 linhas iguais; uma classe comum trocaria linhas por parâmetros.

## Ordem sugerida

| lote | leva | pode correr junto de | espera por |
|---|---|---|---|
| **R2** | nº 3 e o chão do nº 6 | todos | nada: o protótipo existe |
| **R3** | nº 4 e nº 5, um commit por troca | R2, R4 | B120, só para o vento do nº 5 (`main.ts`) |
| **R4** | nº 2 | R2, R3 | a contagem no aparelho |
| **R5** | resto do nº 6 | R2, R4 | R3 (`mundo_chunks.ts`) |
| **R1** | nº 1 e nº 7 | — | a SOBREVIVÊNCIA ser refinada; B119 (`sim/corpo.ts`) e B120 (`main.ts`) |

- **Recomendado:** R2 e R3; R4 depois da contagem; R1 fica guardado. O nº 8 depende de medida, e o nº 9 não vira lote.
- **Não subir** a `VERSAO_GERADOR` em R2: o mundo tem de sair igual, e o hash antes e depois é o aceite. O B120 muda as plantas: comparar os dois lados sobre a mesma base.
- **Com o estudo da cena e das copas** (ramo `claude/practical-gauss-yy1awj`, `docs/estudos/cena-e-copas/README.md`): a lista da sombra, os atributos e o teste repetido da grama são de lá e não entram aqui.
  - O bloco comum de valores (P3 dele) mexe em todos os materiais: fazer o material do nº 5 antes, e nenhum remendo do nº 9 ao mesmo tempo.
  - A nova ordem dos cartões da copa e o material do nº 5 podem cair em `flora_detalhada.ts`: um depois do outro.

## O que não foi visto

- Aparelho, FPS e imagem. A suíte não rodou com nenhum protótipo.
- `ceu_view.ts`, `sombra_cache.ts` e `mapa_testes_view.ts`, lidos só em parte; `frio_sono.ts`, `barra.ts` e `dieta.ts`, não lidos.
- Repetição dentro dos testes: há pouca cópia de forma (18 trechos em 88 mil linhas), e não foi mais longe que isso.
