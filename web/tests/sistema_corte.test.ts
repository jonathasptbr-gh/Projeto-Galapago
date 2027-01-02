import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FloraAsset } from '../src/flora_detalhada';
import { carregarFloraT3 } from '../src/flora_detalhada';
import { atributoT3, massaDaCopa } from '../src/copa_t3_view';
import type { Cortadas } from '../src/mundo_chunks';
import { atualizarFrutos, criarCamadasFruto, queimarFrutos } from '../src/frutos_view';
import { doTopoParaABase } from '../src/malha_t3';
import { fenologiaDe, pontosDoFruto } from '../src/sim/frutos';
import { pedidosSombra } from '../src/sombra_cache';
import { naFaixa, sairDeLado, type Faixa, type Quem, type Vao } from '../src/sim/baque';
import { Rng } from '../src/sim/rng';
import type { FormaCaida } from '../src/sim/caidas';
import { CONTATO_DADOS, colisoresDasArvores, colisoresDe, raioDoTroncoEmPe, type ColisorMundo } from '../src/sim/contato';
import { medidasDe, type Animal } from '../src/sim/animal';
import { Corpo, type Defs } from '../src/sim/corpo';
import { golpesDe } from '../src/sim/golpes';
import { quandoGira, type Golpe, type Queda } from '../src/sim/corte';
import { curvarPonto } from '../src/sim/curva_arvore';
import { arvoreDesenhada, floraTipada, medidaCortada, type ItemFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { criarCorte } from '../src/sistemas/corte';
import type { Jogo, Quadro } from '../src/sistemas/tipos';
import { ARQUIVO_T3, criarFloraDeTeste, floraDoJogo, lerT3 } from './apoio/flora';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';

// VF1e (docs/guias/arvores.md#corte-e-queda): o corte ligado ao jogo, com a flora de verdade.

const casa = vi.hoisted(() => ({ asset: null as FloraAsset | null }));
vi.mock('../src/mundo_chunks', () => ({ assetFloraAtual: () => casa.asset }));

const DT = 1 / 30, q = { real: DT, dt: DT, tempo: 0, calendario: 0, agora: 0 } as Quadro;
let flora: ReturnType<typeof criarFloraDeTeste>, copas: ReturnType<typeof lerT3>['meshes'];
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => (url.includes('flora_t3') ? new Response(ARQUIVO_T3, { status: 200 }) : new Response('', { status: 404 })));
  casa.asset = floraDoJogo();
  copas = lerT3().meshes;
  flora = criarFloraDeTeste(casa.asset);
  await carregarFloraT3();
  await new Promise((r) => setTimeout(r, 20));
});
afterAll(() => vi.unstubAllGlobals());

const alturas = new Map<string, number>();
function jogoEm(s: number, x: number, z: number, save?: string) {
  const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
  const leito = (px: number, pz: number): number => {
    const k = `${s},${px},${pz}`, h = alturas.get(k) ?? alturaJogoEm(px, pz, s);
    alturas.set(k, h);
    return h;
  };
  const apoio = { sobe: 0 }, palco = new THREE.Scene(), pedras: ColisorMundo[] = [], sustos: unknown[] = [], funda = { em: (_x: number, _z: number): boolean => false }, embaixo = { abrir: (_v: Vao): void => {}, ela: (_v: Vao): boolean => false }, tiradas: string[] = [], semCopa: string[] = [], batidas: unknown[] = [], queimadas = new Set<string>(), cortadas = { formas: [] as readonly FormaCaida[], colisores: [] as readonly ColisorMundo[], naAgua: [] as Cortadas['naAgua'], rocado: (_x: number, _z: number): boolean => false };
  const janela = { mapa, mundo: { bloqueio: () => '', celulaDe: () => null, falesiaEm: () => false, andavel: () => true } }, lugar = (a: { x: number; z: number }): string => `${a.x},${a.z}`;
  const cena = {
    vegetacao: { ...veg, arvores: [...veg.arvores] }, colisoresCorpo: () => pedras, troncos: () => [],
    porCortadas: (novas: Cortadas) => void Object.assign(cortadas, novas),
    montarFlora: (itens: readonly ItemFlora[]) => flora.montarPreparada(floraTipada({ itens: [...itens], arvores: 0, subBosque: 0, contagens: {} as PlanoFlora['contagens'], malhas: [...new Set(itens.map((i) => i.malha))].sort(), triangulos: 0, frutos: [] })),
  };
  const elemento = { ligado: true, ativo(): boolean { return this.ligado; } };
  const corpo = { x: 0, y: 0 }, quem = { pos: corpo, olhar: { x: 1, y: 0 }, animal: 'lobo' as Animal }, corte = criarCorte({
    palco, cena, janela, mudancas: { cortesDoSave: () => save }, vento: { bater: (...a: unknown[]) => void batidas.push(a) }, fogo: { derrubou: (a: ArvoreMapa) => void semCopa.push(lugar(a)), semCopa: (a: ArvoreMapa) => queimadas.has(lugar(a)) },
    chao: { leito, doCorpo: (px: number, pz: number) => leito(px, pz) + apoio.sobe, aguaDoMapa: (px: number, pz: number) => aguaFixaEm(px, pz, s), tirarArvores: (l: readonly ArvoreMapa[]) => void tiradas.push(...l.map(lugar)), cena: (p: { x: number; y: number }) => ({ x: p.x / 32 + x, z: p.y / 32 + z }), px: (px: number, pz: number) => ({ x: (px - x) * 32, y: (pz - z) * 32 }), dentro: () => true, fundura: () => 0, funduraSentida: (px: number, pz: number) => (funda.em(px, pz) ? 2 : 0) },
    fauna: { abalar: (...a: unknown[]) => void sustos.push(a), abrirCaminho: (v: Vao) => embaixo.abrir(v) }, tempo: { estado: () => ({ posicaoEstacao: 1.5, estacao: 1, fracaoEstacao: 0.5 }) },
    elemento,
    criatura: { corpo: quem, abrirCaminho: (v: Vao) => embaixo.ela(v) },
  } as unknown as Jogo);
  return { corpo, quem, corte, elemento, palco, cena, janela, apoio, pedras, sustos, funda, embaixo, tiradas, semCopa, batidas, queimadas, cortadas, leito, s, x, z, lugar };
}
type Cena = ReturnType<typeof jogoEm>;
/** Uma adulta longe da borda e das outras; `torta`: a que o plano desenha curva. */
function escolher({ cena, leito, s, x, z }: Cena, torta = false): ArvoreMapa {
  const L = cena.vegetacao.arvores;
  const serve = L.filter((a) => a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68 && (a.faixaPorte ?? 0) >= 2 && !!arvoreDesenhada(casa.asset!, a, s, leito)?.curva === torta);
  return serve.sort((a, b) => Math.min(...L.filter((o) => o !== b).map((o) => Math.hypot(o.x - b.x, o.z - b.z))) - Math.min(...L.filter((o) => o !== a).map((o) => Math.hypot(o.x - a.x, o.z - a.z))))[0];
}
const golpeEm = (a: { x: number; z: number }, rumo = 0.4): Golpe => ({ x0: a.x - Math.cos(rumo), z0: a.z - Math.sin(rumo), x1: a.x + Math.cos(rumo) * 0.2, z1: a.z + Math.sin(rumo) * 0.2, meia: 0.1, forca: 1 });
/** Golpeia até cair: quantos golpes, e quantas vezes o passo avisou. */
function derrubar(j: Cena, a: ArvoreMapa): { golpes: number; avisos: number } {
  for (let golpes = 1; golpes < 9; golpes++) {
    expect(j.corte.testes.golpe(golpeEm(a))).toBe(1);
    if (j.corte.passo(q)) return { golpes, avisos: 1 };
  }
  throw new Error('não caiu');
}
const caindo = (j: Cena): THREE.InstancedMesh[] => j.palco.children.filter((o) => o.name.startsWith('corte:') && (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh[];
const noChao = (j: Cena): THREE.InstancedMesh[] => (j.palco.getObjectByName('corte:no-chao')?.children ?? []) as THREE.InstancedMesh[];
/** Até a última bater, balançar e parar. */
function assentar(j: Cena, quantas = 1): void {
  for (let n = 0; n < 900 && (caindo(j).length || j.cortadas.formas.length < quantas); n++) j.corte.passo(q);
}
/** Os vértices da instância no mundo. */
function noMundo(m: THREE.InstancedMesh): THREE.Vector3[] {
  const p = m.geometry.getAttribute('position'), mat = new THREE.Matrix4(), out: THREE.Vector3[] = [];
  m.getMatrixAt(0, mat);
  m.updateMatrixWorld();
  mat.premultiply(m.matrixWorld);
  for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mat));
  return out;
}
const longe = (a: THREE.Vector3[], b: THREE.Vector3[]): number => a.reduce((pior, v, i) => Math.max(pior, v.distanceTo(b[i])), a.length === b.length ? 0 : Infinity);

describe.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i', (s, x, z) => {
  it('bate no chão uma vez só, e quem estava embaixo já saiu, fora de pedra, de outra árvore e da água funda', () => {
    const j = jogoEm(s, x, z), a = escolher(j), r = new Rng(s), lado = (f: Faixa, px: number, pz: number): number => (px - f.x) * (f.z1 - f.z) - (pz - f.z) * (f.x1 - f.x);
    let corpos: Quem[] = [], faixa: Faixa | null = null, batidas = 0;
    const solto = (o: { x: number; z: number; raio: number }): boolean => j.pedras.every((c) => Math.hypot(o.x - c.ax, o.z - c.az) >= c.raio + o.raio - 1e-6)
      && j.corte.dePe(j.cena.vegetacao.arvores).every((t) => Math.hypot(o.x - t.x, o.z - t.z) >= raioDoTroncoEmPe(t.porte, CONTATO_DADOS.raio_arvore_m) + o.raio - 1e-6);
    j.embaixo.abrir = (v) => {
      if (!faixa) {
        // Na primeira vez se sabe onde ela cai: pedras de um lado, água funda do outro e corpos embaixo.
        faixa = v.faixa;
        const f = v.faixa, L = Math.hypot(f.x1 - f.x, f.z1 - f.z), em = (u: number, l: number) => ({ x: f.x + (f.x1 - f.x) * u - ((f.z1 - f.z) / L) * l, z: f.z + (f.z1 - f.z) * u + ((f.x1 - f.x) / L) * l });
        for (const u of [0.3, 0.6, 0.9]) {
          const p = em(u, f.raio + 0.5);
          j.pedras.push({ tipo: 'pedra', ax: p.x, az: p.z, bx: p.x, bz: p.z, raio: 0.35, altura: 1 });
        }
        j.funda.em = (px, pz) => lado(f, px, pz) > L * (f.raio + 1);
        corpos = Array.from({ length: 60 }, () => ({ ...em(r.next(), r.range(-1, 1) * f.raio), raio: 0.2, alto: 0.9, passa: 0.1, fundo: 0.5 })).filter(solto);
        return;
      }
      for (const c of corpos) Object.assign(c, sairDeLado(v, c));
    };
    for (let k = 0; k < 400; k++) {
      j.corte.passo(q);
      if (k < 8 && !caindo(j).length && !j.semCopa.length) j.corte.testes.golpe(golpeEm(a));
      for (const b of j.corte.baques()) {
        batidas++;
        expect(b.copa!.folhas).toBeGreaterThan(0.5);
        // O contato já é o da posição final; o desenho ainda é a malha que balança, mais o toco.
        expect([j.cortadas.formas.length, noChao(j).length, caindo(j).length]).toEqual([1, 1, 2]);
        expect(j.sustos).toHaveLength(3);
        expect(corpos.length).toBeGreaterThan(15);
        const presos = corpos.filter((c) => naFaixa(b, c.x, c.z, c.raio));
        expect(presos.length).toBeLessThan(0.1 * corpos.length);
        for (const c of corpos) {
          expect(solto(c)).toBe(true);
          expect(j.funda.em(c.x, c.z)).toBe(false);
        }
      }
    }
    expect(batidas).toBe(1);
  });
  it('duas que tombam juntas barram uma à outra até no quadro em que batem, e a criatura no ar na batida sai ao pousar', () => {
    const j = jogoEm(s, x, z), a = escolher(j), b = j.cena.vegetacao.arvores.filter((o) => Math.hypot(o.x - a.x, o.z - a.z) > 12 && (o.porte ?? 1) > 0.8).sort((p, o) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(o.x - a.x, o.z - a.z))[0];
    let vaos: Vao[] = [], voa = false;
    j.embaixo.abrir = (v) => void vaos.push(v);
    j.embaixo.ela = (v) => (voa && v.faixa.x === a.x) || false;
    for (const t of [a, b]) for (let n = 0; n < 9 && !j.semCopa.includes(j.lugar(t)); n++) { j.corte.testes.golpe(golpeEm(t)); j.corte.passo({ ...q, dt: 0 }); j.corte.passo({ ...q, dt: 0 }); }
    for (let n = 0; n < 12; n++) j.corte.passo({ ...q, dt: 0 });
    for (let n = 0; n < 200 && vaos.length < 2; n++) { vaos = []; j.corte.passo(q); }
    /** Cada uma, com o tronco da outra no que barra. */
    const cruzadas = () => {
      expect(vaos).toHaveLength(2);
      for (const [v, outra] of [[vaos[0], vaos[1]], [vaos[1], vaos[0]]]) expect(v.barra.some((c) => c.ax === outra.faixa.x && c.az === outra.faixa.z && c.bx === outra.faixa.x1)).toBe(true);
    };
    cruzadas();
    // Quem está encosta acima, ou numa ponte, é alcançado antes: conta o que o sustenta ali, não o chão do pé.
    for (const v of vaos) for (const sobe of [0, 0.6]) {
      j.apoio.sobe = sobe;
      const [qx, qz, raio, escala, rumo, desce, y] = (JSON.parse(j.corte.guardar()) as { arvores: number[][] }).arvores.find((d) => d[0] === v.faixa.x && d[1] === v.faixa.z)!;
      const em = (d: number): number => quandoGira({ x: qx, z: qz, raio, escala, rumo, desce, y } as Queda, Math.atan2(d, 0.9 + sobe + j.leito(qx + Math.cos(rumo) * d, qz + Math.sin(rumo) * d) - y));
      expect(v.falta(4, 0.9) - v.falta(1, 0.9)).toBeCloseTo(em(4) - em(1), 6);
    }
    expect(vaos[0].firme(a.x, a.z)).toBe(true);
    j.janela.mundo.falesiaEm = () => true;
    expect(vaos[0].firme(a.x, a.z)).toBe(false);
    expect(j.corte.baques()).toHaveLength(0);
    // Um quadro só leva as duas ao chão.
    vaos = [];
    voa = true;
    j.corte.passo({ ...q, dt: 9 });
    expect(j.corte.baques()).toHaveLength(2);
    cruzadas();
    // No ar na batida: a cada quadro se pergunta de novo, até ela sair.
    const faltas: number[] = [];
    j.embaixo.ela = (v) => { faltas.push(v.falta(1, 1)); return faltas.length < 3; };
    for (let n = 0; n < 6; n++) j.corte.passo(q);
    expect(faltas).toEqual([0.1, 0.1, 0.1]);
  });
  it('enquanto tomba, a sombra dela anda todo quadro no lugar em que a árvore está, balança também, e o mapa do sol só se refaz quando ela sai de pé e quando fica no chão', () => {
    const j = jogoEm(s, x, z), a = escolher(j), mundo = new THREE.Box3(), v = new THREE.Vector3(), mat = new THREE.Matrix4();
    derrubar(j, a);
    pedidosSombra.tudo = '';
    for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
    expect(pedidosSombra.tudo).toBe('corte');
    let quadros = 0;
    for (; quadros < 400; quadros++) {
      pedidosSombra.tudo = '';
      j.corte.passo(q);
      if (!caindo(j).length) break;
      expect(pedidosSombra.tudo).toBe('');
      for (const m of caindo(j)) {
        expect(m.userData.sombraDinamica && m.castShadow).toBe(true);
        m.updateMatrixWorld();
        m.getMatrixAt(0, mat);
        // No balanço ela anda menos que a folga: a caixa tem de ser a da forma de agora.
        expect(m.geometry.boundingBox!.equals(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute))).toBe(true);
        mundo.copy(m.boundingBox!).applyMatrix4(m.matrixWorld);
        const p = m.geometry.getAttribute('position'), cheia = new THREE.Box3();
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(mat).applyMatrix4(m.matrixWorld);
          cheia.expandByPoint(v);
          if (!mundo.containsPoint(v)) throw new Error(`fora da caixa: ${v.toArray()}`);
        }
        // Justa: a esfera da malha daria um pedaço de mapa várias vezes maior.
        const t = mundo.getSize(new THREE.Vector3()), c = cheia.getSize(new THREE.Vector3());
        expect(t.x * t.z * t.y).toBeLessThan(3.5 * (c.x + 0.8) * (c.y + 0.8) * (c.z + 0.8));
      }
    }
    expect([quadros > 20, j.cortadas.formas.length]).toEqual([true, 1]);
    expect(pedidosSombra.tudo).toBe('corte');
  });

  it('a árvore golpeada leva o entalhe, tomba e fica no chão com o toco, e quem lê as árvores não a vê mais', () => {
    const j = jogoEm(s, x, z), a = escolher(j), todas = j.cena.vegetacao.arvores;
    j.corte.passo(q);
    expect(j.corte.dePe(todas)).toBe(todas);
    expect(j.corte.testes.golpe(golpeEm(a))).toBe(1);
    const grossa = !j.corte.passo(q);
    if (grossa) {
      expect(j.batidas).toHaveLength(1);
      const tronco = (): THREE.InstancedMesh => { const g = j.palco.children.filter((o) => o.name === 'corte:entalhada'); expect(g).toHaveLength(1); return g[0].children[0] as THREE.InstancedMesh; }, primeiro = tronco(), d = arvoreDesenhada(casa.asset!, a, s, j.leito)!;
      expect([primeiro.userData.tipo, primeiro.userData.malha, primeiro.userData.entalhada]).toEqual(['tronco', d.tronco, true]);
      expect([...primeiro.instanceMatrix.array].slice(12, 15).map(Math.fround)).toEqual([a.x, d.y, a.z].map(Math.fround));
      expect([...j.corte.desenho().entalhadas]).toEqual([`${Math.floor(a.x)},${Math.floor(a.z)}`]);
      // Sem golpe novo, a mesma malha; outro golpe que não derruba refaz o mesmo corte.
      j.corte.testes.golpe({ x0: x + 2, z0: z + 2, x1: x + 3, z1: z + 2, meia: 0.1, forca: 1 });
      j.corte.passo(q);
      expect(tronco()).toBe(primeiro);
      const solta = vi.spyOn(primeiro.geometry, 'dispose');
      j.corte.testes.golpe(golpeEm(a));
      if (!j.corte.passo(q)) {
        expect(tronco()).not.toBe(primeiro);
        expect(solta).toHaveBeenCalled();
      }
      expect(j.corte.desenho().derrubadas.size).toBe(0);
      if (!j.corte.derrubadas().length) derrubar(j, a);
      // Até a que tomba aparecer, a de pé segue com o corte.
      expect(j.corte.desenho().entalhadas.size).toBe(1);
      tronco();
    }
    expect(j.semCopa).toEqual([j.lugar(a)]);
    expect(j.tiradas).toEqual([j.lugar(a)]);
    expect(j.corte.dePe(todas)).toEqual(todas.filter((o) => o !== a));
    expect(j.corte.dePe(todas)).toBe(j.corte.dePe(todas));
    // Enquanto as malhas não estão prontas, a de pé continua à vista.
    expect(caindo(j)).toHaveLength(0);
    expect(j.corte.desenho().derrubadas.size).toBe(0);
    for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
    expect(caindo(j)).toHaveLength(2);
    expect([j.corte.desenho().entalhadas.size, j.palco.getObjectByName('corte:entalhada')]).toEqual([0, undefined]);
    expect([...j.corte.desenho().derrubadas]).toEqual([`${Math.floor(a.x)},${Math.floor(a.z)}`]);
    expect(noChao(j).map((m) => m.userData.malha)).toEqual([expect.stringContaining('_toco@')]);
    // O toco já barra, e o tronco só quando chega.
    expect(j.cortadas.colisores).toHaveLength(1);
    expect(j.cortadas.formas).toHaveLength(0);
    let n = 0, toque = 0;
    for (; n < 600 && caindo(j).length; n++) {
      if (!j.cortadas.formas.length) toque = n + 1;
      for (const m of caindo(j).map(noMundo)) for (const v of m) if (!Number.isFinite(v.x + v.y + v.z)) throw new Error('vértice perdido');
      expect(j.corte.passo(q)).toBe(false);
    }
    expect(toque * DT).toBeGreaterThan(0.8);
    expect(toque * DT).toBeLessThan(5);
    expect((n - toque) * DT).toBeGreaterThan(2);
    expect((n - toque) * DT).toBeLessThan(5.5);
    const deitadas = noChao(j);
    expect(deitadas).toHaveLength(3);
    expect(j.cortadas.formas).toHaveLength(1);
    expect(j.cortadas.colisores.length).toBeGreaterThanOrEqual(2);
    expect(j.corte.testes.golpe(golpeEm(a))).toBe(0);
  });

  it.each([false, true])('a queda começa na árvore que estava de pé (curva: %s) e acaba na que fica deitada', (torta) => {
    const j = jogoEm(s, x, z);
    let a = escolher(j, torta);
    if (!a) return expect(torta).toBe(true);
    derrubar(j, a);
    for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
    const copa = caindo(j).find((m) => m.name.includes('Copas'))!, d = arvoreDesenhada(casa.asset!, a, s, j.leito)!, original = atributoT3(doTopoParaABase(copas[d.tronco.replace('Troncos_', 'Folhas_')]).v, 3).array;
    // A copa de pé como o plano a põe: curva, escala, giro e lugar.
    const emPe: THREE.Vector3[] = [], c = Math.cos(a.giro), sn = Math.sin(a.giro);
    for (let i = 0; i < original.length; i += 3) {
      let p: readonly number[] = [original[i], original[i + 1], original[i + 2]];
      // (o comprimento negativo é o da copa, que vai inteira com a ponta do tronco)
      if (d.curva) p = curvarPonto(p as [number, number, number], { ...d.curva, comprimento: -d.curva.comprimento });
      emPe.push(new THREE.Vector3(a.x + (p[0] * c + p[2] * sn) * d.largura, d.y + p[1] * d.altura, a.z + (p[2] * c - p[0] * sn) * d.largura));
    }
    expect(longe(noMundo(copa), emPe)).toBeLessThan(0.001);
    // O vento da deitada entra com a queda: de pé, nenhum galho anda com ele.
    for (const m of caindo(j)) expect(Math.max(...(m.geometry.getAttribute('aSolto').array as Float32Array).map(Math.abs))).toBe(0);
    // A luz da copa em massa (ARTÍSTICO) é a de quem está de pé, girada com ela.
    const local = new THREE.BufferAttribute(Float32Array.from(emPe.flatMap((v) => [v.x, v.y, v.z])), 3), massa = copa.geometry.getAttribute('aMassaT3'), alto = massaDaCopa(local), vira = new THREE.Matrix4(), fora: number[] = [];
    copa.getMatrixAt(0, vira);
    for (let i = 0; i < massa.count; i += 97) {
      const n = new THREE.Vector3().fromBufferAttribute(massa, i).transformDirection(vira);
      fora.push(Math.abs(n.y - alto.getY(i)));
      expect(massa.getW(i)).toBeCloseTo(alto.getW(i), 2);
    }
    // (em média: a caixa de uma está virada com a árvore, e a da outra não)
    expect(fora.reduce((t, f) => t + f, 0) / fora.length).toBeLessThan(0.08);
    // O lugar da instância sorteia as folhas que o outono tira: fica no pé a queda inteira, e a GPU recebe cada passo dos vértices.
    const pe = [...copa.instanceMatrix.array].slice(12, 15), pos = copa.geometry.getAttribute('position') as THREE.BufferAttribute;
    expect([pe[0], pe[2]].map(Math.fround)).toEqual([a.x, a.z].map(Math.fround));
    let mudou = 0;
    for (let n = 0, v = pos.version, antes = [...pos.array].join(); n < 400; n++) {
      j.corte.passo(q);
      if (j.cortadas.formas.length) break;
      expect([...copa.instanceMatrix.array].slice(12, 15)).toEqual(pe);
      const agora = [...pos.array].join();
      if (agora !== antes) { mudou++; expect(pos.version, `passo ${n}`).toBeGreaterThan(v); }
      [v, antes] = [pos.version, agora];
    }
    expect(mudou).toBeGreaterThan(3);
    Object.assign(j, jogoEm(s, x, z));
    derrubar(j, a = escolher(j, torta));
    for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
    // O último quadro antes da batida: a uma fração do chão, tudo já perto do que fica.
    let ultimo: THREE.Vector3[][] = [], soltos: Float32Array[] = [];
    for (let n = 0; n < 4000 && !j.cortadas.formas.length; n++) {
      ultimo = caindo(j).map(noMundo);
      soltos = caindo(j).map((m) => (m.geometry.getAttribute('aSolto').array as Float32Array).slice());
      j.corte.passo({ ...q, dt: 1 / 400 });
    }
    assentar(j);
    const deitadas = noChao(j).filter((m) => !m.name.includes('_toco')).sort((p, r) => Number(p.name.includes('Copas')) - Number(r.name.includes('Copas')));
    for (const [k, peca] of deitadas.map(noMundo).entries()) expect(longe(ultimo[k], peca)).toBeLessThan(0.12);
    for (const [k, { geometry }] of deitadas.entries()) {
      const fica = geometry.getAttribute('aSolto'), v = soltos[k];
      let pior = 0, maior = 0;
      for (let i = 0; i < fica.count; i++) { pior = Math.max(pior, Math.hypot(v[i * 4] - fica.getX(i), v[i * 4 + 1] - fica.getY(i), v[i * 4 + 2] - fica.getZ(i))); maior = Math.max(maior, Math.hypot(fica.getX(i), fica.getY(i), fica.getZ(i))); }
      expect(maior).toBeGreaterThan(0.3);
      expect(pior).toBeLessThan(0.05 * maior);
    }
    expect(medidaCortada(casa.asset!, d.tronco)).not.toBeNull();
    // No chão, o sorteio das folhas que o outono tira e o porte da nova, que segura a seca, seguem os da de pé.
    const noFim = noChao(j).find((m) => m.name.includes('Copas'))!.instanceMatrix.array;
    expect([noFim[12], noFim[14]]).toEqual([pe[0], pe[2]]);
    expect(Math.hypot(noFim[4], noFim[5], noFim[6]) / d.altura).toBeCloseTo(1, 1);
  });

  it('com várias caindo juntas, a batida de uma não refaz o que está no chão: só quando ela para', () => {
    const j = jogoEm(s, x, z), a = escolher(j), perto = [...j.cena.vegetacao.arvores].filter((o) => (o.faixaPorte ?? 0) >= 2).sort((o, p) => Math.hypot(o.x - a.x, o.z - a.z) - Math.hypot(p.x - a.x, p.z - a.z)).slice(0, 4);
    for (let k = 0; k < 9; k++) {
      for (const o of perto) j.corte.testes.golpe(golpeEm(o));
      j.corte.passo(q);
    }
    for (let k = 0; k < 40 && !j.cortadas.formas.length; k++) j.corte.passo(q);
    const quantas = new Set(caindo(j).map((m) => `${m.position.x},${m.position.z}`)).size;
    expect(quantas).toBeGreaterThan(2);
    let batidas = 0, refeitas = 0, antes = j.corte.desenho().versao;
    for (let k = 0; k < 900 && caindo(j).length; k++) {
      const malhas = caindo(j).length;
      j.corte.passo({ ...q, dt: 1 / 60 });
      const { versao } = j.corte.desenho(), bateu = j.corte.baques().length;
      batidas += bateu;
      if (versao !== antes) { refeitas++; expect(caindo(j).length, 'refez sem nenhuma parar').toBeLessThan(malhas); }
      antes = versao;
    }
    expect(batidas).toBeGreaterThan(1);
    expect(refeitas).toBeGreaterThan(1);
  });

  it('bate, balança e assenta sem salto nem entrar no chão, e a troca pela que fica deitada não se vê; o fogo só relê a flora quando ela para', () => {
    const j = jogoEm(s, x, z), a = escolher(j), dt = 1 / 60;
    derrubar(j, a);
    for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
    const { versao } = j.corte.desenho();
    while (!j.cortadas.formas.length) j.corte.passo({ ...q, dt: 1 / 240 });
    const fica = caindo(j).map(noMundo), chao = fica.map((m) => m.map((v) => v.y - j.leito(v.x, v.z))), toco = j.palco.getObjectByName('corte:no-chao'), contato = j.cortadas.formas, foto = j.corte.guardar();
    let antes = fica, t = 0, maior = 0, fundo = 0, batidas = j.corte.baques().length;
    const naTela = (): number[] => caindo(j).map((m) => (m.geometry.getAttribute('position') as THREE.BufferAttribute).version);
    for (; caindo(j).length; t += dt) {
      pedidosSombra.tudo = '';
      const enviada = naTela();
      j.corte.passo({ ...q, dt });
      batidas += j.corte.baques().length;
      if (!caindo(j).length) break;
      naTela().forEach((v, k) => expect(v).toBeGreaterThan(enviada[k]));
      // Nem no toque: nada aparece nem some.
      expect(j.corte.desenho().versao).toBe(versao);
      expect(j.palco.getObjectByName('corte:no-chao')).toBe(toco);
      const agora = caindo(j).map(noMundo);
      for (const [k, m] of agora.entries()) {
        expect(longe(m, antes[k]), `${t} s`).toBeLessThan(0.15);
        maior = Math.max(maior, longe(m, fica[k]));
        // Nenhum ponto que fica acima do chão entra nele (a folha rente à lombada, uns centímetros).
        if (Math.round(t / dt) % 6 === 0) m.forEach((v, i) => { if (chao[k][i] > 0) fundo = Math.max(fundo, j.leito(v.x, v.z) - v.y); });
      }
      antes = agora;
    }
    expect(batidas).toBe(1);
    expect(j.corte.desenho().versao).toBe(versao + 1);
    expect(maior).toBeGreaterThan(0.08);
    expect(fundo).toBeLessThan(0.1);
    const fim = noChao(j).filter((m) => !m.name.includes('_toco')).sort((p, r) => Number(p.name.includes('Copas')) - Number(r.name.includes('Copas'))).map(noMundo);
    for (const [k, peca] of fim.entries()) expect(longe(antes[k], peca)).toBeLessThan(0.004);
    // Do toque em diante o contato e o save não mudam.
    expect([j.cortadas.formas === contato, j.corte.guardar() === foto]).toEqual([true, true]);
    pedidosSombra.tudo = '';
    for (let n = 0; n < 30; n++) j.corte.passo(q);
    expect(pedidosSombra.tudo).toBe('');
  });

  it('no meio do balanço: a troca de janela a deixa seguir, o save a traz parada, e a cratera ou a janela sem ela a leva', () => {
    const j = jogoEm(s, x, z), a = escolher(j), comTudo = j.cena.vegetacao;
    derrubar(j, a);
    for (let n = 0; n < 400 && !j.cortadas.formas.length; n++) j.corte.passo(q);
    for (let n = 0; n < 9; n++) j.corte.passo(q);
    const volta = jogoEm(s, x, z, j.corte.guardar());
    volta.corte.passo(q);
    expect([caindo(volta).length, noChao(volta).length, volta.corte.baques().length]).toEqual([0, 3, 0]);
    Object.assign(j.janela, { mundo: {} });
    j.cena.vegetacao = { ...comTudo, arvores: [...comTudo.arvores] };
    j.corte.passo(q);
    expect([caindo(j).length, noChao(j).length, j.cortadas.formas.length]).toEqual([2, 1, 1]);
    j.cena.vegetacao = { ...comTudo, arvores: comTudo.arvores.filter((o) => o !== a) };
    j.corte.passo(q);
    expect([caindo(j).length, noChao(j).length, j.cortadas.formas.length]).toEqual([0, 0, 0]);
    j.cena.vegetacao = comTudo;
    j.corte.passo(q);
    expect([caindo(j).length, noChao(j).length, j.corte.baques().length]).toEqual([0, 3, 0]);
  });

  it('volta do save e da troca de janela como estava: deitada, com toco, tronco e sem tombar de novo', () => {
    const antes = jogoEm(s, x, z), a = escolher(antes);
    derrubar(antes, a);
    assentar(antes);
    const foto = (j: Cena): number[] => noChao(j).flatMap((m) => [...m.instanceMatrix.array]);
    const depois = jogoEm(s, x, z, antes.corte.guardar());
    // Quem pergunta antes do primeiro quadro já tem a resposta do save.
    expect(depois.corte.dePe(depois.cena.vegetacao.arvores)).not.toContain(a);
    expect(depois.corte.passo(q)).toBe(false);
    expect(caindo(depois)).toHaveLength(0);
    expect(depois.tiradas).toEqual([antes.lugar(a)]);
    expect(foto(depois).length).toBe(48);
    foto(depois).forEach((v, i) => expect(v).toBeCloseTo(foto(antes)[i], 2));
    expect(depois.corte.guardar()).toBe(antes.corte.guardar());
    // Outra janela com a mesma árvore: o bloqueio dela sai de novo, e o desenho é o mesmo.
    Object.assign(depois.janela, { mundo: {} });
    depois.cena.vegetacao = { ...depois.cena.vegetacao, arvores: [...depois.cena.vegetacao.arvores] };
    depois.corte.passo(q);
    expect(depois.tiradas).toHaveLength(2);
    expect(noChao(depois)).toHaveLength(3);
    // O relevo que muda refaz o que está deitado.
    const grupo = depois.palco.getObjectByName('corte:no-chao');
    depois.corte.mudou.relevo();
    depois.corte.passo(q);
    expect(depois.palco.getObjectByName('corte:no-chao')).not.toBe(grupo);
    expect(noChao(depois)).toHaveLength(3);
    // A janela sem ela não desenha nada, e a cratera que a leva também leva o tronco e o toco.
    depois.cena.vegetacao.arvores.splice(depois.cena.vegetacao.arvores.indexOf(a), 1);
    depois.corte.mudou.relevo();
    depois.corte.passo(q);
    expect(noChao(depois)).toHaveLength(0);
    expect(depois.cortadas.colisores).toHaveLength(0);
  });
});

it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: a que o fogo já tinha queimado cai sem copa e carbonizada, e volta assim do save', (s, x, z) => {
  const j = jogoEm(s, x, z), a = escolher(j), cor = (c: Cena): number => { const k = new THREE.Color(); noChao(c).find((m) => !m.name.includes('_toco'))!.getColorAt(0, k); return k.r + k.g + k.b; };
  const viva = jogoEm(s, x, z), copaNoBaque = new Map<Cena, boolean[]>([[viva, []], [j, []]]);
  for (const c of [viva, j]) {
    if (c === j) j.queimadas.add(j.lugar(a));
    derrubar(c, a);
    for (let n = 0; n < 900 && (caindo(c).length || !c.cortadas.formas.length); n++) {
      c.corte.passo(q);
      copaNoBaque.get(c)!.push(...c.corte.baques().map((b) => !!b.copa));
      if (c === j) expect(caindo(c).length).toBeLessThan(2);
    }
  }
  expect([noChao(viva).length, noChao(j).length]).toEqual([3, 2]);
  expect([!!viva.cortadas.formas[0].copa, !!j.cortadas.formas[0].copa]).toEqual([true, false]);
  expect([...copaNoBaque.values()]).toEqual([[true], [false]]);
  expect(cor(j)).toBeLessThan(0.4 * cor(viva));
  const volta = jogoEm(s, x, z, j.corte.guardar());
  volta.corte.passo(q);
  // A que veio do save já estava no chão: não bate de novo.
  expect(volta.corte.baques()).toHaveLength(0);
  expect(noChao(volta)).toHaveLength(2);
  expect(cor(volta)).toBeCloseTo(cor(j), 5);
});

it('a bétula guarda o desenho da casca branca no toco, na queda e no chão; as outras não levam nada a mais', () => {
  let betulas = 0;
  for (const [s, x, z] of JANELAS_4_SEMENTES) {
    const j = jogoEm(s, x, z), dentro = j.cena.vegetacao.arvores.filter((a) => a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68), de = (a: ArvoreMapa): string => arvoreDesenhada(casa.asset!, a, s, j.leito)!.tronco;
    for (const a of [dentro.find((o) => de(o).startsWith('Troncos_Betula')), dentro.find((o) => !de(o).startsWith('Troncos_Betula'))]) {
      if (!a) continue;
      const branca = de(a).startsWith('Troncos_Betula');
      betulas += Number(branca);
      derrubar(j, a);
      for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
      const tem = (m: THREE.Mesh): boolean => m.geometry.hasAttribute('aCasca');
      expect(tem(caindo(j).find((m) => m.name.includes('Troncos_'))!)).toBe(branca);
      assentar(j);
      const dela = noChao(j).filter((o) => String(o.userData.malha).endsWith(de(a)));
      expect(dela.map(tem)).toEqual([branca, branca]);
    }
  }
  expect(betulas).toBeGreaterThan(0);
});

it('a que deita na água entra no que a correnteza contorna', () => {
  let testadas = 0;
  for (const [s, x, z] of JANELAS_4_SEMENTES) {
    const j = jogoEm(s, x, z), molha = (a: ArvoreMapa, r: number, d: number): boolean => aguaFixaEm(a.x + Math.cos(r) * d, a.z + Math.sin(r) * d, s) != null;
    const achadas = j.cena.vegetacao.arvores.filter((a) => a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68 && (a.faixaPorte ?? 0) >= 2).flatMap((a) => [0, 1, 2, 3, 4, 5].filter((r) => molha(a, r, 2) && molha(a, r, 3)).slice(0, 1).map((r) => ({ a, r }))).slice(0, 2);
    for (const { a, r } of achadas) {
      const antes = j.cortadas.naAgua.length;
      for (let n = 0; n < 9 && !j.corte.derrubadas().some((d) => d.x === a.x && d.z === a.z); n++) { j.corte.testes.golpe(golpeEm(a, r)); j.corte.passo(q); }
      for (let n = 0; n < 400 && (caindo(j).length || n < 8); n++) j.corte.passo(q);
      testadas++;
      expect(j.cortadas.naAgua.length, `${s}: ${a.x},${a.z}`).toBeGreaterThan(antes);
    }
  }
  expect(testadas).toBeGreaterThan(1);
});

it('o golpe só no mato não refaz o que está deitado, e a que tomba segue caindo enquanto outras são cortadas', () => {
  const [s, x, z] = JANELAS_4_SEMENTES[0], j = jogoEm(s, x, z), a = escolher(j);
  derrubar(j, a);
  for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
  const finas = j.cena.vegetacao.arvores.filter((o) => o !== a && o.faixaPorte === 0 && o.x > x + 12 && o.x < x + 68 && o.z > z + 12 && o.z < z + 68).slice(0, 4), pose = (): string => caindo(j)[0].instanceMatrix.array.join();
  for (const f of finas) j.corte.testes.golpe(golpeEm(f));
  for (let k = 0; k < 3; k++) {
    const antes = pose();
    expect(j.corte.passo(q)).toBe(true);
    expect(pose()).not.toBe(antes);
  }
  for (let n = 0; n < 900 && (caindo(j).length || j.cortadas.formas.length < 2 || n < 300); n++) j.corte.passo(q);
  const grupo = j.palco.getObjectByName('corte:no-chao'), { formas, colisores, naAgua } = j.cortadas, { versao } = j.corte.desenho();

  j.corte.testes.golpe({ x0: x + 2, z0: z + 2, x1: x + 3, z1: z + 2, meia: 0.1, forca: 1 });
  j.corte.passo(q);

  expect(j.cortadas.rocado(x + 2.5, z + 2)).toBe(true);
  expect(j.palco.getObjectByName('corte:no-chao')).toBe(grupo);
  // Listas novas fariam o contato e a água se refazerem a cada pulo.
  expect([j.cortadas.formas === formas, j.cortadas.colisores === colisores, j.cortadas.naAgua === naAgua]).toEqual([true, true, true]);
  // E o golpe onde o mato já saiu não muda nada.
  expect(j.corte.desenho().versao).toBe(versao + 1);
  j.corte.testes.golpe({ x0: x + 2, z0: z + 2, x1: x + 3, z1: z + 2, meia: 0.1, forca: 1 });
  j.corte.passo(q);
  expect(j.corte.desenho().versao).toBe(versao + 1);
});

it('a entalhada que não levou golpe guarda a malha quando outra cai, o chão muda ou a janela troca, e a solta quando sai', () => {
  const [s, x, z] = JANELAS_4_SEMENTES[0], j = jogoEm(s, x, z), dentro = j.cena.vegetacao.arvores.filter((a) => a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68);
  const grossa = dentro.find((a) => (a.faixaPorte ?? 0) >= 2)!, fina = dentro.find((a) => a.faixaPorte === 0 && Math.hypot(a.x - grossa.x, a.z - grossa.z) > 6)!;
  j.corte.testes.golpe(golpeEm(grossa));
  expect(j.corte.passo(q)).toBe(false);
  const geo = (): THREE.BufferGeometry => (j.palco.children.filter((o) => o.name === 'corte:entalhada')[0].children[0] as THREE.InstancedMesh).geometry, malha = geo().getAttribute('position'), igual = (): void => expect(geo().getAttribute('position')).toBe(malha);
  derrubar(j, fina);
  for (let k = 0; k < 6 && !caindo(j).length; k++) j.corte.passo(q);
  expect(caindo(j)).toHaveLength(2);
  igual();
  j.corte.mudou.relevo();
  j.corte.passo(q);
  igual();
  const todas = j.cena.vegetacao.arvores;
  j.cena.vegetacao.arvores = [...todas];
  j.corte.passo(q);
  igual();
  const solta = vi.spyOn(geo(), 'dispose');
  j.cena.vegetacao.arvores = todas.filter((a) => a !== grossa);
  j.corte.passo(q);
  expect(j.palco.getObjectByName('corte:entalhada')).toBeUndefined();
  expect(solta).toHaveBeenCalled();
  j.cena.vegetacao.arvores = todas;
  j.corte.passo(q);
  expect([...geo().getAttribute('position').array]).toEqual([...malha.array]);
});

it('o golpe do teste sai à frente dela, corta o mato e deixa a pedra; várias árvores caem uma por quadro', () => {
  const [s, x, z] = JANELAS_4_SEMENTES[0], j = jogoEm(s, x, z);
  j.corte.passo(q);
  j.corte.testes.golpe();
  expect([j.corte.rocado(x + 1.5, z + 0.1), j.corte.rocado(x + 1.5, z + 2)]).toEqual([true, false]);
  j.corte.passo(q);
  expect(j.cortadas.rocado(x + 1.5, z + 0.1)).toBe(true);
  const finas = j.cena.vegetacao.arvores.filter((a) => a.faixaPorte === 0 && a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68).slice(0, 3);
  for (const a of finas) expect(j.corte.testes.golpe(golpeEm(a))).toBeGreaterThan(0);
  const caiu = Array.from({ length: 12 }, () => j.corte.passo(q));
  expect(caiu.slice(0, 3)).toEqual([true, true, true]);
  for (let n = 0; n < 600 && (caindo(j).length || j.cortadas.formas.length < 3); n++) j.corte.passo(q);
  expect(j.corte.derrubadas()).toHaveLength(3);
  expect(j.cortadas.formas).toHaveLength(3);
});

// O botão de ⚙ dos golpes: a pequena, a média e a grande são na medida de quem joga, e ela aparece virada para a árvore.
it.each(JANELAS_4_SEMENTES)('o teste acha a pequena, a média e a grande na medida do animal; semente %i, janela %i,%i', (s, x, z) => {
  const j = jogoEm(s, x, z), { leva_kg, maximo_kg } = golpesDe('lobo').carrega!, kg = (n: number): number => j.corte.testes.aoLado(x + 40, z + 40, n)?.kg ?? NaN;
  const dele = [0, 1, 2].map(kg);
  // O peso inteiro nunca é menor que o sentido pelo pé.
  expect(dele[2]).toBeGreaterThan(maximo_kg);
  expect(dele[1]).toBeGreaterThan(leva_kg);
  expect(dele[0]).toBeLessThan(dele[1]);
  const t = j.corte.testes.aoLado(x + 40, z + 40, 1)!, d = Math.hypot(t.a.x - t.x, t.a.z - t.z);
  expect((t.olha.x * (t.a.x - t.x) + t.olha.y * (t.a.z - t.z)) / d).toBeCloseTo(1, 5);
  j.corte.derrubar(t.a, t.olha.x, t.olha.y);
  expect(j.corte.passo(q)).toBe(true);
  j.quem.animal = 'bisao';
  expect(kg(1)).toBeGreaterThan(dele[1]);
});

describe.each(JANELAS_4_SEMENTES)('o bote corta: semente %i, janela %i,%i', (s, x, z) => {
  /** Ela de verdade, num chão plano com os troncos da janela. */
  function comEla() {
    const j = jogoEm(s, x, z), { arvores } = j.cena.vegetacao, celulas = Array.from({ length: 80 }, () => ','.repeat(80)), corpo = new Corpo(acoesJson as unknown as Defs);
    const m = Mundo.criar({ celula_px: 32, celulas, subsolo: [], objetos: arvores.map((a) => ({ tipo: 'arvore', celula: [Math.floor(a.x - x), Math.floor(a.z - z)] as [number, number] })) }, terrenosJson as unknown as Terrenos);
    colisoresDe(m).definir('arvores', colisoresDasArvores(arvores, { x, y: z }, 32, CONTATO_DADOS.raio_arvore_m));
    const noMundoDela = (p: { x: number; y: number }) => ({ x: p.x / 32 + x, z: p.y / 32 + z });
    /** Um quadro, com o corte no lugar dele: as árvores que levaram golpe nele. */
    const quadro = (): string[] => {
      const antes = [j.batidas.length, j.semCopa.length, j.tiradas.length];
      corpo.passo(1 / 60, m, []);
      const eventos = corpo.drenarEventos();
      j.corte.bote({ corpo, eventos, impactos: [], crateras: [] });
      j.corte.passo({ ...q, dt: 1 / 60 });
      m.removerArvores(j.tiradas.slice(antes[2]).map((l) => l.split(',').map(Number)).map(([px, pz]) => ({ x: Math.floor(px - x), y: Math.floor(pz - z) })));
      return [...j.batidas.slice(antes[0]).map((b) => j.lugar((b as [unknown, ArvoreMapa])[1])), ...j.semCopa.slice(antes[1])];
    };
    return { j, corpo, arvores, noMundoDela, quadro, pular: () => corpo.comandar({ acao: 'pular' }, m, []) };
  }

  it('acerta uma vez o que há no voo e o tronco que a para, e nada às costas dela nem além', () => {
    const { j, corpo, arvores, noMundoDela, quadro, pular } = comEla(), r = new Rng(s), raio = (a: ArvoreMapa): number => raioDoTroncoEmPe(a.porte, CONTATO_DADOS.raio_arvore_m);
    let paradas = 0, passou = 0, curtos = 0;
    for (const alvo of arvores.filter((a) => a.x > x + 10 && a.x < x + 70 && a.z > z + 10 && a.z < z + 70).slice(0, 40)) for (const [longe, torto] of [[raio(alvo) + 0.25, 0.1], [2.5, -0.1], [1.5, Math.asin((raio(alvo) + 0.3) / 1.5)]]) {
      if (j.corte.derrubadas().some((d) => d.x === alvo.x && d.z === alvo.z)) continue;
      const rumo = r.range(0, 6.283), pe = { x: alvo.x - Math.cos(rumo) * longe, z: alvo.z - Math.sin(rumo) * longe }, dePe = [...j.corte.dePe(arvores)];
      if (dePe.some((a) => Math.hypot(a.x - pe.x, a.z - pe.z) < raio(a) + 0.2)) continue;
      corpo.cancelarRota();
      corpo.pos = { x: (pe.x - x) * 32, y: (pe.z - z) * 32 };
      corpo.olhar = { x: Math.cos(rumo + torto), y: Math.sin(rumo + torto) };
      // (até passar a pausa do bote anterior)
      for (let n = 0; n < 40; n++) quadro();
      const olhar = { ...corpo.olhar };
      expect(pular()).toBe('ok: bote');
      const pegas: string[] = [];
      for (let n = 0; n < 60 && (n === 0 || corpo.noAr()); n++) pegas.push(...quadro());
      const de = noMundoDela(corpo._boteDe), ate = noMundoDela(corpo._boteAte), vai = Math.hypot(ate.x - de.x, ate.z - de.z);
      const e = vai > 0.05 ? { x: (ate.x - de.x) / vai, z: (ate.z - de.z) / vai } : { x: olhar.x, z: olhar.y };
      expect(new Set(pegas).size).toBe(pegas.length);
      // Ao longo do voo e para o lado, de cada tronco que estava de pé.
      const lugar = dePe.map((a) => ({ a, l: j.lugar(a), ao: (a.x - de.x) * e.x + (a.z - de.z) * e.z, lado: Math.abs((a.z - de.z) * e.x - (a.x - de.x) * e.z), r: raio(a) }));
      for (const t of lugar) {
        const noVoo = t.ao > 0.3 && t.ao < vai && t.lado < t.r + 0.39, longeDele = t.ao < 0.3 - t.r - 0.41 || t.ao > vai + t.r + 0.91 || t.lado > t.r + 0.41;
        if (noVoo) { passou++; expect(pegas, `no voo, a ${t.ao} m`).toContain(t.l); }
        if (longeDele) expect(pegas, `fora dele: ${t.ao}, ${t.lado}`).not.toContain(t.l);
      }
      if (vai * 32 < corpo.comprimentoBote() - 4) {
        const [parou] = [...lugar].sort((a, b) => Math.hypot(a.a.x - ate.x, a.a.z - ate.z) - a.r - Math.hypot(b.a.x - ate.x, b.a.z - ate.z) + b.r);
        expect(pegas, 'o tronco que a parou').toContain(parou.l);
        paradas++;
        if (vai < 0.05) curtos++;
      }
      // O mato sai por célula: quase todo o chão do voo, a partir de um passo à frente dela.
      const chao = Array.from({ length: 20 }, (_, k) => 0.5 + ((vai - 0.5) * k) / 19).map((d) => j.corte.rocado(de.x + e.x * d, de.z + e.z * d));
      if (vai > 1) expect(chao.filter(Boolean).length).toBeGreaterThan(12);
    }
    expect(paradas).toBeGreaterThan(20);
    expect(curtos).toBeGreaterThan(3);
    // (as que ela deixa de lado, rente)
    expect(passou).toBeGreaterThan(0);
  });

  it('o segundo pulo, passada a pausa, dá o segundo golpe; o automático não corta', () => {
    const { j, corpo, quadro, pular } = comEla();
    corpo.pos = { x: 40 * 32, y: 40 * 32 };
    corpo._iniciarPulo();
    for (let n = 0; n < 60; n++) quadro();
    expect(j.corte.desenho().mato.size).toBe(0);
    const golpes: number[] = [];
    let versao = JSON.stringify([...j.corte.desenho().mato]);
    pular();
    for (let n = 0; n < 180; n++) {
      if (n === 12) expect(pular()).toBe('recusado: pausa do pulo');
      if (n === 80) expect(pular()).toBe('ok: bote');
      quadro();
      const agora = JSON.stringify([...j.corte.desenho().mato]);
      if (agora !== versao) golpes.push(n);
      versao = agora;
    }
    expect(golpes).toHaveLength(2);
    expect(golpes[0]).toBe(0);
  });
});

it('o golpe guardado para o quadro seguinte ainda derruba a árvore na janela que trocou no meio', () => {
  const [s, x, z] = JANELAS_4_SEMENTES[0], j = jogoEm(s, x, z), L = j.cena.vegetacao.arvores;
  const fina = L.find((a) => a.faixaPorte === 0 && a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68 && !L.some((o) => o !== a && Math.hypot(o.x - a.x, o.z - a.z) < 3))!;
  j.corte.passo(q);
  const px = (p: { x: number; z: number }) => ({ x: (p.x - x) * 32, y: (p.z - z) * 32 }), de = px({ x: fina.x - 1, z: fina.z });
  // Sem o elemento, o mesmo bote não corta.
  j.elemento.ligado = false;
  j.corte.bote({ corpo: { _boteDe: de, _boteAte: px({ x: fina.x - 0.5, z: fina.z }), olhar: { x: 1, y: 0 } } as Corpo, eventos: ['pulo:on', 'bote:on'], impactos: [], crateras: [] });
  expect([j.corte.passo(q), j.corte.derrubadas()]).toEqual([false, []]);
  j.elemento.ligado = true;
  j.corte.bote({ corpo: { _boteDe: de, _boteAte: px({ x: fina.x - 0.5, z: fina.z }), olhar: { x: 1, y: 0 } } as Corpo, eventos: ['pulo:on', 'bote:on'], impactos: [], crateras: [] });
  Object.assign(j.janela, { mundo: {} });
  j.cena.vegetacao = { ...j.cena.vegetacao, arvores: j.cena.vegetacao.arvores.map((a) => ({ ...a })) };
  expect(j.corte.passo(q)).toBe(true);
  expect(j.corte.derrubadas()).toEqual([expect.objectContaining({ x: fina.x, z: fina.z })]);
});

it('a árvore de fruto que cai deixa os que já estavam no chão', () => {
  const [s, x, z] = JANELAS_4_SEMENTES[0], j = jogoEm(s, x, z), a = escolher(j), pontos: number[] = [];
  pontosDoFruto({ especie: 'macieira', ancoras: Array.from({ length: 30 }, (_, i) => [Math.cos(i) * 2, 3, Math.sin(i) * 2]), x: a.x, z: a.z, y: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, pontos);
  const [{ malha }] = criarCamadasFruto(Float32Array.from(pontos), new THREE.MeshBasicMaterial(), null);
  new THREE.Group().add(malha);
  atualizarFrutos(fenologiaDe('macieira')!.queda + 0.02);
  derrubar(j, a);
  queimarFrutos(new Map([[`${Math.floor(a.x)},${Math.floor(a.z)}`, { copa: 0, arbusto: 1 }]]));
  expect(malha.count).toBeGreaterThan(0);
  queimarFrutos(new Map());
});

describe.each(JANELAS_4_SEMENTES)('a que um corpo derruba: semente %i, janela %i,%i', (s, x, z) => {
  it('cai para o lado em que está dele, sem passar por ele, mais depressa que só pelo peso; levada dali, fica só o toco', () => {
    const j = jogoEm(s, x, z), { raio_m, alto_m } = medidasDe('bisao').empurra!.derruba;
    const finas = j.cena.vegetacao.arvores.filter((a) => { const t = a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68 && j.corte.tronco(a); return t && t.raio <= raio_m && t.altura <= alto_m; });
    expect(finas.length).toBeGreaterThan(5);
    for (const [k, lado] of [[0, 1], [1, -1]] as const) {
      const a = finas[k * 3];
      // Ele vem do oeste, com ela um pouco para um dos lados.
      Object.assign(j.corpo, { x: (a.x - 1 - x) * 32, y: (a.z - 0.1 * lado - z) * 32 });
      j.corte.derrubar(a, 1, 0);
      expect(j.corte.passo(q)).toBe(true);
      expect(j.corte.tronco(a)).toBeNull();
      let quadros = 0;
      while (j.corte.baques().length === 0 && quadros++ < 90) j.corte.passo(q);
      expect(quadros * DT, 'a queda (s)').toBeLessThan(1.5);
      const [b] = j.corte.baques();
      expect(b.x1 - b.x).toBeGreaterThan(0.3 * Math.hypot(b.x1 - b.x, b.z1 - b.z));
      expect(Math.sign(b.z1 - b.z)).toBe(lado);
    }
    for (let n = 0; n < 300; n++) j.corte.passo(q);
    const [it] = j.corte.deitados(), tocos = (): number => j.cortadas.colisores.filter((c) => c.ax === c.bx && c.az === c.bz).length, antes = tocos(), versao = j.corte.desenho().versao;
    expect([j.corte.deitados().length, j.cortadas.formas.length]).toEqual([2, 2]);
    expect(j.corte.levar(it)!.itens.length, 'o que se desenha dela').toBeGreaterThan(0);
    j.corte.passo(q);
    expect([j.corte.deitados().length, j.cortadas.formas.length, tocos()]).toEqual([1, 1, antes]);
    expect(j.corte.deitados()).not.toContain(it);
    expect(j.corte.desenho().versao).toBeGreaterThan(versao);
    expect(j.corte.levar({ x: x + 1, z: z + 1 })).toBeNull();
    // O lugar novo vai no save: ela não volta para cima do toco, e o que se desenha é o mesmo.
    const [fora] = j.corte.levadas()!, lugar = { x: it.x + 3.25, y: it.y - 0.5, z: it.z - 2.5, giro: 1.25, sobe: 0.125 };
    fora.onde.lugar = lugar;
    const k = jogoEm(s, x, z, j.corte.guardar()!);
    k.corte.passo(q);
    const [volta] = k.corte.levadas()!;
    expect(k.corte.levadas()).toHaveLength(1);
    for (const [qual, v] of Object.entries(lugar)) expect(volta.onde.lugar[qual as keyof typeof lugar], qual).toBeCloseTo(v, 2);
    expect([volta.de.malha, volta.itens.map((i) => i.malha)]).toEqual([fora.de.malha, fora.itens.map((i) => i.malha)]);
    expect(volta.de.corte).toBeCloseTo(fora.de.corte!, 2);
    expect(k.corte.deitados()).toHaveLength(1);
    expect(k.cortadas.colisores.filter((c) => c.ax === c.bx && c.az === c.bz)).toHaveLength(antes);
  });
});

it('o golpe do bote vai na linha do voo, olhe ela para onde for, e passa meio metro do pouso; colada no tronco, vai para onde ela olha', () => {
  const [s, x, z] = JANELAS_4_SEMENTES[0], a = escolher(jogoEm(s, x, z)), r = raioDoTroncoEmPe(a.porte, CONTATO_DADOS.raio_arvore_m), px = (p: { x: number; z: number }) => ({ x: (p.x - x) * 32, y: (p.z - z) * 32 }), rumo = 0.9;
  /** Um bote que sai a `longe` m do tronco, no rumo dele, e voa `vai` m: de que lado veio o golpe que o atingiu (rad), ou `null`. */
  const bote = (longe: number, vai: number, olha: number): number | null => {
    const em = (d: number) => ({ x: a.x - Math.cos(rumo) * d, z: a.z - Math.sin(rumo) * d }), de = em(longe), j = jogoEm(s, x, z);
    j.corte.bote({ corpo: { _boteDe: px(de), _boteAte: px(em(longe - vai)), olhar: { x: Math.cos(olha), y: Math.sin(olha) } } as Corpo, eventos: ['pulo:on', 'bote:on'], impactos: [], crateras: [] });
    expect(j.corte.passo(q)).toBe(false);
    const [vem, qual] = (j.batidas[0] ?? []) as [{ x: number; z: number }?, ArvoreMapa?];
    if (qual) expect([qual.x, qual.z]).toEqual([a.x, a.z]);
    return vem ? Math.atan2(vem.z - de.z, vem.x - de.x) : null;
  };
  // (o voo que só treme, para trás, não dá rumo)
  expect(bote(r + 0.25, -0.01, rumo + 0.2)).toBeCloseTo(rumo + 0.2, 3);
  expect(bote(2.5, 1, rumo + 2)).toBeNull();
  expect(bote(1 + 0.5 + 0.4 + r + 0.05, 1, rumo)).toBeNull();
  expect(bote(1 + 0.5 + 0.4 + r - 0.05, 1, rumo + 2)).toBeCloseTo(rumo, 3);
});
