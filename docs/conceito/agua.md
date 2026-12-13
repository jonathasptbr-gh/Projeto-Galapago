# Água — direção

> As etapas A0–A6 estão feitas e descritas no [guia da água](../guias/agua.md);
> a direção escolhida pelo operador em 2026-12-10 foi **cristalino**, reflexo
> **R2** (por tela) e brilho **B2** (cintilação na direção do sol), com os
> ajustes registrados no [roadmap](../ROADMAP.md#água--visual-e-fluidez-feito).
> Este texto vale para o que ainda vai nascer em volta da água e para ajustes
> de aparência.

## Alvo

- **Cristalino** nos lagos e rios: leito à vista no raso, cor pela
  profundidade, reflexo da cena e cintilação do astro de frente.
- **Pântano parado e turvo:** água opaca que espelha o céu, leito escondido;
  a cor e a absorção ficam em `estilo.json` (`agua.turva`,
  `agua.absorcao_turva`) para ajuste a pedido.
- Peças novas na água (plantas da F3, fauna de água) seguem a luz e o clima
  da cena e cabem nos cortes por perfil (ALTA/MÉDIA/BAIXA) só por uniforms.

## Fora do que existe

- **Gelo:** no inverno a água segue líquida. Congelar é decisão do operador
  (muda travessia e mecânica, não só aparência).
- Margens, várzea, pântano e plantas de água formam o bloco
  [rios, margens e pântano](../ROADMAP.md#rios-margens-e-pântano-agora) (R1–R6).
- **Grama sob a poça** (achado da A7): a grama é instanciada na montagem do
  chunk e não lê a água da grade, então a poça de chuva no gramado fica quase
  toda escondida pelas lâminas — antes e depois da A7. Deitar ou encurtar a
  grama onde há água viva (uma amostra a mais por instância de grama, e uma
  textura da profundidade subindo quando a grade muda) é decisão de design e
  de custo do operador. A água em chão nu (cratera, aterro, margem) já aparece.

## Riscos e limites

- Celular: a cena tem ~460–550 chamadas de desenho e ~0,8–1,2 M triângulos
  (captura de 2026-12-10). Captura não mede FPS: o operador confere
  `?debug=1` no aparelho.
- A captura por software não mostra bem brilho e movimento; o acerto fino
  pede rodadas de vídeo/olho no celular.
- Sem gasto externo (texturas pagas, APIs) sem autorização.

## Tipos de margem (análise, 2026-12-13)

Pedido do operador depois da A8c: hoje quase toda margem é o mesmo perfil
(concha + faixa rasa + subida até o chão, com lama), e lê como "valeta".
O barranco agradou porque a grama vai até a borda dele. Possibilidades, todas
como parâmetros contínuos do mesmo perfil (`chaoCortado`: largura da faixa
rasa, largura e expoente da subida) mais o alcance da grama
(`pertoDaAguaNaArea`) e da lama (casca), escolhidos por lado do rio pelo
contexto e por um ruído largo, sem fronteira:

| tipo | forma | onde nasce | o que muda |
|---|---|---|---|
| **gramado até a água** | encosta mansa e larga, sem faixa de lama; a grama encolhe só nos últimos 0,1–0,4 u e alguns fios ficam na água rasa | campo e planície, chão pouco acima do rio (< ~0,4 u), trecho reto ou de remanso | subida larga e de expoente baixo; faixa de grama curta; lama só em manchas raras |
| **várzea / brejo** | faixa larga quase no nível, água espalhando em dedos rasos, juncos/taboa | baixada ao lado do rio, perto do lago e do pântano | faixa rasa de 2–4 u; poças fixas rasas; flora nova de brejo |
| **praia de cascalho** (existe na curva de dentro) | banco de seixos largo | curva de dentro | só ampliar: banco maior nas curvas fortes |
| **barranco** (A8c) | parede de terra, grama até a borda | curva de fora, canal encaixado | variar altura e camadas de terra; raízes expostas |
| **laje de pedra** | margem e leito de rocha, pequenos degraus d'água | serras (chão alto e íngreme), corredeiras | rocha no lugar da lama; pedras grandes; os degraus do nível viram quedinhas |
| **terraço** | dois níveis: um patamar baixo (várzea estreita) e, atrás, o barranco | rio médio e grande, vale largo | perfil com dois degraus em vez de um |
| **beira de mata** | árvore inclinada sobre a água, raízes na beira, folhas boiando | floresta | decoração da flora na beira; sombra na água |

Recomendação: começar pelo **gramado até a água**, que mais diversifica
com menos peça nova (só parâmetros do perfil, da grama e da lama), e pela
**várzea** perto do lago. Depois a laje de pedra nas serras. Cada lado do rio
ganharia uma "receita" contínua (como o `barranco` da A8c), levada ao chão
por mais canais do atributo `margemViva` (a receita e o gramado existem
desde a R1: [guia](../guias/agua.md#receita-de-margem-e-gramado-até-a-água-r1)). Decidido em 2026-12-13: todos
entram, na ordem do [roadmap](../ROADMAP.md#rios-margens-e-pântano-agora)
(R1 gramado, R2 cascalho e barranco, R3 várzea, R4 pântano, R5 laje, R6 beira
de mata com a F3); o terraço fica na fila do bloco.
