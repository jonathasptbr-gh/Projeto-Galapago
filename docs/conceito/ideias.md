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
