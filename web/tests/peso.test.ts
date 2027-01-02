/** O peso do bisão: a curva em arco, a corrida que pega e freia aos poucos, e cada pata presa no lugar em que pousou. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import DADOS from '../../dados/corpos.json';
import { AtorDeForma } from '../src/corpos/ator_forma';
import { BISAO } from '../src/corpos/bisao';
import { ANIMAIS, medidasDe, type Animal } from '../src/sim/animal';
import { paraEm, raioDoArco } from '../src/sim/peso_corpo';
import { wrapPi, type Vec2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

const P = 32, M = medidasDe('bisao'), CURVA = M.curva!, INERCIA = M.inercia!, PATAS = ['FE', 'FD', 'TE', 'TD'] as const;
interface Quadro { x: number; z: number; rumo: number; v: number; freia: number }
type Ponto = readonly [number, number];
const mesa = (animal: Animal = 'bisao'): Mesa => { const m = new Mesa(); m.corpo.vestir(animal); m.corpo.pos = { x: 20 * P, y: 20 * P }; return m; };
/** Os pontos de um traço, em metros do começo, a cada 10 cm. */
const traco = (pontos: readonly Ponto[]): Vec2[] => {
  const rota: Vec2[] = [];
  let [x, z] = [0, 0];
  for (const [a, b] of pontos) {
    const n = Math.ceil(Math.hypot(a - x, b - z) / 0.1);
    for (let i = 1; i <= n; i++) rota.push({ x: (20 + x + ((a - x) * i) / n) * P, y: (20 + z + ((b - z) * i) / n) * P });
    [x, z] = [a, b];
  }
  return rota;
};
const onde = ({ corpo: c }: Mesa): Quadro => ({ x: c.pos.x / P - 20, z: c.pos.y / P - 20, rumo: Math.atan2(c.olhar.y, c.olhar.x), v: c._vel / P, freia: c.peso.freia });
/** Do começo ao fim de um traço. */
function segue(pontos: readonly Ponto[], corre: boolean, animal: Animal = 'bisao'): Quadro[] {
  const m = mesa(animal), saida: Quadro[] = [];
  m.comandos.seguir(traco(pontos));
  for (let t = 0; t < 30 && (m.corpo.emRota() || m.corpo.emInercia()); t += DT) {
    if (corre && m.corpo.emRota() && !m.corpo.correndo()) m.comandos.correr();
    m.corpo.passo(DT, m.mundo, []);
    saida.push(onde(m));
  }
  return saida;
}
/** No joystick: por quanto tempo (s), para onde (rad; `null` solta) e se corre. */
function joystick(fases: readonly (readonly [number, number | null, boolean])[], m = mesa()): Quadro[] {
  const saida: Quadro[] = [];
  for (const [s, rumo, corre] of fases) for (let t = 0; t < s; t += DT) {
    m.comandos.dirigir(rumo === null ? { x: 0, y: 0 } : { x: Math.cos(rumo), y: Math.sin(rumo) }, 'livre');
    if (rumo !== null && corre !== m.corpo.correndo()) { if (corre) m.comandos.correr(); else m.comandos.pararDeCorrer(); }
    m.corpo.passo(DT, m.mundo, []);
    saida.push(onde(m));
  }
  return saida;
}
const largura = (q: readonly Quadro[]): number => Math.max(...q.map((p) => p.z)) - Math.min(...q.map((p) => p.z));
const longe = (a: { x: number; z: number }, [x, z]: Ponto): number => Math.hypot(a.x - x, a.z - z);

describe('a curva', () => {
  it('o raio cresce com a velocidade', () => {
    expect(raioDoArco(CURVA, 0)).toBeCloseTo(CURVA.raio_m, 5);
    expect(raioDoArco(CURVA, 6)).toBeGreaterThan(1.8 * raioDoArco(CURVA, 2));
  });

  it('a meia-volta é um arco em U, pequeno andando e maior correndo; o lobo vira no lugar', () => {
    const anda = largura(joystick([[1.5, 0, false], [2.5, Math.PI, false]])), corre = largura(joystick([[2.5, 0, true], [2.5, Math.PI, true]]));
    expect(anda).toBeGreaterThan(1.4);
    expect(anda).toBeLessThan(3.4);
    expect(corre).toBeGreaterThan(1.3 * anda);
    expect(corre).toBeLessThan(6);
    expect(largura(joystick([[1.5, 0, false], [2.5, Math.PI, false]], mesa('lobo')))).toBeLessThan(0.8);
  });

  it('andando ele nunca gira no próprio eixo: o que vira cabe no que andou', () => {
    for (const corre of [false, true]) {
      const q = joystick([[1.5, 0, corre], [2.5, Math.PI, corre], [2, 1, corre]]);
      for (let i = 60; i < q.length; i++) {
        const andou = Math.hypot(q[i].x - q[i - 1].x, q[i].z - q[i - 1].z), gira = Math.abs(wrapPi(q[i].rumo - q[i - 1].rumo));
        expect(gira, `quadro ${i}`).toBeLessThan(andou / (0.55 * CURVA.raio_m) + 1e-3);
      }
    }
  });

  it('no joystick ele responde logo à mão', () => {
    const m = mesa();
    joystick([[1.5, 0, false]], m);
    const q = joystick([[0.3, Math.PI / 2, false]], m);
    expect(q[q.length - 1].rumo).toBeGreaterThan(0.25);
  });

  it('parado, para ir para trás, dá uns passos em volta: nem gira no eixo nem faz um laço', () => {
    const q = segue([[-4, 0]], false);
    expect(Math.max(...q.map((p) => Math.hypot(p.x, p.z)).slice(0, 90))).toBeLessThan(1.5);
    expect(largura(q)).toBeGreaterThan(0.3);
    expect(largura(q)).toBeLessThan(1.5);
    expect(longe(q[q.length - 1], [-4, 0])).toBeLessThan(0.15);
  });

  it.each([false, true])('no traço, volta à linha depois de cada quina e para no fim dele (correndo: %s)', (corre) => {
    const tracos: readonly (readonly Ponto[])[] = [[[8, 0]], [[5, 0], [5, 5]], [[6, 0], [0, 0.3]], [[3, 2], [6, -2], [9, 2], [12, -2], [15, 0]], [[1.5, 1.2], [3, -1.2], [4.5, 1.2], [6, -1.2], [8, 0]], [[4, 0], [4, 1], [3, 1], [3, 0], [8, 0]]];
    for (const pontos of tracos) {
      const q = segue(pontos, corre), fim = pontos[pontos.length - 1], nome = JSON.stringify(pontos), comprido = pontos.reduce((s, [x, z], i) => s + Math.hypot(x - (pontos[i - 1]?.[0] ?? 0), z - (pontos[i - 1]?.[1] ?? 0)), 0);
      expect(longe(q[q.length - 1], fim), nome).toBeLessThan(corre ? 0.8 : 0.15);
      // Não fica rodando em volta de um ponto: o andado é o do traço, com a folga dos arcos.
      expect(q.reduce((s, p, i) => s + (i ? Math.hypot(p.x - q[i - 1].x, p.z - q[i - 1].z) : 0), 0), nome).toBeLessThan(1.4 * comprido + 2.5);
      const linha = [[0, 0] as Ponto, ...pontos], fora = (p: Quadro): number => Math.min(...linha.slice(1).map(([x, z], i) => { const [a, b] = linha[i], l2 = (x - a) ** 2 + (z - b) ** 2, t = Math.min(1, Math.max(0, ((p.x - a) * (x - a) + (p.z - b) * (z - b)) / l2)); return Math.hypot(p.x - a - t * (x - a), p.z - b - t * (z - b)); }));
      expect(Math.max(...q.map(fora)), nome).toBeLessThan(corre ? 3.5 : 2.6);
    }
  });
});

describe('a inércia', () => {
  it('correndo, demora a pegar; andando, não', () => {
    const q = joystick([[0.5, 0, false], [2.5, 0, true]]), cheia = Math.max(...q.map((p) => p.v)), em = (v: number): number => q.findIndex((p) => p.v >= v) * DT;
    expect(em(0.55 * cheia * M.trote!)).toBeLessThan(0.3);
    expect(em(0.97 * cheia) - 0.5).toBeGreaterThan(0.9);
    for (let i = 31; i < q.length; i++) expect(q[i].v - q[i - 1].v).toBeLessThan(INERCIA.pega_m_s2 * DT + 0.02);
  });

  it('solto o dedo na corrida, ele ainda vai um pouco, baixando o corpo; andando, para logo', () => {
    const solta = (corre: boolean): { longe: number; freia: number } => { const m = mesa(), q = joystick([[2.5, 0, corre]], m), de = q[q.length - 1], f = joystick([[2.5, null, false]], m); expect(f[f.length - 1].v).toBe(0); return { longe: f[f.length - 1].x - de.x, freia: Math.max(...f.map((p) => p.freia)) }; };
    const corre = solta(true), anda = solta(false);
    expect(corre.longe).toBeGreaterThan(2);
    expect(corre.longe).toBeLessThan(4.5);
    expect(corre.freia).toBeGreaterThan(0.6);
    expect(anda.longe).toBeLessThan(0.7);
  });

  it('no fim do traço, freia antes para parar nele', () => {
    const q = segue([[14, 0]], true), freando = q.find((p) => p.freia > 0.5)!;
    expect(Math.max(...q.map((p) => p.x))).toBeLessThan(14.4);
    expect(14 - freando.x).toBeGreaterThan(1.5);
    expect(paraEm(INERCIA, 5.8)).toBeGreaterThan(2);
  });
});

it('sem as medidas, os outros viram no lugar e chegam à velocidade na hora', () => {
  for (const a of ANIMAIS.filter((n) => n !== 'bisao')) { expect(medidasDe(a).curva, a).toBeUndefined(); expect(medidasDe(a).inercia, a).toBeUndefined(); }
  const m = mesa('lobo');
  joystick([[1, 0, true]], m);
  expect(m.corpo.peso.freia).toBe(0);
});

describe('as patas', () => {
  type Presas = { passos: { patas: readonly { preso: object | null; u: number | null; cedo: number | null }[] } };
  /** O corpo de verdade com o desenho dele: quanto cada pata presa andou no chão em cada quadro (m), e quantas estão no chão. */
  function pisa(m: Mesa, quadros: number, antesDoPasso: (i: number) => void): { cede: number[]; noChao: number[]; salta: number; v: number[] } {
    const a = new AtorDeForma('bisao', BISAO, DADOS.bisao), c = m.corpo, cede: number[] = [], noChao: number[] = [], v: number[] = [];
    let de = { ...c.pos }, vel = 0, antes: THREE.Vector3[] = [], presas: boolean[] = [], salta = 0;
    for (let i = 0; i < quadros; i++) {
      antesDoPasso(i);
      c.passo(DT, m.mundo, []);
      const em = c.vista(1), andou = Math.hypot(em.x - de.x, em.y - de.y) / P, rumo = Math.atan2(c.olhar.y, c.olhar.x);
      de = { x: em.x, y: em.y };
      vel += (andou / DT - vel) * (1 - Math.exp(-DT / 0.06));
      a.root.position.set(em.x / P, 0, em.y / P);
      a.root.rotation.set(0, Math.PI / 2 - rumo, 0);
      a.mover({ dt: DT, corpo: c, andando: c.emDeslocamento(), andou, vel, recua: false, noPlano: 1, chaoEm: () => 0, noChao: true, nada: false, dorme: false, salto: null, voo: null, ar: 0, surgiu: i === 0, folga: () => 1, em: { x: em.x / P, z: em.y / P }, rumo, chao: { acima: 0, x: 0, z: 0 } } as never);
      a.root.updateMatrixWorld(true);
      const pes = PATAS.map((l) => a.corpo.juntas[`pe${l}`].getWorldPosition(new THREE.Vector3())), agora = (a as unknown as Presas).passos.patas.map((t) => !!t.preso && t.u === null && t.cedo === null);
      pes.forEach((p, k) => {
        if (!antes[k]) return;
        const d = Math.hypot(p.x - antes[k].x, p.z - antes[k].z);
        if (agora[k] && presas[k]) cede.push(d);
        salta = Math.max(salta, p.distanceTo(antes[k]));
      });
      noChao.push(agora.filter(Boolean).length);
      v.push(vel);
      [antes, presas] = [pes, agora];
    }
    return { cede: cede.sort((p, q) => q - p), noChao, salta, v };
  }

  it('a passo, pousam uma de cada vez na ordem do boi, e duas ou três ficam no chão', () => {
    const m = mesa(), { noChao } = pisa(m, 180, () => void m.comandos.dirigir({ x: 1, y: 0 }, 'livre'));
    for (const n of noChao.slice(40)) expect([2, 3]).toContain(n);
    const fase = Object.fromEntries(BISAO.pisa!.map(({ pe, fase: f }) => [pe!.slice(2), (f as { andar: number }).andar]));
    expect([...PATAS].sort((a, b) => fase[a] - fase[b])).toEqual(['TE', 'FE', 'TD', 'FD']);
  });

  it.each(['reta', 'volta', 'para trás', 'zigue-zague', 'correndo', 'joystick'])('a pata presa não desliza (%s)', (como) => {
    const m = mesa(), rotas: Readonly<Record<string, readonly Ponto[]>> = { reta: [[10, 0]], volta: [[4, 0], [0, 0.3]], 'para trás': [[-4, 0]], 'zigue-zague': [[3, 2], [6, -2], [9, 2]], correndo: [[9, 0], [0, 0.3]] }, rota = rotas[como];
    if (rota) m.comandos.seguir(traco(rota));
    const { cede, salta } = pisa(m, 420, (i) => {
      if (como === 'correndo' && m.corpo.emRota() && !m.corpo.correndo()) m.comandos.correr();
      if (!rota) m.comandos.dirigir(i < 90 ? { x: 1, y: 0 } : i < 240 ? { x: -1, y: 0 } : i < 300 ? { x: 0, y: 0 } : { x: 0, y: 1 }, 'livre');
    });
    expect(cede.length).toBeGreaterThan(200);
    expect(cede[Math.floor(cede.length / 50)]).toBeLessThan(0.015);
    expect(cede[0]).toBeLessThan(0.035);
    expect(salta).toBeLessThan(0.35);
  });

  it('do passo ao galope e de volta, cada pata muda de vez sem salto', () => {
    const m = mesa(), { salta, noChao, v } = pisa(m, 330, (i) => { m.comandos.dirigir(i < 250 ? { x: 1, y: 0 } : { x: 0, y: 0 }, 'livre'); if (i === 60) m.comandos.correr(); });
    expect(Math.max(...v)).toBeGreaterThan(5.5);
    expect(Math.min(...noChao.slice(130, 240))).toBe(0);
    expect(salta).toBeLessThan(0.35);
  });
});
