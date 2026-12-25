/**
 * node ensaio/fotos.mjs <estação> <pasta> <modo[:ajuste=valor,…]>… — o mesmo instante em cada modo, num só bloco: o
 * jogo não anda entre um e outro. ANDAR=n: n quadros a 30 por segundo, com a câmera e a água andando. CONTAR=1: só as leituras.
 */
import { writeFileSync } from 'node:fs';
import { abrir, estacao } from './arnes.mjs';
import { ensinarContador } from './contador.mjs';

const [id, pasta, ...modos] = process.argv.slice(2), t0 = Date.now();
const andar = Number(process.env.ANDAR ?? 0), contar = process.env.CONTAR === '1', perto = Number(process.env.PERTO ?? 0);
const j = await abrir(estacao(id), { antes: contar ? ensinarContador : null });
if (perto) {
  await j.page.evaluate((h) => window.__GALAPAGO__.rig.setHeight(h), perto);
  await j.page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
}
await j.page.evaluate(() => {
  const G = window.__GALAPAGO__, cont = {};
  G.world.group.parent.traverse((o) => {
    if (o.material?.name !== 'agua_contorno' || !o.visible) return;
    const p = o.geometry.attributes.position, e = o.matrixWorld.elements;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + e[12], y = p.getY(i) + e[13], z = p.getZ(i) + e[14];
      if (Math.hypot(x - G.rig.focus.x, z - G.rig.focus.z) > 14) continue;
      const k = y.toFixed(1); cont[k] = (cont[k] ?? 0) + 1;
    }
  });
  window.__REFLEXO__.niveis = Object.entries(cont).sort((a, b) => b[1] - a[1]).slice(0, 8);
  window.__REFLEXO__.ref = Number(window.__REFLEXO__.niveis[0][0]);
});
console.log(id, 'aberto', Date.now() - t0, JSON.stringify(await j.page.evaluate(() => window.__REFLEXO__.niveis)));
await j.desenhar(true);
const saida = await j.page.evaluate(({ modos, andar, contar, tremor }) => {
  const E = window.__REFLEXO__, G = window.__GALAPAGO__, f = G.rig.focus.clone(), t = E.agua.uAguaTempo, tempo = t.value, saida = [];
  const quadro = () => G.testeGpu.desenharParado();
  quadro();
  for (const m of modos) {
    const [modo, aj = ''] = m.split(':');
    Object.assign(E, { reducao: 2, passoPontos: 2, cada: 1, simples: 1, encaixe: 1, grama: false, folga: 0.08, quadro: 0, gasto: null }, Object.fromEntries(aj.split(',').filter(Boolean).map((p) => { const [k, v] = p.split('='); return [k, Number(v)]; })), { modo });
    const s = { m, fotos: [] };
    if (contar) { quadro(); s.conta = window.__contar(quadro); }
    else for (let k = 0; k < Math.max(1, andar); k++) {
      if (tremor) {
        // 5 px inteiros para o lado, com a água parada.
        const d = E.agua.uAguaCamDireita.value, u = 5 * 2 * E.agua.uAguaMeiaTela.value.x / G.pipeline.getSize().w;
        G.rig.focusOn(f.x + k * u * d.x, f.y, f.z + k * u * d.z);
      } else if (andar) { G.rig.focusOn(f.x + k * 0.07, f.y, f.z + k * 0.045); t.value = tempo + k / 30; }
      quadro();
      s.fotos.push(G.pipeline.renderer.domElement.toDataURL('image/png'));
    }
    G.rig.focusOn(f.x, f.y, f.z);
    t.value = tempo;
    s.gasto = E.gasto;
    saida.push(s);
  }
  return saida;
}, { modos, andar, contar, tremor: process.env.TREMOR === '1' });
for (const s of saida) {
  s.fotos.forEach((u, k) => writeFileSync(`${pasta}/${process.env.TREMOR === '1' ? 'tr_' : ''}${id}${perto ? '_perto' : ''}_${s.m.replace(/[:=,]/g, '_')}${andar ? `_${String(k).padStart(2, '0')}` : ''}.png`, Buffer.from(u.split(',')[1], 'base64')));
  console.log(id, s.m, JSON.stringify({ gasto: s.gasto, conta: s.conta }));
}
console.log('fim', Date.now() - t0);
await j.fechar();
