// CETICO r2_fauna-1: boot normal, sem mexer na hora; controle = CLIMA forcado (botao) cujo vento fica baixo.
import { jogo } from '../r2_fauna/apoio.mjs';
const [, , s = '1234', rot = '', S = '75'] = process.argv;
const j = await jogo({ semente: +s }); await j.passar(500);
const r = await j.ev(async ({ rot, S }) => { const g = __GALAPAGO__, c = __caca, out = [];
  const b = document.getElementById('climaForcado'); const nomes = [];
  if (rot) for (let k = 0; k < 20; k++) { b.click(); nomes.push(b.textContent); if (b.textContent.includes(rot)) break; }
  out.push(b.textContent + ' ' + nomes.join('|')); let t = 0, rec = 0, seguidos = new Map();
  for (let k = 0; k <= S * 20; k++) { c.quadro(50); t += .05;
    if (k % 200 === 0) { await new Promise((r) => setTimeout(r)); const A = [...F.bichos.values()].filter((b) => b.esp === 'passaro'), p = F.pos(); const cel = A.filter((b) => Math.hypot(b.casaX - p.x, b.casaZ - p.z) < 14);
      out.push(`${t.toFixed(0)} s h${g.tempo.estado().hora.toFixed(1)} vento ${JSON.parse(g.registro()).clima?.vento}: passaros ${A.length}; casa a <14 m dela ${cel.length}, desses eles mesmos a <14 m ${cel.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < 14).length}; na tela ${A.filter((b) => b.estado !== 'escondido' && F.tela(b.x, g.rig.focus.y, b.z)).length}; max longe de casa ${Math.max(0, ...A.map((b) => Math.hypot(b.x - b.casaX, b.z - b.casaZ))).toFixed(0)} m; escondidos ${A.filter((b) => b.estado === 'escondido').length}`); } }
  return out; }, { rot, S: +S });
console.log(r.join('\n'), j.erros); await j.fechar(); process.exit(0);
