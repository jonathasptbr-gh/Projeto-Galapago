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

/** Um quadro a 60 fps, relógio 1×: 3,73 s de jogo. Varre 28 dias seguidos no plano do dia e acha saltos de um quadro para o outro. */
it('luz da cena não salta de um quadro para o outro (1×, 60 fps)', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const scene = new THREE.Scene();
  const world = { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } } } as unknown as World;
  const E = lerEstilo(estiloJson);
  const ceu = new Ceu(scene, world, calendario as never, criarNuvens(), E.luz, E.ceu);
  const tempo = new Tempo(calendario as never, { segundos: 9 * 86400 + 9 * 3600 });
  const clima = new Clima(climaJson as never);
  const foco = new THREE.Vector3();
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const fog = scene.fog as THREE.Fog;
  const canais = (): Record<string, number> => ({
    luzCena: lum(ceu.luzCena), hemi: lum(world.hemi.color) * world.hemi.intensity, sol: lum(world.sun.color) * world.sun.intensity,
    ceu: lum(fog.color) , nevoaPerto: fog.near / 55, forcaLua: ceu.luminaresAgua.forcaLua, forcaSol: ceu.luminaresAgua.forcaSol, sombra: world.sun.shadow.intensity,
    brilho: lum(ceu.luzBrilho),
  });
  const maior: Record<string, { d: number; txt: string }> = {};
  const saltos: string[] = [];
  let ant: Record<string, number> | null = null;
  const dt = 1 / 60;
  while (tempo.segundos < 37 * 86400) {
    tempo.avancar(dt);
    const e = tempo.estado(), c = clima.atualizar(e);
    ceu.atualizar(e, { ...c, chuva: 0 }, foco, 0); // chuva 0: sem o clarão do raio
    const a = canais();
    if (ant) for (const k of Object.keys(a)) {
      const d = Math.abs(a[k] - ant[k]);
      if (!maior[k] || d > maior[k].d) maior[k] = { d, txt: `${ant[k].toFixed(4)} -> ${a[k].toFixed(4)} dia ${e.dia} ${e.hora.toFixed(2)}h sol ${e.elevacaoSol.toFixed(1)} ${c.rotulo}` };
      if (k === 'luzCena' && Math.max(a[k] / ant[k], ant[k] / a[k]) > 1.5) saltos.push(`dia ${e.dia} ${e.hora.toFixed(2)}h ${ant[k].toFixed(4)} -> ${a[k].toFixed(4)} (${(Math.max(a[k] / ant[k], ant[k] / a[k])).toFixed(1)}x) sol ${e.elevacaoSol.toFixed(1)} lua ${e.elevacaoLua.toFixed(1)} nuvens ${c.nuvens.toFixed(2)} ${c.rotulo} neblina ${c.neblina.toFixed(2)}`);
    }
    ant = a;
  }
  console.log('maior degrau por canal num quadro:', maior);
  console.log(`saltos de luzCena > 1,5x em 28 dias de jogo (~3 h reais): ${saltos.length}\n` + saltos.join('\n'));
  expect(saltos.length, 'ESPERADO 0 saltos').toBe(0);
}, 120_000);
