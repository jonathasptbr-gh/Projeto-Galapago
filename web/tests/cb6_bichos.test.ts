import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GLSL_BICHO_ANIMA, GLSL_ESQUILO, desenharEsquilo, novaMalhaBicho } from '../src/bichos_forma';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { NADO, criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';
import { CenarioVivo, DEFS_CENA, type ContextoCena, type MundoCena, type Ser } from '../src/sim/cenario_vivo';
import { DEFS_MICRO, Microfauna, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { Glsl } from './apoio/glsl';

/** CB6 — ninguém some de estalo: o esquilo que perde a árvore, o peixe em seco, e o peixe cercado que não acaba de escolher. */
const DT = 1 / 30, SEMENTES = [42, 7, 1234, 5, 9001];
const VISTA = DEFS_MICRO.populacao.vista_m;
const dia: ContextoCena = { posicao: 0, noite: false };
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: true };
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({ x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o });
type P = { x: number; z: number };

describe('CB6 — o esquilo que perde a árvore', () => {
  /** Uma mata de árvores a cada 8 m; `arvores` é a lista viva. */
  const mata = (): { arvores: P[]; m: MundoCena } => {
    const w = { arvores: Array.from({ length: 169 }, (_, i) => ({ x: ((i % 13) - 6) * 8, z: (Math.floor(i / 13) - 6) * 8 })), m: null as unknown as MundoCena };
    w.m = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null,
      tronco: (x, z, raio) => w.arvores.map((a) => ({ a, d: Math.hypot(a.x - x, a.z - z) })).filter((q) => q.d <= raio).sort((p, q) => p.d - q.d)[0]?.a ?? null,
    };
    return w;
  };
  const MOMENTOS: Record<string, (s: Ser) => boolean> = {
    'no lugar dele': (s) => s.estado === 'livre' && s.sobe === 0,
    'subindo': (s) => s.estado === 'no_tronco' && s.sobe > 0.8 && s.toca === 0,
    'entrando no buraco': (s) => s.toca > 0.3 && s.toca < 1 && !s.saindo,
    'descendo': (s) => s.estado === 'livre' && s.sobe > 0.5 && s.buraco === 0,
  };

  it.each(Object.keys(MOMENTOS).flatMap((q) => [[q, true], [q, false]] as [string, boolean][]))('%s, com outra árvore perto: %s — não some à vista nem salta', (quando, outra) => {
    for (const semente of SEMENTES) {
      const w = mata(), cv = new CenarioVivo(semente);
      const ela = { x: 0, z: 0 };
      cv.passo(DT, jog(ela), dia, w.m);
      const s = [...cv.seres.values()].filter((e) => e.esp === 'esquilo' && Math.hypot(e.x, e.z) < 16)[0];
      expect(s, `semente ${semente}`).toBeDefined();
      if (quando !== 'no lugar dele') cv.passo(DT, jog(), dia, w.m, [{ x: s.x, z: s.z }]);
      // (ela a 12 m do esquilo: longe o bastante para ele descer)
      const a = Math.atan2(s.z, s.x);
      ela.x = s.x - 12 * Math.cos(a);
      ela.z = s.z - 12 * Math.sin(a);
      for (let k = 0; k < 3000 && !MOMENTOS[quando](s); k++) cv.passo(DT, jog(ela), dia, w.m);
      expect(MOMENTOS[quando](s)).toBe(true);
      w.arvores = outra ? w.arvores.filter((t) => t.x !== s.trX || t.z !== s.trZ) : [];
      cv.troncosMudaram();
      let { x, z, sobe } = s, some = '';
      for (let k = 0; k < 60 / DT; k++) {
        cv.passo(DT, jog(ela), dia, w.m);
        if (cv.seres.get(s.id) !== s) {
          some = s.toca >= 1 ? 'no buraco' : Math.hypot(s.x - ela.x, s.z - ela.z) > VISTA - 0.5 ? 'fora da vista' : `a ${Math.hypot(s.x - ela.x, s.z - ela.z).toFixed(1)} m dela`;
          break;
        }
        expect(Math.hypot(s.x - x, s.z - z), 'passo no chão').toBeLessThan(DEFS_CENA.esquilo.fuga_ms * DT + 0.03);
        expect(sobe - s.sobe, 'queda').toBeLessThan(8 * DT);
        ({ x, z, sobe } = s);
      }
      if (outra) {
        expect(['', 'no buraco', 'fora da vista']).toContain(some);
        if (!some) expect(w.arvores.some((t) => t.x === s.trX && t.z === s.trZ)).toBe(true);
      } else expect(some).toBe('fora da vista');
    }
  });

  it('sem árvore perto, foge pelo seco e para longe dela', () => {
    for (const lado of [1, -1]) {
      const w = mata(), cv = new CenarioVivo(1), m: MundoCena = { ...w.m, prof: (x) => (x * lado > 3 ? 0.5 : 0) };
      w.arvores = [{ x: 0, z: 0 }];
      cv.chamar(0, 0, m, false);
      const s = cv.seres.get('teste:esquilo')!;
      s.x = s.casaX = 0.5 * lado;
      w.arvores = [];
      cv.troncosMudaram();
      for (let k = 0; k < 150 && cv.seres.has(s.id); k++) {
        cv.passo(DT, jog({ x: -5 * lado, z: 1 }), dia, m);
        expect(m.prof(s.x, s.z)).toBe(0);
      }
      expect(Math.hypot(s.x + 5 * lado, s.z - 1)).toBeGreaterThan(12);
    }
  });
});

describe('CB6 — o esquilo desenhado', () => {
  type V = [number, number, number];
  const alvo = new Glsl(`${GLSL_BICHO_ANIMA}\n${GLSL_ESQUILO}\nvec3 alvo(vec3 p, vec3 e, vec4 o, vec4 a, vec4 b) { return esquiloEntra(esquiloPonto(p, e, o, a, b), b.w); }`).funcao<number[]>('alvo');
  const M = novaMalhaBicho();
  desenharEsquilo(M, 1, 2);
  /** Um esquilo só, na árvore de `galho` e `raio` (m); `quadro` devolve a cabeça dele (os vértices à frente do pescoço) e o meio do corpo no mundo. */
  const montar = (galho: number, raio: number, chao: (x: number, z: number) => number): { s: Ser; v: ReturnType<typeof criarCenarioVivoView>; mundo: MundoCenaView; quadro(j?: Partial<JogadorMicro>): { cabeca: V[]; meio: V } | null } => {
    const cena = new THREE.Scene(), v = criarCenarioVivoView(cena, 5);
    const mundo = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null, altura: chao, grama: () => 1, semPlanta: () => false, tronco: () => ({ x: 0, z: 0, raio, galho }),
    } as unknown as MundoCenaView;
    v.chamar(0, 0, mundo, false);
    const s = v.sim.seres.get('teste:esquilo')!, malha = cena.getObjectByName('cenario-formas') as THREE.InstancedMesh;
    const poses = malha.geometry.getAttribute('aPoseCena'), corpos = malha.geometry.getAttribute('aCorpo'), mat = new THREE.Matrix4(), q = new THREE.Vector3();
    return {
      s, v, mundo,
      quadro: (o = {}) => {
        v.quadro(DT, jog({ x: 14, ...o }), dia, mundo, []);
        for (const id of v.sim.seres.keys()) if (id !== s.id) v.sim.seres.delete(id);
        for (let i = 0; i < malha.count; i++) {
          if (poses.getX(i) !== 1) continue;
          malha.getMatrixAt(i, mat);
          const cabeca: V[] = [];
          for (let n = 0; n * 3 < M.pos.length; n++) {
            if (M.pos[n * 3] < 0.24 || M.osso[n * 4 + 3] > 0) continue;
            const p = alvo(M.pos.slice(n * 3, n * 3 + 3), M.estica.slice(n * 3, n * 3 + 3), M.osso.slice(n * 4, n * 4 + 4),
              [1, poses.getY(i), poses.getZ(i), poses.getW(i)], [corpos.getX(i), corpos.getY(i), corpos.getZ(i), corpos.getW(i)]);
            cabeca.push(q.set(p[0], p[1], p[2]).applyMatrix4(mat).toArray() as V);
          }
          return { cabeca, meio: q.set(0, 0, 0).applyMatrix4(mat).toArray() as V };
        }
        return null;
      },
    };
  };

  it.each([[0.85, 0.3, 0], [1.2, 0.09, 0], [2.2, 0.3, 0.3], [3, 0.2, -0.3]])('galho a %f m, raio %f, chão inclinado %f: descendo, a cabeça não entra no chão', (galho, raio, inclina) => {
    const chao = (x: number, z: number): number => inclina * (x + z) * 0.7;
    const { s, quadro } = montar(galho, raio, chao);
    quadro({ x: s.x + 1, z: s.z, movendo: true });
    let fundo = 0, desceu = 0, antes: V[] | null = null, salto = 0;
    for (let k = 0; k < 3000 && !(desceu && s.sobe === 0 && s.pausaS <= 0 && s.alvo); k++) {
      const q = quadro();
      if (s.estado !== 'livre' || !q) continue;
      desceu++;
      for (const p of q.cabeca) fundo = Math.max(fundo, chao(p[0], p[2]) - p[1]);
      if (antes && s.sobe > 0) salto = Math.max(salto, ...q.cabeca.map((p, i) => Math.hypot(p[0] - antes![i][0], p[1] - antes![i][1], p[2] - antes![i][2])));
      antes = q.cabeca;
    }
    expect(desceu).toBeGreaterThan(20);
    expect(s.sobe).toBe(0);
    expect(fundo).toBeLessThan(0.03);
    expect(salto).toBeLessThan(0.13);
  });

  it('a cratera leva a árvore e o chão: ele cai até o chão novo, sem salto', () => {
    let fundo = 0;
    const { s, v, mundo, quadro } = montar(3, 0.3, () => -fundo);
    quadro({ x: s.x + 1, z: s.z, movendo: true });
    for (let k = 0; k < 300 && s.sobe < 1.5; k++) quadro();
    let antes = quadro()!.meio;
    fundo = 1.2;
    mundo.tronco = () => null;
    v.chaoMudou({ x: 0, z: 0, raio: 1e6 });
    v.troncosMudaram();
    for (let k = 0; k < 90; k++) {
      const q = quadro()!.meio;
      expect(Math.hypot(q[0] - antes[0], q[1] - antes[1], q[2] - antes[2])).toBeLessThan(8 * DT + 0.07);
      antes = q;
    }
    expect(Math.abs(antes[1] + fundo)).toBeLessThan(0.15);
  });
});

/** Um peixe só, com a casa em `(x, z)`, sem o anel. */
function sozinho(mf: Microfauna, x: number, z: number, fase: number): { b: Bicho; so(): void } {
  mf.chamar(x, z, { prof: () => 0.3, bioma: () => 'planicie', junco: () => null });
  const b = mf.bichos.get('teste:peixe')!;
  b.x = b.casaX = x;
  b.z = b.casaZ = z;
  b.fase = fase;
  const so = (): void => { for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id); };
  so();
  return { b, so };
}

describe('CB6 — o peixe que ela cerca', () => {
  const AGUAS: Record<string, (x: number, z: number) => number> = {
    poça: (x, z) => (Math.hypot(x, z) < 3 ? 0.3 : 0), lagoa: (x, z) => (Math.hypot(x, z) < 6 ? 0.1 + 0.07 * (6 - Math.hypot(x, z)) : 0),
    córrego: (_x, z) => (Math.abs(z) < 2 ? 0.35 : 0), lago: (x) => (x < 0 ? 0 : Math.min(1, 0.1 + x * 0.05)),
  };
  it.each(Object.keys(AGUAS))('%s: não vai e vem sem parar, e nunca some à vista dela', (agua) => {
    const m: MundoMicro = { prof: AGUAS[agua], bioma: () => 'planicie', junco: () => null };
    for (let n = 0; n < 24; n++) for (const v of [5, 9]) {
      const mf = new Microfauna(n), { b, so } = sozinho(mf, 1, 0.3, (n * 0.37) % 1);
      let jx = b.x + 7 * Math.cos(n * 0.7), jz = b.z + 7 * Math.sin(n * 0.7), rota = '', t = 0, ia = Number.NaN;
      const trocas: number[] = [];
      for (; t < 12; t += DT) {
        // Ela corre para a frente dele, sempre no caminho.
        const q = b.rota?.[0], l = q ? Math.hypot(q.x - b.x, q.z - b.z) || 1 : 1;
        const ax = b.x + (q ? ((q.x - b.x) / l) * 1.5 : 0) - jx, az = b.z + (q ? ((q.z - b.z) / l) * 1.5 : 0) - jz, d = Math.hypot(ax, az) || 1;
        jx += (ax / d) * Math.min(d, v * DT);
        jz += (az / d) * Math.min(d, v * DT);
        mf.passo(DT, jog({ x: jx, z: jz, movendo: true }), ctx, m, null);
        so();
        expect(b.estado, `caso ${n} a ${v} m/s`).not.toBe('escondido');
        // Meia-volta: o alvo novo fica para trás do que ele seguia.
        const rumo = Math.atan2(b.refZ - b.z, b.refX - b.x);
        if (b.estado === 'fugindo' && rota !== `${b.refX},${b.refZ}` && Math.cos(rumo - ia) < -0.5) trocas.push(t);
        if (b.estado === 'fugindo') ia = rumo;
        rota = `${b.refX},${b.refZ}`;
      }
      const em3s = Math.max(0, ...trocas.map((a) => trocas.filter((c) => c >= a && c < a + 3).length));
      expect(em3s, `caso ${n} a ${v} m/s`).toBeLessThanOrEqual(5);
    }
  });
});

describe('CB6 — o peixe em seco', () => {
  /** O lago (uma faixa de 12 m) que seca até `x = seca()`, com o chão no lugar da água. */
  const lago = (seca: () => number): MundoMicroView => {
    const prof = (x: number, z: number): number => (x > seca() && Math.abs(z) < 6 ? 0.4 : 0);
    return { prof, bioma: () => 'planicie', junco: () => null, altura: (x, z) => (prof(x, z) ? 0.4 : 0), aguaMudou: () => true } as MundoMicroView;
  };
  const muda = (mf: Microfauna, m: MundoMicro): void => (mf as unknown as { aguaDaFugaMudou(x: number, z: number, m: MundoMicro): void }).aguaDaFugaMudou(2, 0, m);

  it('fugindo, corre para a água vizinha e segue nela, à vista', () => {
    for (let n = 0; n < 10; n++) {
      let seca = 0;
      const m = lago(() => seca), mf = new Microfauna(n), { b, so } = sozinho(mf, 3, 0, n / 10), ela = jog({ x: -9 });
      const passo = (): void => { mf.passo(DT, ela, ctx, m, null); so(); };
      for (let k = 0; k < 60; k++) passo();
      mf.abalo({ tipo: 'cratera', x: 2, z: 0 }, ela, ctx, m, []);
      for (let k = 0; k < 6; k++) passo();
      seca = b.x + 0.4 + 0.2 * n;
      muda(mf, m);
      let { x, z } = b;
      for (let k = 0; k < 240; k++) {
        passo();
        // (só fora da vista dela, que está em x = -9)
        if (b.estado === 'escondido') expect(Math.hypot(b.x + 9, b.z)).toBeGreaterThan(DEFS_MICRO.populacao.vista_m);
        expect(Math.hypot(b.x - x, b.z - z)).toBeLessThan(DEFS_MICRO.especies.peixe.fuga_ms * DEFS_MICRO.peixe_rio.temperamento.velocidade_x[1] * DT + 1e-6);
        ({ x, z } = b);
      }
      expect(m.prof(b.x, b.z)).toBeGreaterThan(0.03);
    }
  });

  it.each(SEMENTES)('semente %i: desenhado, ninguém some de uma vez quando a água seca, nem fica embaixo do chão', (semente) => {
    let vistos = 0;
    for (const [ate, assusta] of [[4, false], [4, true], [99, false], [99, true]] as [number, boolean][]) {
      let seca = -99;
      const m = lago(() => seca), cena = new THREE.Scene(), v = criarMicrofaunaView(cena, semente), ela = jog({ escondida: true });
      const agua = cena.getObjectByName('microfauna-agua') as THREE.InstancedMesh, dado = agua.geometry.getAttribute('aDado'), mat = new THREE.Matrix4(), p = new THREE.Vector3();
      /** Os peixes desenhados: onde, a que altura e quão visíveis. */
      const quadro = (): { x: number; y: number; z: number; alfa: number }[] => {
        v.quadro(DT, ela, ctx, m, null);
        const out = [];
        for (let i = 0; i < agua.count; i++) {
          if (dado.getX(i) !== 0) continue;
          agua.getMatrixAt(i, mat);
          p.setFromMatrixPosition(mat);
          out.push({ x: p.x, y: p.y, z: p.z, alfa: dado.getY(i) });
        }
        return out;
      };
      for (let t = 0; t < 4; t += DT) quadro();
      if (assusta) {
        for (const b of v.sim.bichos.values()) if (b.esp === 'peixe') v.sim.abalo({ tipo: 'cratera', x: b.x - 1, z: b.z }, ela, ctx, m, []);
        for (let k = 0; k < 12; k++) quadro();
      }
      let antes = quadro();
      seca = ate;
      for (let t = 0; t < 8; t += DT) {
        const agora = quadro();
        for (const a of antes) {
          if (a.alfa < 0.1) continue;
          vistos++;
          // (o mesmo peixe, a no máximo o que se nada num quadro)
          const perto = agora.filter((q) => Math.hypot(q.x - a.x, q.z - a.z) < NADO.vMaxFuga * DT + 0.02).map((q) => q.alfa);
          expect(Math.max(0, ...perto), `em ${a.x.toFixed(1)}, ${a.z.toFixed(1)} aos ${t.toFixed(2)} s`).toBeGreaterThan(a.alfa - (1.6 * DT) / NADO.saiS);
        }
        if (t > 0.5) for (const q of agora) if (q.alfa > 0.1 && !m.prof(q.x, q.z)) expect(q.y).toBeGreaterThan(0);
        antes = agora;
      }
    }
    expect(vistos).toBeGreaterThan(50);
  });
});
