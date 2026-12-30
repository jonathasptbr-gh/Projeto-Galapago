# Ideias

Estado: aberto

Assuntos anotados para o caso de o operador querer desenvolver outra hora. **Não é fila:** nada daqui tem número, prioridade nem compromisso, e nenhuma sessão executa daqui. Uma ideia só sai para o Estacionamento ou o roadmap quando o operador pedir, e some da lista se ele a descartar.

Cada ideia traz o título, o que é, o que já se sabe, o que é difícil e a data.

## Geração de quadros para celular fraco (25/12/2026)

- **O que é:** desenhar 30 quadros por segundo e completar até 60 com quadros gerados.
- **O que se sabe:**
  - Não achamos nada pronto para jogo no navegador. A extensão da Qualcomm (QCOM_frame_extrapolation) não está entre as que o Chrome expõe no aparelho testado.
  - Perto disso: Reflex2WebFrameWarp (three.js, desloca o último quadro), Framegen (WebGPU, para vídeo) e o artigo Mob-FGSR (cerca de 2 ms em 720p, em celular).
  - Na câmera ortográfica, andar só desloca a imagem: daria para reaproveitar o quadro e desenhar o animal por cima.
- **Difícil:** girar, zoom, água e vento. E não salva quem não segura 30.

## Animal de bolso: personalizar e jogar junto (30/12/2026)

- **O que é** (operador): a alma do jogo é um mundo de criaturas com poderes, selvagem e todo reativo, de ação e no celular, em que cada um tem o seu animal. Com o jogo estruturado, considerar personalização e skins, coop e PvP.
- **O que se sabe:**
  - A bola de pelo é o animal do jogador; o corpo albino serve de base para personalizar.
  - Dois navegadores conversam direto (WebRTC), sem servidor de jogo: um celular hospeda. O mundo sai da semente, então só as mudanças viajam.
  - Falta o aperto de mão: por QR code na tela, sem servidor, ou por um servidor mínimo, só para apresentar os dois.
- **Difícil:** o que hospeda trabalha e esquenta mais; dois jogadores longe um do outro pedem duas janelas do mapa; pela internet, parte das redes bloqueia a conversa direta; o PvP pede equilibrar todas as combinações.
