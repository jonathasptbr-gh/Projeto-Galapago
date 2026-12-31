import { it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { altoDoBloco } from '../src/sim/mapa/blocos_pedra';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { blocosPerto, pedraEm } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { tracoDaQueda } from '../src/sim/mapa/traco_queda';
import { quedasDaMontanha, naQueda, pontoDaQueda } from './apoio/quedas';
it.each(process.env.SEMENTES!.split(',').map(Number))('%i', (s) => { MONTANHA.ligada = true;
  const todas = quedasDaMontanha(s, 90), qs = todas.filter((_, i) => i % Math.ceil(todas.length / 8) === 0), h = createHash('sha1'), t = createHash('sha1');
  let expostas = 0, fundo = 0, agua = 0, fura = 0, fechada = 0;
  for (const q of qs) {
    const [bx, bz] = q.linha[0]; let pior = 0, n = 0, tapa = 0;
    for (let ao = -1.3; ao < 0; ao += 0.1) for (let l = -q.meia[0]; l <= q.meia[0]; l += 0.2) { const [x, z] = pontoDaQueda(q, ao, l), w = aguaFixaEm(x, z, s); if (!w) continue; n++; const y = alturaProcedural(x, z, s); if (y > w.nivel) tapa++; else if (w.nivel - y > 0.6) fundo++;
      if (ao < -0.68) { const o = pedraEm(x, z, s, LONGE_DO_RELEVO); if (o.bloco?.lugar === 'queda' && o.bloco.familia === 'bloco' && o.bloco.pose.deita === 0 && o.alto <= w.nivel) pior = Math.max(pior, o.alto - o.miolo); } }
    agua += n; if (n && tapa / n > 0.45) fechada++; if (pior > 0.05) expostas++;
    for (const b of blocosPerto(bx, bz, 6, s, LONGE_DO_RELEVO)) { if (b.lugar === 'queda' && b.familia === 'bloco' && b.pose.deita === 0) h.update(''); else h.update(JSON.stringify([b.x, b.z, b.planos])); }
    const tr = tracoDaQueda(q, s); if (tr) { t.update(JSON.stringify([tr.labio, tr.batidas, tr.fios.map((f) => f.colunas.map((c) => c.pontos.map((p) => [p.x, p.y, p.z])))]));
      let a = 0; for (const L of tr.labio) for (let ao = L.ao - 0.6; ao < L.ao; ao += 0.05) { const y = tr.topo + .03 - (tr.topo + .03 - L.y) * Math.max(0, (ao - L.ao) / .55 + 1) ** 2, [cx, cz] = [tr.borda.x + tr.borda.dx * ao - tr.borda.dz * L.lado, tr.borda.z + tr.borda.dz * ao + tr.borda.dx * L.lado]; if (pedraEm(cx, cz, s, LONGE_DO_RELEVO).alto > y) a++; } if (a > 6) fura++; }
  }
  appendFileSync(process.env.SAIDA!, JSON.stringify({ s, quedas: qs.length, expostas, fundo, agua, fechada, fura, outros: h.digest('hex').slice(0, 10), traco: t.digest('hex').slice(0, 10) }) + '\n'); expect(1).toBe(1); }, 120000);
