/** A câmera no joystick (docs/guias/camera.md#câmera): acompanha em qualquer velocidade e vai sozinha para trás dela. */
import { describe, expect, it } from 'vitest';
import { limitesDaVista } from '../src/controls';
import type { Animal } from '../src/sim/animal';
import { GIRO_MAX, GIRO_MIN, giroAutomatico } from '../src/sim/camera3d';
import { v2, wrapPi } from '../src/sim/vec';
import { GRAU, NaMao } from './apoio/camera_joystick';

const EM_PE = { largura: 390, altura: 844 }, DEITADO = { largura: 844, altura: 390 }, TELAS = [EM_PE, DEITADO], ZOOMS = [18.75, 12, 6];
const LONGE = 18.75, PERTO = 6;
/** Os graus entre dois ângulos. */
const entre = (a: number, b: number): number => Math.abs(wrapPi((a - b) * GRAU)) / GRAU;
/** Quanto a vista anda e muda de passo (em alturas da tela, por s e por s²), e quanto ela chega perto da borda (1, o limite), a cada quadro de `s` segundos. */
function macia(m: NaMao, s: number, olha?: (k: number) => void): { passo: number; tranco: number; borda: number } {
  const { rig } = m.camera, lim = limitesDaVista(rig.alturaNaTela, rig.aspect), r = { passo: 0, tranco: 0, borda: 0 };
  let foco = { ...rig.focus }, vel: { x: number; z: number } | null = null;
  m.rodar(s, (k) => {
    const nova = { x: (rig.focus.x - foco.x) / m.dt, z: (rig.focus.z - foco.z) / m.dt }, { x, y } = m.ndc();
    if (vel) r.tranco = Math.max(r.tranco, Math.hypot(nova.x - vel.x, nova.z - vel.z) / m.dt / rig.alturaNaTela);
    vel = nova;
    foco = { ...rig.focus };
    r.passo = Math.max(r.passo, Math.hypot(nova.x, nova.z) / rig.alturaNaTela);
    r.borda = Math.max(r.borda, Math.abs(x) / lim.x, y / lim.cima, -y / lim.baixo);
    olha?.(k);
  });
  return r;
}

describe('no joystick a câmera não fica para trás', () => {
  it.each(['lobo', 'bola', 'bisao', 'garca'] as Animal[])('%s: andando firme, ela fica do lado de trás da tela e sobra mapa à frente, em todo zoom, rumo e tela', (animal) => {
    for (const tela of TELAS) for (const zoom of ZOOMS) for (const corre of [false, true]) for (const graus of [0, 90, 135, 180, -90]) {
      const m = new NaMao(animal, zoom, tela), nome = `${tela.largura} ${zoom} ${corre} ${graus}`;
      // Sem o giro: cada rumo da tela se mede nele.
      m.camera.ligarAutomatica(false);
      m.descer().arrastar(graus);
      if (corre) m.correr();
      m.rodar(3);
      let menos = 1, mais = 0;
      m.rodar(0.5, () => { menos = Math.min(menos, m.atras()); mais = Math.max(mais, m.atras()); });
      expect(menos, nome).toBeGreaterThan(0.25);
      expect(mais, nome).toBeLessThan(0.5);
    }
  });
  it('no rasante da garça também, do mergulho à subida', () => {
    for (const tela of TELAS) for (const zoom of ZOOMS) for (const graus of [0, 90, 180]) {
      const m = new NaMao('garca', zoom, tela), nome = `${tela.largura} ${zoom} ${graus}`;
      m.camera.ligarAutomatica(false);
      m.descer().arrastar(graus).rodar(3);
      const antes = m.onde();
      m.pular();
      let menos = 1;
      m.rodar(1.5, () => { menos = Math.min(menos, m.atras()); });
      const d = m.onde();
      expect(Math.hypot(d.x - antes.x, d.z - antes.z) / 1.5, 'foi mais depressa que o voo').toBeGreaterThan(4);
      expect(menos, nome).toBeGreaterThan(0.1);
    }
  });
  it('arrancada, freada, meia-volta e curva chegam macias, com ela na tela, também com o giro no máximo', () => {
    for (const tela of TELAS) for (const zoom of [LONGE, PERTO]) for (const animal of ['lobo', 'garca'] as Animal[]) for (const giro of [1, GIRO_MAX]) {
      const m = new NaMao(animal, zoom, tela), nome = `${tela.largura} ${zoom} ${animal} ${giro}`;
      m.camera.mudarGiroAutomatico(giro);
      m.descer().arrastar(60).correr();
      const partes = [macia(m, 2.5)];
      m.arrastar(-120, 140);
      partes.push(macia(m, 2.5));
      m.arrastar(170, 140);
      partes.push(macia(m, 2.5));
      m.pararDeCorrer().soltar();
      partes.push(macia(m, 3));
      for (const [k, { passo, tranco, borda }] of partes.entries()) {
        // (no giro máximo, em pé, o adianto de cima não cabe de lado, e a vista o encolhe na volta)
        expect(tranco, `${nome} ${k}`).toBeLessThan(giro > 1 ? 100 : tela === DEITADO && zoom === PERTO ? 40 : 13);
        expect(passo, `${nome} ${k}`).toBeLessThan(3.7);
        expect(borda, `${nome} ${k}`).toBeLessThan(1.4);
      }
      // Parada, volta ao centro.
      m.rodar(5);
      expect(Math.hypot(m.ndc().x, m.ndc().y), nome).toBeLessThan(0.05);
    }
  });
});

describe('no joystick a vista gira sozinha até ficar atrás dela', () => {
  it('para todo lado e para trás: ela segue reto no mundo, e a vista gira para um lado só e para', () => {
    for (const zoom of [LONGE, PERTO]) for (const giro of [GIRO_MIN, 1, GIRO_MAX]) for (const graus of [30, 90, -90, 135, 179, 180, -178]) {
      const m = new NaMao('lobo', zoom), nome = `${zoom} ${giro} ${graus}`;
      m.camera.mudarGiroAutomatico(giro);
      m.descer().arrastar(graus);
      const rumo = m.pede(), de = { ...m.onde() };
      let antes = m.yaw(), girou = 0, lado = 0;
      m.rodar((giro < 1 ? 40 : 8) * (zoom === PERTO ? 2 : 1), () => {
        const passo = wrapPi((m.yaw() - antes) * GRAU) / GRAU;
        antes = m.yaw();
        girou += passo;
        if (passo !== 0) { expect(Math.sign(passo), nome).toBe(lado || Math.sign(passo)); lado = Math.sign(passo); }
        expect(entre(m.pede(), rumo), nome).toBeLessThan(1e-6);
      });
      expect(Math.abs(m.naTela()), nome).toBeLessThan(2);
      expect(Math.abs(girou), nome).toBeLessThan(181);
      const { x, z } = m.onde();
      expect(entre(Math.atan2(de.x - x, de.z - z) / GRAU, rumo), `${nome}: reta`).toBeLessThan(3);
      const parou = m.yaw();
      m.rodar(5);
      expect(m.yaw(), nome).toBe(parou);
    }
  });
  it('mexeu o dedo, o rumo muda o que ele mudou na tela de agora, sem salto; soltou e tocou de novo, vale a vista de agora', () => {
    for (const quando of [0.6, 1.2, 8]) {
      const m = new NaMao();
      m.descer().arrastar(90).rodar(quando);
      const antes = m.pede();
      // um fio de dedo não muda quase nada
      m.dedo = v2(m.dedo.x + 1, m.dedo.y);
      m.joystick.mover(1, m.dedo, m.ms);
      m.quadros(1);
      expect(entre(m.pede(), antes), `${quando}`).toBeLessThan(3);
      // para a esquerda da tela de agora, ela vai para a esquerda da tela de agora
      const yaw = m.yaw();
      m.arrastar(-90, 160, 2);
      expect(entre(m.pede(), yaw + 90), `${quando}`).toBeLessThan(20);
      m.soltar().quadros(3);
      m.descer(v2(150, 500)).arrastar(0, 70, 2);
      expect(Math.abs(m.naTela()), `${quando}`).toBeLessThan(8);
    }
  });
  it('a virada rápida vale durante o giro, mesmo no máximo, e a pequena correção não mexe a vista', () => {
    for (const giro of [1, GIRO_MAX]) {
      const m = new NaMao();
      m.camera.mudarGiroAutomatico(giro);
      m.descer().arrastar(90).rodar(giro === 1 ? 1 : 0.25);
      const antes = m.pede(), contra = 180 - m.naTela();
      // 4,5 mm em ~50 ms, contra o rumo na tela
      m.arrastar(contra, 30, 3);
      expect(entre(m.pede(), antes), `${giro}`).toBeGreaterThan(150);
    }
    const m = new NaMao();
    m.descer().arrastar(0).rodar(2);
    const yaw = m.yaw();
    m.arrastar(90, 10).rodar(3);
    expect(entre(m.pede(), yaw)).toBeGreaterThan(5);
    expect(m.yaw()).toBe(yaw);
  });
  it('o polegar em arco, em volta de onde tocou, leva o rumo junto no ritmo dele: ela não para nem inverte', () => {
    for (const zoom of [LONGE, PERTO]) for (const giro of [1, GIRO_MAX]) for (const volta of [90, 180, 360]) for (const s of [1, 2, 4]) {
      const m = new NaMao('lobo', zoom), nome = `${zoom} ${giro} ${volta} ${s}`, n = Math.round(s * 60);
      m.camera.mudarGiroAutomatico(giro);
      const de = m.dedo;
      m.descer().arrastar(0, 55).rodar(0.5);
      let antes = m.pede(), andou = 0, pior = 0;
      for (let k = 1; k <= n; k++) {
        const a = (volta * GRAU * k) / n;
        m.dedo = v2(de.x + 55 * Math.sin(a), de.y - 55 * Math.cos(a));
        m.joystick.mover(1, m.dedo, m.ms);
        m.quadros(1);
        expect(m.corpo.dirigindo(), nome).toBe(true);
        const passo = wrapPi((m.pede() - antes) * GRAU) / GRAU;
        antes = m.pede();
        andou -= passo;
        pior = Math.max(pior, Math.abs(passo));
      }
      expect(pior, nome).toBeLessThan((1.2 * volta) / n + 0.5);
      expect(Math.abs(andou - volta), nome).toBeLessThan(25);
      // Parado o dedo, a vista vai para trás dela (o ângulo que ela lê tem a folga do fio).
      m.rodar(giro === 1 ? 20 : 6);
      expect(Math.abs(m.naTela()), nome).toBeLessThan(DEDO + 8.5);
    }
  });
  it('a mão que gira leva o rumo junto e fica com a vista dela até o dedo mudar', () => {
    const m = new NaMao();
    m.descer().arrastar(90).rodar(0.8);
    const naTela = m.naTela();
    m.camera.girar(150);
    const posta = m.yaw();
    m.rodar(8);
    expect(m.yaw()).toBe(posta);
    expect(m.naTela()).toBeCloseTo(naTela, 6);
    m.arrastar(180, 60).rodar(8);
    expect(m.yaw()).not.toBe(posta);
    expect(Math.abs(m.naTela())).toBeLessThan(DEDO);
  });
  /** Abaixo disto (graus) a vista não sai do lugar. */
  const DEDO = 15.1;
});

describe('o slider GIRO AUTOMÁTICO', () => {
  /** Quanto tempo (s) até a vista ficar a menos de 10° do rumo. */
  const chega = (giro: number, graus: number, zoom = LONGE, dt = 1 / 60): number => {
    const m = new NaMao('lobo', zoom);
    m.dt = dt;
    m.camera.mudarGiroAutomatico(giro);
    m.descer().arrastar(graus);
    const t0 = m.ms;
    while (Math.abs(m.naTela()) > 10 && m.ms - t0 < 40_000) m.quadros(1);
    return (m.ms - t0) / 1000;
  };
  it('no mínimo é bem calmo; no máximo, a volta mais comprida leva cerca de 1 s; e a taxa de quadros não muda isso', () => {
    for (const dt of [1 / 60, 1 / 30]) {
      expect(chega(GIRO_MIN, 180, LONGE, dt)).toBeGreaterThan(8);
      expect(chega(1, 180, LONGE, dt)).toBeGreaterThan(2);
      expect(chega(1, 180, LONGE, dt)).toBeLessThan(4);
      expect(chega(GIRO_MAX, 180, LONGE, dt)).toBeGreaterThan(0.5);
      expect(chega(GIRO_MAX, 180, LONGE, dt)).toBeLessThan(1.25);
      expect(chega(GIRO_MAX, 180, PERTO, dt)).toBeLessThan(2.5);
    }
  });
  it('de perto, no de fábrica, a vista não passa dos 24°/s do caminho: mais que isso dá tontura', () => {
    const m = new NaMao('lobo', PERTO);
    m.descer().arrastar(180);
    let antes = m.yaw(), pior = 0;
    m.rodar(8, () => { pior = Math.max(pior, entre(m.yaw(), antes) * 60); antes = m.yaw(); });
    expect(pior).toBeGreaterThan(20);
    expect(pior).toBeLessThan(24.5);
  });
  it('cada passo dele é mais depressa que o de antes, nos dois zooms', () => {
    for (const zoom of [LONGE, PERTO]) for (const graus of [45, 180]) {
      let antes = Infinity;
      for (let p = -1; p <= 1.001; p += 0.4) { const t = chega(GIRO_MAX ** p, graus, zoom); expect(t, `${zoom} ${graus} ${p}`).toBeLessThan(antes); antes = t; }
    }
  });
  it('o que se guardou de outro jeito vale o de fábrica, e fora da faixa, a ponta dela', () => {
    expect([null, '', 'x', Number.NaN, '1.5', 0.01, 90].map(giroAutomatico)).toEqual([1, 1, 1, 1, 1.5, 0.25, 4]);
  });
});
