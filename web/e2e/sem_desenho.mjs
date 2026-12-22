/**
 * O jogo real sem gastar minutos no desenho por software: só os `gl.draw*` viram nada. O resto roda igual
 * (cena, sombra, programas compilados, contagem de chamadas), então serve ao teste que confere estado.
 * Quem confere pixel ou contexto desenha de verdade: smoke, sombra_teto e teste_gpu.
 */
export async function semDesenho(alvo) {
  await alvo.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype;
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[f] = () => {};
  });
}
