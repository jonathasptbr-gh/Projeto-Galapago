// CETICO r2_fauna-2: instancias DESENHADAS com alfa cheio na tela; tempo passa sozinho; controle ao meio-dia.
import { jogo } from '../r2_fauna/apoio.mjs';
const [, , s = '7', foto = ''] = process.argv;
const j = await jogo({ semente: +s, desenho: false, largura: 300, altura: 600 }); await j.passar(500);
for (const h0 of [12, 18.6]) {
  const r = await j.ev(async (h0) => { const g = __GALAPAGO__, c = __caca, out = [], y = g.rig.focus.y; g.tempo.pularPara({ estacao: 0, diaDaEstacao: 12, hora: h0 }); for (let k = 0; k < 60; k++) c.quadro(33);
    const foto = () => { const m = new Map(); for (const M of [F.bichos, F.seres]) for (const [id, b] of M) if (b.estado !== 'escondido' && !(b.toca >= 1) && b.alfa > .9 && F.tela(b.x, y, b.z)) m.set(id, b.esp); return m; };
    let a = foto(), some = 0, surge = 0, maior = 0; for (let k = 0; k < 30 * 12; k++) { c.quadro(33.3); if (k % 20 === 0) await new Promise((r) => setTimeout(r)); const b = foto(); let n = 0, m = 0; for (const [i] of a) if (!F.bichos.has(i) && !F.seres.has(i)) n++; for (const [i] of b) if (!a.has(i) && !(F.bichos.get(i)?.trajeto)) m++; some += n; surge += m; if (n + m > maior) { maior = n + m; out[0] = `pior quadro h${g.tempo.estado().hora.toFixed(2)} luz ${g.tempo.estado().luzSolar.toFixed(3)}: somem ${n} surgem ${m}`; } a = b; }
    return `inicio ${h0} h, 12 s: somem ${some}, surgem ${surge}; ${out[0] ?? 'nenhum'}`; }, h0);
  console.log('semente', s, r);
}
if (foto) { // duas imagens: logo antes e logo depois da virada
  await j.ev(async () => { const g = __GALAPAGO__, c = __caca; g.tempo.pularPara({ estacao: 0, diaDaEstacao: 12, hora: 18.8 }); for (let k = 0; k < 60; k++) c.quadro(33); });
  await j.ev(async () => { const g = __GALAPAGO__, c = __caca; while (g.tempo.estado().luzSolar >= .152) c.quadro(33.3); });
  for (const n of ['antes', 'depois']) { await j.ev(() => { __caca.desenho = true; __caca.quadro(16); __GALAPAGO__.pipeline.renderer.getContext().finish(); });
    const url = await j.ev(() => { const cv = document.getElementById('game'); __caca.quadro(1); return cv.toDataURL('image/png'); });
    (await import('node:fs')).writeFileSync(new URL(`./noite_${n}.png`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
    await j.ev(() => { __caca.desenho = false; for (let k = 0; k < 50; k++) __caca.quadro(33.3); }); }
}
console.log(j.erros); await j.fechar(); process.exit(0);
