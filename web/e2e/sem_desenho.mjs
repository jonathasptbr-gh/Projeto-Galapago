/**
 * O jogo real sem gastar minutos no desenho por software: só os `gl.draw*` viram nada. O resto roda igual
 * (cena, sombra, programas compilados, contagem de chamadas), então serve ao teste que confere estado.
 * Quem confere pixel desenha de verdade: smoke, sombra_teto, agua_raio, teste_gpu e pwa.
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

/**
 * Para o relógio virtual 5 s adiante, correndo os quadros até lá. Na máquina lenta esses 5 s podem passar
 * entre ler a hora e parar, e o Playwright recusa voltar ao passado: lê de novo e para outra vez.
 */
export const pararRelogio = async (page) => {
  for (let i = 0; ; i++) {
    try {
      return await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5000);
    } catch (e) {
      if (i >= 4 || !String(e).includes('fast-forward to the past')) throw e;
    }
  }
};
