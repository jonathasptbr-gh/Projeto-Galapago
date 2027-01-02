/** O joystick invisível com a tela em pé: o dedo anda menos (docs/guias/criatura.md#joystick-invisível). Deitado, `joystick.test.ts`. */
import { describe, expect, it } from 'vitest';
import acoes from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { CameraAuto } from '../src/sim/camera3d';
import { PX_POR_MM as M, TREMOR_PX } from '../src/sim/gestos';
import { type Vec2, distance, sub, v2, wrapPi } from '../src/sim/vec';
import { Dedos, type Evento, espera, foi, mao, ordens, soma } from './apoio/dedos';

const { limiares: L, joystick: J } = gestosJson, P = J.em_pe, D = J.deitado, TROTE = acoes.mover.velocidade;
const RAIO = P.raio_mm * M, BEIRA = L.toque_max_px, SEGURAR = L.segurar_min_ms / 1000 + 0.05, DUPLO = L.toque_duplo_janela_ms / 1000 + 0.05;
const emPe = (): Dedos => Object.assign(new Dedos(), { emPe: true });
/** A direção e o passo pedidos, para comparar. */
const pedido = (m: Dedos): number[] => { const { dir, quanto } = m.pede(); return [dir.x, dir.y, quanto]; };
const igualA = (v: number[]): unknown => v.map((x) => expect.closeTo(x, 9));

describe('as medidas', () => {
  it('deitado são as de sempre; em pé, o dedo anda menos e o arrasto rende mais, na mesma proporção', () => {
    expect(D).toEqual({ raio_mm: 12, recuo_mm: 4, mm_s: 80, ganho: 1 });
    const k = D.raio_mm / P.raio_mm;
    expect(k).toBeGreaterThan(1.3);
    expect(D.mm_s / P.mm_s).toBeCloseTo(k, 1);
    expect(P.ganho).toBeCloseTo(k, 1);
    expect(P.recuo_mm).toBeLessThan(D.recuo_mm);
  });
});

describe('em pé, o primeiro dedo', () => {
  it('chega ao trote no raio de em pé, onde deitado ainda não chegou', () => {
    for (const k of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const quanto = [true, false].map((pe) => { const m = Object.assign(new Dedos(), { emPe: pe }); m.descer(); m.passar(40, k * 45, P.raio_mm); return m.pede().quanto; });
      expect(quanto[0]).toBeGreaterThan(0.999);
      expect(quanto[1]).toBeLessThan(0.75);
    }
    const m = emPe().andando();
    m.rodar(0.5);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
  it('o passo lento cabe entre o toque parado e o trote, e o dedo que treme nele não o perde', () => {
    // O dedo dosa de mm em mm: do passo à metade do que falta para o trote há mais de 2 mm, e cada mm conta.
    let lento = 0, antes = 0;
    for (let mm = BEIRA / M + 0.1; mm <= P.raio_mm; mm += 0.1) {
      const m = emPe();
      m.descer();
      m.passar(40, 0, mm);
      const { quanto } = m.pede();
      expect(quanto).toBeGreaterThan(antes);
      expect(quanto).toBeGreaterThanOrEqual(J.passo);
      antes = quanto;
      if (quanto < (1 + J.passo) / 2) lento += 0.1;
    }
    expect(lento).toBeGreaterThan(2);
    for (const mm of [3.5, 4.5, 5.5]) {
      const m = emPe();
      m.descer();
      m.passar(40, 0, mm);
      const no = { ...m.dedo }, { quanto } = m.pede();
      for (let k = 0; k < 600; k++) {
        m.caminho.mover(1, v2(no.x + (TREMOR_PX / 2) * Math.sin(k * 0.7), no.y + (TREMOR_PX / 2) * Math.sin(k * 0.43)), m.ms);
        m.quadro();
        expect(Math.abs(m.pede().quanto - quanto)).toBeLessThan(0.08);
        expect(m.pede().dir.x).toBeGreaterThan(0.98);
      }
    }
  });
  it('o dedo parado que treme, até a folga do toque, não a faz andar; segura o do ícone', () => {
    for (const treme of [TREMOR_PX, 8, BEIRA]) {
      const m = emPe();
      m.oferece = true;
      m.descer();
      const de = { ...m.dedo };
      for (let k = 0; k < 300; k++) {
        m.caminho.mover(1, v2(de.x + treme * Math.sin(k * 0.9), de.y), m.ms);
        m.quadro();
        expect(m.corpo.dirigindo()).toBe(false);
      }
      expect(m.noMundo).toContain('dedo');
    }
  });
  it('o centro segue o dedo a no máximo o raio de em pé: de longe, voltar devagar reduz, para no centro e dali segue', () => {
    const m = emPe();
    m.descer();
    m.passar(80, 0, 40);
    let antes = 1;
    for (let mm = 1; mm <= 5; mm++) {
      m.passar(25, 180, 1);
      expect(m.pede().dir.x).toBeCloseTo(1, 6);
      expect(m.pede().quanto).toBeLessThan(antes);
      antes = m.pede().quanto;
    }
    m.passar(25, 180, 3);
    expect(m.pede().quanto).toBe(0);
    for (const mm of [20, 40]) expect(emPe().virar(mm, 25)).toBeLessThan(P.raio_mm + BEIRA / M + 1);
  });
  it('o tremor não dá rumo novo à CÂMERA AUTO', () => {
    for (const longe of [BEIRA + 2, 22, 30, RAIO, 150]) for (const graus of [0, 30, 60, 90, -120]) for (const treme of [3, 5]) {
      const m = emPe(), a = (graus * Math.PI) / 180, auto = new CameraAuto(true);
      m.descer();
      m.arrastar(Math.sin(a) * longe, -Math.cos(a) * longe);
      const no = { ...m.dedo };
      // A câmera e o joystick de verdade: cada giro dela vira o centro, e a direção é a da tela de então.
      let voltou = 0, lado = 0;
      for (let k = 0; k < 600; k++) {
        m.dedo = v2(no.x + treme * Math.sin(k * 0.31), no.y + treme * Math.sin(k * 0.23 + 1));
        m.caminho.mover(1, m.dedo, m.ms);
        m.quadro();
        const passo = auto.noJoystick(1 / 60, m.caminho.angulo(), 0, 1);
        m.yaw += passo;
        m.caminho.girou(passo);
        if (passo * lado < 0) voltou++;
        if (passo !== 0) lado = Math.sign(passo);
      }
      expect(voltou, `${longe} ${graus} ${treme}`).toBe(0);
      expect(Math.abs(wrapPi(m.yaw + a)), `${longe} ${graus} ${treme}`).toBeLessThan(Math.PI / 6);
    }
  });
});

describe('em pé, a virada rápida', () => {
  const SEM: typeof gestosJson = { ...gestosJson, joystick: { ...J, em_pe: { ...P, mm_s: Infinity } } };
  const pe = (e: Evento[], cfg = gestosJson): ReturnType<typeof ordens> => ordens(e, cfg, 1, true);
  const igual = (e: Evento[], nome: string): void => expect(pe(e), nome).toEqual(pe(e, SEM));

  it('o gesto curto da mão, de 4 mm, vira em todo rumo; deitado, ele ainda não vira', () => {
    for (const hz of [60, 120, 240]) for (const [mm, ms] of [[4, 70], [7, 110], [10, 200], [20, 300]]) for (let k = 0; k < 8; k++) for (const torto of [-25, 0, 25]) {
      const e = mao(espera(foi(30, k * 45), 400), mm, ms, k * 45 + 180 + torto, hz), a = ((k * 45 + 180 + torto) * Math.PI) / 180;
      const lado = (o: { dir: Vec2 }): number => o.dir.x * Math.cos(a) + o.dir.y * Math.sin(a), nome = `${mm} mm em ${ms} ms, ${hz} Hz, ${k * 45} ${torto}`;
      expect(lado(pe(e).at(-1)!), nome).toBeGreaterThan(0.99);
      expect(pe(e).at(-1)!.quanto, nome).toBeGreaterThan(0.8);
      if (mm === 4) expect(lado(ordens(e).at(-1)!), nome).toBeLessThan(-0.8);
    }
  });
  it('a mais devagar que deitado já vira; mais devagar ainda, só reduz', () => {
    for (const hz of [60, 120, 240]) {
      const volta = (vel: number, mm: number): Evento[] => soma(espera(foi(30), 400), mm / vel, hz, (s) => v2(-vel * s, 0));
      expect(pe(volta(70, 6)).at(-1)!.dir.x).toBeCloseTo(-1, 6);
      expect(ordens(volta(70, 6)).at(-1)!.dir.x).toBeCloseTo(1, 6);
      for (const vel of [20, 30, 45]) igual(volta(vel, 12), `${vel} mm/s, ${hz} Hz`);
      for (let k = 0; k < 8; k++) {
        for (const [mm, ms] of [[3, 120], [6, 300], [8, 400], [15, 800]]) igual(mao(espera(foi(25, k * 45), 300), mm, ms, k * 45 + 180, hz), `${mm} mm em ${ms} ms, ${hz} Hz`);
        for (const graus of [45, 90, 135, -90, -135]) igual(mao(espera(foi(25, k * 45), 300), 15, 150, k * 45 + graus, hz), `${graus} graus, ${hz} Hz`);
      }
    }
  });
  it('o dedo parado que treme não a dispara, nem o que escorrega ao sair, em qualquer ponto do tremor', () => {
    for (const hz of [60, 120, 240]) for (const longe of [4, P.raio_mm, 40]) for (const treme of [1, TREMOR_PX, 6]) for (let f = 0; f < 12; f++) {
      const e = soma([...foi(longe)], 0.5 + f * 0.031, hz, (s) => v2((treme / 2 / M) * Math.sin(s * 61), (treme / 2 / M) * Math.sin(s * 47 + 1)));
      igual(e, `${longe} mm, ${treme} px, ${hz} Hz`);
      for (let k = 0; k < 8; k++) igual(soma(espera([...e], 20), 0.016, hz, (s) => v2(Math.cos(k * Math.PI / 4) * 150 * s, Math.sin(k * Math.PI / 4) * 150 * s)), `sai ${k}, ${longe} mm, ${treme} px, ${hz} Hz`);
    }
  });
  it('a curva não a dispara, redonda ou achatada pela mão', () => {
    for (const r of [4, 8, 12, 16, 25]) for (const vel of [40, 90, 150, 220, 320, 450]) for (const hz of [15, 30, 60, 120, 240]) for (const s of [1, -1]) {
      if (vel / (2 * Math.PI * r) > 3) continue;
      const w = (s * vel) / r;
      for (const de of [r, 30]) igual(soma(foi(de, 0, Math.max(hz, 30)), 1.2, hz, (t) => v2(r * (Math.cos(w * t) - 1), r * Math.sin(w * t))), `raio ${r}, ${vel} mm/s, ${hz} Hz`);
    }
    for (const r of [6, 9, 12, 16]) for (const w of [6, 8, 10, 12]) for (const hz of [60, 120, 240]) for (let k = 0; k < 6; k++) for (const s of [1, -1]) {
      const i = (k * Math.PI) / 6, treme = (n: number): number => Math.sin(n * 7919) / 2 / M;
      const em = (t: number): Vec2 => {
        const a = s * w * t - i, x = r * Math.cos(a), y = r * 0.8 * Math.sin(a);
        return v2(x * Math.cos(i) - y * Math.sin(i) + treme(t * 31), x * Math.sin(i) + y * Math.cos(i) + treme(t * 17));
      }, de = em(0);
      igual(soma(foi(r), 1.2, hz, (t) => sub(em(t), de)), `raio ${r}, ${w} rad/s, ${hz} Hz, ${k} ${s}`);
    }
  });
});

describe('em pé, o segundo dedo', () => {
  it('gira a câmera com menos arrasto; o que corre, toca ou mira não a gira', () => {
    for (const pe of [true, false]) {
      const m = Object.assign(new Dedos(), { emPe: pe }).andando(), { segundo } = m.caminho;
      m.descerOutro();
      expect(segundo!.mover(2, v2(m.outro.x + BEIRA - 1, m.outro.y), m.ms)).toBe(0);
      expect(segundo!.mover(2, v2(m.outro.x + BEIRA + 4, m.outro.y), m.ms)).toBe(pe ? P.ganho : 1);
      m.soltarOutro();
      m.descerOutro();
      m.rodar(SEGURAR);
      expect(m.corpo.correndo()).toBe(true);
      expect(m.arrastarOutro(60)).toBe(false);
      m.soltarOutro();
      m.quadro();
      expect(m.corpo.correndo()).toBe(false);
    }
  });
  it('mira com menos arrasto, e o tiro cai no marcador', () => {
    const m = emPe().andando();
    m.tocarOutro();
    m.rodar(DUPLO);
    const de = { ...m.corpo.pos };
    m.descerOutro();
    expect(m.arrastarOutro(-50)).toBe(false);
    const mira = sub(m.corpo.mira()!, de);
    // De lado o traço já rende 2.
    expect(mira.x).toBeCloseTo(-100 * P.ganho, 3);
    m.soltarOutro();
    for (let k = 0; k < 120 && !m.corpo.impactos.length; k++) m.quadro();
    expect(distance(sub(m.corpo.drenarImpactos()[0], de), mira)).toBeLessThan(0.01);
  });
  it('o dedo que treme com a mira não a leva longe: menos de um terço de metro', () => {
    const m = emPe();
    m.tocar();
    m.rodar(DUPLO);
    m.descer();
    m.arrastar(0, -60);
    const no = { ...m.dedo }, mira = { ...m.corpo.mira()! };
    for (let k = 0; k < 300; k++) {
      m.caminho.mover(1, v2(no.x + (TREMOR_PX / 2) * Math.sin(k * 0.7), no.y), m.ms);
      m.quadro();
      expect(distance(m.corpo.mira()!, mira)).toBeLessThan(32 / 3);
    }
  });
});

describe('o aparelho gira com o dedo na tela', () => {
  const GRAUS = [0, 30, 90, 200, 300];
  it('o rumo, o passo e o ângulo da câmera não saltam, para um lado e para o outro, com o dedo parado ou andando', () => {
    for (const de of [true, false]) for (const graus of GRAUS) for (const mm of [3, 4, 5, 7, 10, 30]) {
      const m = Object.assign(new Dedos(), { emPe: de }), nome = `${de} ${graus} ${mm}`;
      m.descer();
      m.passar(40, graus, mm);
      m.passar(40, graus + 90, 1);
      m.quadro();
      const antes = pedido(m), angulo = m.caminho.angulo()!;
      for (const volta of [!de, de]) {
        m.emPe = volta;
        m.quadro();
        expect(pedido(m), nome).toEqual(igualA(antes));
        expect(Math.abs(wrapPi(m.caminho.angulo()! - angulo)), nome).toBeLessThan((5 * Math.PI) / 180);
      }
      // Também no evento que chega antes do quadro.
      m.emPe = !de;
      m.caminho.mover(1, m.dedo, m.ms);
      m.quadro();
      expect(pedido(m), nome).toEqual(igualA(antes));
    }
  });
  it('dali valem as medidas da tela nova', () => {
    for (const de of [true, false]) {
      const m = Object.assign(new Dedos(), { emPe: de }).andando();
      m.emPe = !de;
      m.quadro();
      // A volta inteira do trote ao centro é a do raio de agora.
      const raio = (de ? D : P).raio_mm;
      m.passar(20, 180, raio - BEIRA / M);
      expect(m.pede().dir.x).toBeCloseTo(1, 6);
      expect(m.pede().quanto).toBeLessThan(J.passo * 1.3);
      m.passar(20, 180, TREMOR_PX / M + 0.3);
      expect(m.pede().quanto).toBe(0);
    }
  });
  it('parada, com o dedo perto de onde tocou, ela não anda; no meio de uma volta, não vira sozinha', () => {
    for (const de of [true, false]) {
      const m = Object.assign(new Dedos(), { emPe: de });
      m.descer();
      m.arrastar(BEIRA - 2);
      m.emPe = !de;
      m.rodar(0.2);
      expect(m.corpo.dirigindo()).toBe(false);
      // Nem perde o centro o dedo que ainda não saiu do lugar.
      const p = Object.assign(new Dedos(), { emPe: de });
      p.descer();
      p.emPe = !de;
      p.quadro();
      p.arrastar(40);
      expect(p.pede().dir.x).toBeCloseTo(1, 6);
      const n = Object.assign(new Dedos(), { emPe: de });
      n.descer();
      n.passar(80, 0, 30);
      n.passar(150, 180, 2);
      n.emPe = !de;
      n.passar(150, 180, 1);
      expect(n.pede().dir.x).toBeCloseTo(1, 6);
      // E o gesto inteiro, depois dela, vira.
      n.passar(150, 180, 6);
      expect(n.pede().dir.x).toBeCloseTo(-1, 6);
    }
  });
  it('a volta que deitado só reduzia não vira virada por a tela ficar em pé', () => {
    // De longe, ela segue; já no centro, segue parada.
    for (const [vel, mm] of [[72, 3.6], [60, 10], [60, 11], [60, 12], [72, 12]]) {
      const m = new Dedos();
      m.descer();
      m.passar(80, 0, 30);
      m.rodar(0.3);
      m.passar(vel, 180, mm);
      const { x } = m.pede().dir;
      expect(x).toBeCloseTo(mm < 5 ? 1 : 0, 6);
      m.emPe = true;
      m.caminho.decidir(m.ms);
      m.passar(vel, 180, 0.6);
      expect(m.pede().dir.x, `${mm} mm a ${vel} mm/s`).toBeCloseTo(x, 6);
    }
  });
  it('o dedo que desce depois do giro já nasce com as medidas da tela nova, antes de um quadro', () => {
    const m = emPe();
    m.quadro();
    m.emPe = false;
    m.descer();
    for (let k = 1; k <= 9; k++) m.caminho.mover(1, v2(m.dedo.x + k * M, m.dedo.y), m.ms + k * 8);
    m.quadro();
    expect(m.pede().quanto).toBeCloseTo(J.passo + ((1 - J.passo) * (9 * M - BEIRA)) / (D.raio_mm * M - BEIRA), 6);
  });
  it('o marcador da mira não salta; o arrasto seguinte rende o da tela nova', () => {
    for (const de of [true, false]) {
      const m = Object.assign(new Dedos(), { emPe: de }), g = (pe: boolean): number => (pe ? P : D).ganho;
      m.tocar();
      m.rodar(DUPLO);
      const ela = { ...m.corpo.pos };
      m.descer();
      m.arrastar(0, -60);
      m.emPe = !de;
      m.caminho.mover(1, m.dedo, m.ms);
      m.quadro();
      expect(sub(m.corpo.mira()!, ela).y).toBeCloseTo(-60 * g(de), 3);
      m.arrastar(0, -40);
      expect(sub(m.corpo.mira()!, ela).y).toBeCloseTo(-60 * g(de) - 40 * g(!de), 3);
    }
  });
});
