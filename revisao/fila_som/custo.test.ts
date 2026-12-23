// R22: custo do ar por quadro e invariantes: teto da copa, NaN, sessão longa, tempo parado, volta de teleporte, borda da janela; CPU pela mediana de rodadas alternadas.
import { it } from 'vitest';
import * as THREE from 'three';
import { SoltasNoVento, VeusDoVento, FOLHA, GRAMA, MAX_SOLTAS } from '../src/sim/ar_vento';
import { ArVentoView } from '../src/ar_vento_view';
import { AmbienteDaArea } from '../src/sim/som_ambiente';
import { DEFS_SOM } from '../src/audio/som_jogo';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
const COR = [[[1, 0, 0]], [[0, 1, 0]], [[1, 1, 0]], [[0.5, 0.5, 0.5]]];
const chao = (h: number) => () => ({ agua: false, y: h, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0 });
const bandas = (t: number, f: number) => { const b = new Float32Array(RAJADAS_MAX * 4); b[0] = ((t * 5) % 60) / 6 - 5; b[1] = f; b[2] = 1 / 6; return b; };
it('custo e invariantes', () => {
  const cena = new THREE.Scene(), v = new ArVentoView(cena, COR, COR);
  const copas = Array.from({ length: 900 }, (_, i) => ({ x: (i % 30) * 4 - 60, z: Math.floor(i / 30) * 4 - 60, raio: 2.2, topo: 7, chao: 0, perene: false }));
  const luz = new THREE.Color(1, 1, 1), foco = new THREE.Vector3(1e5, 0, 1e5);
  for (const c of copas) { c.x += 1e5; c.z += 1e5; }
  const ms: number[] = []; let maxF = 0, maxG = 0, maxV = 0, acima = 0, nan = 0;
  for (let i = 0; i < 60 * 600; i++) {
    const t = i / 60, dt = i % 997 === 0 ? 0 : 1 / 60;
    const vento = { bandas: bandas(t, 1.6).map((x, k) => (k === 0 ? x + 1e5 / 6 : x)), base: 1.4, dirX: 1, dirZ: 0, sopro: new Float32Array(8) };
    if (i % 6000 === 5999 && i < 30000) foco.x += i % 12000 === 5999 ? 30 : -30; // teleporte
    const t0 = performance.now();
    v.veus.atualizar(dt, foco, vento, () => 0, 1);
    v.soltas.atualizar({ dt, foco, vento, posicaoEstacao: 2, intensidade: 1, copas }, chao(0) as never, () => 0);
    v.atualizar(foco, 720, 1560, 1, luz);
    ms.push(performance.now() - t0);
    maxF = Math.max(maxF, v.soltas.quantas(FOLHA)); maxG = Math.max(maxG, v.soltas.quantas(GRAMA)); maxV = Math.max(maxV, v.veus.vivos);
    if (i % 30 === 0) for (const s of v.soltas.todas) { if (s.y > 7.001) acima++; if (!Number.isFinite(s.x + s.y + s.z + s.giro)) nan++; }
  }
  ms.sort((a, b) => a - b);
  console.log(`10 min: folhas ${maxF}, grama ${maxG}, véus ${maxV} (teto ${MAX_SOLTAS}); acima da copa ${acima}; NaN ${nan}; CPU mediana ${ms[ms.length >> 1].toFixed(3)} ms, p99 ${ms[Math.floor(ms.length * 0.99)].toFixed(3)} ms`);
  const g0 = v.soltas.todas.map((s) => s.giro); for (let i = 0; i < 60; i++) v.soltas.atualizar({ dt: 1 / 60, foco, vento: { bandas: bandas(0, 0), base: 0.2, dirX: 1, dirZ: 0, sopro: new Float32Array(8) }, posicaoEstacao: 2, intensidade: 1, copas }, chao(0) as never, () => 0);
  console.log('giro da 1ª peça em 1 s depois de 10 min (rad):', (v.soltas.todas[0].giro - g0[0]).toFixed(2));
  for (const pos of [0, 0.5, 1, 1.9, 2, 2.5, 2.95, 3, 3.5]) { const s = new SoltasNoVento(COR, COR); for (let i = 0; i < 1800; i++) s.atualizar({ dt: 1 / 60, foco: { x: 1e5, y: 0, z: 1e5 }, vento: { bandas: bandas(0, 0), base: 0.5, dirX: 1, dirZ: 0, sopro: new Float32Array(8) }, posicaoEstacao: pos, intensidade: 0, copas }, chao(0) as never, () => 0); if (s.quantas(FOLHA)) console.log('folha com intensidade 0 em', pos); }
  // som: relógio parado, NaN, custo
  const a = new AmbienteDaArea(DEFS_SOM.area, DEFS_SOM.ambiente, DEFS_SOM.distancia);
  const bichos = Array.from({ length: 64 }, (_, i) => ({ esp: ['passaro', 'insetos', 'cigarra', 'sapo', 'rato'][i % 5], x: (i % 8) * 4 - 16, z: (i >> 3) * 4 - 16, estado: 'livre', alfa: 1 }));
  let lidas = 0; const n = 36000, t1 = performance.now();
  for (let i = 0; i < n; i++) { a.quadro({ dt: 1 / 60, x: i * 0.01, z: 0, luzSolar: (i % 6000) / 6000, vento: 0.4, chuva: 0, neve: 0, agua: { x: 2, z: 0, presenca: 1, celula: { x: 2, z: 0 }, d: 2 } as never, aguaSom: () => { lidas++; return { v: 1, branca: 0.5 }; }, bichos: () => bichos, sorteio: () => 0.9999 }); if (!Number.isFinite(a.agua.volume + a.corredeira.volume + a.passaros.volume + a.insetos.volume + a.agua.pos.x)) throw new Error('NaN no som'); }
  console.log(`som: ${(lidas / n).toFixed(2)} leituras de água/quadro, ${((performance.now() - t1) / n * 1000).toFixed(1)} µs/quadro`);
});
