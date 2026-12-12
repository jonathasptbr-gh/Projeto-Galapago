# Água — direção

> As etapas A0–A6 estão feitas e descritas no [guia da água](../guias/agua.md);
> a direção escolhida pelo operador em 2026-12-10 foi **cristalino**, reflexo
> **R2** (por tela) e brilho **B2** (cintilação na direção do sol), com os
> ajustes registrados no [roadmap](../ROADMAP.md#água--visual-e-fluidez).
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
- O banhado em volta do pântano (travessia lenta e neblina baixa) é o item 1
  da Fase 1; taboa, nenúfar e junco, a F3.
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
