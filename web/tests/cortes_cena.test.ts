import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { marcarFolhagemT3Quebrada, reiniciarFolhagemT3ParaTeste } from '../src/flora_detalhada';
import { apodrecerFrutosDoChao, arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, ligarRecorteDeFrutos, queimarFrutos } from '../src/frutos_view';
import { origemDoSelo, type CenaJanela } from '../src/mundo_chunks';
import { estadoPercurso } from '../src/percurso_cena';
import { estadoRecorte, ligarRecorteDeChunks } from '../src/recorte_chunks';
import { estadoRecorteFlora, ligarRecorteFloraNaTela } from '../src/recorte_flora';
import { OTIM } from '../src/otim';
import type { BlocosDaSombra } from '../src/sombra_tela';
import { definirBlocosDaSombra, definirSombraSoDaTela, ehDinamico, ligarSombraSoDaTela } from '../src/sombra_tela';
import { ESTADO_ESMAECER } from '../src/sombra_esmaecer';
import { ligarIndexadaNaTela } from '../src/sombra_indexada';
import { foraDaSombra } from '../src/visibilidade_etapas';
import { janelaDeTeste, montarCenaNode } from './apoio/cena_node';

/**
 * DS27: quem muda as malhas dos cortes, na cena de verdade e com os quatro ligados na ordem do jogo. A cada quadro a
 * lista por chunk se compara com a cena inteira, e a caixa guardada de cada chunk com a refeita. O passe de sombra
 * roda junto: o que ele desenha e o bloco de cada malha são os do percurso da cena inteira.
 */

const SEMENTE = 42;
const [ox, oz] = origemDoSelo(SEMENTE);
let cena: CenaJanela, scene: THREE.Scene, agora = 1000;
const cam = new THREE.PerspectiveCamera(50, 0.5, 0.5, 400), foco = { x: ox + 40, z: oz + 40 };
const atributos = Object.fromEntries(['position', 'normal', 'color', 'uv', 'instanceMatrix', 'instanceColor'].map((n) => [n, 1]));
const renderer = {
  shadowMap: { render: () => {} },
  properties: { get: () => ({ programs: new Map([[1, { getAttributes: () => atributos }]]) }) },
} as unknown as THREE.WebGLRenderer;

/** Quem o three desenharia no passe de sombra, uma vez por chamada. */
const naSombra: THREE.Object3D[] = [];
const desenhaSombra = (o: THREE.Object3D, saida: THREE.Object3D[]): void => {
  if (!o.visible) return;
  const x = o as THREE.Mesh & THREE.Line & THREE.Points;
  if ((x.isMesh || x.isLine || x.isPoints) && o.castShadow) saida.push(o);
  for (const f of o.children) desenhaSombra(f, saida);
};
const rendererSombra = {
  shadowMap: {
    enabled: true, autoUpdate: true, needsUpdate: false,
    render: (_l: THREE.Light[], c: THREE.Scene) => { naSombra.length = 0; desenhaSombra(c, naSombra); },
  },
  state: { buffers: { color: { setMask: () => {} } } },
  properties: renderer.properties,
  getContext: () => ({ FRAMEBUFFER: 0, invalidateFramebuffer: () => {} }),
  getRenderTarget: () => null,
  setRenderTarget: () => {},
} as unknown as THREE.WebGLRenderer;
const sol = new THREE.DirectionalLight(0xffffff, 1);
/** O bloco que o passe deu a cada malha. */
const candidatas = new Map<THREE.Object3D, string>();

/** O passe de sombra sem corte: sem blocos, o desenho; com eles, a malha e o bloco que o gerente recebe. */
function confereSombra(): void {
  const certas: THREE.Object3D[] = [], blocos = new Map<THREE.Object3D, string>();
  desenhaSombra(scene, certas);
  const descer = (o: THREE.Object3D, bloco: string | undefined): void => {
    if (!o.visible) return;
    const b = (o.userData.blocoSombra as string | undefined) ?? bloco;
    if ((o as THREE.Mesh).isMesh && o.castShadow && b !== undefined) blocos.set(o, b);
    for (const f of o.children) descer(f, b);
  };
  descer(scene, undefined);
  OTIM.blocosSombra = false;
  rendererSombra.shadowMap.render([sol], scene, cam);
  OTIM.blocosSombra = true;
  expect(naSombra.length).toBe(certas.length);
  expect(new Set(naSombra)).toEqual(new Set(certas));
  candidatas.clear();
  rendererSombra.shadowMap.render([sol], scene, cam);
  expect(candidatas).toEqual(blocos);
}

function quadro(giro: number): void {
  agora += 16;
  const y = cena.alturaChao(foco.x, foco.z);
  cam.position.set(foco.x + Math.sin(giro) * 12, y + 9, foco.z + Math.cos(giro) * 12);
  cam.lookAt(foco.x, y, foco.z);
  cam.updateMatrixWorld();
  scene.updateMatrixWorld();
  const p = [renderer, scene, cam, null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>;
  scene.onBeforeRender(...p);
  scene.onAfterRender(...p);
  confereSombra();
}

/** Dois quadros com a câmera parada e quatro girando: tudo confere, e a conferência rodou. */
function confere(): void {
  const antes = estadoPercurso.conferidas;
  for (const giro of [0, 0, 1.5, 3, 4.5, 0]) quadro(giro);
  expect(estadoPercurso.conferidas).toBeGreaterThanOrEqual(antes + 6 * 4);
  expect([estadoPercurso.divergencias, estadoRecorte.divergencias]).toEqual([0, 0]);
  expect(estadoRecorteFlora.instancias).toBeGreaterThan(0);
}

beforeAll(async () => {
  ({ cena } = await montarCenaNode(janelaDeTeste(ox, oz, SEMENTE), {}, true));
  let raiz: THREE.Object3D = cena.grupoConteudo;
  while (raiz.parent) raiz = raiz.parent;
  scene = raiz as THREE.Scene;
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  ligarRecorteDeChunks(renderer, scene, { camera: () => cam, chunks: () => cena.grupoChunks });
  ligarRecorteDeFrutos(scene, () => cam);
  ligarIndexadaNaTela(renderer, scene, () => cam, () => true);
  ligarRecorteFloraNaTela(renderer, scene, () => cam);
  sol.castShadow = true;
  sol.position.set(20, 40, 10);
  sol.updateMatrixWorld();
  definirSombraSoDaTela(false);
  ligarSombraSoDaTela(rendererSombra, { leitorDoMapa: () => true });
  const gerente = cena.blocosSombra;
  definirBlocosDaSombra({
    grupo: gerente.grupo,
    comecar: () => gerente.comecar(),
    candidata: (m, b) => { candidatas.set(m, b); gerente.candidata(m, b); },
    ativar: (d, i) => gerente.ativar(d, i),
    terminar: () => gerente.terminar(),
  } satisfies BlocosDaSombra);
  estadoPercurso.conferir = estadoRecorte.conferir = true;
  atualizarFrutos(0.6);
  // A flora detalhada entra nos chunks quando os arquivos dela chegam.
  await vi.waitFor(() => {
    quadro(0);
    expect(estadoRecorteFlora.instancias).toBeGreaterThan(0);
  }, { timeout: 30_000, interval: 200 });
}, 60_000);

afterAll(() => {
  estadoPercurso.conferir = estadoRecorte.conferir = false;
  reiniciarFolhagemT3ParaTeste();
  definirSombraSoDaTela(true);
  definirBlocosDaSombra(null);
  vi.restoreAllMocks();
});

describe('os cortes da tela na cena de verdade', () => {
  it('a cena do boot: cada chunk tem a sua lista, e parado nenhuma se refaz', () => {
    confere();
    // Uma lista só para a cena se refaria poucas vezes.
    expect(estadoPercurso.refeitas).toBeGreaterThan(15);
    const refeitas = estadoPercurso.refeitas;
    confere();
    expect(estadoPercurso.refeitas).toBe(refeitas);
  });

  it('estação do ano, fruto que cai, apodrece, queima e volta', () => {
    let caidos = 0;
    for (let k = 0; k < 20 && !caidos; k++) {
      atualizarFrutos(k / 20);
      confere();
      const arvore = arvoresDeFrutoPerto(foco.x, foco.z, 40);
      expect(arvore.length).toBeGreaterThan(0);
      caidos = balancarArvores(arvore, k / 20, 'corrida');
      if (!caidos) continue;
      for (let i = 0; i < 8; i++) {
        agora += 200;
        atualizarFrutos(k / 20);
        quadro(0);
      }
      apodrecerFrutosDoChao(k / 20);
      confere();
    }
    expect(caidos).toBeGreaterThan(0);
    const queimadas = new Map<string, { copa: number; arbusto: number }>();
    for (let x = 0; x < 80; x++) for (let z = 0; z < 80; z++) queimadas.set(`${ox + x},${oz + z}`, { copa: 1, arbusto: 1 });
    queimarFrutos(queimadas);
    confere();
    queimarFrutos(new Map());
    confere();
  });

  it('chunk refeito (cratera), copa que falha e janela trocada, com o descarte', async () => {
    const chunk: [number, number] = [Math.floor(foco.x / 16), Math.floor(foco.z / 16)], refeitas = estadoPercurso.refeitas;
    cena.refazerChunks([chunk]);
    for (let i = 0; i < 50 && cena.refeitosPendentes; i++) cena.processarRefeitos(Infinity);
    expect(cena.refeitosPendentes).toBe(0);
    confere();
    // Só o chunk refeito refaz a sua lista, e o divisor não obriga os outros.
    expect(estadoPercurso.refeitas).toBeGreaterThan(refeitas);
    expect(estadoPercurso.refeitas - refeitas).toBeLessThan(10);
    cena.processarDescarte(Infinity);
    confere();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    marcarFolhagemT3Quebrada('teste');
    confere();
    for (const dx of [16, 0]) {
      const j = janelaDeTeste(ox + dx, oz, SEMENTE);
      cena.atualizar(j.mapa, j.mundo, j.vegetacao);
      foco.x = ox + dx + 40;
      confere();
      // As duas metades do esmaecer: a sombra do chunk que entra e, no grupo dos fantasmas, a do que saiu.
      expect(ESTADO_ESMAECER.ativas).toBeGreaterThan(0);
      expect(ESTADO_ESMAECER.fantasmas).toBeGreaterThan(0);
      cena.processarDescarte(Infinity);
      confere();
    }
  }, 60_000);

  it('o que muda sem nada entrar nem sair: malha e grupo escondidos, e a sombra ligada e desligada numa categoria', () => {
    const cheia = candidatas.size, refeitas = estadoPercurso.refeitas;
    const devolver = foraDaSombra(scene, ['copas', 'troncos', 'plantas', 'chao']);
    confereSombra();
    expect(candidatas.size).toBeLessThan(cheia);
    devolver();
    const flora: THREE.Object3D[] = [];
    scene.traverse((o) => { if (o.name === 'flora_detalhada') flora.push(o); });
    flora[0].visible = false;
    flora[1].children[0].visible = false;
    confereSombra();
    expect(candidatas.size).toBeLessThan(cheia);
    flora[0].visible = flora[1].children[0].visible = true;
    confereSombra();
    expect(candidatas.size).toBe(cheia);
    expect(estadoPercurso.refeitas).toBe(refeitas);
  });

  it('quem projeta dentro de quem projeta, e o ramo que se mexe: uma vez cada, com qualquer um deles sem sombra', () => {
    const malha = (): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
      m.castShadow = true;
      return m;
    };
    const [avo, pai, filho, pelo, garra] = [malha(), malha(), malha(), malha(), malha()];
    const lobo = new THREE.Group(), chunk = cena.grupoChunks.children[0];
    lobo.userData.sombraDinamica = true;
    lobo.add(pelo.add(garra));
    pai.add(new THREE.Group().add(filho, lobo));
    chunk.add(avo.add(pai));
    expect(ehDinamico(lobo)).toBe(true);
    const todas = [avo, pai, filho, pelo, garra];
    for (let k = 0; k < 32; k++) {
      todas.forEach((m, i) => { m.castShadow = (k >> i & 1) === 0; });
      confereSombra();
      expect(naSombra.filter((o) => todas.includes(o as THREE.Mesh))).toHaveLength(todas.filter((m) => m.castShadow).length);
    }
    for (const m of todas) m.castShadow = true;
    // Troca de pai: o ancestral e o bloco são os do lugar novo.
    scene.add(pai);
    confereSombra();
    expect(candidatas.has(filho)).toBe(false);
    cena.grupoChunks.children[1].add(filho);
    confereSombra();
    expect(candidatas.get(filho)).toBe(cena.grupoChunks.children[1].userData.blocoSombra);
    for (const m of todas) m.removeFromParent();
    confereSombra();
  });
});
