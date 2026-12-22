// Cratera ao lado/sob a ponta de um tronco caído, com o PÉ dele fora do buraco.
// ESPERADO: o tronco continua ali (o pé está em chão sem planta tirada). OBTIDO: some inteiro, colisor e desenho, na troca do chunk.
import { abrir } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
const base = await servir(); let tot = 0, some = 0;
for (const semente of (process.argv[2] ?? '42,7').split(',').map(Number)) {
  const j = await abrir({ semente, base, pref: { 'galapago-hab-cratera': '1' } });
  await j.passar(300);
  const lista = await j.ev(() => { const g = __GALAPAGO__, o = g.origem; return g.cenaJanela.caidas().filter((f) => [f.x0, f.x1].every((x) => x > o.x + 8 && x < o.x + 72) && [f.z0, f.z1].every((z) => z > o.y + 8 && z < o.y + 72)); });
  console.log('semente', semente, 'troncos', lista.length);
  for (const f of lista) {
    const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), ux = (f.x1 - f.x0) / L, uz = (f.z1 - f.z0) / L;
    const d = 2.6; // do pé ao centro do buraco (além do fundo, que vai a 2,35 m), na linha do tronco
    const cx = f.x0 + ux * d, cz = f.z0 + uz * d;
    const conta = () => j.ev(([x, z]) => { const g = __GALAPAGO__, q = (v) => Math.hypot(v.x0 - x, v.z0 - z) < .05; let desenho = 0; const m = new Float32Array(16);
      for (const c of g.cenaJanela.conteudoAtual.chunks) c.grupo.traverse((o) => { if (!/caido/i.test(o.name) || !o.instanceMatrix) return; for (let i = 0; i < o.count; i++) { const e = o.instanceMatrix.array; if (Math.hypot(e[i * 16 + 12] - x, e[i * 16 + 14] - z) < .6) desenho++; } });
      return { forma: g.cenaJanela.caidas().some(q), colisor: g.cenaJanela.colisoresCorpo().some((c) => c.tipo !== 'pedra' && Math.hypot(c.ax - x, c.az - z) < .3), desenho }; }, [f.x0, f.z0]);
    const a = await conta();
    const s = await j.ev(([x, z]) => { const g = __GALAPAGO__, c = g.corpo, o = g.origem, n = g.edicoesRelevo.length; c.cancelarRota(); c.pos = { x: (x - 3 - o.x) * 32, y: (z - o.y) * 32 }; c.olhar = { x: 1, y: 0 }; g.editarRelevo('cratera'); const e = g.edicoesRelevo.at(-1); if (g.edicoesRelevo.length === n) return null; return e; }, [cx, cz]);
    if (!s) { console.log('  recusada (chão já mexido)'); continue; }
    let b; for (let k = 0; k < 30; k++) { await j.passar(200); await new Promise((r) => setTimeout(r, 40)); b = await conta(); if (!b.forma && k > 3) break; }
    const dp = Math.hypot(s.x - f.x0, s.z - f.z0), reb = dp < 3 ? .8 * (1 - dp * dp / 9) ** 2 : 0;
    tot++; if (!b.forma) some++;
    console.log(`  ${f.tipo} comprimento ${L.toFixed(1)} m, pé a ${dp.toFixed(2)} m do centro (rebaixo no pé ${reb.toFixed(3)}, limite 0,12): antes ${JSON.stringify(a)} depois ${JSON.stringify(b)} ${!b.forma ? '<<< SUMIU' : ''}`);
  }
  const n = () => j.ev(() => __GALAPAGO__.cenaJanela.caidas().length); await j.passar(3000); const v = await n(); await j.recarregar(); await j.passar(500); console.log('  troncos na janela: no fim', v, '| depois de recarregar', await n(), '| origem', JSON.stringify(await j.ev(() => __GALAPAGO__.origem)));
  console.log(j.erros.slice(0, 2)); await j.fechar();
}
console.log(`ESPERADO 0 sumidos; OBTIDO ${some} de ${tot}`); process.exit(0);
