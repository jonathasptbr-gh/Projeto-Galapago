// Abre o jogo com o motor de som à mostra: window.__som = { camadas: Map, golpes: [{t, arquivoDur, inicio}] }.
import { abrir } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
export { servir };
export async function abrirComSom(o = {}) {
  const j = await abrir({ base: await servir(), ...o, pref: { 'galapago-som-ligado': '1', ...(o.pref ?? {}) } });
  await j.page.addInitScript(() => {
    const S = (window.__som = { camadas: null, golpes: [], pans: [] });
    const velho = Map.prototype.set;
    Map.prototype.set = function (k, v) {
      if (k === 'vento' && v && typeof v === 'object' && 'arquivo' in v && 'alvo' in v) S.camadas = this;
      return velho.call(this, k, v);
    };
    const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (!this.loop) S.golpes.push({ t: window.__caca?.t ?? 0, dur: +this.buffer.duration.toFixed(2), inicio: a[1], taxa: +this.playbackRate.value.toFixed(2) });
      return st.apply(this, a);
    };
  });
  await j.recarregar();
  await j.toque('touchStart', [[120, 400, 1]]); await j.toque('touchEnd', []);
  await j.passar(200);
  await j.page.waitForFunction(() => window.__GALAPAGO__.som().decodificados >= 15, null, { timeout: 40000 }).catch(() => {});
  console.log('som:', JSON.stringify(await j.ev(() => window.__GALAPAGO__.som())));
  j.camadas = () => j.ev(() => Object.fromEntries([...window.__som.camadas].map(([k, c]) => [k, { alvo: +c.alvo.toFixed(3), corte: Math.round(c.corteHz), toca: !!c.fonte }])));
  return j;
}
