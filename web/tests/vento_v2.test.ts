/**
 * V2 e V2b (operador, 2026-12-14). V2: as rajadas do clima passam pela grama,
 * as MESMAS que empurram as árvores. V2b: tirou o vaivém contínuo (lia como
 * água); fora de um sopro a planta fica quase parada, e as brisas são eventos
 * espaçados no tempo e no espaço. Lógica pura: `sim/brisas`,
 * `sim/vento_porte` e `sim/vento`.
 */
import { describe, expect, it } from 'vitest';
import { Vento } from '../src/sim/vento';
import {
  BRISA_CELULA,
  BRISA_DURACAO,
  BRISA_FOLGA,
  BRISA_RAIO,
  brisasPerto as brisasPertoPuro,
  soproDaCelula,
} from '../src/sim/brisas';
import { BRISAS_MAX, PORTES, RAJADAS_MAX, balancoDaPonta, rajadaEm, totalDoVento } from '../src/sim/vento_porte';
import { envelopeDoSopro } from '../src/sim/resposta_altura';
import { picoDaResposta } from './resposta_brisa';
import ventoJson from '../../dados/vento.json';

/** Um píxel na câmera padrão: 25 u de altura de vista em ~800 px de tela. */
const PIXEL = 25 / 800;
const RUMO = { x: Math.cos(0.6), y: Math.sin(0.6) };
const SEMENTES = [0, 7, 42, 1234, 99991];

/**
 * A força do sopro no ponto lida do formato que o `Vento` entrega
 * (`brisasPerto`: `[x, z, pico × some, s]` por sopro): `pico·env(s)·(1 - d²/R²)²`.
 * É como o campo das árvores e o `brisaResposta` do shader leem o uniforme.
 */
function brisaEm(brisas: ArrayLike<number>, x: number, z: number): number {
  const r2 = 1 / (BRISA_RAIO * BRISA_RAIO);
  let soma = 0;
  for (let i = 0; i < BRISAS_MAX; i++) {
    const peso = brisas[i * 4 + 2];
    if (!(peso > 0)) continue;
    const dx = x - brisas[i * 4];
    const dz = z - brisas[i * 4 + 1];
    const q = Math.max(0, 1 - (dx * dx + dz * dz) * r2);
    soma += peso * envelopeDoSopro(brisas[i * 4 + 3]) * q * q;
  }
  return Math.min(1, soma);
}

/** A brisa (0..1) no ponto no instante `t`, só pelo sopro da célula do ponto. */
function brisaNoPonto(x: number, z: number, t: number, dir: { x: number; y: number }, semente: number): number {
  const b = soproDaCelula(Math.floor(x / BRISA_CELULA), Math.floor(z / BRISA_CELULA), t, dir, semente);
  if (!b) return 0;
  const q = 1 - ((x - b.x) ** 2 + (z - b.z) ** 2) / (BRISA_RAIO * BRISA_RAIO);
  return q > 0 ? b.pico * envelopeDoSopro(b.s) * q * q : 0;
}

/** Deslocamento máximo − mínimo da ponta em 20 s, com brisa/rajada fixas. */
function amplitude(porte: (typeof PORTES)[keyof typeof PORTES], altura: number, forca: number, rajada = 0, brisa = 0): { lo: number; hi: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (let t = 0; t < 20; t += 0.02) {
    const d = balancoDaPonta(porte, altura, forca, t, 3, 2.1, rajada, brisa);
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return { lo, hi };
}

/** Os trechos de sopro (brisa > limiar) num ponto, em `dt`, por `dur` s. */
function trechos(x: number, z: number, semente: number, dur: number, dt = 0.1, limiar = 0.02): { ini: number; fim: number }[] {
  const out: { ini: number; fim: number }[] = [];
  let dentro = false;
  for (let t = 0; t < dur; t += dt) {
    const b = brisaNoPonto(x, z, t, RUMO, semente) > limiar;
    if (b && !dentro) out.push({ ini: t, fim: t });
    if (b) out[out.length - 1].fim = t;
    dentro = b;
  }
  return out;
}

describe('V2b — fora de um sopro a planta fica quase parada', () => {
  it('no dia limpo, sem brisa nem rajada, a ponta não chega a 1 px nem vai e volta', () => {
    for (const [nome, porte] of Object.entries(PORTES)) {
      const { lo, hi } = amplitude(porte, 1.2, 0.2);
      expect(hi, nome).toBeLessThan(PIXEL);
      expect(hi - lo, nome).toBeLessThan(0.3 * PIXEL);
    }
  });

  it('não há onda correndo: sem sopro, plantas em pontos diferentes ficam iguais', () => {
    for (let t = 0; t < 10; t += 0.37) {
      expect(totalDoVento(0.2, t, 0, 1, 1.5, 0, 0, 0, 1)).toBeCloseTo(totalDoVento(0.2, t, 13.7, 1, 1.5, 0, 0, 0, 1), 9);
    }
  });

  it('dentro de um sopro a planta mexe visivelmente e volta; a calmaria não mexe', () => {
    // V2c: no pico da resposta da planta (pela altura) a um sopro cheio.
    const capim = amplitude(PORTES.capim, 0.4, 0.2, 0, picoDaResposta(0.4));
    expect(capim.hi).toBeGreaterThan(PIXEL);
    expect(capim.hi).toBeLessThan(0.6 * PORTES.capim.teto);
    expect(amplitude(PORTES.junco, 1.2, 0.2, 0, picoDaResposta(1.2)).hi).toBeGreaterThan(4 * PIXEL);
    expect(amplitude(PORTES.capim, 0.4, 0, 0, picoDaResposta(0.4)).hi).toBeLessThan(0.1 * PIXEL);
  });

  it('a rajada deita mais que a brisa; a grama alta mais que a baixa, sem teto', () => {
    // A rajada comum do dia limpo no animal: forca × o fator do `main` (~1,44).
    const r = ventoJson.rajada.forca * 0.85 * 1.44;
    const brisa = amplitude(PORTES.capim, 0.4, 0.2, 0, picoDaResposta(0.4)).hi;
    const rajada = amplitude(PORTES.capim, 0.4, 0.2, r, 0).hi;
    expect(rajada).toBeGreaterThan(1.3 * brisa);
    const baixa = amplitude(PORTES.capim, 0.2, 0.2, r).hi;
    const alta = amplitude(PORTES.capim, 0.6, 0.2, r).hi;
    expect(baixa).toBeGreaterThan(PIXEL);
    expect(alta).toBeGreaterThan(2 * baixa);
    expect(alta).toBeLessThan(PORTES.capim.teto);
  });

  it('cada porte com a sua força: o arbusto quase parado, o capim solto', () => {
    const p = picoDaResposta(0.8);
    const c = amplitude(PORTES.capim, 0.8, 0.2, 0, p).hi;
    const j = amplitude(PORTES.junco, 0.8, 0.2, 0, p).hi;
    const a = amplitude(PORTES.arbusto, 0.8, 0.2, 0, p).hi;
    expect(c).toBeGreaterThan(j);
    expect(j).toBeGreaterThan(2 * a);
  });
});

describe('V2b — brisas espaçadas no tempo e no espaço', () => {
  it('num ponto, entre duas brisas há sempre calma de pelo menos BRISA_FOLGA s (várias sementes)', () => {
    let n = 0;
    let somaCalma = 0;
    for (const s of SEMENTES) {
      for (let k = 0; k < 12; k++) {
        const x = -300 + k * 53.3;
        const z = 120 - k * 37.9;
        const tr = trechos(x, z, s, 600);
        for (let i = 1; i < tr.length; i++) {
          const calma = tr[i].ini - tr[i - 1].fim;
          expect(calma).toBeGreaterThanOrEqual(BRISA_FOLGA);
          somaCalma += calma;
          n++;
        }
        // Cada sopro passa e some: nunca mais que a duração de uma brisa.
        for (const t of tr) expect(t.fim - t.ini).toBeLessThanOrEqual(BRISA_DURACAO);
      }
    }
    expect(n).toBeGreaterThan(50);
    // Em média, bem mais calma que a folga mínima.
    expect(somaCalma / n).toBeGreaterThan(15);
  });

  it('um sopro fica inteiro dentro da sua célula (o ponto só sente a da própria célula)', () => {
    let sopros = 0, fora = 0, primeiro = '';
    const cabe = (c: number, i: number): boolean =>
      c - BRISA_RAIO >= i * BRISA_CELULA - 1e-9 && c + BRISA_RAIO <= (i + 1) * BRISA_CELULA + 1e-9;
    for (const s of SEMENTES) {
      for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) for (let t = 0; t < 200; t += 0.7) {
        for (const rumo of [RUMO, { x: -1, y: 0 }, { x: 0, y: 1 }]) {
          const b = soproDaCelula(i, j, t, rumo, s);
          if (!b) continue;
          sopros++;
          if (cabe(b.x, i) && cabe(b.z, j)) continue;
          fora++;
          primeiro ||= `semente ${s}, célula ${i},${j}, t ${t}: sopro em ${b.x}, ${b.z}`;
        }
      }
    }
    expect(fora, primeiro).toBe(0);
    expect(sopros).toBeGreaterThan(1000);
  });

  it('nunca o campo inteiro: a fração da área com sopro a cada instante é pequena', () => {
    for (const s of SEMENTES) {
      let maior = 0;
      let soma = 0;
      let quadros = 0;
      let algum = 0;
      for (let t = 0; t < 300; t += 1.3) {
        let com = 0;
        let total = 0;
        // Uma janela de 112 × 112 u (16 células), amostrada a cada 2 u.
        for (let x = 0; x < 112; x += 2) for (let z = 0; z < 112; z += 2) {
          total++;
          if (brisaNoPonto(x, z, t, RUMO, s) > 0.02) com++;
        }
        const f = com / total;
        maior = Math.max(maior, f);
        soma += f;
        quadros++;
        if (com > 0) algum++;
      }
      expect(maior, `semente ${s}`).toBeLessThan(0.25);
      expect(soma / quadros, `semente ${s}`).toBeLessThan(0.08);
      // Mas há brisa: numa área de tela (~16 células) quase sempre passa uma.
      expect(algum / quadros, `semente ${s}`).toBeGreaterThan(0.6);
    }
  });

  it('sem ritmo regular: os intervalos entre brisas num ponto variam', () => {
    const inicios = trechos(10, 10, 42, 1200).map((t) => t.ini);
    const iv = inicios.slice(1).map((v, i) => v - inicios[i]);
    expect(iv.length).toBeGreaterThan(15);
    const media = iv.reduce((a, b) => a + b, 0) / iv.length;
    const desvio = Math.sqrt(iv.reduce((a, b) => a + (b - media) ** 2, 0) / iv.length);
    expect(desvio / media).toBeGreaterThan(0.25);
  });

  it('o sopro anda no rumo do vento e entra e sai suave (sem pop)', () => {
    let achou = false;
    for (let t = 0; t < 100 && !achou; t += 0.1) {
      const a = soproDaCelula(2, 3, t, RUMO, 42);
      const b = soproDaCelula(2, 3, t + 0.5, RUMO, 42);
      if (!a || !b || a.pico * envelopeDoSopro(a.s) < 0.3) continue;
      const andou = (b.x - a.x) * RUMO.x + (b.z - a.z) * RUMO.y;
      expect(andou).toBeGreaterThan(0);
      expect((b.x - a.x) * -RUMO.y + (b.z - a.z) * RUMO.x).toBeCloseTo(0, 6);
      achou = true;
    }
    expect(achou).toBe(true);
    let maiorSalto = 0;
    let antes = 0;
    for (let t = 0; t < 120; t += 1 / 60) {
      const agora = brisaNoPonto(60, 70, t, RUMO, 42);
      maiorSalto = Math.max(maiorSalto, Math.abs(agora - antes));
      antes = agora;
    }
    expect(maiorSalto).toBeLessThan(0.05);
  });

  it('o que o shader lê (Vento.brisasPerto + brisaEm) é a brisa da regra em volta do animal', () => {
    const v = new Vento(ventoJson);
    v.semente = 42;
    const saida = new Float32Array(BRISAS_MAX * 4);
    const aqui = { x: 131, y: -47 };
    let viu = 0;
    for (let k = 0; k < 1500; k++) {
      v.avancar(0.1);
      v.brisasPerto(saida, BRISAS_MAX, aqui);
      // A direção ambiente do Vento no instante (o vaivém do rumo é lento).
      const u = v.uniformizar(aqui).direcao;
      for (const [dx, dz] of [[0, 0], [9, -4], [-20, 13], [25, 25]]) {
        const esperado = brisaNoPonto(aqui.x + dx, aqui.y + dz, v.tempo, u, 42);
        expect(brisaEm(saida, aqui.x + dx, aqui.y + dz)).toBeCloseTo(esperado, 4);
        if (esperado > 0.1) viu++;
      }
    }
    expect(viu).toBeGreaterThan(10);
    // A função pura e o Vento concordam no formato.
    const pura = new Float32Array(BRISAS_MAX * 4);
    const n = brisasPertoPuro(pura, BRISAS_MAX, aqui, v.tempo, v.uniformizar(aqui).direcao, 42);
    expect(n).toBeLessThanOrEqual(BRISAS_MAX);
    expect(Array.from(pura)).toEqual(Array.from(saida));
  });
});

describe('V2 — a rajada atravessa a grama (rara e forte no V2b)', () => {
  it('as bandas do shader dão a mesma rajada que a árvore sente no animal', () => {
    const v = new Vento(ventoJson);
    const aqui = { x: 37, y: -12 };
    v.centro = aqui;
    const bandas = new Float32Array(RAJADAS_MAX * 4);
    let maior = 0;
    for (let k = 0; k < 1200; k++) {
      v.avancar(0.1);
      if (v.tempo < 30) continue;
      v.bandasDeRajada(bandas, RAJADAS_MAX, aqui, 1);
      const arvore = v.uniformizar(aqui).frente_total;
      expect(rajadaEm(bandas, aqui.x, aqui.y)).toBeCloseTo(Math.min(arvore, 1.2), 3);
      maior = Math.max(maior, arvore);
    }
    expect(maior).toBeGreaterThan(0.2);
  });

  it('rajadas raras e sem ritmo fixo: 20 a 34 s entre elas, nunca a cada ~10 s', () => {
    const v = new Vento(ventoJson);
    const aqui = { x: 0, y: 0 };
    const picos: number[] = [];
    let a = 0;
    let b = 0;
    for (let k = 0; k < 6000; k++) {
      v.centro = aqui;
      v.avancar(0.1);
      const c = v.uniformizar(aqui).frente_total;
      if (b > a && b >= c && b > 0.2) picos.push(v.tempo);
      a = b;
      b = c;
    }
    const iv = picos.slice(1).map((t, i) => t - picos[i]);
    expect(iv.length).toBeGreaterThan(10);
    for (const d of iv) {
      expect(d).toBeGreaterThan(0.6 * ventoJson.rajada.periodo_s - 1);
      expect(d).toBeLessThan(ventoJson.rajada.periodo_s + 1);
    }
    expect(Math.max(...iv) - Math.min(...iv)).toBeGreaterThan(3);
  });

  it('a rajada chega ao animal longe da origem do mundo', () => {
    const v = new Vento(ventoJson);
    const longe = { x: 480, y: -730 };
    const bandas = new Float32Array(RAJADAS_MAX * 4);
    let maior = 0;
    for (let k = 0; k < 800; k++) {
      v.centro = longe;
      v.avancar(0.1);
      v.bandasDeRajada(bandas, RAJADAS_MAX, longe, 1);
      maior = Math.max(maior, rajadaEm(bandas, longe.x, longe.y), v.uniformizar(longe).frente_total);
    }
    expect(maior).toBeGreaterThan(0.2);
  });

  it('a banda anda no rumo do vento, na velocidade da rajada do clima', () => {
    const v = new Vento(ventoJson);
    const aqui = { x: -15, y: 22 };
    v.centro = aqui;
    const bandas = new Float32Array(RAJADAS_MAX * 4);
    v.avancar(2);
    const picoNoRumo = (): number => {
      v.bandasDeRajada(bandas, 1, aqui, 1);
      const dx = bandas[2];
      const dz = bandas[3];
      const n = Math.hypot(dx, dz);
      let melhor = -1;
      let s = 0;
      for (let a = -40; a <= 40; a += 0.05) {
        const r = rajadaEm(bandas, aqui.x + (dx / n) * a, aqui.y + (dz / n) * a);
        if (r > melhor) { melhor = r; s = a; }
      }
      return s;
    };
    const a = picoNoRumo();
    v.avancar(1);
    const b = picoNoRumo();
    expect(b - a).toBeCloseTo(ventoJson.rajada.velocidade, 1);
  });

  it('bandas e sopros vazios e entrada inválida não empurram', () => {
    expect(rajadaEm(new Float32Array(RAJADAS_MAX * 4), 10, 10)).toBe(0);
    expect(brisaEm(new Float32Array(BRISAS_MAX * 4), 10, 10)).toBe(0);
    expect(totalDoVento(0, 1, 0, 0, 0, Number.NaN, Number.NaN, 0, 1)).toBeCloseTo(totalDoVento(0, 1, 0, 0, 0, 0, 0, 0, 1), 9);
    const v = new Vento(ventoJson);
    const saida = new Float32Array(RAJADAS_MAX * 4).fill(9);
    v.bandasDeRajada(saida, RAJADAS_MAX, { x: 0, y: 0 }, 1);
    for (let i = v.frentesVivas(); i < RAJADAS_MAX; i++) expect(saida[i * 4 + 1]).toBe(0);
  });
});
