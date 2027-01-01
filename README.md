# CM2, etapa 2: o traço branco

Fotos do jogo em 720p, semente 42, primavera, 11 h (fora noite e neve).

- `antes_*` e `depois_*`: o mesmo lugar, no `main` e no lote.
- `riscos_sem` e `riscos_com`: o mesmo rio sem e com os riscos da correnteza. O lote publica **com** eles.
- As outras (`lago`, `noite`, `chuva`, `cheia`, `neve`, `pantano`, `cachoeira`, `corredeira`, `artistico_depois`) são de antes de os riscos voltarem; fora os riscos no Natural, o resto é o do lote.

Custo contado (`bench/custo_fragmento.mjs`, estação `lago`), em milhões de peso por quadro: antes 3521 (3431 nos quadros em que o espelho não se refazia), sem riscos 3431, com riscos 3444. Chamadas 283 → 259; triângulos −15%. Os riscos custam 0,5% do quadro no `lago` e 0,3% em `pedras`.
