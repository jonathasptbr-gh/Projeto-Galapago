// Abre a cópia ALVO com o motor de som à mostra (window.__som.camadas) e conta as automações do Web Audio.
import { pathToFileURL } from 'node:url';
export const ALVO = process.env.ALVO;
const imp = (p) => import(pathToFileURL(`${ALVO}/${p}`).href);
export async function abrirSom(o = {}) {
  const { abrir } = await imp('caca/jogo.mjs'); const { servir } = await imp('caca/clima_tempo/servidor.mjs');
  const j = await abrir({ base: await servir(), ...o, pref: { 'galapago-som-ligado': '1', ...(o.pref ?? {}) } });
  await j.page.addInitScript(() => {
    const S = (window.__som = { camadas: null, golpes: 0, autom: 0, coaxos: 0 });
    const velho = Map.prototype.set;
    Map.prototype.set = function (k, v) { if (k === 'vento' && v && typeof v === 'object' && 'arquivo' in v && 'alvo' in v) S.camadas = this; return velho.call(this, k, v); };
    for (const f of ['setTargetAtTime', 'cancelScheduledValues']) { const a = AudioParam.prototype[f]; AudioParam.prototype[f] = function (...x) { S.autom++; return a.apply(this, x); }; }
    const os = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...x) { S.coaxos++; return os.apply(this, x); };
  });
  await j.recarregar();
  await j.toque('touchStart', [[120, 400, 1]]); await j.toque('touchEnd', []);
  await j.passar(200);
  await j.page.waitForFunction(() => window.__GALAPAGO__.som().decodificados >= 15, null, { timeout: 60000 }).catch(() => {});
  j.vol = () => j.ev(() => Object.fromEntries([...window.__som.camadas].map(([k, c]) => [k, +c.alvo.toFixed(3)])));
  j.camadas = () => j.ev(() => Object.fromEntries([...window.__som.camadas].map(([k, c]) => [k, { alvo: +c.alvo.toFixed(4), corte: Math.round(c.corteHz), toca: !!c.fonte, x: c.pos.x, z: c.pos.z }])));
  j.ir = (x, z) => j.ev(([x, z]) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; }, [x, z]);
  j.clicar = (id) => j.ev((id) => document.getElementById(id)?.click(), id);
  j.hora = (o) => j.ev((o) => window.__GALAPAGO__.tempo.pularPara(o), o);
  return j;
}
