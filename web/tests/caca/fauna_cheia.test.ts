import { it, expect } from 'vitest';
import { Microfauna, type ContextoMicro } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo } from '../../src/mundo_chunks';
import { bolsoesDaJanela, chover } from '../../src/sim/chuva_agua';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
/** Tempestade de verdade (chuva 1) por 10 min com o jogador perto do rio, e 5 min de sol: quem fica dentro d'água. */
it('bichos da terra na cheia', { timeout: 900000 }, () => {
  const tot: Record<string, number> = {}; const ex: Record<string, string[]> = {}; const ids = new Set<string>();
  for (const s of [42, 7, 1234, 5, 99, 1, 2, 3]) {
    const [ox, oz] = origemDoSelo(s); let c = { x: ox + 40, z: oz + 40 };
    fora: for (let r = 0; r < 500; r += 8) for (let k = 0; k < 16; k++) { const a = k * 0.39, x = ox + 40 + r * Math.cos(a), z = oz + 40 + r * Math.sin(a), b = aguaComBordaEm(x, z, s); if (b.agua && b.borda > 1) { c = { x, z }; break fora; } }
    const w = mundoReal(c.x, c.z, s); bolsoesDaJanela(w.agua, { x: w.ox, y: w.oz }, s);
    const lam = (x: number, z: number) => { const q = { x: Math.floor(x - w.ox), y: Math.floor(z - w.oz) }; if (!w.agua.dentro(q)) return null; const i = w.agua.indice(q); return w.agua.agua[i] > 0.015 ? w.agua.chao[i] + w.agua.agua[i] : null; };
    const m = { ...w.m, cheia: () => w.agua.sobeCheia };
    const mf = new Microfauna(s); let passo = 0;
    const clima = (chuva: number) => ({ chuva, vento: chuva, frio: 0, neve: 0 });
    void clima;
    for (let t = 0; t < 900; t += 1 / 30) {
      const ch = t < 600 ? 1 : 0; chover(w.agua, ch, 1 / 30, passo++); w.agua.passo(1 / 30);
      const ctx = { estacao: 1, noite: false, dias: 0, come: () => false, comFome: false } as ContextoMicro;
      mf.passo(1 / 30, { x: c.x, z: c.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false }, ctx, m, null, {});
      if (passo % 30) continue;
      for (const b of mf.bichos.values()) {
        if (b.estado === 'escondido' || b.trajeto || b.poleiroY !== null) continue;
        const p = m.prof(b.x, b.z), l = lam(b.x, b.z), fundo = l === null ? 0 : l - w.chao(b.x, b.z);
        if ((b.esp === 'rato' || b.esp === 'passaro') && p > 0.05 && fundo > 0.05) { const k = `${b.esp} ${ch ? 'na chuva' : 'depois'}`; tot[k] = (tot[k] ?? 0) + 1; ids.add(`${s}/${b.id}`); (ex[k] ??= []).length < 8 && ex[k].push(`${s} t=${t.toFixed(0)} ${b.id} ${b.estado} prof ${p.toFixed(2)} no ponto ${fundo.toFixed(2)} cheia ${w.agua.sobeCheia.toFixed(3)}`); }
        if (b.esp === 'peixe' && p <= 0.03) tot['peixe no seco'] = (tot['peixe no seco'] ?? 0) + 1;
      }
    }
    tot['bichos ' + s] = mf.bichos.size;
  }
  console.log(JSON.stringify(tot), ids.size); for (const k of Object.keys(ex)) console.log(k, ex[k].join('\n   ')); expect(1).toBe(1);
});
