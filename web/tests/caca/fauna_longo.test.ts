import { it, expect } from 'vitest';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import { Clima } from '../../src/sim/clima';
import { Tempo } from '../../src/sim/tempo';
import { condicoesDoClima } from '../../src/sim/clima_fauna';
import { Microfauna, type ContextoMicro } from '../../src/sim/microfauna';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { origemDoSelo } from '../../src/mundo_chunks';
import { Rng } from '../../src/sim/rng';
import { mundoReal } from './fauna_apoio';
/** Uma hora de jogo real com o relógio 20x: anda, para, corre; anota saltos, sumiços e lugares errados à vista. */
it('microfauna por muito tempo', { timeout: 1500000 }, () => {
  const tot: Record<string, number> = {}; const ex: Record<string, string[]> = {};
  const nota = (k: string, t: string) => { tot[k] = (tot[k] ?? 0) + 1; (ex[k] ??= []).length < 4 && ex[k].push(t); };
  for (const s of [42, 7, 1234, 5]) {
    const [ox, oz] = origemDoSelo(s); let c = { x: ox + 40, z: oz + 40 };
    fora: for (let r = 0; r < 500; r += 8) for (let k = 0; k < 16; k++) { const a = k * 0.39, x = ox + 40 + r * Math.cos(a), z = oz + 40 + r * Math.sin(a), b = aguaComBordaEm(x, z, s); if (b.agua && b.borda > 1) { c = { x, z }; break fora; } }
    const w = mundoReal(c.x, c.z, s), T = new Tempo(calendario as never, { segundos: 9 * 86400 + 9 * 3600 }), C = new Clima(climaJson as never), R = new Rng(s);
    T.definirVelocidade(20);
    const mf = new Microfauna(s), j = { x: c.x, z: c.z }; let alvo = { ...j }, vel = 0, para = 0, dias = 0;
    const DT = 1 / 30; const L = w.mapa.largura; let ant = new Map<string, { x: number; z: number; est: string; alfa: number; voo: number; pol: number | null }>();
    for (let t = 0; t < 2400; t += DT) {
      if (Math.hypot(alvo.x - j.x, alvo.z - j.z) < 0.3) { if ((para -= DT) <= 0) { alvo = { x: w.ox + 32 + R.next() * (L - 64), z: w.oz + 32 + R.next() * (L - 64) }; vel = R.chance(0.4) ? 6 : 1.6; para = 5 + 40 * R.next(); } }
      const d = Math.hypot(alvo.x - j.x, alvo.z - j.z), mov = d >= 0.3; if (mov) { j.x += (alvo.x - j.x) / d * vel * DT; j.z += (alvo.z - j.z) / d * vel * DT; }
      T.avancar(DT); dias += T.segundosDeJogo(DT) / 86400; const e = T.estado(), cl = C.atualizar(e);
      const ctx: ContextoMicro = { estacao: e.estacao, noite: e.luzSolar < 0.15, dias, come: () => false, comFome: false, clima: condicoesDoClima(cl) };
      const raj = Math.max(0, Math.sin(t * 0.3)) * cl.vento * 0.5;
      const abalos = R.chance(0.002) ? [{ tipo: (['pouso', 'bote', 'agua', 'cratera', 'vento'] as const)[R.int(0, 4)], x: j.x + R.next() * 4 - 2, z: j.z }] : [];
      mf.passo(DT, { ...j, movendo: mov, correndo: mov && vel > 4, noAr: false, nadando: false, escondida: false }, ctx, w.m, null, { vento: () => ({ x: raj, z: 0 }), abalos });
      const novo = new Map<string, { x: number; z: number; est: string; alfa: number; voo: number; pol: number | null }>();
      for (const b of mf.bichos.values()) {
        const v = b.estado !== 'escondido', a = ant.get(b.id), perto = Math.hypot(b.x - j.x, b.z - j.z) < 22, q = `${s} t=${t.toFixed(1)} ${b.id} (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) ${a?.est}->${b.estado}`;
        novo.set(b.id, { x: b.x, z: b.z, est: b.estado, alfa: b.alfa, voo: b.voo, pol: b.poleiroY });
        if (!(Number.isFinite(b.x) && Number.isFinite(b.z) && Number.isFinite(b.voo))) nota('NaN', q);
        if (!perto || !v || b.alfa < 0.1) continue;
        if (!a) { nota(`surge:${b.esp}`, q); continue; }
        if (a.est !== 'escondido' && Math.hypot(b.x - a.x, b.z - a.z) > 10 * DT) nota(`salta:${b.esp}`, `${q} ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)} u`);
        if (a.est === 'escondido' && Math.hypot(b.x - a.x, b.z - a.z) > 1) nota(`reaparece noutro lugar:${b.esp}`, q);
        if (a.est !== 'escondido' && Math.abs(b.voo - a.voo) > 0.4) nota(`voo salta:${b.esp}`, q);
        const p = w.m.prof(b.x, b.z);
        if (b.esp === 'rato' && p > 0.15) nota('rato na água', `${q} prof ${p.toFixed(2)}`);
        if (b.esp === 'passaro' && !b.trajeto && b.poleiroY === null && p > 0.05) nota('pássaro pousado na água', q);
        if (b.esp === 'peixe' && p <= 0.03) nota('peixe no seco', q);
      }
      for (const [id, a] of ant) if (!novo.has(id) && a.est !== 'escondido' && a.alfa > 0.15 && Math.hypot(a.x - j.x, a.z - j.z) < 22) nota(`some:${id.split(':')[1]}`, `${s} t=${t.toFixed(1)} ${id} ${a.est} alfa ${a.alfa.toFixed(2)}`);
      for (const [id, a] of ant) { const n = novo.get(id); if (n && a.est !== 'escondido' && n.est === 'escondido' && a.alfa > 0.15 && Math.hypot(n.x - j.x, n.z - j.z) < 20) { const e2 = id.split(':')[1]; if (e2 === 'sapo') nota(w.m.prof(n.x, n.z) > 0.03 ? 'sapo mergulha na água' : w.m.junco(n.x, n.z, 0.6) ? 'sapo some no junco' : 'sapo some no seco', `${s} ${t.toFixed(1)} ${id} (${n.x.toFixed(1)}, ${n.z.toFixed(1)})`); } }
      ant = novo;
    }
    const refs = [...mf.bichos.values()].filter((b) => b.esp === 'rato');
    for (const b of refs) nota(w.m.prof(b.refX, b.refZ) > 0.05 ? 'toca na água' : 'toca no seco', '');
  }
  console.log(JSON.stringify(tot, null, 1)); for (const k of Object.keys(ex)) console.log(k, ex[k].join('\n   '));
  expect(1).toBe(1);
});
