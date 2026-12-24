/**
 * L14/B27: a pegada nasce onde e quando a pata do MODELO pousa. A regra pura
 * (`ToquePatas`) e o `Lobo.glb` de verdade andando quadro a quadro como no
 * jogo (`andarModelo`): passo, galope, curva, parada e quadros/clipe em
 * outras velocidades. O GLB é lido uma vez por arquivo; cada caso clona o
 * modelo (o mixer guarda estado).
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as clonarEsqueleto } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { describe, expect, it } from 'vitest';
import { andarModelo, criarLeitorPatas, pousosAVista, ritmoDoLobo, toqueDoLeitor, trajetoReto, type QuadroTrajeto } from '../src/patas_lobo';
import { InclinacaoDoCorpo } from '../src/sim/inclina_corpo';
import { porteDoLobo } from '../src/sim/necessidades';
import {
  CLIPE_LOBO_GALOPE,
  CLIPE_LOBO_PASSO,
  MARCHA_LOBO_GALOPE,
  MARCHA_LOBO_PASSO,
  faseNaTroca,
  PADRAO_TOQUE,
  RITMO_MAX,
  RITMO_MIN,
  ritmoDoClipe,
  ToquePatas,
  type AmostraPata,
  type MarchaPatas,
  type PataNoChao,
} from '../src/sim/pegadas';
import { montarLobo } from '../src/world_gen';

const DT = 1 / 60;
const PASSO = CLIPE_LOBO_PASSO.velocidade;
const GALOPE = CLIPE_LOBO_GALOPE.velocidade;

let gltf: Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> | null = null;
async function lobo() {
  gltf ??= (async () => {
    const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
    return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  })();
  const g = await gltf;
  return montarLobo(new THREE.Scene(), { scene: clonarEsqueleto(g.scene) as THREE.Group, animations: g.animations }, 0, 0, 0).wolf;
}

/** As marcas de cada pata e o ponto do corpo quando ela pousou. */
async function andar(clipe: string, vel: number, ate: number, dt = DT, escala = 1) {
  const w = await lobo();
  let corpo = { x: 0, z: 0 };
  const marcas: (PataNoChao & { cx: number })[] = [];
  const traj = (function* () {
    for (const q of trajetoReto(0, 0, ate, 0, clipe, vel * escala, dt, 1)) {
      corpo = q;
      yield q;
    }
  })();
  andarModelo(w, traj, dt, 0, (p) => marcas.push({ ...p, cx: corpo.x }));
  return { w, marcas };
}

const media = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

/** Pata a pata: o intervalo entre marcas seguidas (só no trecho em marcha, sem a saída e a parada). */
function intervalos(marcas: { x: number; pata: number; cx: number }[], de: number, ate: number) {
  return [0, 1, 2, 3].map((i) => {
    const xs = marcas.filter((m) => m.pata === i && m.cx > de && m.cx < ate).map((m) => m.x);
    return xs.slice(1).map((x, k) => x - xs[k]);
  });
}

describe('B101 — de lado na encosta as pernas compensam', () => {
  const osso = (w: Awaited<ReturnType<typeof lobo>>, n: string) => new THREE.Vector3().setFromMatrixPosition(w.root.getObjectByName(n)!.matrixWorld);
  /** De quadril a tornozelo (u): dianteiras e traseiras, esquerda e direita. */
  const pernas = (w: Awaited<ReturnType<typeof lobo>>) => ['FrontUpperLegL IKFrontLegL', 'FrontUpperLegR IKFrontLegR', 'BackUpperLegL IKBackLegL', 'BackUpperLegR IKBackLegR']
    .map((p) => { const [a, b] = p.split(' '); return osso(w, a).distanceTo(osso(w, b)); });
  /** O lobo parado, olhando para (fx, fz), na rampa que sobe para +x. */
  async function naRampa(g: number, fx: number, fz: number, porte = 1, quadros = 30) {
    const w = await lobo(), t = Math.tan((g * Math.PI) / 180), i = new InclinacaoDoCorpo(), patas = w.patas!;
    w.root.scale.multiplyScalar(porte);
    w.setClip('Idle');
    for (let k = 0; k < quadros; k++) {
      i.quadro(DT, (x) => t * x, 0, 0, fx, fz, porte);
      w.root.position.set(0, i.sobe - w.foot * porte, 0);
      w.root.rotation.set(-i.frente, Math.PI + Math.atan2(-fx, -fz), -i.lado, 'YXZ');
      patas.soltar();
      w.mixer.update(DT);
      patas.ler();
      patas.fixar(new Float64Array(8), i.chao);
    }
    // A distância de cada pata ao chão, pela perpendicular.
    const chao = patas.ler().map((_, k) => {
      const n = PES[k], p = osso(w, n).add(osso(w, `${n}_end`)).multiplyScalar(0.5);
      return (p.y - t * p.x) * Math.cos((g * Math.PI) / 180);
    });
    return { w, chao, pernas: pernas(w) };
  }
  const PES = ['FFL', 'FFR', 'FFBL', 'FFBR'];

  it('as quatro patas pisam no chão, a perna de cima dobra e a de baixo fica esticada', async () => {
    for (const porte of [1, 0.5]) {
      const plano = await naRampa(0, 0, -1, porte);
      for (const g of [20, 45, 70]) {
        // Olhando para -z a direita (1 e 3) é o lado alto.
        const r = await naRampa(g, 0, -1, porte);
        r.chao.forEach((h, k) => expect(Math.abs(h - plano.chao[k])).toBeLessThan(0.012 * porte));
        for (const k of [0, 2]) {
          expect(r.pernas[k + 1]).toBeLessThan(r.pernas[k] - 0.03 * porte);
          expect(r.pernas[k]).toBeGreaterThan(plano.pernas[k] - 0.02 * porte);
        }
      }
      // Na diagonal também pisam.
      const d = await naRampa(45, 1, -1, porte);
      d.chao.forEach((h, k) => expect(Math.abs(h - plano.chao[k])).toBeLessThan(0.012 * porte));
    }
  });

  it('na parede as patas se juntam sob o corpo, com a sola deitada no chão', async () => {
    const afasta = (w: Awaited<ReturnType<typeof lobo>>) => Math.abs(osso(w, 'FFL').x - osso(w, 'FFR').x);
    const plano = await naRampa(0, 0, -1), manso = await naRampa(20, 0, -1), parede = await naRampa(70, 0, -1);
    expect(afasta(manso.w)).toBeGreaterThan(0.85 * afasta(plano.w));
    expect(afasta(parede.w)).toBeLessThan(0.4 * afasta(plano.w));
    // Na diagonal também: o afastamento se mede pelo lado dela, e não por um eixo do mundo.
    const d = await naRampa(70, 0.5, -1), v = osso(d.w, 'FFL').sub(osso(d.w, 'FFR')), lado = Math.abs(v.x + 0.5 * v.z) / Math.hypot(1, 0.5);
    expect(lado).toBeLessThan(0.6 * afasta(plano.w));
    // Ao longo do corpo elas só se separam o que a perna dobra pela perpendicular dele (~7 cm).
    expect(Math.abs(0.5 * v.x - v.z) / Math.hypot(1, 0.5)).toBeLessThan(0.1);
    // O giro da pata, da pose do plano à da encosta de 45°, é o do chão.
    const q = (w: Awaited<ReturnType<typeof lobo>>) => w.root.getObjectByName('FFR')!.getWorldQuaternion(new THREE.Quaternion());
    const giro = q((await naRampa(45, 0, -1)).w).multiply(q(plano.w).invert());
    const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(giro);
    expect(normal.angleTo(new THREE.Vector3(-1, 1, 0))).toBeLessThan(0.03);
  });

  it.each([[30, 90], [45, 90], [55, 90], [60, 45], [60, 135]])('andando a %i°, com rumo de %i° (0: subindo, 90: de lado), o joelho não fecha, a perna alcança e a marca fica debaixo da pata', async (g, rumo) => {
    const w = await lobo(), t = Math.tan((g * Math.PI) / 180), i = new InclinacaoDoCorpo(), patas = w.patas!, toque = toqueDoLeitor(patas);
    // A perna toda esticada, medida na pose de descanso.
    const OSSOS = [['FrontUpperLegL', 'FrontLowerLegL', 'IKFrontLegL'], ['FrontUpperLegR', 'FrontLowerLegR', 'IKFrontLegR'], ['BackUpperLegL', 'BackLowerLegL', 'IKBackLegL'], ['BackUpperLegR', 'BackLowerLegR', 'IKBackLegR']];
    const inteira = OSSOS.map(([c, b, a]) => osso(w, c).distanceTo(osso(w, b)) + osso(w, b).distanceTo(osso(w, a)));
    w.setClip('Walk');
    const fx = Math.cos((rumo * Math.PI) / 180), fz = -Math.sin((rumo * Math.PI) / 180);
    let joelho = 9, solta = 0, longe = 0, marcas = 0;
    for (let k = 0; k < 180; k++) {
      const x = fx * PASSO * DT * k, z = fz * PASSO * DT * k;
      i.quadro(DT, (a) => t * a, x, z, fx, fz, 1);
      w.root.position.set(x, t * x + i.sobe - w.foot, z);
      w.root.rotation.set(-i.frente, Math.PI + Math.atan2(-fx, -fz), -i.lado, 'YXZ');
      w.setMarcha(ritmoDoLobo('Walk', PASSO / i.noPlano));
      patas.soltar();
      w.mixer.update(DT);
      const pousos = toque.amostrar(patas.ler(), DT, PASSO, Math.atan2(fz, fx));
      patas.fixar(toque.desvio, i.chao);
      const pes = patas.ler();
      for (const p of pousosAVista(patas, pousos)) { marcas++; longe = Math.max(longe, Math.hypot(p.x - pes[p.pata].x, p.z - pes[p.pata].z)); }
      OSSOS.forEach(([c, b, a], n) => {
        const A = osso(w, c), B = osso(w, b), C = osso(w, a);
        joelho = Math.min(joelho, A.clone().sub(B).angleTo(C.clone().sub(B)));
        solta = Math.max(solta, A.distanceTo(C) / inteira[n]);
      });
    }
    expect(joelho).toBeGreaterThan(0.55);
    expect(solta).toBeLessThan(1.04);
    expect(marcas).toBeGreaterThan(8);
    expect(longe).toBeLessThan(1e-6);
  });

  it('parada, a pose não anda de um quadro para o outro: o soltar desfaz o fixar', async () => {
    const a = await naRampa(45, 0, -1, 1, 60), b = await naRampa(45, 0, -1, 1, 61);
    a.chao.forEach((h, k) => expect(b.chao[k]).toBeCloseTo(h, 4));
    a.pernas.forEach((l, k) => expect(Math.abs(b.pernas[k] - l)).toBeLessThan(0.002));
  });
});

describe('BG2 — na encosta as patas seguem o plano do corpo', () => {
  it('inclinada, cada pata tem a altura de no plano, e a trava a leva ao longo do chão', async () => {
    const w = await lobo(), leitor = w.patas!;
    w.setClip('Walk');
    for (const t of [0, 0.13, 0.31]) {
      w.mixer.update(t);
      w.root.rotation.set(0, 0.6, 0, 'YXZ');
      const plano = leitor.ler().map((p) => p.h);
      w.root.rotation.set(-0.9, 0.6, 0.3, 'YXZ');
      const antes = leitor.ler().map((p) => ({ ...p }));
      antes.forEach((p, i) => expect(p.h).toBeCloseTo(plano[i], 5));
      leitor.fixar([0.05, 0.02, -0.04, 0.03, 0.03, -0.05, -0.02, -0.03]);
      leitor.ler().forEach((p, i) => {
        expect(Math.abs(p.h - antes[i].h)).toBeLessThan(0.012);
        expect(Math.hypot(p.x - antes[i].x, p.z - antes[i].z)).toBeGreaterThan(0.02);
      });
    }
  });
});

describe('CRIA-02 — o lobo cresce: as patas seguem pousando', () => {
  type Lobo = Awaited<ReturnType<typeof lobo>>;
  /** A troca de porte do jogo (`sobrevivencia.ts`): escala, pé e um leitor novo com o apoio na escala. */
  function crescer(w: Lobo, fase: number, base: { escala: number; foot: number; apoio: number[] }): void {
    const p = porteDoLobo(true, fase, base);
    w.root.scale.setScalar(p.escala);
    w.foot = p.foot;
    w.mixer.update(0);
    const k = p.escala / base.escala;
    w.patas = { ...criarLeitorPatas(w.root, w.foot)!, apoio: base.apoio.map((h) => h * k) as [number, number, number, number] };
  }
  /** Anda como o `main` (`syncViews`), com o toque dado por `toqueDe`; quantas vezes cada pata pousou. */
  function andarCom(w: Lobo, clipe: string, vel: number, ate: number, toqueDe: (l: NonNullable<Lobo['patas']>) => ToquePatas): number[] {
    const n = [0, 0, 0, 0];
    for (const q of trajetoReto(0, 0, ate, 0, clipe, vel, DT, 0)) {
      w.root.position.set(q.x, 0, q.z);
      w.root.rotation.y = Math.PI + Math.atan2(-Math.cos(q.rumo), -Math.sin(q.rumo));
      w.setClip(q.clipe);
      w.setMarcha(ritmoDoLobo(q.clipe, q.vel));
      w.mixer.update(DT);
      const leitor = w.patas!;
      const toque = toqueDe(leitor);
      for (const p of toque.amostrar(leitor.ler(), DT, q.vel, q.rumo)) n[p.pata]++;
      leitor.fixar(toque.desvio);
    }
    return n;
  }

  it('BOLA DE PELO → FILHOTE → ADULTO, ao passo e a galope: no adulto as quatro patas marcam como as de quem nasceu adulto', async () => {
    for (const [clipe, vel, ate] of [['Walk', PASSO, 5], ['Gallop', GALOPE, 10]] as const) {
      const w = await lobo();
      const base = { escala: w.root.scale.x, foot: w.foot, apoio: [...w.patas!.apoio] };
      const nascido = andarCom(await lobo(), clipe, vel, ate, toqueDoLeitor);
      let primeiro: ToquePatas | null = null;
      for (const fase of [0.5, 0.75, 1]) {
        crescer(w, fase, base);
        primeiro ??= toqueDoLeitor(w.patas!);
        const n = andarCom(w, clipe, vel, ate, toqueDoLeitor);
        for (let i = 0; i < 4; i++) expect(n[i], `${clipe} ${fase} pata ${i}`).toBeGreaterThanOrEqual(nascido[i] - 1);
      }
      expect(toqueDoLeitor(w.patas!).cfg.apoio).toEqual(base.apoio);
      // O toque que nasceu com o porte de filhote (como era) perde pousos no adulto.
      const velho = andarCom(w, clipe, vel, ate, () => primeiro!);
      expect(Math.min(...velho), clipe).toBeLessThan(Math.min(...nascido) - 1);
    }
  });

  it('o mesmo leitor guarda o mesmo toque (a trava segue de um quadro ao outro)', async () => {
    const w = await lobo();
    expect(toqueDoLeitor(w.patas!)).toBe(toqueDoLeitor(w.patas!));
  });

  it('o `main` pega o toque do leitor de agora', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const f = main.split('function patasQueTocaram(')[1].split('\n}\n')[0];
    expect(f).toContain('toqueDoLeitor(leitor)');
    expect(main).not.toContain('new ToquePatas(');
  });
});

describe('L14 — ToquePatas: a marca nasce no pouso', () => {
  const apoio: [number, number, number, number] = [0.01, 0.01, 0.01, 0.01];
  /** Só a pata 0 anda e sobe; as outras ficam paradas no chão. */
  const quadro = (h: number, x: number, todas = false): AmostraPata[] =>
    [0, 1, 2, 3].map((i) => ({ x: i === 0 || todas ? x + i * 10 : i * 10, z: 0, h: i === 0 || todas ? h : 0.01 }));

  it('a pata que sobe e desce marca uma vez, no ponto do pouso; parada no chão, não remarca', () => {
    const t = new ToquePatas({ apoio });
    const saida: PataNoChao[] = [];
    // De pé (ainda não subiu): nada.
    for (let i = 0; i < 10; i++) saida.push(...t.amostrar(quadro(0.01, 0), DT, 0, 0.5));
    expect(saida).toEqual([]);
    // Sobe 3 cm e anda para a frente; pousa em x = 0,5 e fica.
    for (let i = 1; i <= 10; i++) saida.push(...t.amostrar(quadro(0.04, i * 0.05), DT, 0.875, 0.5));
    for (let i = 0; i < 30; i++) saida.push(...t.amostrar(quadro(0.012, 0.5), DT, 0.875, 0.5));
    expect(saida.length).toBe(1);
    expect(saida[0]).toMatchObject({ x: 0.5, z: 0, rumo: 0.5, pata: 0, tamanho: PADRAO_TOQUE.pata });
  });

  it('pouso ainda escorregando depressa não conta; a traseira marca menor', () => {
    const t = new ToquePatas({ apoio });
    const q = (h: number, x: number): AmostraPata[] => [0, 1, 2, 3].map((i) => ({ x: i === 2 ? x : i * 10, z: 0, h: i === 2 ? h : 0.01 }));
    t.amostrar(q(0.04, 0), DT, 1, 0);
    t.amostrar(q(0.04, 0.05), DT, 1, 0);
    // Baixa, mas a 3 u/s (bem mais que o corpo): ainda no balanço.
    expect(t.amostrar(q(0.01, 0.1), DT, 1, 0)).toEqual([]);
    const p = t.amostrar(q(0.01, 0.105), DT, 1, 0);
    expect(p.length).toBe(1);
    expect(p[0].pata).toBe(2);
    expect(p[0].tamanho).toBeLessThan(PADRAO_TOQUE.pata);
  });

  it('no ar não marca e pousa marcando; teleporte só ancora; a pata que se ajeita não remarca em cima', () => {
    const t = new ToquePatas({ apoio });
    t.amostrar(quadro(0.01, 0, true), DT, 0, 0);
    // Pulo: as patas ficam baixas em relação ao corpo, mas o corpo está no ar.
    expect(t.amostrar(quadro(0.01, 0.05, true), DT, 3, 0, false)).toEqual([]);
    expect(t.amostrar(quadro(0.01, 0.05, true), DT, 0, 0).map((p) => p.pata)).toEqual([0, 1, 2, 3]);
    // Ajeita 5 cm (menos que uma pata): sobe e desce sem marca nova.
    t.amostrar(quadro(0.03, 0.08), DT, 0, 0);
    t.amostrar(quadro(0.01, 0.1), DT, 0, 0);
    expect(t.amostrar(quadro(0.01, 0.1), DT, 0, 0)).toEqual([]);
    // Mais longe que uma pata, marca de novo.
    t.amostrar(quadro(0.03, 0.2), DT, 0, 0);
    t.amostrar(quadro(0.01, 0.22), DT, 0, 0);
    expect(t.amostrar(quadro(0.01, 0.22), DT, 0, 0).length).toBe(1);
    // Teleporte: não marca no salto.
    t.amostrar(quadro(0.03, 0.4), DT, 0, 0);
    expect(t.amostrar(quadro(0.01, 50), DT, 0, 0)).toEqual([]);
    expect(t.amostrar(quadro(0.01, 50), DT, 0, 0)).toEqual([]);
    expect(t.amostrar([], DT, 0, 0)).toEqual([]);
  });
});

describe('L14 — o Lobo.glb andando: as marcas debaixo das patas, no ritmo do clipe', () => {
  for (const [nome, clipe, vel, ciclo, reserva] of [
    ['passo', 'Walk', PASSO, CLIPE_LOBO_PASSO, MARCHA_LOBO_PASSO],
    ['galope', 'Gallop', GALOPE, CLIPE_LOBO_GALOPE, MARCHA_LOBO_GALOPE],
  ] as const) {
    it(`${nome}: cada pata marca uma vez por ciclo, uma passada (velocidade natural × ciclo) adiante, do seu lado`, async () => {
      const { marcas } = await andar(clipe, vel, 12);
      // L17: o clipe anda no ritmo do corpo, então a passada é a natural × o ciclo.
      const passada = ciclo.natural * ciclo.ciclo;
      for (const iv of intervalos(marcas, 1.5, 11)) {
        expect(iv.length).toBeGreaterThanOrEqual(Math.floor(9.5 / passada) - 1);
        for (const d of iv) expect(Math.abs(d - passada)).toBeLessThan(0.04 * passada);
      }
      for (const m of marcas) {
        // Esquerda (par) de um lado, direita do outro, a poucos cm da linha.
        expect(Math.sign(m.z)).toBe(m.pata % 2 === 0 ? -1 : 1);
        expect(Math.abs(m.z)).toBeLessThan(0.1);
      }
      // A reserva (marcha sintética) bate com o modelo: o mesmo ponto à frente do corpo.
      const r = reserva as MarchaPatas;
      for (let i = 0; i < 4; i++) {
        const de = marcas.filter((m) => m.pata === i && m.cx > 1.5 && m.cx < 11);
        const ao = (r.adiante ?? 0) + (i < 2 ? r.eixo / 2 : -r.eixo / 2);
        expect(Math.abs(media(de.map((m) => m.x - m.cx)) - ao)).toBeLessThan(0.03);
        expect(Math.abs(media(de.map((m) => Math.abs(m.z))) - r.bitola)).toBeLessThan(0.025);
      }
    });
  }

  it('o mesmo passo e galope a 60, 30 e 20 quadros/s e com o corpo a 0,6× e 1,8×', async () => {
    for (const [clipe, vel, ate] of [['Walk', PASSO, 8], ['Gallop', GALOPE, 16]] as const) {
      const base = (await andar(clipe, vel, ate)).marcas.length;
      for (const fps of [30, 20]) expect(Math.abs((await andar(clipe, vel, ate, 1 / fps)).marcas.length - base)).toBeLessThanOrEqual(2);
      for (const esc of [0.6, 1.8]) {
        const { marcas } = await andar(clipe, vel, ate, DT, esc);
        // A passada não muda com a velocidade: o ritmo do clipe acompanha o corpo.
        expect(Math.abs(marcas.length - base)).toBeLessThanOrEqual(3);
      }
    }
  });

  it('curva: as patas de fora e as de dentro seguem cada uma o seu arco', async () => {
    const w = await lobo();
    const R = 2, volta = 1.5 * Math.PI;
    const n = Math.ceil((R * volta) / (PASSO * DT));
    const curva = (function* (): Generator<QuadroTrajeto> {
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * volta;
        yield { x: R * Math.sin(a), z: R - R * Math.cos(a), rumo: a, clipe: 'Walk', vel: PASSO };
      }
    })();
    const marcas = andarModelo(w, curva, DT, 0)!;
    expect(marcas.length).toBeGreaterThanOrEqual(36);
    for (let i = 0; i < 4; i++) {
      const raios = marcas.filter((m) => m.pata === i).slice(1).map((m) => Math.hypot(m.x, m.z - R));
      // Curva à esquerda (centro em +z): a esquerda é a de DENTRO.
      const r = media(raios);
      for (const x of raios) expect(Math.abs(x - r)).toBeLessThan(0.03);
      if (i % 2 === 0) expect(r).toBeLessThan(R + 0.15);
      expect(Math.abs(r - R)).toBeLessThan(0.2);
    }
    const esq = media(marcas.filter((m) => m.pata === 0).map((m) => Math.hypot(m.x, m.z - R)));
    const dir = media(marcas.filter((m) => m.pata === 1).map((m) => Math.hypot(m.x, m.z - R)));
    expect(Math.sign(esq - dir)).not.toBe(0);
  });

  it('parada: as patas assentam sem marca em cima de marca, e parado não marca mais', async () => {
    for (const [clipe, vel] of [['Walk', PASSO], ['Gallop', GALOPE]] as const) {
      const w = await lobo();
      let parado = 0;
      const depois: PataNoChao[] = [];
      const todas: PataNoChao[] = [];
      const traj = (function* () {
        for (const q of trajetoReto(0, 0, 5, 0, clipe, vel, DT, 3)) {
          if (q.vel === 0) parado += DT;
          yield q;
        }
      })();
      andarModelo(w, traj, DT, 0, (p) => {
        todas.push(p);
        if (parado > 0.8) depois.push(p);
      });
      expect(depois).toEqual([]);
      for (let i = 0; i < 4; i++) {
        const xs = todas.filter((m) => m.pata === i);
        for (let k = 1; k < xs.length; k++) expect(Math.hypot(xs[k].x - xs[k - 1].x, xs[k].z - xs[k - 1].z)).toBeGreaterThan(0.09);
      }
    }
  });
});

describe('L17/B30 — ritmo do clipe e trava da pata: regra pura', () => {
  const apoio: [number, number, number, number] = [0.01, 0.01, 0.01, 0.01];
  const quadro = (h: number, x: number): AmostraPata[] => [0, 1, 2, 3].map((i) => ({ x: i === 0 ? x : i * 10, z: 0, h: i === 0 ? h : 0.01 }));

  it('o ritmo é a velocidade do corpo ÷ a natural do clipe, dentro dos limites; fora da marcha, 1×', () => {
    expect(ritmoDoClipe(0.5, 1)).toBeCloseTo(2, 9);
    expect(ritmoDoClipe(2, 1)).toBeCloseTo(0.5, 9);
    expect(ritmoDoClipe(1, 0)).toBe(RITMO_MIN);
    expect(ritmoDoClipe(1, 100)).toBe(RITMO_MAX);
    expect(ritmoDoClipe(0, 1)).toBe(1);
    expect(ritmoDoClipe(1, Number.NaN)).toBe(1);
    expect(ritmoDoLobo('Walk', PASSO)).toBeCloseTo(PASSO / CLIPE_LOBO_PASSO.natural, 9);
    expect(ritmoDoLobo('Gallop', GALOPE)).toBeCloseTo(GALOPE / CLIPE_LOBO_GALOPE.natural, 9);
    expect(ritmoDoLobo('Idle', 2)).toBe(1);
    // O clipe acelera: o lobo na velocidade de jogo toca o passo e o galope acima de 1×.
    expect(ritmoDoLobo('Walk', PASSO)).toBeGreaterThan(1.3);
    expect(ritmoDoLobo('Gallop', GALOPE)).toBeGreaterThan(1.3);
  });

  it('na troca passo ↔ galope a fase do pouso casa; outro clipe entra do começo', () => {
    const f = faseNaTroca('Walk', CLIPE_LOBO_PASSO.pouso, 'Gallop')!;
    expect(f).toBeCloseTo(CLIPE_LOBO_GALOPE.pouso, 9);
    expect(faseNaTroca('Gallop', 0.9, 'Walk')).toBeCloseTo(0.9 - CLIPE_LOBO_GALOPE.pouso + CLIPE_LOBO_PASSO.pouso, 9);
    for (const x of [0, 0.3, 0.99]) {
      const g = faseNaTroca('Walk', x, 'Gallop')!;
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThan(1);
    }
    expect(faseNaTroca('Idle', 0.2, 'Walk')).toBeNull();
    expect(faseNaTroca('Walk', 0.2, 'Attack')).toBeNull();
  });

  it('do pouso até subir a pata fica presa na marca; ao subir solta e o desvio some no ar', () => {
    const t = new ToquePatas({ apoio });
    t.amostrar(quadro(0.01, 0), DT, 1, 0);
    for (let i = 1; i <= 5; i++) t.amostrar(quadro(0.04, i * 0.05), DT, 1, 0);
    const [m] = t.amostrar(quadro(0.012, 0.25), DT, 1, 0);
    expect(m.x).toBeCloseTo(0.25, 9);
    expect(t.travada(0)).toBe(true);
    // A animação escorrega a pata 8 cm para a frente: o desvio a devolve à marca.
    for (let i = 1; i <= 8; i++) {
      t.amostrar(quadro(0.012, 0.25 + i * 0.01), DT, 1, 0);
      expect(0.25 + i * 0.01 + t.desvio[0]).toBeCloseTo(0.25, 9);
      expect(t.desvio[1]).toBe(0);
    }
    // Subiu: solta; o desvio volta a zero em poucos quadros (no ar).
    t.amostrar(quadro(0.03, 0.34), DT, 1, 0);
    expect(t.travada(0)).toBe(false);
    expect(Math.abs(t.desvio[0])).toBeLessThan(0.08);
    for (let i = 0; i < 12; i++) t.amostrar(quadro(0.03, 0.4 + i * 0.05), DT, 1, 0);
    expect(Math.abs(t.desvio[0])).toBeLessThan(0.002);
    // As patas que não pousaram nunca tiveram desvio.
    expect([...t.desvio.slice(2)].every((d) => d === 0)).toBe(true);
  });

  it('a marca nasce no ponto à vista (animação + o desvio que sobrou), não no da animação', () => {
    const t = new ToquePatas({ apoio });
    t.amostrar(quadro(0.01, 0), DT, 1, 0);
    t.amostrar(quadro(0.04, 0.05), DT, 1, 0);
    t.amostrar(quadro(0.012, 0.1), DT, 1, 0);
    for (let i = 1; i <= 10; i++) t.amostrar(quadro(0.012, 0.1 + i * 0.01), DT, 1, 0);
    t.amostrar(quadro(0.04, 0.5), DT, 1, 0);
    const sobra = t.desvio[0];
    expect(Math.abs(sobra)).toBeGreaterThan(0.01);
    const [m] = t.amostrar(quadro(0.012, 0.505), DT, 1, 0);
    expect(m.x).toBeCloseTo(0.505 + sobra, 9);
    // Presa ali: o ponto à vista continua na marca.
    expect(0.505 + t.desvio[0]).toBeCloseTo(m.x, 9);
  });

  it('desvio maior que trava_max solta; salto de janela zera na hora', () => {
    const t = new ToquePatas({ apoio, trava_max: 0.1 });
    t.amostrar(quadro(0.01, 0), DT, 1, 0);
    t.amostrar(quadro(0.04, 0.05), DT, 1, 0);
    t.amostrar(quadro(0.012, 0.052), DT, 1, 0);
    expect(t.travada(0)).toBe(true);
    t.amostrar(quadro(0.012, 0.11), DT, 1, 0);
    expect(t.travada(0)).toBe(true);
    t.amostrar(quadro(0.012, 0.17), DT, 1, 0);
    expect(t.travada(0)).toBe(false);
    t.amostrar(quadro(0.012, 50), DT, 1, 0);
    expect(t.desvio[0]).toBe(0);
    t.reiniciar();
    expect([...t.desvio].every((d) => d === 0)).toBe(true);
  });
});

/**
 * L17/B30: o deslize no apoio, por passo — do pouso (a marca) até a pata à
 * vista subir acima do `apoio + contato`, o quanto ela se afasta da marca.
 */
function medidorDeslize(apoio: readonly number[]) {
  const marca: ({ x: number; z: number } | null)[] = [null, null, null, null];
  const passos: number[][] = [[], [], [], []];
  let sob = 0;
  return {
    passos,
    get sob() {
      return sob;
    },
    marcar(p: PataNoChao) {
      marca[p.pata] = { x: p.x, z: p.z };
      passos[p.pata].push(0);
    },
    quadro(v: readonly AmostraPata[], recemMarcadas: PataNoChao[]) {
      // A marca nasce debaixo da pata à vista, no quadro do pouso.
      for (const p of recemMarcadas) sob = Math.max(sob, Math.hypot(v[p.pata].x - p.x, v[p.pata].z - p.z));
      recemMarcadas.length = 0;
      for (let i = 0; i < 4; i++) {
        const m = marca[i];
        if (!m) continue;
        if (v[i].h - apoio[i] > PADRAO_TOQUE.contato) {
          marca[i] = null;
          continue;
        }
        const s = passos[i];
        s[s.length - 1] = Math.max(s[s.length - 1], Math.hypot(v[i].x - m.x, v[i].z - m.z));
      }
    },
    /** O maior deslize de um passo, de qualquer pata (sem o primeiro passo, que sai do Idle). */
    get max() {
      return Math.max(...passos.flatMap((s) => s.slice(1)));
    },
  };
}

async function deslize(trajeto: Iterable<QuadroTrajeto>, dt: number) {
  const w = await lobo();
  const m = medidorDeslize(w.patas!.apoio);
  const novas: PataNoChao[] = [];
  andarModelo(w, trajeto, dt, 0, (p) => {
    m.marcar(p);
    novas.push(p);
  }, (v) => m.quadro(v, novas));
  return m;
}

/** Como era antes do L17: o clipe a 1× na velocidade de jogo e sem trava. */
async function deslizeAntes(clipe: string, vel: number, ate: number) {
  const w = await lobo();
  const leitor = w.patas!;
  const toque = new ToquePatas({ apoio: leitor.apoio });
  const m = medidorDeslize(leitor.apoio);
  const a: AmostraPata[] = [];
  const novas: PataNoChao[] = [];
  for (const q of trajetoReto(0, 0, ate, 0, clipe, vel, DT, 0)) {
    w.root.position.set(q.x, 0, q.z);
    w.root.rotation.y = Math.PI + Math.atan2(-Math.cos(q.rumo), -Math.sin(q.rumo));
    w.setClip(q.clipe);
    w.setMarcha(1);
    w.mixer.update(DT);
    for (const p of toque.amostrar(leitor.ler(a), DT, q.vel, q.rumo)) {
      m.marcar(p);
      novas.push(p);
    }
    m.quadro(a, novas);
  }
  return m;
}

/** Curva à esquerda de raio R por 3/4 de volta. */
function* curva(R: number, clipe: string, vel: number, dt: number): Generator<QuadroTrajeto> {
  const volta = 1.5 * Math.PI;
  const n = Math.ceil((R * volta) / (vel * dt));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * volta;
    yield { x: R * Math.sin(a), z: R - R * Math.cos(a), rumo: a, clipe, vel };
  }
}

/** Passo → galope → passo, com a velocidade do corpo mudando em rampa (como a inércia do jogo). */
function* trocas(dt: number): Generator<QuadroTrajeto> {
  let x = 0, v = PASSO;
  for (let t = 0; t < 7.5; t += dt) {
    const galope = t >= 2.5 && t < 5;
    v += ((galope ? GALOPE : PASSO) - v) * (1 - Math.exp(-dt / 0.3));
    x += v * dt;
    yield { x, z: 0, rumo: 0, clipe: galope ? 'Gallop' : 'Walk', vel: v };
  }
}

/** Limite do deslize de um passo (o pedido do B30: abaixo de ~3 cm). */
const DESLIZE_MAX = 0.03;

describe('L17/B30 — o Lobo.glb andando: a pata não desliza no apoio e a marca fica debaixo dela', () => {
  it('antes (clipe a 1×, sem trava) a pata andava 20–35 cm depois do pouso — a medida enxerga o bug', async () => {
    expect((await deslizeAntes('Walk', PASSO, 6)).max).toBeGreaterThan(0.2);
    expect((await deslizeAntes('Gallop', GALOPE, 12)).max).toBeGreaterThan(0.15);
  });

  for (const [nome, clipe, vel, ate] of [['passo', 'Walk', PASSO, 6], ['galope', 'Gallop', GALOPE, 12]] as const) {
    it(`${nome}: deslize < 3 cm por passo a 60, 30 e 20 quadros/s; a marca nasce debaixo da pata`, async () => {
      for (const fps of [60, 30, 20]) {
        const m = await deslize(trajetoReto(0, 0, ate, 0, clipe, vel, 1 / fps, 1), 1 / fps);
        expect(m.passos.every((s) => s.length >= 4)).toBe(true);
        expect(m.max).toBeLessThan(DESLIZE_MAX);
        expect(m.sob).toBeLessThan(0.002);
      }
    });

    it(`${nome}: deslize < 3 cm com o corpo a 0,6× e 1,3× (o ritmo do clipe acompanha)`, async () => {
      for (const e of [0.6, 1.3]) {
        const m = await deslize(trajetoReto(0, 0, ate, 0, clipe, vel * e, DT, 0), DT);
        expect(m.max).toBeLessThan(DESLIZE_MAX);
      }
    });

    it(`${nome}: deslize < 3 cm na curva`, async () => {
      const m = await deslize(curva(clipe === 'Walk' ? 2 : 5, clipe, vel, DT), DT);
      expect(m.passos.every((s) => s.length >= 4)).toBe(true);
      expect(m.max).toBeLessThan(DESLIZE_MAX);
    });
  }

  it('passo → galope → passo: deslize < 3 cm também nas trocas, a 60 e 30 quadros/s', async () => {
    for (const fps of [60, 30]) {
      const m = await deslize(trocas(1 / fps), 1 / fps);
      expect(m.max).toBeLessThan(DESLIZE_MAX);
      expect(m.sob).toBeLessThan(0.002);
    }
  });

  it('a perna dobra até a pata presa: a ponta da canela fica no tornozelo (IK)', async () => {
    const w = await lobo();
    const pares = [['FrontLowerLegL', 'IKFrontLegL'], ['BackLowerLegR', 'IKBackLegR']].map(([c, a]) => [w.root.getObjectByName(c)!, w.root.getObjectByName(a)!]);
    w.root.updateMatrixWorld(true);
    const pontas = pares.map(([c, a]) => c.worldToLocal(new THREE.Vector3().setFromMatrixPosition(a.matrixWorld)));
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    let erro = 0, desvio = 0, n = 0;
    andarModelo(w, trajetoReto(0, 0, 5, 0, 'Walk', PASSO, DT, 0), DT, 0, undefined, (_v, t) => {
      // Fora o cruzamento da saída do Idle (o clipe mistura duas poses ali).
      if (n++ < 30) return;
      desvio = Math.max(desvio, Math.hypot(t.desvio[0], t.desvio[1]), Math.hypot(t.desvio[6], t.desvio[7]));
      pares.forEach(([c, a], i) => {
        p.setFromMatrixPosition(a.matrixWorld);
        c.localToWorld(q.copy(pontas[i]));
        erro = Math.max(erro, p.distanceTo(q));
      });
    });
    // A trava empurra a pata de verdade (o passo do clipe não casa as quatro patas)…
    expect(desvio).toBeGreaterThan(0.05);
    // …e a perna acompanha: a canela não se separa da pata.
    expect(erro).toBeLessThan(0.01);
  });
});
