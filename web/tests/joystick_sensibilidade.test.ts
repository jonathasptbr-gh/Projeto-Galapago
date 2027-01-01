/** A SENSIBILIDADE do joystick invisível, de ponta a ponta do slider (docs/guias/criatura.md#joystick-invisível). */
import { describe, expect, it } from 'vitest';
import gestosJson from '../../dados/gestos.json';
import { PX_POR_MM as M, SENSIBILIDADE_TRACO_MAX as MAX, SENSIBILIDADE_TRACO_MIN as MIN, TREMOR_PX } from '../src/sim/gestos';
import { medidasCom } from '../src/sim/joystick';
import { type Vec2, sub, v2 } from '../src/sim/vec';
import { Dedos, type Evento, espera, foi, mao, ordens, soma } from './apoio/dedos';

const { limiares: L, joystick: J } = gestosJson, FOLGA = L.toque_max_px / M, DUPLO = L.toque_duplo_janela_ms / 1000 + 0.05;
const TELAS = [true, false], da = (emPe: boolean) => (emPe ? J.em_pe : J.deitado);
const med = (emPe: boolean, s: number) => medidasCom(da(emPe), s, FOLGA, J.virada_min);
const dedos = (emPe: boolean, sensivel: number): Dedos => Object.assign(new Dedos(), { emPe, sensivel });
/** As posições do slider. */
const SLIDER = Array.from({ length: Math.round((MAX - MIN) * 10) + 1 }, (_, k) => Math.round((MIN + k / 10) * 10) / 10);

describe('as medidas pela sensibilidade', () => {
  it('em 1 são as dos dados, sem um bit a mais', () => {
    for (const pe of TELAS) expect(med(pe, 1)).toEqual(da(pe));
  });
  it('cada passo do slider encurta o raio e aumenta o ganho, sem trecho morto, e a virada não desce do mínimo', () => {
    expect([SLIDER[0], SLIDER.at(-1), SLIDER.length]).toEqual([0.5, 3, 26]);
    for (const pe of TELAS) for (let k = 1; k < SLIDER.length; k++) {
      const a = med(pe, SLIDER[k - 1]), b = med(pe, SLIDER[k]), nome = `${pe} ${SLIDER[k]}`;
      expect(a.raio_mm - b.raio_mm, nome).toBeGreaterThan(0.05);
      expect(b.ganho, nome).toBeCloseTo(da(pe).ganho * SLIDER[k], 9);
      expect(b.recuo_mm, nome).toBeGreaterThanOrEqual(J.virada_min.recuo_mm);
      expect(b.mm_s, nome).toBeGreaterThanOrEqual(J.virada_min.mm_s);
    }
  });
  it('a virada acompanha o raio: menos sensível, o dedo volta mais e mais depressa', () => {
    for (const pe of TELAS) {
      const m = med(pe, MIN), k = m.raio_mm / da(pe).raio_mm;
      expect(k).toBeGreaterThan(1.5);
      expect([m.recuo_mm / da(pe).recuo_mm, m.mm_s / da(pe).mm_s]).toEqual([expect.closeTo(k, 9), expect.closeTo(k, 9)]);
    }
    expect(med(false, MAX)).toMatchObject(J.virada_min);
  });
});

describe.each([[true, MIN], [true, 2], [true, MAX], [false, MIN], [false, 2], [false, MAX]])('tela em pé: %s, sensibilidade %f', (pe, s) => {
  const { raio_mm: R, recuo_mm, mm_s } = med(pe, s);
  const SEM = { ...gestosJson, joystick: { ...J, virada_min: { ...J.virada_min, mm_s: Infinity } } };
  const faz = (e: Evento[], cfg = gestosJson): ReturnType<typeof ordens> => ordens(e, cfg, 1, pe, s);
  const igual = (e: Evento[], nome: string): void => expect(faz(e), nome).toEqual(faz(e, SEM));

  it('o trote chega no raio dela, e antes disso há passo lento, que o tremor não tira', () => {
    const quanto = (mm: number): number => { const m = dedos(pe, s); m.descer(); m.passar(25, 0, mm); return m.pede().quanto; };
    expect(quanto(R)).toBeGreaterThan(0.999);
    expect(quanto(R - 0.5)).toBeLessThan(0.99);
    // Pelo menos 1,5 mm de dedo entre começar a andar e o trote.
    expect(quanto(FOLGA + 0.1)).toBeLessThan(0.5);
    expect(R - FOLGA).toBeGreaterThan(1.5);
    const m = dedos(pe, s);
    m.descer();
    m.passar(25, 0, (R + FOLGA) / 2);
    const no = { ...m.dedo };
    for (let k = 0; k < 300; k++) {
      m.caminho.mover(1, v2(no.x + (TREMOR_PX / 2) * Math.sin(k * 0.7), no.y + (TREMOR_PX / 2) * Math.sin(k * 0.43)), m.ms);
      m.quadro();
      expect(m.pede().quanto).toBeGreaterThan(J.passo);
      expect(m.pede().quanto).toBeLessThan(0.85);
      expect(m.pede().dir.x).toBeGreaterThan(0.98);
    }
  });
  it('o dedo parado que treme não anda, e o que volta devagar ao centro para', () => {
    const m = dedos(pe, s);
    m.descer();
    const de = { ...m.dedo };
    for (let k = 0; k < 120; k++) { m.caminho.mover(1, v2(de.x + 8 * Math.sin(k * 0.9), de.y), m.ms); m.quadro(); expect(m.corpo.dirigindo()).toBe(false); }
    for (const vel of [20, 40]) {
      const n = dedos(pe, s);
      n.descer();
      n.passar(40, 0, 30);
      n.rodar(0.3);
      n.passar(vel, 180, R);
      expect(n.pede().quanto, `${vel} mm/s`).toBe(0);
    }
  });
  it('a virada pega o gesto rápido, e não o tremor, o escorregão ao sair nem a curva', () => {
    for (const hz of [60, 120, 240]) {
      for (let k = 0; k < 8; k++) {
        const e = mao(espera(foi(40, k * 45), 400), recuo_mm + 3, (1000 * (recuo_mm + 3)) / (1.3 * mm_s), k * 45 + 180, hz), a = (k * Math.PI) / 4, o = faz(e).at(-1)!;
        expect(o.dir.x * Math.cos(a) + o.dir.y * Math.sin(a), `${hz} Hz, ${k * 45}`).toBeCloseTo(-1, 3);
      }
      for (const longe of [R, 40]) for (const treme of [1, TREMOR_PX, 6]) for (let f = 0; f < 12; f++) {
        const e = soma([...foi(longe)], 0.5 + f * 0.031, hz, (q) => v2((treme / 2 / M) * Math.sin(q * 61), (treme / 2 / M) * Math.sin(q * 47 + 1)));
        for (let k = 0; k < 8; k++) igual(soma(espera([...e], 20), 0.016, hz, (q) => v2(Math.cos(k * Math.PI / 4) * 150 * q, Math.sin(k * Math.PI / 4) * 150 * q)), `sai ${k}, ${longe} mm, ${treme} px, ${hz} Hz`);
      }
      for (const r of [4, 8, 12, 16, 25]) for (const vel of [40, 90, 150, 220, 320, 450]) for (const lado of [1, -1]) {
        if (vel / (2 * Math.PI * r) > 3) continue;
        const w = (lado * vel) / r;
        igual(soma(foi(30), 1.2, hz, (t) => v2(r * (Math.cos(w * t) - 1), r * Math.sin(w * t))), `curva de ${r} mm a ${vel} mm/s, ${hz} Hz`);
      }
    }
  });
  it('o giro do segundo dedo e a mira rendem na medida dela', () => {
    const m = dedos(pe, s).andando(R * M), g = da(pe).ganho * s;
    m.descerOutro();
    expect(m.caminho.segundo!.mover(2, v2(m.outro.x + 20, m.outro.y), m.ms)).toBeCloseTo(g, 9);
    const n = dedos(pe, s);
    n.tocar();
    n.rodar(DUPLO);
    const ela = { ...n.corpo.pos };
    n.descer();
    n.arrastar(0, -40);
    expect(sub(n.corpo.mira()!, ela).y).toBeCloseTo(-40 * g, 3);
  });
});

describe('o slider anda com o dedo na tela', () => {
  it('o ângulo que a CÂMERA AUTO lê não muda quando o raio encolhe, nem com o dedo que acabou de voltar um pouco', () => {
    for (const pe of TELAS) for (const de of [MIN, 1]) for (const volta of [2, 4, 7]) {
      const m = dedos(pe, de);
      m.descer();
      m.arrastar(0, -60);
      m.arrastar(-25, 0);
      m.arrastar(volta, 0);
      const antes = m.caminho.angulo()!;
      for (let s = de; s <= MAX; s += 0.1) {
        m.sensivel = s;
        m.quadro();
        expect(m.caminho.angulo(), `${pe} ${de} ${volta} ${s}`).toBeCloseTo(antes, 9);
      }
    }
  });
  const pedido = (m: Dedos): number[] => { const { dir, quanto } = m.pede(); return [dir.x, dir.y, quanto]; };
  it('o rumo, o passo e o marcador da mira não saltam, e dali vale a medida nova', () => {
    for (const pe of TELAS) for (const [de, ate] of [[MIN, MAX], [MAX, MIN], [1, 1.1], [1, 2]]) for (const graus of [0, 60, 200]) for (const mm of [3, 4, 6, 30]) {
      const m = dedos(pe, de);
      m.descer();
      m.passar(25, graus, mm);
      const antes = pedido(m);
      for (const s of [(de + ate) / 2, ate]) {
        m.sensivel = s;
        m.quadro();
        expect(pedido(m), `${pe} ${de} ${ate} ${graus} ${mm}`).toEqual(antes.map((v) => expect.closeTo(v, 9)));
      }
      m.passar(25, graus + 180, 40);
      m.passar(25, graus, 50);
      const fim: Vec2 = m.dedo;
      m.passar(20, graus + 180, 0.5);
      expect(m.pede().quanto).toBeCloseTo(1 - ((1 - J.passo) * 0.5) / (med(pe, ate).raio_mm - FOLGA + TREMOR_PX / M), 2);
      expect(fim).not.toEqual(m.dedo);
    }
    const n = dedos(true, 1);
    n.tocar();
    n.rodar(DUPLO);
    const ela = { ...n.corpo.pos };
    n.descer();
    n.arrastar(0, -30);
    n.sensivel = 2;
    n.quadro();
    expect(sub(n.corpo.mira()!, ela).y).toBeCloseTo(-30 * J.em_pe.ganho, 3);
    n.arrastar(0, -20);
    expect(sub(n.corpo.mira()!, ela).y).toBeCloseTo(-30 * J.em_pe.ganho - 40 * J.em_pe.ganho, 3);
  });
});
