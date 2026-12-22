// Uma semente, só o anoitecer (~25 s): os bichos na tela somem/nascem num quadro só?
import { jogo } from './apoio.mjs';
const semente = Number(process.argv[2] ?? 1234), h0 = Number(process.argv[3] ?? 18.7);
const j = await jogo({ semente }); await j.passar(500);
const r = await j.ev(async (h0) => { const g = __GALAPAGO__, c = __caca, y = g.rig.focus.y; g.tempo.pularPara({ estacao: 0, diaDaEstacao: 12, hora: h0 }); for (let k = 0; k < 50; k++) c.quadro(33);
  const foto = () => { const m = new Map(); for (const [id, b] of F.bichos) if (b.estado !== 'escondido' && b.alfa > 0.9 && F.tela(b.x, y, b.z)) m.set(id, b.esp); for (const [id, b] of F.seres) if (b.toca < 1 && b.alfa > 0.9 && F.tela(b.x, y, b.z)) m.set(id, b.esp); return m; };
  const conta = (l) => { const o = {}; for (const e of l) o[e] = (o[e] ?? 0) + 1; return JSON.stringify(o); };
  let a = foto(); const out = [`na tela às ${h0} h: ${conta(a.values())}`];
  for (let k = 0; k < 30 * 14; k++) { c.quadro(33.3); if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0)); const b = foto(); const so = [], na = []; for (const [i, e] of a) if (!F.bichos.has(i) && !F.seres.has(i)) so.push(e); for (const [i, e] of b) if (!a.has(i) && so.length + na.length >= 0) na.push(e); if (so.length + na.length >= 3) out.push(`${g.tempo.estado().hora.toFixed(2)} h, num quadro de 33 ms: somem ${conta(so)}; surgem ${conta(na)}`); a = b; }
  return out; }, h0);
console.log(`semente ${semente}\n` + r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
