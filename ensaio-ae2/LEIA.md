# Ensaio AE2 — arte plana no modo Artístico

Só imagem: nada daqui vai ao `main` nem ao site, e o Natural não muda. O estilo é um remendo aplicado por cima do jogo já
aberto (`plano.js`); no código do jogo só há duas funções expostas para o ensaio (`porMomento` e `atearEmVolta`, em `web/src/main.ts`).

## Repetir uma imagem

1. `cd web && pnpm install && pnpm build`; `mkdir -p /tmp/ae2`.
2. Abrir uma sessão por lugar, em segundo plano, e esperar `pronta`:
   `node ensaio-ae2/sessao.mjs 7001 "semente=20261130&lugar=577,-835&modo=artistico" 720 1280`
3. Hoje e plano da mesma cena, em `/tmp/ae2/NOME-{hoje,plano}.png`:
   `node ensaio-ae2/par.mjs 7001 mata "{x:577,z:-832.5,yaw:0,mes:1,hora:10}"`
   (4º argumento: recorte `{x,y,width,height}`; 5º: espera em ms, 2500 com `fogo:true`).
4. Prancha: `python3 -I ensaio-ae2/prancha.py saida.jpg 1400 "Título" hoje=a.png plano=b.png / "Outro" ...`
5. `node ensaio-ae2/fotos.mjs PORTA roteiro.js` roda os outros roteiros: `resolucoes.js` (720/540/360), `tremor.js`,
   `fonte.js` (guarda os programas; `leituras.py` conta as leituras) e `cortes.js` (trocar `ALT` por 999 e `NOME`; **estraga a grama da
   sessão**, que tem de ser reaberta depois).

| imagem | lugar | cena |
|---|---|---|
| mata, chuva, resolução, metade da grama | 577,-835 | yaw 0; chuva: `mes:0,hora:12,clima:'chuva'`; metade: `window.__metade = true` antes de `h.plano(true)` |
| cachoeira | -531,275 | yaw 0, `foco:[0,13]` |
| encontro de rios | -987,605 | yaw 1.571 |
| outono | -355,567 | yaw 1.571, `mes:2,dia:20` |
| neve | 513,-627 | yaw 1.571, `mes:3,hora:11,clima:'neve'` |
| campo de dia e de noite | 276,-534 | yaw 1.571; noite: `mes:1,dia:14,hora:22` |
| fogo | -211,539 | yaw 0, `mes:1,hora:17,fogo:true` |

`mes`: 0 primavera a 3 inverno. `foco` e clima ficam da cena anterior: repor sempre. A primeira leva (`l1-*`) é de uma versão anterior do
`plano.js` (sombra de 5 leituras e arbusto de fruto mais claro) e de câmera um pouco mais perto.

## O estilo

Os números estão em `P`, no alto do `plano.js`. Cor sem grão; luz em dois tons; sombra de borda cortada, com 1 leitura no lugar de 5; a copa
não lê sombra; planta baixa a pega a 45 %; pedra com a cor de cada face; água em três faixas de fundura, com linha branca na margem; queda branca;
chama em gota de três tons; chuva e neve com menos peças, maiores e nítidas. Desfoque das pontas e feixes de luz desligados.

**Imagem menor com contorno** (`PLANO.resolucao(lado, contorno, traco)`): no passe final, cada pixel olha os 9 vizinhos da imagem menor, acha a cor
mais clara e a mais escura e escolhe um lado. Entra no lugar do FXAA, com o mesmo número de leituras (22 no passe inteiro).

## Contas (semente 20261130, 720×1280, câmera padrão; pior quadro de 7 a 10)

| lugar | hoje: chamadas / mil triângulos | sem pré-passes | + planta baixa e tronco sem sombra | + metade da grama |
|---|---|---|---|---|
| mata fechada 513,-627 (verão) | 252 / 415 | 214 / 322 | 208 / 304 | 204 / 210 |
| mata 577,-835 | 195 / 331 | 163 / 261 | 125 / 204 | 145 / 168 |
| cachoeira | 212 / 356 | 205 / 316 | 159 / 283 | 202 / 197 |

- O estilo sozinho não muda triângulo nem chamada: as diferenças vistas são do quadro em que o mapa de sombra se refaz.
- **Esse refazer suja as colunas de chamadas** (~60 a mais quando cai na amostra; por isso há número que sobe). Triângulos também o levam.
- A coluna "metade da grama" corta a lista ao meio; na imagem (`l2-grama-metade.jpg`) a metade sai por sorteio, como seria no jogo.

Leituras de textura por pixel, no máximo (os dois lados de cada desvio): chão 42 → 15; laje da montanha 31 → 9; rocha 20 → 2; relevo 15 → 9;
tronco 7 → 2; copa 6 → 1; planta baixa e fruto 5 → 1; grama 3 → 3; moita 3 → 5; água 5 → 7. Vezes a área pintada de cada um: mata ~28 a 37 % menos,
cachoeira ~60 % menos (estimativa pelo máximo). A água fica mais cara por pixel e é desenhada em pixel cheio.

Pixels da cena: 540 = 56 % de 720; 360 = 25 %.

Tremor ao andar de lado (`tremor.js`; % de pixels que piscam): 720 em meio pixel 1,8; 540 sem contorno 2,6; 540 com contorno 2,4; 360 com contorno 3,2;
**com a câmera presa à grade da imagem menor e a sobra devolvida no passe final: 540 0,08; 360 0,10**.

## Errado ou sem prova

- Sem placa de vídeo aqui: tempo de quadro e FPS não foram medidos, em nenhum aparelho.
- O tremor só foi medido com a câmera andando de lado e tudo parado; girar, dar zoom, vento, bichos e chuva não.
- Em 360 as pernas do lobo, as hastes e as flores miúdas quebram.
- O lobo claro perde contraste na neve; folhas no chão e cascalho ainda têm muito desenho; a parte de cima da queda tem uma emenda cinza.
- Bichos pequenos, cogumelos e luz do amanhecer não têm prancha: os bichos só recebem a luz lisa.
- `sombra` da moita é a do cartão de hoje: o modelo em 3D é do R62.
- Se `h.plano` devolver âncoras faltando em `grama-cartao`, é a chamada de ensaio que só colhe uniforms.

## Formas simples (terceira leva, pedido do operador de 28/12)

`imagens/l3-formas-simples.jpg`. `formas.js` troca, por cima do `plano.js`, a textura da grama e da beira (lâminas largas de ponta redonda,
junco de três hastes, moita em nuvem de três tons) e a malha das plantas baixas, do pássaro e do rato por bolas, folhas largas e espigas; alisa a
malha do lobo. `regras.js` diz que desenho e que cores cada planta leva. `node ensaio-ae2/forma_foto.mjs PORTA nome '{cena}' ALTURA 1` tira
hoje e proposta (os caminhos no alto do arquivo são os da máquina do ensaio).

- As plantas trocadas não têm vento, passagem nem estação; o fruto fica no lugar da planta de hoje, e parte dele sai solta no ar.
- A rocha da imagem é a do ramo `claude/ae2-rocha-plana`, não a do `plano.js`.
- Tirada antes das moitas em 3D do R62.
