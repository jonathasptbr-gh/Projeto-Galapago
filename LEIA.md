# Flora macia: imagens e ensaio (não vai ao main)

Nas imagens, à esquerda (ou na coluna da esquerda) é antes; à direita, depois.

- `bancada/`: uma malha do pacote só, com o material do jogo, sobre chão liso. Copie para uma pasta fora do repositório.
  `JOGO=<repo>/web NOME=novo <repo>/web/node_modules/.bin/vite build -c vite.config.mjs`, depois
  `echo "/tmp/x.png|F2_Morango_0,arbusto,0,0,0,0,1|0,1,3,0,0.3,0,30|1200|700" | node foto.mjs novo`.
  Linha: saída | `malha,tipo,x,y,z,giro,escala;…` | câmera `x,y,z,alvo x,y,z,abertura` | largura | altura.
- `foto_jogo.mjs`: o jogo de verdade (o `dist` já feito), de perto, com hora e estação:
  `node foto_jogo.mjs <repo> <prefixo> 42 <x,z do lobo> "11;1,13;2,12;3,22;1" "<câmera x,y,z,alvo x,y,z,zoom>"`.
  A altura da câmera conta do chão do lobo. Exige `GALAPAGO_CHROMIUM=/opt/pw-browsers/chromium`.
- Os caminhos do repositório dentro dos scripts são os da nuvem (`/home/user/Projeto-Galapago`).
