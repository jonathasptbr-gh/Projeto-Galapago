import { naMontanha } from './apoio/na_montanha';
import { describe, expect, it } from 'vitest';
import { elevacao } from '../src/sim/mapa/campo';
import { aguaEm, brejoDePassagem, descreverBacia, gargantaDoRio, type Rio } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';

/**
 * N6 — rio no vale. O traçado desvia pelo relevo (espinha do vale) e não
 * corta canal no plano; a baixada no caminho vira lagoa ou brejo de passagem
 * (o nível nunca sobe); o meandro tem onda pela largura do rio e é
 * assimétrico; corte fundo só na serra, como garganta (gancho da R5).
 */
const BACIAS = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const SEMENTES = [42, 7];

function rios(s: number): Rio[] {
  return BACIAS.flatMap(([gx, gz]) => descreverBacia(gx, gz, s, baseJogo).rios);
}

const q = (v: number[], p: number): number => [...v].sort((a, b) => a - b)[Math.floor(p * (v.length - 1))];

/** Curvatura com sinal da linha fina (rad/u), suavizada em ±2 u. */
function curvaturas(r: Rio): number[] {
  const f = r.fino, n = f.length / 2 - 1, out: number[] = [];
  for (let j = 4; j <= n - 4; j++) {
    const ax = f[j * 2] - f[j * 2 - 8], az = f[j * 2 + 1] - f[j * 2 - 7];
    const bx = f[j * 2 + 8] - f[j * 2], bz = f[j * 2 + 9] - f[j * 2 + 1];
    out.push(Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 4);
  }
  return out;
}

describe('N6 — rio no vale', () => {
  for (const s of SEMENTES) {
    // O rio da montanha tem perfil próprio (`ma2_rios`).
    const todos = rios(s).filter((r) => !naMontanha(r.pontos, s));

    it(`semente ${s}: o nível nunca sobe, nem na baixada (antes: 19 e 198 pontos subiam)`, () => {
      let pontos = 0;
      for (const r of todos) {
        for (let i = 1; i < r.niveis.length; i++) {
          pontos++;
          expect(r.niveis[i], `ponto ${i}`).toBeLessThanOrEqual(r.niveis[i - 1] + 1e-9);
        }
      }
      expect(pontos).toBeGreaterThan(1500);
    });

    it(`semente ${s}: no plano o corte é raso e o vale largo; corte fundo e íngreme só na serra, em garganta`, () => {
      const plano: number[] = [], largo: number[] = [];
      let gargantas = 0;
      for (const r of todos) {
        const n = r.niveis.length - 1;
        for (let i = 2; i < n - 2; i++) {
          const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
          // Corte além dos 15 cm normais sob o chão.
          const corte = baseJogo(x, z, s) - 0.15 - r.niveis[i];
          const serra = elevacao(x, z, s) > 0.5;
          if (!serra) plano.push(corte);
          if (r.garganta[i] > 0.5) {
            gargantas++;
            expect(serra, `garganta fora da serra em ${x.toFixed(0)},${z.toFixed(0)}`).toBe(true);
            expect(gargantaDoRio(r, i / n)).toBeGreaterThan(0.4);
          }
          if (serra || corte < 0.5) continue;
          // Vale cortado no plano: meia largura (além da beira) onde o chão
          // volta a meia altura do corte, em u por u de corte.
          const dx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], dz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1];
          const l = Math.hypot(dx, dz), beira = r.raios[i] * 0.7;
          for (let e = 0.5; e < 20; e += 0.25) {
            const px = x - (dz / l) * (beira + e), pz = z + (dx / l) * (beira + e);
            if (aguaEm(px, pz, s, baseJogo).chao - r.niveis[i] >= 0.15 + corte / 2) {
              largo.push(e / corte);
              break;
            }
          }
        }
      }
      // Antes da N6 o corte P90 era 1,3–0,6 u e P99 ~3 u, em qualquer relevo,
      // com encosta de 1:1,6. Medido depois: P90 ≤ ~0,5 u.
      expect(q(plano, 0.9)).toBeLessThan(0.6);
      // Onde a soleira do plano é cortada (baixada aberta), o vale é largo:
      // meia altura a ≥ ~1,5 u por u de corte (era ~0,5).
      if (largo.length > 5) expect(q(largo, 0.5)).toBeGreaterThan(1.2);
      if (s === 7) expect(gargantas).toBeGreaterThan(10);
    });

    it(`semente ${s}: a baixada no caminho vira lagoa ou brejo de passagem, sem cova seca na volta`, () => {
      let lagoas = 0, brejos = 0, cova = 0, amostras = 0;
      for (const r of todos) {
        const n = r.niveis.length - 1;
        for (const pa of r.passagens) {
          // No meio do trecho, na linha do rio: água no nível da baixada.
          const i = Math.min(n - 1, Math.max(1, Math.round(((pa.s0 + pa.s1) / 2) * n)));
          const a = aguaEm(r.pontos[i * 2], r.pontos[i * 2 + 1], s, baseJogo);
          expect(a.agua, `água na baixada ${i}`).not.toBeNull();
          expect(Math.abs(a.agua!.nivel - pa.nivel), `${a.agua!.tipo} ${a.agua!.nivel} ${pa.nivel} ${pa.lagoa} ${pa.fundo} ${r.niveis[i]} ${r.afluente} ${i}/${n}`).toBeLessThan(0.05);
          if (pa.lagoa) {
            lagoas++;
            continue;
          }
          brejos++;
          // O brejo: o chão ao lado do rio rente ao nível, encharcado.
          const dx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], dz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1];
          const l = Math.hypot(dx, dz);
          const e = r.raios[i] * 0.7 + 1.6;
          const bx = r.pontos[i * 2] - (dz / l) * e, bz = r.pontos[i * 2 + 1] + (dx / l) * e;
          const b = aguaEm(bx, bz, s, baseJogo);
          if (!b.agua && baseJogo(bx, bz, s) < pa.nivel) {
            expect(b.chao - pa.nivel, `brejo rente ao nível ${baseJogo(bx, bz, s) - pa.nivel} ${b.borda} ${brejoDePassagem(bx, bz, s, baseJogo)} ${pa.alcance} ${pa.fundo}`).toBeGreaterThan(-0.1);
            expect(brejoDePassagem(bx, bz, s, baseJogo)).toBeGreaterThan(0.5);
          }
        }
        // Cova seca: chão bem abaixo do nível, sem água, colado à água da baixada.
        for (const pa of r.passagens) {
          for (let k = 0; k < 120; k++) {
            const x = pa.caixa[0] + (pa.caixa[2] - pa.caixa[0]) * ((k * 0.618) % 1);
            const z = pa.caixa[1] + (pa.caixa[3] - pa.caixa[1]) * ((k * 0.377) % 1);
            const a = aguaEm(x, z, s, baseJogo);
            amostras++;
            if (a.agua || a.chao > pa.nivel - 0.15) continue;
            for (const [ex, ez] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
              const v = aguaEm(x + ex, z + ez, s, baseJogo).agua;
              if (v && Math.abs(v.nivel - pa.nivel) < 0.01) {
                cova++;
                break;
              }
            }
          }
        }
      }
      // Medido: 1 lagoa de passagem (fechada) e ~60–70 brejos por semente; a
      // baixada aberta vira planície, e as lagoas dela estão no teste abaixo.
      expect(lagoas).toBeGreaterThan(0);
      expect(brejos).toBeGreaterThan(5);
      expect(cova / amostras).toBeLessThan(0.003);
    });

    it(`semente ${s}: a baixada aberta é planície aterrada rente ao nível, com dique e lagoas`, () => {
      // Operador (2026-12-13): mais lagoas, aterrar a planície. Antes a
      // soleira da baixada aberta era cortada e saía 1 lagoa por semente.
      let lagoas = 0, planicies = 0, rente = 0, raso = 0, diques = 0;
      const quedas: number[] = [];
      for (const r of todos) {
        const n = r.niveis.length - 1;
        for (const pa of r.passagens) {
          if (!pa.aberta) continue;
          planicies++;
          for (const l of pa.lagoas) {
            lagoas++;
            // No ápice: água parada no nível da baixada.
            const ax = l[0] + l[2] * Math.cos(l[3]), az = l[1] + l[2] * Math.sin(l[3]);
            const a = aguaEm(ax, az, s, baseJogo);
            expect(a.agua, `lagoa da planície seca em ${ax.toFixed(0)},${az.toFixed(0)}`).not.toBeNull();
            expect(a.agua!.tipo).toBe('lago');
            expect(Math.abs(a.agua!.nivel - pa.nivel)).toBeLessThan(0.02);
            expect(pa.nivel - a.chao).toBeGreaterThan(0.2);
            // Do ápice rumo ao rio: sai da lagoa em terra acima do nível (o
            // dique) antes de achar a lâmina — a lagoa é solta, não um braço.
            let terra = false;
            for (let t = 0.25; t < 16; t += 0.25) {
              const g = aguaEm(ax - Math.cos(l[3]) * t, az - Math.sin(l[3]) * t, s, baseJogo);
              if (!g.agua && g.chao > pa.nivel) terra = true;
              if (g.agua && g.agua.tipo === 'rio') break;
            }
            if (terra) diques++;
          }
          // Ao lado do rio, onde o chão original está sob o nível: o aterro rente a ele.
          const i = Math.min(n - 1, Math.max(1, Math.round(((pa.s0 + pa.s1) / 2) * n)));
          const vx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], vz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1];
          const lv = Math.hypot(vx, vz);
          for (const sg of [-1, 1]) {
            let ant = Number.NaN;
            for (let e = pa.beira + 3.5; e < pa.alcance + pa.banda; e += 0.5) {
              const x = r.pontos[i * 2] - (vz / lv) * e * sg, z = r.pontos[i * 2 + 1] + (vx / lv) * e * sg;
              const g = aguaEm(x, z, s, baseJogo), o = baseJogo(x, z, s);
              // O aterro (chão sobre o original) não cai em muro na borda.
              const aterro = g.chao - o;
              if (!Number.isNaN(ant)) quedas.push((ant - aterro) / 0.5);
              ant = aterro;
              if (e > pa.alcance - 1 || g.agua || o > pa.nivel - 0.05) continue;
              raso++;
              // Rente: 3 cm acima do nível (a encosta mansa do canal pode descer um pouco).
              if (Math.abs(g.chao - pa.nivel - 0.03) < 0.15) rente++;
            }
          }
        }
      }
      // Medido: 29 e 20 lagoas (0–1 antes); ~57 e ~36 planícies.
      expect(planicies).toBeGreaterThan(20);
      expect(lagoas).toBeGreaterThan(12);
      expect(diques / lagoas, 'dique entre a lagoa e o rio').toBeGreaterThan(0.9);
      expect(rente / raso, 'aterro rente ao nível').toBeGreaterThan(0.9);
      // O aterro some numa rampa de ~1:5 (P90 medido ~0,45 u por u).
      expect(q(quedas, 0.9)).toBeLessThan(0.7);
    });

    it(`semente ${s}: o meandro ondula pela largura do rio e é assimétrico`, () => {
      const razao: number[] = [];
      let desvio = 0, curvas = 0;
      for (const r of todos) {
        const k = curvaturas(r);
        const nf = r.fino.length / 2 - 1;
        let ini = -1;
        for (let j = 1; j < k.length; j++) {
          if (Math.sign(k[j]) === Math.sign(k[j - 1]) || k[j] === 0) continue;
          if (ini >= 0 && j - ini >= 8) {
            // Meia onda entre duas viradas (0,5 u por ponto), contra a largura ali.
            const meio = Math.round((ini + j) / 2) + 4;
            const largura = 2 * Math.max(0.6, 0.7 * r.raios[Math.min(r.raios.length - 1, Math.round(meio / 4))]);
            razao.push((2 * (j - ini) * 0.5) / largura);
            // Onde fica o ápice (curvatura máxima) dentro da curva.
            let pico = ini, maior = 0;
            for (let t = ini; t < j; t++) if (Math.abs(k[t]) > maior) { maior = Math.abs(k[t]); pico = t; }
            if (meio < nf - 40) {
              desvio += (pico - (ini + j) / 2) / ((j - ini) / 2);
              curvas++;
            }
          }
          ini = j;
        }
      }
      // A onda (duas meias ondas) em larguras do rio: ~10–14 no meandro,
      // mais nas curvas do vale.
      expect(q(razao, 0.5)).toBeGreaterThan(7);
      expect(q(razao, 0.5)).toBeLessThan(24);
      // O ápice anda rio acima (média < 0): curva assimétrica.
      expect(curvas).toBeGreaterThan(100);
      expect(desvio / curvas).toBeLessThan(-0.03);
    });
  }
});
