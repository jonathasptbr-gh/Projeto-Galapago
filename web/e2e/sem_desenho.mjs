/**
 * O jogo real sem gastar minutos no desenho por software: só os `gl.draw*` viram nada. O resto roda igual
 * (cena, sombra, programas compilados, contagem de chamadas), então serve ao teste que confere estado.
 * Quem confere pixel desenha de verdade: o boot do smoke, sombra_teto (só o mapa de sombra), agua_reflexo,
 * respingos_chuva, teste_gpu, as etapas da GPU do TESTE DE LIMITES, e pwa.
 */
const trocar = (desenha) => {
  const P = WebGL2RenderingContext.prototype;
  window.__glReal ??= Object.fromEntries(['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'].map((f) => [f, P[f]]));
  for (const [f, real] of Object.entries(window.__glReal)) {
    // 'sombra': só o que vai para um alvo largo como o mapa de sombra; a tela e os passes dela têm até 720 px.
    P[f] = desenha === 'sombra' ? function (...a) { if (this.getParameter(this.VIEWPORT)[2] >= 1024) real.apply(this, a); }
      : desenha ? real : () => {};
  }
};

/** Para o teste inteiro: chamar antes de abrir o jogo (página ou contexto). */
export const semDesenho = (alvo) => alvo.addInitScript(trocar, false);

/** Troca no meio do teste: `false` para, `true` desenha tudo, `'sombra'` só o mapa de sombra. */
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
