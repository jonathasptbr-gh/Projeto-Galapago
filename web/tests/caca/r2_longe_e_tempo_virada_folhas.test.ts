import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Particulas } from '../../src/particulas_view';
import { Tempo } from '../../src/sim/tempo';
import { Clima } from '../../src/sim/clima';
import { fracaoDoAno } from '../../src/sim/frutos';
import { PADRAO, paletaDoAno } from '../../src/sim/folhagem';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import particulasJson from '../../../dados/particulas.json';
const DIA = 86400;
const hex = (r: number, g: number, b: number) => '#' + new THREE.Color(r, g, b).getHexString();

function virada(diaInicio: number) {
  const scene = new THREE.Scene();
  const p = new Particulas(scene, particulasJson as never);
  p.definirModo('ligado'); p.definirCopas([{ x: 0, z: 0, raio: 2, topo: 6, chao: 0 }]);
  const folhas = scene.getObjectByName('particulas_folhas') as THREE.Points;
  const tempo = new Tempo(calendario as never, { segundos: (diaInicio - 0.2) * DIA });
  const clima = new Clima(climaJson as never); clima.forcar('ensolarado');
  const foco = new THREE.Vector3(), luz = new THREE.Color(1, 1, 1);
  const cor = folhas.geometry.getAttribute('aCor') as THREE.BufferAttribute;
  const linhas: Record<string, unknown>[] = []; const dt = 1 / 30;
  const copa = (f: number) => (paletaDoAno as any)(PADRAO.estacoes, f);
  let k = 0, corAnt = '', trocouNoQuadro = 0;
  const marcos = [-60, -1, 0.05, 5, 60, 386, 772, 7 * 386];
  let prox = 0;
  for (let t = -0.2 * 386; prox < marcos.length; t += dt, k++) {
    tempo.avancar(dt); const e = tempo.estado(); const c = clima.atualizar(e);
    p.atualizar(dt, e, c, foco, { x: 1, y: 0, forca: 0.3 }, luz);
    const h = hex(cor.getX(0), cor.getY(0), cor.getZ(0));
    if (h !== corAnt && corAnt) trocouNoQuadro++;
    corAnt = h;
    if (t >= marcos[prox]) { prox++; linhas.push({ 's reais desde a virada': +t.toFixed(1), 'folhas no ar (por árvore coberta)': folhas.visible ? folhas.geometry.drawRange.count : 0, 'cor da folha 0': h, 'peso da estação nova na copa': +(e.posicaoEstacao - Math.floor(e.posicaoEstacao - 1e-9)).toFixed(3) }); }
  }
  return { linhas, trocouNoQuadro };
}
it('as folhas que caem viram com a copa, não à meia-noite', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  for (const [n, d] of [['verão → outono', 56], ['outono → inverno', 84]] as const) { const r = virada(d); console.log(n, 'trocas de cor num quadro:', r.trocouNoQuadro); console.table(r.linhas); }
  const o = virada(56).linhas;
  // 1 dia depois da virada a copa ainda é ~96 % verão; a folha devia seguir a mesma rampa
  expect(o[5]['cor da folha 0']).toBe(o[0]['cor da folha 0']);
});
