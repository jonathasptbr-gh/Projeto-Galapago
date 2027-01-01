/** A cobra: a forma, o corpo que segue a cabeça, e por onde ela passa. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import DADOS from '../../dados/corpos.json';
import ACOES from '../../dados/acoes.json';
import AUDIO from '../../dados/audio.json';
import INTERAGIR from '../../dados/interagir.json';
import { atualizarFluidezAgua, luzAgua } from '../src/agua_relevo_view';
import { CENTRO_DO_CORPO, RAIO_DO_CORPO } from '../src/agua_reflexo_corpo';
import type { Movimento } from '../src/corpos/ator';
import { avancarRastroAgua, criarRastroAgua, MAX_EPICENTROS_AGUA, type EpicentroAgua, type HistoricoRastro } from '../src/sim/agua_fluidez';
import { balancarBracos, criarRastroNaTela, rastroNaTela, suavizarBracos } from '../src/sim/agua_rastro';
import { AtorDeFio, type Cabeca } from '../src/corpos/ator_fio';
import { COBRA } from '../src/corpos/cobra';
import type { Animal } from '../src/sim/animal';
import { criarComandos } from '../src/sim/comandos';
import { colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import { PASSAGEM_VIDA, Passagem } from '../src/sim/passagem';
import { CORPO_INTEIRO, type PataNoChao } from '../src/sim/pegadas';
import { BatidaPassada } from '../src/sim/som';
import { chaoEmVolta } from './apoio/janela_do_jogo';

const D = DADOS.cobra, DT = 1 / 60, V = (): THREE.Vector3 => new THREE.Vector3();
const GOMOS = Object.keys(COBRA.juntas).filter((n) => /^c\d/.test(n)), CAUDA = GOMOS[GOMOS.length - 1];
const nova = (): AtorDeFio => new AtorDeFio('cobra', COBRA, D);

function pele({ corpo: c }: AtorDeFio): THREE.Vector3[] {
  c.root.updateMatrixWorld(true);
  c.malha.skeleton.update();
  return Array.from({ length: c.triangulos * 3 }, (_, i) => c.malha.getVertexPosition(i, V()).applyMatrix4(c.malha.matrixWorld));
}

interface Pede { trote?: boolean; gira?: number; aperto?: number; come?: { quanto: number; alto: number } }
/** Um quadro, como o sistema o conta ao desenho: a raiz já no lugar e virada para onde ela vai. */
function quadro(a: AtorDeFio, q: Partial<Movimento> & Pede = {}): PataNoChao[] {
  const andou = q.andou ?? 0, r = a.root, rumo = (r.userData.rumo = ((r.userData.rumo as number | undefined) ?? 0) + (q.gira ?? 0) * andou);
  r.position.x += Math.cos(rumo) * andou * (q.recua ? -1 : 1);
  r.position.z += Math.sin(rumo) * andou * (q.recua ? -1 : 1);
  r.position.y = q.ar ?? 0;
  r.rotation.y = Math.PI / 2 - rumo;
  return a.mover({
    dt: DT, andando: andou > 0, andou, vel: andou / DT, recua: false, noPlano: 1, noChao: !q.ar, nada: false, salto: null, voo: null, ar: 0, surgiu: false, chaoEm: () => 0, folga: () => q.aperto ?? 1,
    em: { x: r.position.x, z: r.position.z }, rumo, chao: { acima: 0, x: 0, z: 0 } as never, ...q,
    corpo: { fazendo: () => (q.come ? { oque: 'comer', ...q.come, noAlto: false } : null), trotando: () => !!q.trote } as never,
  });
}
const anda = (a: AtorDeFio, metros: number, vel: number, q: Parameters<typeof quadro>[1] = {}): PataNoChao[] => Array.from({ length: Math.round(metros / vel / DT) }, () => quadro(a, { ...q, andou: vel * DT })).flat();

describe('a cobra', () => {
  it('é uma malha só, de poucos triângulos, com cor em todo tom, e cada vértice preso a uma junta', () => {
    const a = nova(), malhas: THREE.Object3D[] = [];
    a.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) malhas.push(o); });
    expect(malhas).toHaveLength(1);
    expect(a.corpo.triangulos).toBeLessThan(2500);
    const { skinIndex, skinWeight, color } = a.corpo.malha.geometry.attributes, n = a.corpo.malha.skeleton.bones.length;
    for (let v = 0; v < skinIndex.count; v++) {
      expect(Math.max(skinIndex.getX(v), skinIndex.getY(v))).toBeLessThan(n);
      expect(skinWeight.getX(v) + skinWeight.getY(v)).toBeCloseTo(1, 5);
      expect(Number.isFinite(color.getX(v) + color.getY(v) + color.getZ(v))).toBe(true);
    }
  });

  it('é comprida e fina: mais de vinte e cinco vezes a grossura dela', () => {
    const a = nova(), grossa = Math.max(...GOMOS.map((c) => { const { skinIndex } = a.corpo.malha.geometry.attributes, n = a.corpo.malha.skeleton.bones.indexOf(a.corpo.juntas[c] as never); return Math.max(...pele(a).filter((_, i) => skinIndex.getX(i) === n).map((p) => a.corpo.juntas[c].worldToLocal(p).x)); })) * 2;
    expect(COBRA.longo / grossa).toBeGreaterThan(25);
  });

  it('a cabeça é a da jiboia: mais larga atrás, na articulação da mandíbula, focinho largo e rombudo, e pouco mais larga que o corpo', () => {
    const a = nova(), { skinIndex } = a.corpo.malha.geometry.attributes, ossos = a.corpo.malha.skeleton.bones;
    anda(a, 4, 1);
    for (let i = 0; i < 60; i++) quadro(a);
    const { cabeca, c1 } = a.corpo.juntas, dela = pele(a).filter((_, i) => ossos[skinIndex.getX(i)] === cabeca).map((p) => cabeca.worldToLocal(p));
    const tamanho = Math.max(...dela.map((p) => p.z)) / 0.282;
    for (const p of dela) p.z /= tamanho;
    const larga = (de: number, ate: number): number => Math.max(...dela.filter((p) => p.z >= de && p.z <= ate).map((p) => Math.abs(p.x)));
    const atras = larga(-0.1, 0.0), meio = larga(0.08, 0.13), ponta = larga(0.24, 0.29);
    expect(atras).toBeGreaterThan(meio * 1.15);
    expect(meio).toBeGreaterThan(ponta * 1.2);
    expect(ponta).toBeGreaterThan(atras * 0.5);
    // Na ponta mesmo, ela ainda é larga: acaba quase reta.
    expect(larga(0.275, 0.3)).toBeGreaterThan(atras * 0.34);
    // Cheia, e não achatada: quase tão alta quanto larga, atrás e no focinho, e a bochecha sobe a prumo.
    const entre = (de: number, ate: number): THREE.Vector3[] => dela.filter((p) => p.z >= de && p.z <= ate), alta = (de: number, ate: number): number => Math.max(...entre(de, ate).map((p) => p.y)) - Math.min(...entre(de, ate).map((p) => p.y));
    expect(alta(-0.05, 0.06)).toBeGreaterThan(atras * 2 * 0.7);
    expect(Math.max(...entre(-0.05, 0.02).filter((p) => p.y > 0.06 * tamanho).map((p) => Math.abs(p.x)))).toBeGreaterThan(atras * 0.8);
    // E é só um pouco mais larga que o pescoço e que o mais grosso do corpo (operador).
    const grossura = (gomo: THREE.Object3D): number => Math.max(...pele(a).filter((_, i) => ossos[skinIndex.getX(i)] === gomo).map((p) => Math.abs(gomo.worldToLocal(p).x)));
    expect(atras / grossura(c1)).toBeGreaterThan(1.2);
    expect(atras / grossura(c1)).toBeLessThan(1.5);
    expect(atras / Math.max(...GOMOS.map((c) => grossura(a.corpo.juntas[c])))).toBeLessThan(1.2);
  });

  it('a nuca entra no pescoço, sem degrau, com ele reto ou dobrado para os lados e para baixo', () => {
    const a = nova(), { skinIndex, skinWeight } = a.corpo.malha.geometry.attributes, ossos = a.corpo.malha.skeleton.bones, { cabeca, c0 } = a.corpo.juntas;
    // O fim da cabeça: o que dela já é só do primeiro gomo.
    const fim = Array.from({ length: skinIndex.count }, (_, i) => i).filter((i) => ossos[skinIndex.getX(i)] === cabeca && ossos[skinIndex.getY(i)] === c0 && skinWeight.getY(i) > 0.99);
    expect(fim.length).toBeGreaterThan(20);
    for (let q = 0; q < 90; q++) {
      quadro(a, { andou: DT, gira: Math.sin(q / 15) * 2 });
      const p = pele(a);
      for (const i of fim) { const { x, y } = c0.worldToLocal(p[i]); expect(Math.hypot(x / 1.08, y)).toBeLessThan(0.063); }
    }
  });

  it('o queixo não entra no chão, parada, andando nem correndo', () => {
    const a = nova(), baixo = (oque: string): void => { expect(Math.min(...pele(a).map((v) => v.y)), oque).toBeGreaterThan(-0.005); };
    for (const [oque, vel, trote] of [['andando', 1, false], ['correndo', 3.4, true]] as const) { anda(a, 4, vel, { trote }); baixo(oque); }
    for (let i = 0; i < 90; i++) { quadro(a); if (i % 10 === 9) baixo('parada'); }
  });

  it.each([[1, false], [3.4, true]])('a %s m/s cada gomo vai por onde a cabeça passou, sem furar o chão', (vel, trote) => {
    const a = nova(), rastro: THREE.Vector3[] = [];
    for (let i = 0; i < 9 / vel / DT; i++) {
      quadro(a, { andou: vel * DT, trote, gira: Math.sin(i / 40) * 1.5 });
      rastro.push(a.root.position.clone());
    }
    const larga = D.ondas[trote ? 'correr' : 'andar'].larga_m * D.escala;
    for (const c of GOMOS) {
      const p = a.corpo.juntas[c].getWorldPosition(V());
      expect(Math.min(...rastro.map((r) => Math.hypot(r.x - p.x, r.z - p.z))), c).toBeLessThan(larga + 0.06);
    }
    expect(Math.min(...pele(a).map((p) => p.y))).toBeGreaterThan(-0.02);
  });

  it('parada o corpo não escorrega; apertada, a onda se estreita; e quem surge noutro lugar já vem estendida nele', () => {
    const a = nova();
    anda(a, 5, 1);
    const onde = (): THREE.Vector3[] => GOMOS.slice(2).map((c) => a.corpo.juntas[c].getWorldPosition(V()));
    for (let i = 0; i < 60; i++) quadro(a);
    const antes = onde();
    for (let i = 0; i < 120; i++) quadro(a);
    onde().forEach((p, i) => expect(p.distanceTo(antes[i])).toBeLessThan(1e-4));
    const fora = (): number => { const r = a.root.position; return Math.max(...onde().map((p) => Math.abs(p.z - r.z))); };
    expect(fora()).toBeGreaterThan(0.12);
    anda(a, 9, 1, { aperto: 0.02 });
    expect(fora()).toBeLessThan(0.04);
    a.root.position.x += 30;
    quadro(a, { surgiu: true });
    for (const p of onde()) expect(p.distanceTo(a.root.position)).toBeLessThan(COBRA.longo * D.escala + 0.3);
  });

  it('de um quadro ao outro nada salta: andar, correr, pular, cair, nadar, comer e parar', () => {
    const a = nova();
    anda(a, 3, 1);
    let antes = pele(a), pior = 0;
    const passo = (q: Parameters<typeof quadro>[1] & object): void => {
      const de = a.root.position.clone();
      quadro(a, q);
      const agora = pele(a), andou = a.root.position.distanceTo(de);
      pior = Math.max(pior, ...agora.map((p, i) => p.distanceTo(antes[i]) - 1.6 * andou));
      antes = agora;
    };
    for (let i = 0; i < 40; i++) passo({ andou: DT });
    for (let i = 0; i < 40; i++) passo({ andou: 3.4 * DT, trote: true, gira: 1 });
    for (let u = 0; u < 1; u += 0.04) passo({ andou: 3.4 * DT, trote: true, salto: u, ar: (ACOES.pular.altura / 32) * 4 * u * (1 - u), noChao: false });
    for (let i = 0; i < 40; i++) passo({});
    for (let i = 0; i < 48; i++) passo({ come: { quanto: (i % 24) / 24, alto: 0.3 } });
    for (let i = 0; i < 40; i++) passo({ andou: DT, nada: true, noChao: false });
    for (let i = 0; i < 30; i++) passo({});
    // O mais depressa é a queda do que o pulo deixou no ar.
    expect(pior).toBeLessThan(0.12);
  });

  it.each([0, 0.05, 0.1, 0.3, 0.6])('comendo a %s m de altura, a boca aberta chega lá e não entra no chão', (alto) => {
    const a = nova();
    anda(a, 3, 1);
    let perto = Infinity, abre = 0;
    for (let i = 1; i <= 24; i++) {
      quadro(a, { come: { quanto: i / 24, alto } });
      expect(Math.min(...pele(a).map((p) => p.y))).toBeGreaterThan(0);
      a.root.updateMatrixWorld(true);
      // A comida fica entre os lábios: no chão é o queixo que a alcança, e no alto, o crânio.
      for (const j of ['cabeca', 'queixo']) perto = Math.min(perto, Math.abs(a.corpo.juntas[j].localToWorld(new THREE.Vector3(0, -0.01, 0.15)).y - alto));
      abre = Math.max(abre, a.corpo.juntas.queixo.rotation.x);
    }
    expect(perto).toBeLessThan(0.08);
    expect(abre).toBeGreaterThan(0.4);
  });

  it('girando no lugar, e comendo o que está atrás, a cabeça não dá a volta num quadro', () => {
    for (const sentido of [1, -1]) {
      const a = nova(), frente = (): THREE.Vector3 => a.corpo.juntas.cabeca.getWorldDirection(V());
      anda(a, 6, 1);
      a.root.updateMatrixWorld(true);
      let antes = frente();
      for (let i = 0; i < 240; i++) {
        a.root.userData.rumo = ((a.root.userData.rumo as number | undefined) ?? 0) + sentido * 3 * (Math.PI / 180);
        quadro(a, i > 120 ? { come: { quanto: (i % 24) / 24, alto: 0.05 } } : {});
        a.root.updateMatrixWorld(true);
        const agora = frente(), rumo = a.root.userData.rumo as number;
        expect(agora.angleTo(antes)).toBeLessThan(0.16);
        const noPlano = Math.hypot(agora.x, agora.z);
        expect((agora.x * Math.cos(rumo) + agora.z * Math.sin(rumo)) / noPlano).toBeGreaterThan(0.8);
        antes = agora;
      }
    }
  });

  it('o que passou no ar, no pulo ou na queda da cachoeira, cai no chão atrás dela', () => {
    const a = nova();
    anda(a, 6, 1);
    for (let u = 1; u > 0; u -= 0.03) quadro(a, { andou: 3.4 * DT, trote: true, salto: 1 - u, ar: 6 * u, noChao: false });
    for (let i = 0; i < 150; i++) quadro(a);
    expect(Math.max(...pele(a).map((p) => p.y))).toBeLessThan(0.5);
  });

  it('a 60, 30, 20 e 10 quadros por segundo o sulco é seguido', () => {
    for (const fps of [60, 30, 20, 10]) {
      const a = nova(), marcas: PataNoChao[] = [];
      quadro(a);
      for (let m = 0; m < 6; m += 5.8 / fps) marcas.push(...quadro(a, { dt: 1 / fps, andou: 5.8 / fps, trote: true }));
      expect(marcas.length).toBeGreaterThan(50);
      for (let i = 1; i < marcas.length; i++) expect(Math.hypot(marcas[i].x - marcas[i - 1].x, marcas[i].z - marcas[i - 1].z), `${fps}`).toBeLessThan(D.marca.tamanho_m * 0.8);
    }
  });

  it('deixa um sulco seguido na lama, nenhum no ar, e o som é o do deslizar: parada e no ar, nenhum', () => {
    const a = nova(), marcas = anda(a, 4, 1);
    for (const m of marcas) expect(m.pata).toBe(CORPO_INTEIRO);
    for (let i = 1; i < marcas.length; i++) expect(Math.hypot(marcas[i].x - marcas[i - 1].x, marcas[i].z - marcas[i - 1].z)).toBeLessThan(D.marca.tamanho_m * 0.8);
    expect(anda(a, 1, 1, { ar: 0.3, salto: 0.5 })).toHaveLength(0);
    const ouve = (q: Parameters<typeof quadro>[1]): number => {
      const b = nova(), batida = new BatidaPassada();
      let n = 0;
      for (let i = 0; i < 360; i++) { quadro(b, q); const p = b.passo(); if (batida.quadro(p?.clipe ?? null, p?.fase ?? 0, AUDIO.passos.batidas)) n++; }
      return n;
    };
    expect(ouve({ andou: DT })).toBeGreaterThan(3);
    expect(ouve({ andou: DT, nada: true, noChao: false })).toBeGreaterThan(3);
    expect(ouve({})).toBe(0);
    expect(ouve({ andou: DT, ar: 0.3, salto: 0.5 })).toBe(0);
  });

  it('o reflexo na água contém o corpo inteiro, enrolada ou reta', () => {
    for (const gira of [0, 0.8, 2.2]) {
      const a = nova(), centro = V();
      anda(a, 6, 1, { nada: true, noChao: false, gira });
      const p = pele(a), c = a.comprimento();
      a.meio.getWorldPosition(centro).y += CENTRO_DO_CORPO * c;
      expect(Math.max(...p.map((v) => v.distanceTo(centro))), `gira ${gira}`).toBeLessThan(RAIO_DO_CORPO * c);
    }
  });

  it.each([[1.4, 0], [4.8, 0], [1.4, 0.5]])('nadando a %s m/s (curva %s), o V balança um pouco com a cabeça, no mesmo lado e na mesma hora', (vel, gira) => {
    const a = nova();
    let reto = criarRastroAgua(), h: HistoricoRastro = reto, t = 0;
    const meios: number[] = [];
    for (let i = 0; i < 5 * 60; i++) {
      quadro(a, { andou: vel * DT, nada: true, noChao: false, gira });
      const { x, z } = a.root.position, rumo = a.root.userData.rumo as number;
      const da = { x, z, tempo: (t += DT), profundidade: 0.8, dirX: Math.cos(rumo), dirZ: Math.sin(rumo), porte: D.medidas.porte };
      reto = avancarRastroAgua(reto, da);
      h = avancarRastroAgua(h, { ...da, balanco: a.balanco() });
      if (i < 200) continue;
      const no = (r: HistoricoRastro) => { const v = rastroNaTela(r.epicentros, r.ponta ?? null, t, MAX_EPICENTROS_AGUA, criarRastroNaTela()); suavizarBracos(v); balancarBracos(v); return v; };
      const sem = no(reto), com = no(h), k = (com.n - 1) * 4, cabeca = a.corpo.juntas.cabeca.getWorldPosition(V());
      expect(com.n).toBe(sem.n);
      // O V inteiro vai para o lado: os dois braços juntos, na ponta o mesmo tanto que a cabeça, e em nenhum lugar mais que ela.
      for (let j = 0; j < com.n * 4; j += 2) expect(com.pontos[j] - sem.pontos[j]).toBeCloseTo(com.pontos[(j ^ 2)] - sem.pontos[(j ^ 2)], 5);
      expect(com.pontos[k] - sem.pontos[k]).toBeCloseTo(cabeca.x - x, 5);
      expect(com.pontos[k + 1] - sem.pontos[k + 1]).toBeCloseTo(cabeca.z - z, 5);
      for (let j = 0; j < com.n; j++) meios.push(Math.hypot(com.pontos[j * 4] - sem.pontos[j * 4], com.pontos[j * 4 + 1] - sem.pontos[j * 4 + 1]));
    }
    expect(Math.max(...meios)).toBeGreaterThan(0.035);
    expect(Math.max(...meios)).toBeLessThan(0.08);
  });

  it('no jogo, o V que vai à tela balança, a caixa dele o contém, e o anel do peixe na mesma vaga fica no lugar', () => {
    const a = nova(), passo = 0.02;
    let h = criarRastroAgua(), t = 0;
    for (let i = 0; i < 240; i++) {
      quadro(a, { andou: 1.4 * passo, dt: passo, nada: true, noChao: false });
      h = avancarRastroAgua(h, { x: a.root.position.x, z: a.root.position.z, tempo: (t += passo), profundidade: 0.8, dirX: 1, dirZ: 0, porte: D.medidas.porte, balanco: a.balanco() });
    }
    const noShader = (epicentros: HistoricoRastro['epicentros'], ponta = h.ponta): number[] => {
      atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], tempo: t, epicentros, ponta });
      return luzAgua.uAguaEpicentros.value.slice(0, luzAgua.uAguaEpicentrosN.value).flatMap((v) => v.toArray());
    };
    const sem = ({ balanco: _, ...e }: EpicentroAgua): EpicentroAgua => e;
    const reto = noShader(h.epicentros.map(sem), sem(h.ponta!)), caixaReta = luzAgua.uAguaBracosCaixa.value.z, com = noShader(h.epicentros), caixa = luzAgua.uAguaBracosCaixa.value.z;
    const foi = com.filter((_, i) => i % 2).map((z, i) => z - reto[i * 2 + 1]), maior = Math.max(...foi.map(Math.abs));
    expect(Math.max(...foi)).toBeGreaterThan(0.03);
    expect(Math.min(...foi)).toBeLessThan(-0.03);
    expect(caixa - caixaReta).toBeGreaterThanOrEqual(maior - 1e-6);
    // Entre dois quadros longos, o passo nasce no balanço do instante dele.
    const meio = avancarRastroAgua(avancarRastroAgua(criarRastroAgua(), { x: 0, z: 0, tempo: 1, profundidade: 0.8, balanco: { x: 0, z: 0 } }), { x: 0.7, z: 0, tempo: 1.1, profundidade: 0.8, balanco: { x: 0, z: 0.1 } });
    expect(meio.epicentros.filter((e) => e.tipo === 'passo').map((e) => e.balanco!.z)).toEqual([expect.closeTo(0.05), expect.closeTo(0.1)]);
    const peixe: EpicentroAgua = { x: 3, z: 4, t0: t - 0.2, forca: 1, tipo: 'acao', dx: 0, dz: 0 };
    expect(noShader([...h.epicentros, peixe]).slice(0, 2)).toEqual([3, 4]);
  });

  it('a fruta que ela come fica na boca, e não além do focinho', () => {
    const fruta = INTERAGIR.corpos.cobra.comer.boca_m * D.medidas.porte, a = nova();
    expect(fruta).toBeLessThan(a.adiante());
    expect(fruta).toBeGreaterThan(a.adiante() * 0.5);
    anda(a, 3, 1);
    a.root.updateMatrixWorld(true);
    const { cabeca } = a.corpo.juntas, { skinIndex } = a.corpo.malha.geometry.attributes, ossos = a.corpo.malha.skeleton.bones;
    expect(Math.max(...pele(a).filter((_, i) => ossos[skinIndex.getX(i)] === cabeca).map((p) => p.x)) - a.root.position.x).toBeCloseTo(a.adiante(), 1);
  });

  it('recomeçada (a troca de animal), o corpo nasce de novo onde ela está', () => {
    const a = nova();
    anda(a, 3, 1);
    a.recomecar();
    a.root.position.set(50, 0, 50);
    quadro(a);
    expect(a.corpo.juntas[CAUDA].getWorldPosition(V()).distanceTo(a.root.position)).toBeLessThan(COBRA.longo * D.escala + 0.3);
  });

  it('a forma deitada numa linha reta é contínua: nenhum gomo se separa do vizinho', () => {
    const a = nova(), c: Cabeca = { ergue: 0.5, baixa: 0, vira: 0, abre: 0, lingua: 0 };
    a.corpo.aplicar(COBRA.deitar([[0, 0, 0], [0, 0, -COBRA.longo]], c));
    a.root.updateMatrixWorld(true);
    const p = GOMOS.map((c) => a.corpo.juntas[c].getWorldPosition(V()));
    for (let i = 1; i < p.length; i++) expect(p[i].distanceTo(p[i - 1])).toBeLessThan((COBRA.longo / GOMOS.length) * D.escala * 1.5);
  });
});

describe('a passagem dela no mato', () => {
  it('fica aberta ao longo do corpo, e só se fecha depois que a cauda sai', () => {
    const a = nova(), mato = new Passagem();
    let t = 0;
    const quadros = (n: number, andou: number): void => { for (let i = 0; i < n; i++) { quadro(a, { andou }); const p = a.root.position; mato.atualizar((t += DT), p.x, p.z, true, D.medidas.abre, a.deitado()); } };
    const aberta = (x: number, z: number): boolean => { for (let i = 0; i < mato.dados.length; i += 4) if (mato.dados[i + 3] > 0 && mato.dados[i + 2] < DT * 2 && Math.hypot(mato.dados[i] - x, mato.dados[i + 1] - z) < 0.3) return true; return false; };
    quadros(300, DT);
    const aqui = { x: a.root.position.x, z: a.root.position.z };
    quadros(Math.round(PASSAGEM_VIDA * 3 / DT), 0);
    for (const c of GOMOS.slice(1, -1)) { const p = a.corpo.juntas[c].getWorldPosition(V()); expect(aberta(p.x, p.z), c).toBe(true); }
    // A cabeça sai: ali o corpo ainda passa.
    quadros(90, DT);
    expect(aberta(aqui.x, aqui.z)).toBe(true);
    // A cauda também: fecha.
    quadros(300, DT);
    expect(aberta(aqui.x, aqui.z)).toBe(false);
  });

  it.each([[1, false], [3.4, true]])('a %s m/s, ao lado do corpo que passa o mato abre e fica aberto, sem piscar', (vel, trote) => {
    const a = nova(), mato = new Passagem(), ao = Array.from({ length: 60 }, (_, i) => ({ x: 12 + i * 0.02, z: 0.06 + (i % 5) * 0.02, sobe: false, extremo: 0, vezes: 0 }));
    for (let i = 0; i < 22 / vel / DT; i++) {
      quadro(a, { andou: vel * DT, trote });
      mato.atualizar(i * DT, a.root.position.x, a.root.position.z, true, D.medidas.abre, a.deitado());
      // A cauda passou: o que balança daí em diante é a mola do mato.
      if (a.corpo.juntas[CAUDA].getWorldPosition(V()).x > 11.8) break;
      for (const l of ao) {
        const k = Math.hypot(...mato.empurraoEm(l.x, l.z));
        l.extremo = l.sobe ? Math.max(l.extremo, k) : Math.min(l.extremo, k);
        if (Math.abs(k - l.extremo) < 0.3) continue;
        // Virou: desce o que subia, ou abre de novo.
        l.sobe = !l.sobe;
        l.extremo = k;
        if (l.sobe) l.vezes++;
      }
    }
    // A cabeça abre, e o corpo logo atrás dela ainda se ajeita na onda. Daí em diante, nada mexe.
    expect(Math.max(...ao.map((l) => l.vezes))).toBeLessThanOrEqual(2);
    expect(ao.filter((l) => l.vezes === 1).length).toBeGreaterThan(ao.length / 2);
  });

  it('correndo, o rastro atrás da cauda que já não cabe na lista some fechado, e não aberto', () => {
    const a = nova(), mato = new Passagem();
    let antes: [string, number][] = [], provas = 0;
    for (let i = 0; i < 600; i++) {
      quadro(a, { andou: 3.4 * DT, trote: true });
      const p = a.root.position;
      mato.atualizar(i * DT, p.x, p.z, true, D.medidas.abre, a.deitado());
      const d = mato.dados, agora: [string, number][] = [];
      for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 0 && d[k + 2] > 0) agora.push([`${d[k].toFixed(3)},${d[k + 1].toFixed(3)}`, d[k + 2]]);
      const ficou = new Set(agora.map(([onde]) => onde));
      for (const [onde, idade] of antes) if (!ficou.has(onde)) { expect(idade).toBeGreaterThan(PASSAGEM_VIDA * 0.75); provas++; }
      antes = agora;
    }
    expect(provas).toBeGreaterThan(10);
  });
});

const novo = (animal: Animal): Corpo => { const c = new Corpo(ACOES as unknown as Defs); c.vestir(animal); return c; };
/** Anda no rumo até `ate` metros, por no máximo `s` segundos: o ponto mais longe a que chegou nele, quanto saiu dele para o lado (m) e se saiu do chão. */
function avanca(corpo: Corpo, mundo: Mundo, rumo: number, s: number, ate = Infinity): { longe: number; lado: number; pulou: boolean } {
  const c = criarComandos(() => ({ corpo, mundo, alvos: [] })), de = { ...corpo.pos }, ux = Math.cos(rumo), uy = Math.sin(rumo);
  let longe = 0, lado = 0, pulou = false;
  corpo.olhar = { x: ux, y: uy };
  for (let t = 0; t < s && longe < ate; t += DT) {
    c.dirigir({ x: ux, y: uy }, 'livre');
    corpo.passo(DT, mundo, []);
    const x = (corpo.pos.x - de.x) / mundo.celulaPx, y = (corpo.pos.y - de.y) / mundo.celulaPx;
    longe = Math.max(longe, x * ux + y * uy);
    lado = Math.max(lado, Math.abs(y * ux - x * uy));
    pulou ||= corpo.noAr();
  }
  return { longe, lado, pulou };
}
const JANELAS: readonly (readonly [number, number, number])[] = [[118, 64, 7], [-210, 340, 21], [900, -420, 99], [420, 150, 42]];

describe('por onde ela passa', () => {
  it.each(JANELAS)('por baixo do tronco caído, reto e sem pular, e o lobo só pulando ou dando a volta (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), px = mundo.celulaPx, meio = { x: 40 * px, y: 40 * px }, baixo = D.medidas.contato.passaPorCima;
    let provas = 0;
    for (const c of colisoresDe(mundo).perto(meio, meio, 45 * px)) {
      if (c.tipo !== 'tronco' || c.ponte || c.altura <= baixo) continue;
      const ao = Math.atan2(c.b.y - c.a.y, c.b.x - c.a.x) + Math.PI / 2, longe = c.raio + 0.9 * px;
      for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) for (const s of [-1, 1]) {
        const m = { x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t }, ux = Math.cos(ao) * s, uy = Math.sin(ao) * s;
        // Só onde o chão dos dois lados é livre: o resto do lugar não conta aqui.
        const livre = [-1, -0.5, 0, 0.5, 1, 1.5].every((k) => {
          const p = { x: m.x + ux * longe * k, y: m.y + uy * longe * k };
          return !mundo.bloqueio({ x: Math.floor(p.x / px), y: Math.floor(p.y / px) }, SUPERFICIE) && !colisoresDe(mundo).perto(p, p, px).some((o) => o.tipo !== 'tronco' && distanciaAoEixo(p, o) < o.raio + 0.5 * px);
        });
        if (!livre) continue;
        const vai = (animal: Animal): ReturnType<typeof avanca> => { const q = novo(animal); q.pos = { x: m.x - ux * longe, y: m.y - uy * longe }; return avanca(q, mundo, Math.atan2(uy, ux), 2, (longe / px) * 1.95); };
        const cobra = vai('cobra'), onde = `tronco em ${(m.x / px).toFixed(1)}, ${(m.y / px).toFixed(1)}`;
        expect(cobra.longe, onde).toBeGreaterThan((longe / px) * 1.9);
        expect(cobra.lado, onde).toBeLessThan(0.25);
        expect(cobra.pulou, onde).toBe(false);
        if (c.altura > 0.2) { const lobo = vai('lobo'); expect(lobo.pulou || lobo.lado > 0.25 || lobo.longe < longe / px, onde).toBe(true); }
        provas++;
      }
    }
    expect(provas).toBeGreaterThan(2);
  });

  it('pela fresta entre duas pedras em que o lobo não cabe, e a onda do corpo cabe nela', () => {
    const { mundo } = chaoEmVolta(118, 64, 7), px = mundo.celulaPx, em = { x: 40 * px, y: 40 * px };
    const pedra = (lado: number) => ({ tipo: 'pedra' as const, a: { x: em.x + 1.5 * px, y: em.y + lado * 0.72 * px }, b: { x: em.x + 1.5 * px, y: em.y + lado * 0.72 * px }, raio: 0.55 * px, altura: 1.2 });
    colisoresDe(mundo).definir('prova', [pedra(1), pedra(-1)]);
    const q = novo('cobra');
    q.pos = { ...em };
    expect(q.folga(mundo)).toBeGreaterThan(0.5);
    expect(avanca(q, mundo, 0, 3).longe).toBeGreaterThan(2.5);
    q.pos = { x: em.x + 1.5 * px, y: em.y };
    expect(q.folga(mundo)).toBeCloseTo(0.17, 2);
    const lobo = novo('lobo');
    lobo.pos = { ...em };
    const c = criarComandos(() => ({ corpo: lobo, mundo, alvos: [] }));
    for (let t = 0; t < 1.5; t += DT) { c.dirigir({ x: 1, y: 0 }, 'livre'); lobo.passo(DT, mundo, []); expect(Math.abs(lobo.pos.y - em.y) < 0.15 * px && Math.abs(lobo.pos.x - em.x - 1.5 * px) < 0.1 * px).toBe(false); }
  });
});
