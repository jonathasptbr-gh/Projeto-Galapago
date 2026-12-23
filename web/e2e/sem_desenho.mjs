/**
 * O jogo real sem gastar minutos no desenho por software: só os `gl.draw*` viram nada. O resto roda igual
 * (cena, sombra, programas compilados, contagem de chamadas), então serve ao teste que confere estado.
 * Quem confere pixel desenha de verdade: smoke, sombra_teto, teste_gpu e pwa.
 */
const trocar = (desenha) => {
  const P = WebGL2RenderingContext.prototype;
  window.__glReal ??= Object.fromEntries(['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'].map((f) => [f, P[f]]));
  for (const f in window.__glReal) P[f] = desenha ? window.__glReal[f] : () => {};
};

/** Para o teste inteiro: chamar antes de abrir o jogo (página ou contexto). */
export const semDesenho = (alvo) => alvo.addInitScript(trocar, false);

/** Só para o preparo de um teste que desenha: `false` para, `true` volta. */
export const desenhar = (page, liga) => page.evaluate(trocar, liga);
