import { it, expect } from 'vitest';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import { Clima } from '../../src/sim/clima';
import { Tempo } from '../../src/sim/tempo';
import { condicoesDoClima } from '../../src/sim/clima_fauna';
import { CenarioVivo, troncoDoEsquilo, paradaNoTronco, type MundoCena } from '../../src/sim/cenario_vivo';
import { raioDoTroncoEmPe } from '../../src/sim/contato';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo, gerarVegetacaoDaJanela } from '../../src/mundo_chunks';
import { copasParaParticulas } from '../../src/sim/mapa/estatico_janela';
import { alturaEm } from '../../src/sim/niveis';
import { Rng } from '../../src/sim/rng';
it('cenário vivo por muito tempo', { timeout: 900000 }, () => {
  const tot: Record<string, number> = {}; const ex: Record<string, string[]> = {};
  const nota = (k: string, t: string) => { tot[k] = (tot[k] ?? 0) + 1; (ex[k] ??= []).length < 3 && ex[k].push(t); };
  for (const s of [42, 7, 1234, 5, 99, 1, 2, 3]) for (const DT of [1 / 30]) {
    const [ox, oz] = origemDoSelo(s), w = mundoReal(ox + 40, oz + 40, s);
    const copas = copasParaParticulas(gerarVegetacaoDaJanela(w.mapa), (x, z) => alturaEm(w.mapa.relevo!, Math.min(w.ox + w.mapa.largura, Math.max(w.ox, x)), Math.min(w.oz + w.mapa.altura, Math.max(w.oz, z))));
    const m: MundoCena = { ...w.m, tronco: (x, z, r) => troncoDoEsquilo(copas, x, z, r, (c) => ({ x: c.x, z: c.z, raio: raioDoTroncoEmPe(c.porte) })) } as never;
    const T = new Tempo(calendario as never, { segundos: 9 * 86400 + 9 * 3600 }), C = new Clima(climaJson as never), R = new Rng(s);
    T.definirVelocidade(20); const cv = new CenarioVivo(s), L = w.mapa.largura;
    const j = { x: w.ox + L / 2, z: w.oz + L / 2 }; let alvo = { ...j }, vel = 0, para = 0, tq = 0;
    let ant = new Map<string, { x: number; z: number; e: string; sobe: number; toca: number; alfa: number }>();
    for (let t = 0; t < 1200; t += DT) {
      if (Math.hypot(alvo.x - j.x, alvo.z - j.z) < 0.3) { if ((para -= DT) <= 0) { alvo = { x: w.ox + 40 + R.next() * (L - 80), z: w.oz + 40 + R.next() * (L - 80) }; vel = R.chance(0.4) ? 6 : 1.6; para = 5 + 40 * R.next(); } }
      const d = Math.hypot(alvo.x - j.x, alvo.z - j.z), mov = d >= 0.3; if (mov) { j.x += (alvo.x - j.x) / d * vel * DT; j.z += (alvo.z - j.z) / d * vel * DT; }
      T.avancar(DT); const e = T.estado(), cl = C.atualizar(e);
      const raj = Math.max(0, Math.sin(t * 0.3)) * cl.vento * 0.5;
      cv.passo(DT, { ...j, movendo: mov, correndo: mov && vel > 4, noAr: false, nadando: false, escondida: false }, { posicao: e.posicaoEstacao, noite: e.luzSolar < 0.15, clima: condicoesDoClima(cl) }, m, [], { vento: () => ({ x: raj, z: 0 }) });
      const novo: typeof ant = new Map(); tq++;
      for (const b of cv.seres.values()) {
        novo.set(b.id, { x: b.x, z: b.z, e: b.estado, sobe: b.sobe, toca: b.toca, alfa: b.alfa });
        const q = `${s} dt${(1 / DT) | 0} t=${t.toFixed(1)} ${b.id} (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) ${ant.get(b.id)?.e}->${b.estado}`;
        if (![b.x, b.z, b.sobe, b.toca, b.alfa].every(Number.isFinite)) nota('NaN', q);
        const perto = Math.hypot(b.x - j.x, b.z - j.z) < 19.5; if (!perto) continue; const a = ant.get(b.id);
        if (!a) { if (t > 3 && b.toca < 1 && b.alfa > 0.15) nota(`surge:${b.esp}`, q); continue; }
        if (Math.hypot(b.x - a.x, b.z - a.z) > 10 * DT + 0.05) nota(`salta:${b.esp}`, `${q} ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)}`);
        if (Math.abs(b.sobe - a.sobe) > 8 * DT + 0.02) nota(`salta alto:${b.esp}`, `${q} ${(b.sobe - a.sobe).toFixed(2)}`);
        if (b.esp === 'esquilo' && b.sobe <= 0 && w.m.prof(b.x, b.z) > 0.05) nota('esquilo na água', q);
        if (b.esp === 'esquilo' && b.sobe > paradaNoTronco(b) + 0.01) nota('esquilo acima da boca', q);
      }
      for (const [id, a] of ant) if (!novo.has(id) && a.alfa > 0.15 && a.toca < 1 && Math.hypot(a.x - j.x, a.z - j.z) < 19.5) nota(`some:${id.split(':')[1]}`, `${s} t=${t.toFixed(1)} ${id} ${a.e}`);
      ant = novo;
    }
    nota('seres no fim', `${s} ${cv.seres.size}`);
  }
  console.log(JSON.stringify(tot)); for (const k of Object.keys(ex)) console.log(k, ex[k].join('\n   ')); expect(tot.NaN ?? 0).toBe(0);
});
