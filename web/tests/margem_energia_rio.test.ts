import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, energiaDoRio, margemVivaEm, type Rio } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { fluxoVisual } from '../src/sim/agua_fluidez';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { naMontanha } from './apoio/na_montanha';

/**
 * N2 — energia do rio e seção assimétrica. A energia (declive × tamanho)
 * escolhe as receitas da margem; na curva o fundo encosta na margem de fora e
 * a de dentro fica rasa sobre o banco; raso entre as curvas; banco e barranco
 * rio abaixo do ápice; a margem ondula pela calma do rio e a correnteza
 * desenhada cai do talvegue para a beira.
 */
const SEMENTES = [42, 7];
const BACIAS = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]];

/** Os rios da bacia que não tocam a montanha: lá vale outra regra (`montanha_rios`, `montanha_margem`). */
const riosDaBacia = (gx: number, gz: number, semente: number): Rio[] =>
  descreverBacia(gx, gz, semente, baseJogo).rios.filter((r) => !naMontanha(r.pontos, semente));

interface Ponto { r: Rio; i: number; s: number; x: number; z: number; nx: number; nz: number; raio: number }

function pontos(semente: number, passo: number): Ponto[] {
  const out: Ponto[] = [];
  for (const [gx, gz] of BACIAS) {
    for (const r of riosDaBacia(gx, gz, semente)) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 12; i < nf * 0.9; i += passo) {
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        const s = i / nf;
        const n = r.raios.length - 1;
        out.push({ r, i, s, x: r.fino[i * 2], z: r.fino[i * 2 + 1], nx: -sz / l, nz: sx / l, raio: r.raios[Math.round(s * n)] });
      }
    }
  }
  return out;
}

/** O mesmo trecho do rio `r` em `i` é o ponto de linha fina mais perto de (x, z), entre todos os rios? */
function mesmoTrecho(rios: Rio[], r: Rio, i: number, x: number, z: number): boolean {
  let rm: Rio | null = null, m = 0, dm = Infinity;
  for (const q of rios) {
    for (let j = 0; j < q.fino.length / 2; j++) {
      const d = (q.fino[j * 2] - x) ** 2 + (q.fino[j * 2 + 1] - z) ** 2;
      if (d < dm) { dm = d; m = j; rm = q; }
    }
  }
  return rm === r && Math.abs(m - i) <= 8;
}

/** Virada geométrica (sem atraso) da linha fina em `i`, pelas cordas de ±3 u: > 0 vira para +normal. */
function virada(r: Rio, i: number): number {
  const nf = r.fino.length / 2 - 1;
  const a = Math.max(0, i - 6), c = Math.min(nf, i + 6);
  const ux = r.fino[i * 2] - r.fino[a * 2], uz = r.fino[i * 2 + 1] - r.fino[a * 2 + 1];
  const vx = r.fino[c * 2] - r.fino[i * 2], vz = r.fino[c * 2 + 1] - r.fino[i * 2 + 1];
  return Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / ((Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2);
}

/** Seção: chão e nível de −1,2 a +1,2 da meia lâmina (passo 0,05 dela), pela normal. */
function secao(p: Ponto, semente: number): { nivel: number; chao: number[]; meia: number } | null {
  const meia = p.raio * 0.7;
  const chao: number[] = [];
  let nivel = NaN;
  for (let q = -1.2; q <= 1.2001; q += 0.05) {
    const a = aguaEm(p.x + p.nx * q * meia, p.z + p.nz * q * meia, semente, baseJogo);
    chao.push(a.chao);
    if (Math.abs(q) < 0.03 && a.agua?.tipo === 'rio') nivel = a.agua.nivel;
  }
  return Number.isFinite(nivel) ? { nivel, chao, meia } : null;
}

interface Medida { energia: number[]; curvas: number; banco: number; atraso: number; desl: number; fora: number; dentro: number; poco: number; reto: number; beira: number; forte: number; calmo: number }
const MEDIDAS = new Map<number, Medida>();

function medir(sem: number): Medida {
  const guardada = MEDIDAS.get(sem);
  if (guardada) return guardada;
  {
    {
      const ps = pontos(sem, 2);
      const rios = BACIAS.flatMap(([gx, gz]) => riosDaBacia(gx, gz, sem));
      // curvas de rio médio: ápice geométrico (máximo local de |virada|)
      let curvas = 0, comBanco = 0; const atraso: number[] = []; const desl: number[] = []; const fora: number[] = []; const dentro: number[] = [];
      const reto: number[] = [], poco: number[] = [];
      for (let k = 2; k < ps.length - 2; k++) {
        const p = ps[k];
        if (ps[k - 2].r !== p.r || ps[k + 2].r !== p.r) continue;
        const v = virada(p.r, p.i);
        if (p.raio < 0.9 || p.raio > 1.8) continue;
        // N6: o raso, como o poço, 2 u rio abaixo do ponto geométrico (o
        // fundo segue a curva com `ATRASO_CURVA`): com o meandro de 10–14
        // larguras as curvas são curtas e, no próprio ponto de inflexão, o
        // fundo ainda é o da curva de cima (medido no ponto: ~0,25, como o poço).
        const sec = Math.abs(v) < 0.02 ? secao(ps[k + 2], sem) : null;
        if (sec) reto.push(sec.nivel - sec.chao[24]);
        if (Math.abs(v) < 0.1) continue;
        if (Math.abs(v) < Math.abs(virada(p.r, p.i - 2)) || Math.abs(v) < Math.abs(virada(p.r, p.i + 2))) continue;
        curvas++;
        const lado = Math.sign(v);
        // banco: maior cascalho do lado de dentro de −2 a +8 u do ápice
        let melhor = 0, soma = 0, pesos = 0;
        for (let d = -8; d <= 16; d += 2) {
          const q = ps[k + d / 2]; if (!q || q.r !== p.r) continue;
          const m = margemVivaEm(q.x + q.nx * lado * (q.raio * 0.7 + 1.2), q.z + q.nz * lado * (q.raio * 0.7 + 1.2), sem, baseJogo);
          melhor = Math.max(melhor, m.cascalho); soma += m.cascalho * d * 0.5; pesos += m.cascalho;
        }
        if (melhor > 0.5) { comBanco++; atraso.push(soma / pesos); }
        // seção 2 u rio abaixo do ápice
        const q = ps[k + 2]; if (!q || q.r !== p.r) continue;
        const sc = secao(q, sem); if (!sc) continue;
        let imin = 0; for (let j = 0; j < sc.chao.length; j++) if (sc.chao[j] < sc.chao[imin]) imin = j;
        desl.push(-lado * (imin * 0.05 - 1.2));
        fora.push(sc.nivel - sc.chao[24 - lado * 10]);
        dentro.push(sc.nivel - sc.chao[24 + lado * 10]);
        poco.push(sc.nivel - Math.min(...sc.chao));
      }
      const med = (a: number[]): number => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
      // correnteza na seção e ondas da margem
      const eixo: number[] = [], beira: number[] = [];
      const larg: Record<string, number[]> = { forte: [], calmo: [] };
      for (let k = 0; k < ps.length; k += 3) {
        const p = ps[k];
        const meia = p.raio * 0.7;
        const a0 = aguaEm(p.x, p.z, sem, baseJogo).agua;
        const a1 = aguaEm(p.x + p.nx * meia * 0.85, p.z + p.nz * meia * 0.85, sem, baseJogo).agua;
        if (a0?.tipo === 'rio' && a0.declive > 0.01 && a1?.tipo === 'rio') {
          eixo.push(fluxoVisual(a0, p.x, p.z, [])[2]); beira.push(fluxoVisual(a1, p.x, p.z, [])[2] / Math.max(1e-6, fluxoVisual(a0, p.x, p.z, [])[2]));
        }
        const e = energiaDoRio(p.r, p.s);
        if (p.raio < 0.9) continue;
        // N6: a espinha do vale dobra e, no meandro apertado, a normal pode
        // entrar em outra volta do mesmo rio ou na junção de outro, água
        // contínua (medido: 3–4 de ~250 pontos fortes a 2–3 meias lâminas): a
        // seção acaba onde a linha mais perto passa a ser outro trecho.
        let d = 0;
        while (d < 4 * meia && aguaEm(p.x + p.nx * d, p.z + p.nz * d, sem, baseJogo).agua &&
          mesmoTrecho(rios, p.r, p.i, p.x + p.nx * d, p.z + p.nz * d)) d += 0.05;
        if (e > 0.35) larg.forte.push(d / meia); else if (e < 0.05) larg.calmo.push(d / meia);
      }
      const desvio = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
      const energia = pontos(sem, 8).map((p) => energiaDoRio(p.r, p.s)).sort((a, b) => a - b);
      const m: Medida = { energia, curvas, banco: comBanco / curvas, atraso: atraso.reduce((a, b) => a + b, 0) / atraso.length,
        desl: med(desl), fora: med(fora), dentro: med(dentro), poco: med(poco), reto: med(reto), beira: med(beira),
        forte: desvio(larg.forte), calmo: desvio(larg.calmo) };
      MEDIDAS.set(sem, m);
      return m;
    }
  }
}

describe('energia do rio e seção assimétrica', () => {
  it('a energia é baixa na maior parte do rio (várias sementes)', () => {
    // Pela regra, não por uma semente: com o rio no vale (N6) cada baixada
    // fica plana e a queda se junta na soleira; a mediana por semente varia
    // (medido: 0,105 na 42, 0,041 na 7, 0,082 na 3, 0,012 na 11; 35–50% dos
    // pontos planos). Antes da N6, ~0,045 na 42.
    const e: number[] = [];
    for (const s of [42, 7, 3, 11]) {
      for (const [gx, gz] of BACIAS) {
        for (const r of descreverBacia(gx, gz, s, baseJogo).rios) {
          const nf = r.fino.length / 2 - 1;
          for (let i = 12; i < nf * 0.9; i += 8) e.push(energiaDoRio(r, i / nf));
        }
      }
    }
    e.sort((a, b) => a - b);
    expect(e[Math.floor(e.length * 0.5)]).toBeLessThan(0.1);
    expect(e[Math.floor(e.length * 0.9)]).toBeGreaterThan(0.4);
  });

  // As de rio mais estreito, onde a beira mansa (B107) mais contém o lado de fora.
  it.each([11, 262301052])('semente %i: o rio estreito também é mais fundo por fora', (sem) => {
    const m = medir(sem);
    expect(m.fora).toBeGreaterThan(m.dentro * 1.6);
  });

  for (const sem of SEMENTES) {
    it(`semente ${sem}: a energia é baixa na maior parte do rio e alta nos trechos de declive`, () => {
      const e = medir(sem).energia;
      // Medido: P90 ~0,5–0,64. A mediana (baixa na maior parte) é medida no
      // conjunto de várias sementes, no teste abaixo.
      expect(e[Math.floor(e.length * 0.9)]).toBeGreaterThan(0.4);
    });

    it(`semente ${sem}: banco na maioria das curvas de rio médio, rio abaixo do ápice`, () => {
      const m = medir(sem);
      // Medido: 38 e 51 curvas, banco pleno em todas (na R2, ~4% dos lados
      // tinham banco; agora ~9–12%); o meio do banco a ~2 u do ápice.
      expect(m.curvas).toBeGreaterThan(25);
      expect(m.banco).toBeGreaterThan(0.75);
      expect(m.atraso).toBeGreaterThan(1);
      expect(m.atraso).toBeLessThan(3.5);
    });

    it(`semente ${sem}: na curva o fundo encosta na margem de fora e a de dentro fica rasa`, () => {
      const m = medir(sem);
      // Medido: o ponto mais fundo anda ~0,2 da meia lâmina para fora; a meia
      // distância da beira, 0,29 de fundo fora contra 0,11 dentro (42) e 0,15
      // contra 0,08 (7): no rio estreito a beira mansa (B107) contém o de fora.
      expect(m.desl).toBeGreaterThan(0.1);
      expect(m.fora).toBeGreaterThan(m.dentro * 1.6);
    });

    it(`semente ${sem}: poço na curva, raso entre as curvas`, () => {
      const m = medir(sem);
      // Medido: poço ~0,31–0,32; trecho reto ~0,19 no eixo.
      expect(m.poco).toBeGreaterThan(m.reto * 1.4);
      expect(m.poco).toBeLessThan(0.36);
    });

    it(`semente ${sem}: a correnteza desenhada é rápida no talvegue e quase para na beira`, () => {
      // Medido: a 85% da meia lâmina, ~0,3 da velocidade do eixo.
      expect(medir(sem).beira).toBeLessThan(0.45);
    });

    it(`semente ${sem}: o rio calmo ondula na margem, o forte segue firme`, () => {
      // O relevo novo também mexe na largura, no rio forte e no calmo (desvio ~0,24 nos dois): a onda da
      // margem se mede sem ele; com ele, a do forte só não passa disso.
      expect(medir(sem).forte).toBeLessThan(0.27);
      MEDIDAS.delete(sem);
      RELEVO_NOVO.ligada = false;
      let m: Medida;
      try { m = medir(sem); } finally { RELEVO_NOVO.ligada = true; MEDIDAS.delete(sem); }
      // Medido: desvio da meia largura ~0,10–0,11 da meia lâmina no rio forte
      // e, no calmo, ~0,53 na semente 42 e ~0,17 na 7 (com as reentrâncias da
      // onda curta). N5: era ~0,28 na 7 com os dedos da várzea (R3) colados à
      // lâmina; sem eles, fora da várzea o desvio é o mesmo de antes.
      expect(m.forte).toBeLessThan(0.2);
      expect(m.calmo).toBeGreaterThan(m.forte * 1.15);
    });
  }
});
