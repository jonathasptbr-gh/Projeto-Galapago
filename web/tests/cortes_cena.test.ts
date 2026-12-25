import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { definirFolhagemT3 } from '../src/flora_detalhada';
import { apodrecerFrutosDoChao, arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, ligarRecorteDeFrutos, queimarFrutos } from '../src/frutos_view';
import { origemDoSelo, type CenaJanela } from '../src/mundo_chunks';
import { estadoPercurso } from '../src/percurso_cena';
import { estadoRecorte, ligarRecorteDeChunks } from '../src/recorte_chunks';
import { estadoRecorteFlora, ligarRecorteFloraNaTela } from '../src/recorte_flora';
import { ligarIndexadaNaTela } from '../src/sombra_indexada';
import { janelaDeTeste, montarCenaNode } from './apoio/cena_node';

/**
 * DS27: quem muda as malhas dos cortes, na cena de verdade e com os quatro ligados na ordem do jogo. A cada quadro a
 * lista por chunk se compara com a cena inteira, e a caixa guardada de cada chunk com a refeita.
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
  definirFolhagemT3(true);
  vi.restoreAllMocks();
});

describe('os cortes da tela na cena de verdade', () => {
  it('a cena do boot: cada chunk tem a sua lista, e parado nenhuma se refaz', () => {
    confere();
    // Os que a vista nunca tocou seguem sem lista; uma lista só para a cena se refaria poucas vezes.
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

  it('chunk refeito (cratera), qualidade trocada e janela trocada, com o descarte', async () => {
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
    definirFolhagemT3(false);
    confere();
    for (const dx of [16, 0]) {
      const j = janelaDeTeste(ox + dx, oz, SEMENTE);
      cena.atualizar(j.mapa, j.mundo, j.vegetacao);
      foco.x = ox + dx + 40;
      confere();
      cena.processarDescarte(Infinity);
      confere();
    }
  }, 60_000);
});
