/**
 * Devolve a vez ao navegador entre duas fatias de trabalho da abertura.
 *
 * Por dois caminhos, o que voltar primeiro: o Chromium às vezes não dispara um
 * `setTimeout(0)` que ninguém cancelou, com os outros temporizadores andando
 * (raro; flagrado no contêiner, e no CI só se viu a abertura parada), e só com ele ela não terminava.
 */
export const ceder = (): Promise<void> => new Promise((volta) => {
  const canal = new MessageChannel();
  const chegou = (): void => {
    clearTimeout(relogio);
    canal.port1.onmessage = null;
    canal.port1.close();
    volta();
  };
  const relogio = setTimeout(chegou, 0);
  canal.port1.onmessage = chegou;
  canal.port2.postMessage(null);
});
