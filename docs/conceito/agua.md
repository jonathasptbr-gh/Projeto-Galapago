# Água — o que falta (A6)

> As etapas A0–A5d estão feitas e descritas no [guia da água](../guias/agua.md);
> a direção escolhida pelo operador em 2026-12-10 foi **cristalino**, reflexo
> **R2** (por tela) e brilho **B2** (cintilação na direção do sol), com os
> ajustes registrados no [roadmap](../ROADMAP.md#água--visual-e-fluidez).
> Aqui fica só o que ainda não existe. Escopo: aparência e movimento da água;
> hidrografia, travessia e simulação não mudam.

## A6 — estados e fechamento

- **Estados:** noite, chuva, neve, outono e pântano conferidos na cena real;
  lama e água parada mais turva no pântano (prepara o item 1 e a F3 do
  roadmap).
- **Custo:** cada peça (contorno, profundidade, reflexo, brilho, fluidez,
  respingos) medida nos perfis ALTA/MÉDIA/BAIXA
  ([`qualidade.ts`](../../web/src/qualidade.ts)) e cortada onde pesar.

## Riscos e limites

- Celular: a cena tem ~460–550 chamadas de desenho e ~0,8–1,2 M triângulos
  (captura de 2026-12-10). Captura não mede FPS: o operador confere
  `?debug=1` no aparelho.
- A captura por software não mostra bem brilho e movimento; o acerto fino
  pede rodadas de vídeo/olho no celular.
- Sem gasto externo (texturas pagas, APIs) sem autorização.
