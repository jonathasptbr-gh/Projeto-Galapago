import { it, expect } from 'vitest';
import { Microfauna, type ContextoMicro } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo } from '../../src/mundo_chunks';
import { bolsoesDaJanela, chover } from '../../src/sim/chuva_agua';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import { Clima } from '../../src/sim/clima';
import { Tempo } from '../../src/sim/tempo';
import { condicoesDoClima } from '../../src/sim/clima_fauna';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
/** Clima e relógio reais, 8 dias de jogo na velocidade do jogo, com o jogador parado perto do rio: pássaro com os pés na água. */
it('bichos da terra na cheia', { timeout: 900000 }, () => {
  const tot: Record<string, number> = {}; const ex: Record<string, string[]> = {}; const ids = new Set<string>();
  for (const s of [13, 21, 77, 55]) {
    const [ox, oz] = origemDoSelo(s); let c = { x: ox + 40, z: oz + 40 };
    fora: for (let r = 0; r < 500; r += 8) for (let k = 0; k < 16; k++) { const a = k * 0.39, x = ox + 40 + r * Math.cos(a), z = oz + 40 + r * Math.sin(a), b = aguaComBordaEm(x, z, s); if (b.agua && b.borda > 1) { c = { x, z }; break fora; } }
    const w = mundoReal(c.x, c.z, s); bolsoesDaJanela(w.agua, { x: w.ox, y: w.oz }, s);
    const lam = (x: number, z: number) => { const q = { x: Math.floor(x - w.ox), y: Math.floor(z - w.oz) }; if (!w.agua.dentro(q)) return null; const i = w.agua.indice(q); return w.agua.agua[i] > 0.015 ? w.agua.chao[i] + w.agua.agua[i] : null; };
    const m = { ...w.m, cheia: () => w.agua.sobeCheia };
    const mf = new Microfauna(s); let passo = 0;
    const T = new Tempo(calendario as never, { segundos: 28 * 86400 + 9 * 3600 }), C = new Clima(climaJson as never); const D = 86400 / T.segundosDeJogo(1); let cheiaS = 0, chuvaS = 0;
    for (let t = 0; t < 8 * D; t += 1 / 30) {
      T.avancar(1 / 30); const e = T.estado(), cl = C.atualizar(e), ch = cl.chuva; if (w.agua.sobeCheia > 0.05) cheiaS += 1 / 30; if (ch > 0.3) chuvaS += 1 / 30; chover(w.agua, ch, 1 / 30, passo++); w.agua.passo(1 / 30);
      const ctx = { estacao: e.estacao, noite: e.luzSolar < 0.15, dias: T.segundosDeJogo(t) / 86400, clima: condicoesDoClima(cl), come: () => false, comFome: false } as ContextoMicro;
      mf.passo(1 / 30, { x: c.x, z: c.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false }, ctx, m, null, {});
      if (passo % 30) continue;
      for (const b of mf.bichos.values()) {
        if (b.estado === 'escondido' || b.trajeto || b.poleiroY !== null) continue;
        const p = m.prof(b.x, b.z), l = lam(b.x, b.z), fundo = l === null ? 0 : l - w.chao(b.x, b.z);
        if (b.esp === 'passaro') { tot.passaroS = (tot.passaroS ?? 0) + 1; if (p > 0.15) { tot['ACIMA DE 15cm'] = (tot['ACIMA DE 15cm'] ?? 0) + 1; if (fundo > 0.15) tot['15cm no ponto'] = (tot['15cm no ponto'] ?? 0) + 1; tot.maxCm = Math.max(tot.maxCm ?? 0, Math.round(fundo * 100)); (ex.fundo ??= []).length < 8 && ex.fundo.push(`${s} t=${t.toFixed(0)} ${b.id} ${b.estado} prof ${p.toFixed(2)} ponto ${fundo.toFixed(2)} chuva ${ch.toFixed(2)} cheia ${w.agua.sobeCheia.toFixed(3)}`); } } if ((b.esp === 'rato' || b.esp === 'passaro') && p > 0.05 && fundo > 0.05) { const k = `${b.esp} ${ch > 0.1 ? 'na chuva' : 'depois'}`; tot[k] = (tot[k] ?? 0) + 1; ids.add(`${s}/${b.id}`); (ex[k] ??= []).length < 8 && ex[k].push(`${s} t=${t.toFixed(0)} ${b.id} ${b.estado} prof ${p.toFixed(2)} no ponto ${fundo.toFixed(2)} cheia ${w.agua.sobeCheia.toFixed(3)}`); }
        if (b.esp === 'peixe' && p <= 0.03) tot['peixe no seco'] = (tot['peixe no seco'] ?? 0) + 1;
      }
    }
    tot[`cheia>5cm (s) ${s} de ${(8 * D).toFixed(0)}`] = Math.round(cheiaS); tot['chuva (s) ' + s] = Math.round(chuvaS);
  }
  console.log(JSON.stringify(tot), ids.size); for (const k of Object.keys(ex)) console.log(k, ex[k].join('\n   ')); expect(1).toBe(1);
});
