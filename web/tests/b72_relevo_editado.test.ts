import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { copasParaParticulas, gerarVegetacaoDaJanela, limparCrateraDaJanela, origemDoSelo, seloMoveArvore } from '../src/mundo_chunks';
import type { ContextoCena } from '../src/sim/cenario_vivo';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { SELO_RELEVO, aplicarEdicoes, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { Microfauna, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';

/** B72: depois de uma cratera ou de um aterro, o que vivia na árvore e no chão acompanha o relevo. */

const parada: JogadorMicro = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false };
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };

interface Copa { x: number; z: number; raio: number; topo: number }
/** Uma mata em grade de 4 m; `copas` é a lista viva, como a do jogo. */
function mata() {
  const copas: Copa[] = [];
  for (let i = -8; i <= 8; i++) for (let k = -8; k <= 8; k++) copas.push({ x: i * 4 + 0.3, z: k * 4 + 0.3, raio: 2, topo: 3 });
  const m: MundoMicro = {
    prof: () => 0, bioma: () => 'floresta', junco: () => null,
    copa: (x, z, raio) => copas.filter((c) => Math.hypot(c.x - x, c.z - z) <= raio)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null,
  };
  return { copas, m };
}
const passaros = (mf: Microfauna): Bicho[] => [...mf.bichos.values()].filter((b) => b.esp === 'passaro');

describe('B72 — o pássaro e a árvore que sai ou muda de altura', () => {
  it.each([42, 7, 1234, 9001])('semente %i: ninguém volta a pousar no ar; quem estava lá voa', (semente) => {
    const { copas, m } = mata();
    const mf = new Microfauna(semente);
    mf.refazer(0, 0, m, ctx);
    const noAlto = passaros(mf).filter((b) => b.casaY !== null);
    expect(noAlto.length).toBeGreaterThan(0);
    copas.length = 0;
    mf.copasMudaram(m);
    for (const b of noAlto) expect(b.estado).toBe('fugindo');
    for (let t = 0; t < 120; t += 0.1) {
      mf.passo(0.1, parada, ctx, m, null);
      for (const b of passaros(mf)) expect(b.poleiroY).toBeNull();
    }
    expect(passaros(mf).some((b) => noAlto.some((a) => a.id === b.id) && !b.fora)).toBe(true);
  });

  it('a árvore que subiu com o aterro leva o poleiro; a que ficou não muda nada', () => {
    const { copas, m } = mata();
    const mf = new Microfauna(42);
    mf.refazer(0, 0, m, ctx);
    const noAlto = passaros(mf).filter((b) => b.casaY !== null);
    const [b] = noAlto;
    copas.find((c) => c.x === b.arvore!.x && c.z === b.arvore!.z)!.topo = 3.8;
    mf.copasMudaram(m);
    expect([b.casaY, b.poleiroY, b.estado]).toEqual([3.8, 3.8, 'livre']);
    for (const o of noAlto.slice(1)) if (o.arvore!.x !== b.arvore!.x || o.arvore!.z !== b.arvore!.z) expect([o.casaY, o.poleiroY, o.estado]).toEqual([3, 3, 'livre']);
  });

  it('voltando de um susto para a árvore que saiu, pousa no chão', () => {
    const { copas, m } = mata();
    const mf = new Microfauna(42);
    mf.refazer(0, 0, m, ctx);
    const b = passaros(mf).find((q) => q.casaY !== null)!;
    mf.abalo({ tipo: 'pouso', x: b.x + 1, z: b.z }, { ...parada, x: 90 }, ctx, m, []);
    for (let t = 0; t < 200 && !(b.trajeto && b.trajeto.paraY !== null); t += 0.05) mf.passo(0.05, { ...parada, x: b.casaX + 20, z: b.casaZ }, ctx, m, null);
    expect(b.trajeto?.paraY).toBe(3);
    copas.length = 0;
    mf.copasMudaram(m);
    expect(b.trajeto?.paraY).toBeNull();
  });
});

describe('B72 — a folha cai até o chão novo', () => {
  it.each([42, 7, 1234])('semente %i: o selo que mexe no pé de uma árvore pede as copas de novo, com a altura nova', (semente) => {
    const [ox, oz] = origemDoSelo(semente);
    const mapa = gerarJanela(ox, oz, semente);
    const veg = gerarVegetacaoDaJanela(mapa);
    const copas = () => copasParaParticulas(veg, (x, z) => alturaVisivel(mapa, x, z));
    const antes = copas();
    // Uma árvore no seco, para o chão visível ser o leito.
    const alvo = veg.arvores.find((a) => mapa.celulas[Math.floor(a.z - oz)]?.[Math.floor(a.x - ox)] !== '~' && a.x > ox + 12 && a.z > oz + 12)!;
    const aterro: EdicaoRelevo = { x: alvo.x + 1, z: alvo.z, ...SELO_RELEVO.aterro };
    aplicarEdicoes(mapa.relevo!, [aterro]);
    expect(seloMoveArvore(veg, aterro)).toBe(true);
    const de = (l: typeof antes) => l.find((c) => c.x === alvo.x && c.z === alvo.z)!;
    expect(de(copas()).chao - de(antes).chao).toBeGreaterThan(0.2);
    expect(de(copas()).topo - de(antes).topo).toBeCloseTo(de(copas()).chao - de(antes).chao, 6);
    // Longe de toda árvore, nada é refeito.
    expect(seloMoveArvore(veg, { ...aterro, x: ox - 500 })).toBe(false);
    // A cratera que só rebaixa a borda da árvore também conta, mesmo sem tirar nenhuma.
    const cratera: EdicaoRelevo = { x: alvo.x + 2.6, z: alvo.z, ...SELO_RELEVO.cratera };
    const n = veg.arvores.length;
    if (limparCrateraDaJanela(mapa, veg, null, [cratera]) === 0) expect(veg.arvores.length).toBe(n);
    expect(veg.arvores.includes(alvo)).toBe(true);
    expect(seloMoveArvore(veg, cratera)).toBe(true);
  });
});

describe('B72 — o main leva o relevo editado a quem depende dele', () => {
  it('a lista nova de copas chega ao pássaro; o selo refaz as copas e diz à flor onde foi', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const trecho = (de: string, ate: string): string => main.slice(main.indexOf(de), main.indexOf(ate));
    expect(trecho('function definirCopasJunto(', 'function garantirCenarioVivo(')).toMatch(/\n  microfauna\?\.sim\.copasMudaram\(/);
    const editar = trecho('function editarRelevo(', 'function criarCoordenador(');
    const antesDoCorte = editar.indexOf('const copasVelhas = seloMoveArvore(veg, selo);');
    expect(antesDoCorte).toBeGreaterThan(0);
    expect(editar.indexOf('limparCrateraDaJanela(m, veg')).toBeGreaterThan(antesDoCorte);
    expect(editar).toMatch(/\n  if \(copasVelhas\) definirCopasJunto\(copasParaParticulas\(veg, /);
    expect(editar).toMatch(/\n  cenarioVivo\?\.chaoMudou\(\{ x: selo\.x, z: selo\.z, raio: selo\.raio/);
  });
});

describe('B72 — a flor desce com a cratera no mesmo quadro', () => {
  it.each([3, 11, 42].flatMap((s) => [[s, 1], [s, 2]]))('semente %i, selos no quadro %i: nenhuma fica no ar, e só as dali são relidas', (semente, selos) => {
    let cavou = false, lidas = 0;
    const selo = { x: 0, z: 0, raio: 4 };
    const perto = (x: number, z: number): boolean => Math.hypot(x - selo.x, z - selo.z) < selo.raio;
    const m: MundoCenaView = {
      prof: () => 0, bioma: () => 'planicie', junco: () => null, tronco: () => null, grama: () => 1,
      altura: (x, z) => { lidas++; return cavou && perto(x, z) ? -1 : 0; },
    };
    const c: ContextoCena = { posicao: 0, noite: false };
    const cena = new THREE.Scene();
    // Orçamento zero: uma planta por quadro, o pior aparelho.
    const v = criarCenarioVivoView(cena, semente, undefined, { orcamentoMs: 0 });
    v.antecipar(0, 0, c.posicao, m);
    // Na mancha mais perto dela.
    Object.assign(selo, { x: v.sim.plantas[0].x, z: v.sim.plantas[0].z });
    const ras = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh;
    const noAr = (): number => {
      let n = 0;
      for (let i = 0; i < ras.count; i++) {
        const [x, y, z] = [12, 13, 14].map((k) => ras.instanceMatrix.array[i * 16 + k]);
        if (perto(x, z) && y > 0) n++;
      }
      return n;
    };
    expect(noAr()).toBeGreaterThan(0);
    const total = v.sim.plantas.length;
    cavou = true;
    lidas = 0;
    // Dois selos no mesmo quadro: o segundo, longe, não atrasa o primeiro.
    v.chaoMudou({ ...selo });
    if (selos > 1) v.chaoMudou({ x: selo.x + 400, z: selo.z, raio: 4 });
    v.quadro(1 / 60, parada, c, m, []);
    expect(noAr()).toBe(0);
    expect(lidas).toBeLessThan(total / 2);
    // Selo e, antes do quadro, a troca de janela: a lista inteira segue repartida (AC19).
    lidas = 0;
    v.chaoMudou({ ...selo });
    v.janelaMudou({ antes: [-200, -200], agora: [800, 800], largura: 400, altura: 400 });
    v.quadro(1 / 60, parada, c, m, []);
    expect(lidas).toBeLessThan(total / 2);
  });
});
