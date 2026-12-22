import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BOCA_LADO, GLSL_BICHO_ANIMA, GLSL_ESQUILO, desenharEsquilo, moverEsquilo, novaMalhaBicho, type CorpoEsquilo, type PoseEsquilo } from '../src/bichos_forma';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { type CenarioVivo, cabeOEsquilo, paradaNoTronco, pontoNaCasca, troncoDoEsquilo, type Ser } from '../src/sim/cenario_vivo';
import type { JogadorMicro } from '../src/sim/microfauna';
import { Glsl } from './apoio/glsl';

/** R34/R25 — o esquilo corre aos saltos, com a cauda esticada, e entra de cabeça no buraco. A conta é a do shader. */
type V = [number, number, number];
const DT = 1 / 60;
const g = new Glsl(`${GLSL_BICHO_ANIMA}\n${GLSL_ESQUILO}\nvec3 alvo(vec3 p, vec3 e, vec4 o, vec4 a, vec4 b) { return esquiloEntra(esquiloPonto(p, e, o, a, b), b.w); }`);
const alvo = g.funcao<number[]>('alvo');
const M = novaMalhaBicho();
desenharEsquilo(M, 1, 2);
const N = M.pos.length / 3;
/** Os vértices do esquilo na pose, como a GPU os põe. */
const vertices = (p: PoseEsquilo, boca = 0): { p: V; cauda: number }[] => Array.from({ length: N }, (_, i) => ({
  p: alvo(M.pos.slice(i * 3, i * 3 + 3), M.estica.slice(i * 3, i * 3 + 3), M.osso.slice(i * 4, i * 4 + 4), [1, p.frente, p.tras, p.cauda], [p.arqueia, p.estica, p.curva, boca]) as V,
  cauda: M.osso[i * 4 + 3],
}));
const novo = (): CorpoEsquilo => ({ fase: 0, corre: 0, estica: 0, senta: 0, rumo: 0, incl: 0 });
/** `s` segundos a `v` m/s; devolve as poses. */
const andar = (e: CorpoEsquilo, v: number, s: number, sentado = false): PoseEsquilo[] => {
  const out: PoseEsquilo[] = [];
  for (let t = 0; t < s; t += DT) out.push(moverEsquilo(e, DT, t, 0.4, v, sentado));
  return out;
};
const faixa = (ns: number[]): number => Math.max(...ns) - Math.min(...ns);

describe('R34 — a corrida do esquilo', () => {
  it('parado, a cauda fica em pé em S; correndo, ela se estica atrás do corpo', () => {
    const e = novo(), quieto = vertices(andar(e, 0, 1).at(-1)!), corre = vertices(andar(e, 3.5, 1).at(-1)!);
    const alto = (vs: typeof quieto): number => Math.max(...vs.filter((v) => v.cauda > 0).map((v) => v.p[1]));
    const tras = (vs: typeof quieto): number => Math.min(...vs.filter((v) => v.cauda > 0).map((v) => v.p[0]));
    expect(alto(quieto)).toBeGreaterThan(0.65);
    expect(alto(corre)).toBeLessThan(0.5);
    expect(tras(corre)).toBeLessThan(tras(quieto) - 0.25);
    // Ao parar, ela volta ao S.
    expect(andar(e, 0, 2).at(-1)!.estica).toBeLessThan(0.05);
  });

  it('o corpo não é rígido: a espinha arqueia e estica, os pares de patas vão juntos e se opõem', () => {
    const e = novo();
    andar(e, 3.5, 0.5);
    const ps = andar(e, 3.5, 0.6);
    expect(faixa(ps.map((p) => p.arqueia))).toBeGreaterThan(1.5);
    expect(faixa(ps.map((p) => p.pula))).toBeGreaterThan(0.08);
    // No meio do salto (o corpo esticado), a frente vai adiante e a traseira para trás; recolhido, o contrário.
    const [est, rec] = [ps.reduce((a, b) => (b.arqueia < a.arqueia ? b : a)), ps.reduce((a, b) => (b.arqueia > a.arqueia ? b : a))];
    expect(est.frente).toBeGreaterThan(0.6);
    expect(est.tras).toBeLessThan(-0.4);
    expect(rec.frente).toBeLessThan(-0.4);
    expect(rec.tras).toBeGreaterThan(0.6);
    const comprimento = (p: PoseEsquilo): number => faixa(vertices(p).filter((v) => v.cauda === 0).map((v) => v.p[0]));
    expect(comprimento(est)).toBeGreaterThan(comprimento(rec) * 1.12);
  });

  it('parado no lugar, às vezes se senta: o corpo se ergue sobre as patas de trás, que seguem chatas no chão', () => {
    const p = andar(novo(), 0, 1.5, true).at(-1)!;
    expect(p.incl).toBeGreaterThan(0.6);
    expect(p.tras).toBeCloseTo(-p.incl, 6);
    expect(Math.abs(andar(novo(), 0, 1.5).at(-1)!.incl)).toBeLessThan(0.01);
  });

  it('nada salta de um quadro para o outro, nem ao arrancar e parar', () => {
    const e = novo();
    const ps = [...andar(e, 0, 0.3, true), ...andar(e, 3.5, 0.8), ...andar(e, 1.2, 0.5), ...andar(e, 0, 0.6)];
    for (let i = 1; i < ps.length; i++) for (const k of ['frente', 'tras', 'arqueia', 'estica', 'incl', 'pula'] as const) {
      expect(Math.abs(ps[i][k] - ps[i - 1][k]), `${k} no quadro ${i}`).toBeLessThan(0.75);
    }
  });
});

describe('R25 — o esquilo entra de cabeça no buraco', () => {
  const pose: PoseEsquilo = { frente: 0, tras: 0, cauda: 0, arqueia: 0, estica: 1, curva: 0, pula: 0, incl: 0 };

  it('o que passou da boca dobra para dentro da madeira; o resto fica fora: a cabeça primeiro, a cauda por último', () => {
    for (const [boca, cabeca, garupa, cauda] of [[0.6, false, false, false], [0.2, true, false, false], [-0.45, true, true, false], [-1.1, true, true, true]] as const) {
      const vs = vertices(pose, boca + BOCA_LADO);
      const dentro = (vs2: typeof vs): boolean => vs2.every((v) => v.p[1] < 1e-6);
      const naMalha = (de: number, ate: number, c: boolean): typeof vs => vs.filter((v, i) => (v.cauda > 0) === c && (c ? M.estica[i * 3] : M.pos[i * 3]) >= de && (c ? M.estica[i * 3] : M.pos[i * 3]) <= ate);
      expect(dentro(naMalha(0.36, 0.5, false)), `cabeça, boca ${boca}`).toBe(cabeca);
      expect(dentro(naMalha(-0.25, -0.15, false)), `garupa, boca ${boca}`).toBe(garupa);
      expect(dentro(naMalha(-1, -0.95, true)), `ponta da cauda, boca ${boca}`).toBe(cauda);
      // Nada atravessa o tronco: o que entrou para logo atrás da casca.
      for (const v of vs) expect(v.p[1]).toBeGreaterThan(-0.15);
    }
  });

  it('saindo, é o contrário: a cabeça já está fora com a garupa ainda dentro', () => {
    const vs = vertices({ ...pose, estica: 0 }, -0.05 - BOCA_LADO);
    const y = (de: number, ate: number): number[] => vs.filter((v, i) => v.cauda === 0 && M.pos[i * 3] >= de && M.pos[i * 3] <= ate).map((v) => v.p[1]);
    expect(Math.min(...y(0.3, 0.5))).toBeGreaterThan(0.05);
    expect(Math.max(...y(-0.25, -0.24))).toBeLessThan(1e-6);
  });

  it('na cena: a boca engole o corpo inteiro antes de ele sair do desenho, sem salto de um quadro para o outro', () => {
    const cena = new THREE.Scene(), v = criarCenarioVivoView(cena, 5);
    const mundo: MundoCenaView = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null, altura: () => 0, grama: () => 1, semPlanta: () => false,
      tronco: () => ({ x: 0, z: 0, raio: 0.3, galho: 3 }),
    } as MundoCenaView;
    v.chamar(0, 0, mundo, false);
    const s = v.sim.seres.get('teste:esquilo')!;
    const malha = cena.getObjectByName('cenario-formas') as THREE.InstancedMesh;
    const poses = malha.geometry.getAttribute('aPoseCena') as THREE.InstancedBufferAttribute, corpos = malha.geometry.getAttribute('aCorpo') as THREE.InstancedBufferAttribute;
    const mat = new THREE.Matrix4(), q = new THREE.Vector3();
    const j = (o: Partial<JogadorMicro>): JogadorMicro => ({ x: 6, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o });
    /** O focinho e a ponta da cauda no mundo, ou `null` se não está desenhado. */
    const quadro = (jog: JogadorMicro): { focinho: V; rabo: V; boca: number } | null => {
      v.quadro(DT, jog, { posicao: 0, noite: false }, mundo, []);
      for (const id of v.sim.seres.keys()) if (id !== s.id) v.sim.seres.delete(id);
      for (let i = 0; i < malha.count; i++) {
        if (poses.getX(i) !== 1) continue;
        malha.getMatrixAt(i, mat);
        const p = { frente: poses.getY(i), tras: poses.getZ(i), cauda: poses.getW(i), arqueia: corpos.getX(i), estica: corpos.getY(i), curva: corpos.getZ(i), pula: 0, incl: 0 };
        const vs = vertices(p, corpos.getW(i));
        const no = (de: (k: number) => number): V => {
          let k = 0;
          for (let n = 1; n < N; n++) if (de(n) > de(k)) k = n;
          return q.set(...vs[k].p).applyMatrix4(mat).toArray() as V;
        };
        return { focinho: no((n) => M.pos[n * 3]), rabo: no((n) => M.osso[n * 4 + 3] - (M.osso[n * 4 + 3] > 0 ? 0 : 9)), boca: corpos.getW(i) };
      }
      return null;
    };
    const raio = (p: V): number => Math.hypot(p[0], p[2]);
    quadro(j({ x: s.x + 1, z: s.z, movendo: true }));
    let antes: V | null = null, ultimo: { focinho: V; rabo: V } | null = null, primeiroDentro = '';
    for (let t = 0; t < 8 && s.toca < 1; t += DT) {
      const o = quadro(j({}));
      if (!o) break;
      if (antes) expect(Math.hypot(o.focinho[0] - antes[0], o.focinho[1] - antes[1], o.focinho[2] - antes[2])).toBeLessThan(0.14);
      antes = o.focinho;
      const casca = Math.hypot(...Object.values(pontoNaCasca(s, s.trG, 0)) as [number, number]);
      if (!primeiroDentro && s.estado === 'no_tronco') {
        if (raio(o.focinho) < casca - 0.01) primeiroDentro = 'focinho';
        else if (raio(o.rabo) < casca - 0.01) primeiroDentro = 'rabo';
      }
      ultimo = o;
    }
    expect(primeiroDentro).toBe('focinho');
    const casca = Math.hypot(...Object.values(pontoNaCasca(s, s.trG, 0)) as [number, number]);
    expect(raio(ultimo!.rabo)).toBeLessThan(casca + 0.03);
  });
});

describe('R25 — entrar e sair do buraco, em qualquer árvore em que ele cabe', () => {
  /** A cena com um esquilo só, numa árvore de `galho` e `raio` (m); `quadro` devolve os vértices dele no mundo. */
  const montar = (galho: number, raio: number): { s: Ser; sim: CenarioVivo; quadro(o?: Partial<JogadorMicro>): V[] | null } => {
    const cena = new THREE.Scene(), v = criarCenarioVivoView(cena, 5);
    const mundo = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null, altura: () => 0, grama: () => 1, semPlanta: () => false, tronco: () => ({ x: 0, z: 0, raio, galho }),
    } as unknown as MundoCenaView;
    v.chamar(0, 0, mundo, false);
    const s = v.sim.seres.get('teste:esquilo')!, malha = cena.getObjectByName('cenario-formas') as THREE.InstancedMesh;
    const poses = malha.geometry.getAttribute('aPoseCena'), corpos = malha.geometry.getAttribute('aCorpo'), mat = new THREE.Matrix4(), q = new THREE.Vector3();
    const quadro = (o: Partial<JogadorMicro> = {}): V[] | null => {
      const j = { x: 14, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o };
      v.quadro(DT, j, { posicao: 0, noite: false }, mundo, []);
      for (const id of v.sim.seres.keys()) if (id !== s.id) v.sim.seres.delete(id);
      for (let i = 0; i < malha.count; i++) {
        if (poses.getX(i) !== 1) continue;
        malha.getMatrixAt(i, mat);
        const p = { frente: poses.getY(i), tras: poses.getZ(i), cauda: poses.getW(i), arqueia: corpos.getX(i), estica: corpos.getY(i), curva: corpos.getZ(i), pula: 0, incl: 0 };
        return vertices(p, corpos.getW(i)).map((k) => q.set(...k.p).applyMatrix4(mat).toArray() as V);
      }
      return null;
    };
    return { s, sim: v.sim, quadro };
  };
  const salto = (a: V[] | null, b: V[] | null): number => (a && b ? Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]))) : 0);

  it.each([[0.85, 0.3], [1.2, 0.09], [2.2, 0.3], [3, 0.2]])('galho a %f m, raio %f: nada salta ao entrar nem ao sair, e ele some e surge dentro da madeira', (galho, raio) => {
    const { s, quadro } = montar(galho, raio);
    expect(cabeOEsquilo({ x: 0, z: 0, galho, raio })).toBe(true);
    quadro({ x: s.x + 1, z: s.z, movendo: true });
    for (let k = 0; k < 600 && s.estado !== 'no_tronco'; k++) quadro();
    // (os primeiros quadros são o corpo se virando para a casca)
    for (let k = 0; k < 25; k++) quadro();
    let antes = quadro(), maior = 0;
    const fora = (vs: V[]): number => Math.max(...vs.map((p) => Math.hypot(p[0], p[2]))) - Math.hypot(pontoNaCasca(s, s.trG, 0).x, pontoNaCasca(s, s.trG, 0).z);
    let ultimo: V[] | null = antes;
    for (let k = 0; k < 600 && s.toca < 1; k++) {
      const vs = quadro();
      maior = Math.max(maior, salto(antes, vs));
      if (vs) ultimo = vs;
      antes = vs;
    }
    expect(maior).toBeLessThan(0.13);
    expect(fora(ultimo!)).toBeLessThan(0.03);
    let primeiro: V[] | null = null;
    maior = 0;
    antes = null;
    for (let k = 0; k < 2400 && !(s.estado === 'livre' && s.sobe < paradaNoTronco(s) - 0.1); k++) {
      const vs = quadro();
      primeiro ??= vs;
      maior = Math.max(maior, salto(antes, vs));
      antes = vs;
    }
    expect(s.estado).toBe('livre');
    expect(fora(primeiro!)).toBeLessThan(0.03);
    expect(maior).toBeLessThan(0.13);
    // Chegando ao chão, o buraco some.
    for (let k = 0; k < 1500; k++) quadro();
    expect(s.buraco).toBe(0);
  });

  it('assustado com a cauda ainda no buraco, recua para dentro sem salto', () => {
    const { s, quadro } = montar(2.2, 0.3);
    quadro({ x: s.x + 1, z: s.z, movendo: true });
    for (let k = 0; k < 3000 && !(s.estado === 'livre' && s.sobe > 0); k++) quadro();
    let antes = quadro(), maior = 0;
    for (let k = 0; k < 200 && s.toca < 1; k++) {
      const vs = quadro({ x: s.x + 1, z: s.z, movendo: true });
      maior = Math.max(maior, salto(antes, vs));
      antes = vs;
    }
    expect(s.toca).toBe(1);
    expect(s.recua).toBe(false);
    expect(s.sobe).toBeCloseTo(paradaNoTronco(s), 9);
    expect(maior).toBeLessThan(0.13);
  });

  it('se o clima piora enquanto ele sai do buraco, volta para dentro sem salto', () => {
    const { s, sim, quadro } = montar(2.2, 0.3);
    quadro({ x: s.x + 1, z: s.z, movendo: true });
    for (let k = 0; k < 3000 && !(s.saindo && s.toca > 0.3 && s.toca < 0.7); k++) quadro();
    expect(s.saindo).toBe(true);
    (sim as unknown as { presenca: { agora(esp: string): number } }).presenca.agora = () => 0;
    let antes = quadro(), maior = 0;
    for (let k = 0; k < 150 && s.toca < 1; k++) {
      const vs = quadro();
      maior = Math.max(maior, salto(antes, vs));
      antes = vs;
    }
    expect(s.toca).toBe(1);
    expect(s.estado).toBe('no_tronco');
    expect(maior).toBeLessThan(0.13);
  });

  it('mora na árvore mais perto em que cabe: nem a baixa, nem a fina', () => {
    const copas = [{ x: 1, z: 0, galho: 0.4, raio: 0.3 }, { x: 2, z: 0, galho: 2, raio: 0.05 }, { x: 3, z: 0, galho: 2, raio: 0.3 }, { x: 4, z: 0, galho: 2, raio: 0.3 }];
    expect(troncoDoEsquilo(copas, 0, 0, 6, (c) => c)?.x).toBe(3);
    expect(troncoDoEsquilo(copas, 0, 0, 2.5, (c) => c)).toBeNull();
    // A casca desenhada manda no raio do contato.
    const fina = (_h: number, a: number): [number, number] => [0.05 * Math.cos(a), 0.05 * Math.sin(a)];
    expect(troncoDoEsquilo(copas, 0, 0, 6, (c) => ({ ...c, casca: c.x === 3 ? fina : null }))?.x).toBe(4);
  });
});
