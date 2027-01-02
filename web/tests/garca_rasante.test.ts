/** As asas da garça no rasante, com o voo e o desenho de verdade juntos (`CorpoView`): fechadas só na queda, abertas no mais baixo e em toda curva nele, sem a ponta entrar no chão. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import ACOES from '../../dados/acoes.json';
import DADOS from '../../dados/corpos.json';
import { CorpoView } from '../src/corpo_view';
import { AtorDeForma } from '../src/corpos/ator_forma';
import { GARCA } from '../src/corpos/garca';
import { criarComandos } from '../src/sim/comandos';
import { Corpo, type Defs } from '../src/sim/corpo';
import type { Mundo } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import type { Vec2 } from '../src/sim/vec';
import type { FaceDoChao } from '../src/sistemas/tipos';
import { pedaco, PX } from './apoio/subida_barranco';

const V = DADOS.garca.medidas.voo, DT = 1 / 60, LADO = 80, MEIO = LADO / 2;
const campo = (h: (x: number, z: number) => number): Mundo => pedaco(criarCampoNiveis([0, 0], LADO, LADO, 4, h));
const formas: Record<string, (x: number, z: number) => number> = {
  liso: () => 5,
  'ladeira que sobe': (x) => 5 + 0.3 * Math.max(0, x - 20),
  'ladeira que desce': (x) => 20 - 0.3 * Math.max(0, x - 20),
  'encosta ao lado': (_x, z) => 5 + 0.4 * z,
  ondas: (x) => 5 + 0.35 * Math.sin(x / 1.8),
  'água funda': () => -6,
};
const LAMINA = -0.5;
interface Quadro { t: number; jeito: string; acima: number; rente: boolean; abertas: number; inclina: number; quer: number; folga: number; bico: number; x: number }
/** Um rasante inteiro: a corrida segurada até `sobe` (s), os dois toques em `cai` (s), por um caminho reto ou em curvas; ou levada pela direção e solta um pouco antes deles, até o chão. */
function rasante(h: (x: number, z: number) => number, sobe: number, cai: number, curva: boolean, solta = false): Quadro[] {
  const mundo = campo(h), vista = new CorpoView(), q = new Corpo(ACOES as unknown as Defs), a = new AtorDeForma('garca', GARCA, DADOS.garca), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), l: Quadro[] = [];
  const molha = h === formas['água funda'];
  if (molha) mundo.agua = { lamina: (p: Vec2) => (p.x > 11 * PX ? LAMINA : null), profNado: () => 1 } as unknown as Mundo['agua'];
  const fundo = (x: number, z: number): number => mundo.alturaEm({ x: x * PX, y: z * PX }), lamina = (x: number): number => (molha && x > 11 ? LAMINA : -Infinity), chao = (x: number, z: number): number => Math.max(fundo(x, z), lamina(x));
  const face = {
    local: (p: Vec2) => ({ x: p.x / PX, y: p.y / PX }), cena: (p: Vec2) => ({ x: p.x / PX, z: p.y / PX }), leito: fundo, lamina, neve: () => 0, funduraSentida: (x: number, z: number) => chao(x, z) - fundo(x, z),
    doCorpo: (x: number, z: number, prof: number) => Math.max(fundo(x, z), lamina(x) - prof), doCorpoSemApoio: fundo, apoioAlto: () => null, lajes: { sob: () => null, topo: () => -Infinity },
  } as unknown as FaceDoChao;
  q.vestir('garca');
  q.pos = { x: 8 * PX, y: MEIO * PX };
  q.olhar = { x: 1, y: 0 };
  if (!solta) c.seguir(Array.from({ length: 65 }, (_, i) => ({ x: (8 + i) * PX, y: (MEIO + (curva ? 3.5 * Math.sin(i / 2.6) * Math.min(1, i / 10) : 0)) * PX })));
  const { geometry } = a.corpo.malha, { skinIndex } = geometry.attributes, ossos = a.corpo.malha.skeleton.bones;
  const nomes = new Map(Object.entries(a.corpo.juntas).map(([n, j]) => [j as THREE.Object3D, n]));
  const daAsa = Array.from({ length: skinIndex.count }, (_, i) => i).filter((i) => /^(pena|punho)/.test(nomes.get(ossos[skinIndex.getX(i)]) ?? '')), p = new THREE.Vector3(), o = new THREE.Vector3();
  let viu = false;
  for (let t = 0; t < 12; t += DT) {
    if (solta) c.dirigir({ x: t < cai - 0.15 ? 1 : 0, y: 0 }, 'trote');
    q.comandar({ acao: t < sobe ? 'segurar' : 'soltar_segurar' }, mundo);
    if (q.voando() && t >= cai && t < cai + 2 * DT) q.comandar({ acao: 'pular' }, mundo);
    q.passo(DT, mundo, []);
    const voo = q.voo();
    vista.quadro({ dt: DT, corpo: q, ator: a, chao: face, fracao: 1, naLamina: false, folga: () => 1 });
    if (solta && !voo && viu) break;
    if (!voo || t < cai) continue;
    viu ||= voo.jeito === 'rasante';
    a.root.updateMatrixWorld(true);
    a.corpo.malha.skeleton.update();
    const ponta = a.corpo.juntas.punhoE.getWorldPosition(p).distanceTo(a.corpo.juntas.punhoD.getWorldPosition(o));
    let folga = Infinity;
    if (q.z / PX < 1.3) for (const i of daAsa) { a.corpo.malha.getVertexPosition(i, p).applyMatrix4(a.corpo.malha.matrixWorld); folga = Math.min(folga, p.y - chao(p.x, p.z)); }
    l.push({ t, jeito: voo.jeito, acima: q.z / PX, rente: q.aoAlcanceDoChao(), abertas: ponta, inclina: a['ar'].inclina, quer: voo.inclina, folga, bico: a.boca(p) ? p.y - chao(p.x, p.z) : NaN, x: q.pos.x / PX });
    if (viu && !/rasante|rente|golpe/.test(voo.jeito) && q.z / PX > 1.2) break;
  }
  return l;
}
const DE = [['do voo comum', 0, 3], ['do alto', 5, 5]] as const;

/** De que tamanho o vão entre os punhos fica planando. */
const PLANANDO = 1.07;

describe('as asas no rasante', () => {
  it.each(Object.entries(formas).flatMap(([nome, h]) => DE.flatMap(([de, sobe, cai]) => [false, true].map((curva) => [nome, de, curva ? 'em curva' : 'reto', h, sobe, cai, curva] as const))))('%s, %s, %s: fechadas na queda, abertas no mais baixo e enquanto ela vai rente, e a ponta não entra no chão', (_n, _d, _c, h, sobe, cai, curva) => {
    const l = rasante(h, sobe, cai, curva), i = l.findIndex((f) => f.rente), queda = l.slice(0, i), rente = l.filter((f) => f.rente);
    expect(Math.min(...queda.map((f) => f.abertas))).toBeLessThan(PLANANDO * 0.52);
    expect(rente.length * DT).toBeGreaterThan(V.rasante.rente_s * 0.9);
    for (const f of l.slice(l.findIndex((q) => q.jeito === 'rente'))) {
      if (f.acima < V.rasante.rente_m + 0.3 && f.jeito === 'rente') expect(f.abertas, `aos ${f.t.toFixed(2)} s, a ${f.acima.toFixed(2)} m`).toBeGreaterThan(PLANANDO * 0.93);
      expect(f.folga, `aos ${f.t.toFixed(2)} s, ${f.jeito}`).toBeGreaterThan(0.05);
    }
    // Abertas, não tornam a fechar antes da volta.
    for (let k = 1; k < rente.length; k++) expect(rente[k].abertas).toBeGreaterThan(rente[k - 1].abertas - 0.02);
  });

  it('a altura que falta as abre, e não o tempo: do alto e do voo comum elas passam do meio à mesma altura', () => {
    const meio = DE.map(([, sobe, cai]) => { const l = rasante(formas.liso, sobe, cai, false), fundo = l.findIndex((f) => f.rente); let k = fundo; while (l[k].abertas > PLANANDO * 0.7) k--; return l[k].acima; });
    for (const y of meio) { expect(y).toBeGreaterThan(0.79); expect(y).toBeLessThan(1); }
    expect(Math.abs(meio[0] - meio[1])).toBeLessThan(0.15);
  });

  it('na curva lá embaixo ela se inclina como no planeio, e só cede o que a ponta da asa pede', () => {
    const r = rasante(formas.liso, 0, 3, true).filter((f) => f.rente), pede = Math.max(...r.map((f) => Math.abs(f.quer)));
    expect(pede).toBeGreaterThan(0.6);
    expect(Math.max(...r.map((f) => Math.abs(f.inclina)))).toBeGreaterThan(0.4);
    for (const f of r) expect(Math.abs(f.inclina)).toBeLessThan(pede + 0.01);
  });

  it('o caminho, a altura e o tempo do rasante são os que o operador aprovou', () => {
    for (const [[, sobe, cai], t, x] of [[DE[0], 5.1, 30.49], [DE[1], 7.92, 55.29]] as const) {
      const l = rasante(formas.liso, sobe, cai, false), fim = l[l.length - 1];
      expect(fim.t).toBeCloseTo(t, 1);
      expect(Math.abs(fim.x - x)).toBeLessThan(0.1);
      expect(Math.min(...l.map((f) => f.acima))).toBeCloseTo(V.rasante.rente_m, 2);
    }
  });

  it.each(Object.entries(formas))('solta, ela pousa pelo rasante: fecha as asas na queda, abre-as antes do chão, a ponta não entra nele e nada salta: %s', (_n, h) => {
    for (const [de, sobe, cai] of DE) {
      const l = rasante(h, sobe, cai, false, true), fim = l[l.length - 1];
      expect(Math.min(...l.map((f) => f.abertas)), de).toBeLessThan(PLANANDO * 0.62);
      expect(fim.abertas, de).toBeGreaterThan(PLANANDO * 0.75);
      expect(fim.acima, de).toBeLessThan(0.05);
      for (let k = 1; k < l.length; k++) {
        const onde = `${de}, aos ${l[k].t.toFixed(2)} s, ${l[k].jeito}, a ${l[k].acima.toFixed(2)} m`;
        expect(l[k].folga, onde).toBeGreaterThan(0);
        expect(Math.abs(l[k].abertas - l[k - 1].abertas), onde).toBeLessThan(0.13);
      }
    }
  });

  it('abrir as asas não tira do bico o tempo ao alcance do chão', () => {
    for (const [, sobe, cai] of DE) { const r = rasante(formas.liso, sobe, cai, false).filter((f) => f.rente); expect(r.filter((f) => f.bico < 0.25).length * DT).toBeGreaterThan(0.48); expect(r.filter((f) => f.bico < 0.2).length * DT).toBeGreaterThan(0.33); }
  });

  it.each(Object.entries(formas))('a inclinação não salta de um quadro ao outro: %s', (_n, h) => {
    for (const [, sobe, cai] of DE) { const l = rasante(h, sobe, cai, true); for (let k = 1; k < l.length; k++) expect(Math.abs(l[k].inclina - l[k - 1].inclina), `aos ${l[k].t.toFixed(2)} s, a ${l[k].acima.toFixed(2)} m`).toBeLessThan(l[k].acima > 1.3 ? 0.035 : 0.07); }
  });
});
