import { inicioDoMundo } from '@w/sim/mapa/inicio';
import { primeiraMontanha } from '@w/sim/mapa/montanha';
import { baciasDescritasNaArea } from '@w/sim/mapa/hidrografia';
import { aguaFixaEm, alturaProcedural, baseJogo } from '@w/sim/mapa/relevo';
import { gerarChunkRelevo } from '@w/sim/mapa/relevo_chunk';
import { comOsDoCorte, laminaDoCampo, margemETetoDoCampo } from '@w/sim/mapa/margem_chunk';
import { malhaDaQueda, tracoDaQueda, LENCOL, SOLEIRA } from '@w/sim/mapa/traco_queda';
import { TAMANHO_CHUNK as T } from '@w/sim/mapa/campo';
import { beirasEmVolta } from '@t/apoio/lamina_solta';
import { riosNoVale } from '@t/apoio/rios_no_vale';
import { naQueda, quedasDaMontanha } from '@t/apoio/quedas';
for (const s of process.argv.slice(2).map(Number)) {
  const r: any = { s }, m = primeiraMontanha(s), R = 620;
  // B84: crista na coroa
  const c = riosNoVale(m.x - R, m.z - R, m.x + R, m.z + R, s, 4, 480, R); r.coroa = c.pontos; r.crista = c.crista; r.piorCrista = +c.pior.toFixed(2); r.sobe = c.sobe;
  // B108: beira no ar em volta do começo
  const [x, z] = inicioDoMundo(s), b = beirasEmVolta(x, z, 40, s), L = (q: (a: number) => boolean) => +b.filter((p) => q(p.alto)).reduce((n, p) => n + p.comprimento, 0).toFixed(2);
  r.linha = L(() => true); r.a12 = L((a) => a > 0.12); r.a20 = L((a) => a > 0.2); r.a40 = L((a) => a > 0.4); r.enterrada = L((a) => a < -0.05);
  // furo: lagoas de baixada com caixas cruzadas: água sobre fundo a mais de 0,6 u dentro da caixa comum, com vizinho seco a 0,5 u
  let furo = 0; const vi = new Set<string>();
  for (const bb of baciasDescritasNaArea(-500, -500, 500, 500, s, baseJogo)) for (const rr of bb.rios) { const ps = rr.passagens; for (let i = 0; i < ps.length; i++) for (let j = 0; j < ps.length; j++) { const a = ps[i], q = ps[j]; if (i === j || !(a.lagoa || a.lagoas.length) || a.nivel - q.nivel < 0.3) continue; const x0 = Math.max(a.caixa[0], q.caixa[0]), x1 = Math.min(a.caixa[2], q.caixa[2]), z0 = Math.max(a.caixa[1], q.caixa[1]), z1 = Math.min(a.caixa[3], q.caixa[3]);
    for (let pz = Math.ceil(z0 * 2) / 2; pz < z1; pz += 0.5) for (let px = Math.ceil(x0 * 2) / 2; px < x1; px += 0.5) { const k = px + ',' + pz; if (vi.has(k)) continue; vi.add(k); const w = aguaFixaEm(px, pz, s); if (!w || Math.abs(w.nivel - a.nivel) > 0.02 || w.nivel - alturaProcedural(px, pz, s) < 0.7) continue; if ([[.5, 0], [-.5, 0], [0, .5], [0, -.5]].some(([u, v]) => !aguaFixaEm(px + u, pz + v, s))) furo++; } } }
  r.furo = furo;
  // B113: 6 quedas por semente: ordem da soleira e lâmina além da folha na borda
  const qs = quedasDaMontanha(s), poucas = qs.filter((_, i) => i % Math.ceil(qs.length / 6) === 0); let quedas = 0, ordem = 0, aba = 0;
  const memo = new Map<string, any>();
  for (const q of poucas) { const t = tracoDaQueda(q, s); if (!t) continue; quedas++; const mm = malhaDaQueda(t, s); let uS = -1, uL = -1, pS = 1e9; for (let i = 0; i < mm.indices.length; i += 3) { const tp = mm.tipo[mm.indices[i] * 3]; if (tp === SOLEIRA) { uS = i; pS = Math.min(pS, i); } if (tp === LENCOL) uL = i; } if (pS < uL) ordem++;
    const [bx, bz] = q.linha[0], cx = Math.floor(bx / T), cz = Math.floor(bz / T), k = cx + ',' + cz; let e = memo.get(k); if (!e) { const ch = gerarChunkRelevo(cx, cz, s), l = laminaDoCampo(ch), mg = margemETetoDoCampo(ch)?.margem; memo.set(k, e = l && mg ? { l, mg: l.corte ? comOsDoCorte(mg, 1, l.corte) : mg } : 'x'); } if (e === 'x') continue;
    let tem = 0; for (let i = 0; i < e.mg.length; i++) { const y = e.l.pos[i * 3 + 1], { ao } = naQueda(q, e.l.pos[i * 3], e.l.pos[i * 3 + 2]), lado = (e.l.pos[i * 3 + 2] - t.borda.z) * t.borda.dx - (e.l.pos[i * 3] - t.borda.x) * t.borda.dz; if (Math.abs(ao) > 0.021 || Math.abs(y - t.topo) > 0.1) continue; const fora = Math.abs(lado) - t.borda.meia; if (fora > 0.02 && fora < 1.5 && Math.min(e.mg[i], (e.l as any).tetoNaBorda?.[i] ?? 9) > 0.03) tem = 1; } aba += tem; }
  Object.assign(r, { quedas, ordem, aba });
  console.log(JSON.stringify(r));
}
