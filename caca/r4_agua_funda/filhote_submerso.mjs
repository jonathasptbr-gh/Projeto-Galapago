// A água funda é contada em metros fixos; o corpo muda com a fase. Mede quanto do MODELO fica acima da lâmina.
import { abrir, fim } from './base.mjs';
const [s, q, x, z] = [+(process.argv[2] ?? 5), process.argv[3] ?? 'x=168&z=94', +(process.argv[4] ?? 168.5), +(process.argv[5] ?? 96.5)];
for (const sob of ['1', '0']) {
  const j = await abrir({ semente: s, query: q, pref: { 'galapago-sobrevivencia': sob } });
  console.log(await j.ev(async ([x, z]) => { const G = __GALAPAGO__; T.por(x, z); await __caca.passar(600, 16.7); const out = [];
    for (const modo of ['parada', 'andando']) { if (modo === 'andando') { const m = T.m(); T.ir([[m.x, m.z], [m.x + 1, m.z], [m.x + 3, m.z]]); await __caca.passar(700, 16.7); }
      const m = T.m(), t = T.topo(), l = T.lam(m.x, m.z); out.push(`${modo}: porte ${G.world.wolf.root.scale.x.toFixed(2)} fundo ${G.profundidadeAgua(m.x, m.z).toFixed(2)} m; topo do modelo − lâmina = ${(t.alto - l).toFixed(3)} m; do corpo fora d'água ${(100 * t.ys.filter((y) => y > l).length / t.ys.length).toFixed(0)} %; altura do modelo ${(t.alto - Math.min(...t.ys)).toFixed(2)}`); }
    return out.join('\n'); }, [x, z]));
  if (sob === '0') await fim(j); await j.fechar();
}
