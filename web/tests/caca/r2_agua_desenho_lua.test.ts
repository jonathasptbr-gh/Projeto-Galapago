import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Ceu } from '../../src/ceu_view';
import { lerEstilo } from '../../src/estilo';
import { criarNuvens } from '../../src/nuvens';
import type { World } from '../../src/world';
import { Tempo } from '../../src/sim/tempo';
import { Clima } from '../../src/sim/clima';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import estiloJson from '../../../dados/estilo.json';
/** Relógio 1×, 60 fps, um ano no plano do dia: o brilho da lua na água (uAguaBrilhoLua = forcaLua × 0,3) não pode cair/nascer num quadro. */
it('o reflexo da lua na água não acende nem apaga num quadro', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const scene = new THREE.Scene();
  const world = { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } } } as unknown as World;
  const E = lerEstilo(estiloJson);
  const ceu = new Ceu(scene, world, calendario as never, criarNuvens(), E.luz, E.ceu);
  const tempo = new Tempo(calendario as never, { segundos: 0 });
  const clima = new Clima(climaJson as never);
  const foco = new THREE.Vector3();
  let ant = NaN, elev = 0, pico = 0; const L: { dia: number; hora: number; elev: number; elevLua: number; de: number; para: number }[] = [];
  const passo = (dt: number) => {
    tempo.avancar(dt); const e = tempo.estado(), c = clima.atualizar(e);
    ceu.atualizar(e, { ...c, chuva: 0 }, foco, 0);
    const f = ceu.luminaresAgua.forcaLua; pico = Math.max(pico, f);
    if (Math.abs(f - ant) > 0.05 * 1 && dt < 0.02) L.push({ dia: e.diaNoAno, hora: +e.hora.toFixed(2), elev: +e.elevacaoSol.toFixed(2), elevLua: +e.elevacaoLua.toFixed(1), de: +ant.toFixed(3), para: +f.toFixed(3) });
    ant = f; elev = e.elevacaoSol;
  };
  const dias = 112;
  passo(0.01);
  while (tempo.segundos < dias * 86400) passo(elev > -2.5 && elev < 0 ? 1 / 60 : elev > -5 && elev < 3 ? 1 / 60 : 0.3);
  const luas = L.sort((a, b) => Math.abs(b.de - b.para) - Math.abs(a.de - a.para));
  console.log('pico de forcaLua no ano', pico.toFixed(3), 'saltos >0,05 num quadro:', L.length, 'em', new Set(L.map((l) => l.dia)).size, 'dias de', dias);
  console.table(luas.slice(0, 10));
  expect(luas.length).toBe(0);
}, 100000);
