/**
 * REFERÊNCIA DE PARIDADE (só teste): a `geometriaAguaInterior` como era antes
 * de a conta ir para `sim/mapa/margem_chunk.laminaDoCampo` (2026-12-12). O
 * teste compara a malha nova com esta, buffer a buffer.
 */
import * as THREE from 'three';
import { indiceNivel } from '../../src/sim/niveis';
import type { ChunkRelevo } from '../../src/sim/mapa/relevo_chunk';
import { aguaFixaEm, aguaPodeTocarArea, bocasDoRelevo } from '../../src/sim/mapa/relevo';
import { fluxoVisual } from '../../src/sim/agua_fluidez';
import { MARGEM_MAX } from '../../src/sim/agua_margem';
import { PALETA_AGUA_INTERIOR, margemDoChunk } from '../../src/terreno_relevo_view';

export function geometriaAguaInteriorAntiga(
  c: ChunkRelevo,
  /** Peso visual da água editável (0..1); aceita boolean nos testes legados. */
  solto?: (x: number, z: number) => number | boolean,
): THREE.BufferGeometry | null {
  if (!aguaPodeTocarArea(c.campo.origem[0], c.campo.origem[1], c.campo.largura, c.campo.altura, c.semente)) return null;
  const r = c.campo.resolucao;
  const nx = c.campo.largura * r, nz = c.campo.altura * r, lado = nx + 1;
  // Nível da água fixa na treliça com 1 vértice de halo (NaN = seco).
  const ladoH = nx + 3;
  const nivelH = new Float32Array(ladoH * (nz + 3)).fill(Number.NaN);
  // A5 (fluidez): direção x/z, velocidade (u/s) e corredeira 0..1 da água fixa.
  const fluxoH = new Float32Array(ladoH * (nz + 3) * 4);
  // A5b: bocas dos rios nos lagos perto do chunk (uma consulta, ordem global).
  const ox = c.campo.origem[0], oz = c.campo.origem[1];
  const bocas = bocasDoRelevo(ox - 8, oz - 8, ox + c.campo.largura + 8, oz + c.campo.altura + 8, c.semente);
  let algum = false;
  for (let z = -1; z <= nz + 1; z++) for (let x = -1; x <= nx + 1; x++) {
    const wx = (c.campo.origem[0] * r + x) / r, wz = (c.campo.origem[1] * r + z) / r;
    const agua = aguaFixaEm(wx, wz, c.semente);
    if (!agua) continue;
    const k = (z + 1) * ladoH + x + 1;
    nivelH[k] = agua.nivel;
    fluxoH.set(fluxoVisual(agua, wx, wz, bocas), k * 4);
    algum = true;
  }
  if (!algum) return null;
  const pos = new Float32Array(lado * (nz + 1) * 3);
  const cores = new Float32Array(lado * (nz + 1) * 4);
  const indices: number[] = [];
  const molhado = new Uint8Array(lado * (nz + 1));
  // Profundidade real da coluna d'água (A2: absorção e cáusticas; a cor do
  // vértice satura em 0,6 u).
  const prof = new Float32Array(lado * (nz + 1));
  const fluxo = new Float32Array(lado * (nz + 1) * 4);
  const cor = new THREE.Color();
  const [rasa, funda] = PALETA_AGUA_INTERIOR;
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const wx = c.campo.origem[0] + x / r, wz = c.campo.origem[1] + z / r;
    const i = z * lado + x;
    const h = c.campo.base[indiceNivel(c.campo, x, z)];
    let fonte = (z + 1) * ladoH + x + 1;
    let nivel = nivelH[fonte];
    if (Number.isNaN(nivel)) {
      // Margem: a regra de hoje (B108), a média dos vizinhos molhados, os da diagonal com meio peso; na água
      // parada, o nível exato. O fluxo vem do vizinho mais alto (lido do halo: os chunks da divisa concordam).
      let soma = 0, pesos = 0, menor = Infinity;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const kv = (z + 1 + dz) * ladoH + x + 1 + dx;
        const v = nivelH[kv];
        if (Number.isNaN(v)) continue;
        soma += v * (dx && dz ? 0.5 : 1);
        pesos += dx && dz ? 0.5 : 1;
        menor = Math.min(menor, v);
        if (!(v <= nivel)) {
          nivel = v;
          fonte = kv;
        }
      }
      if (menor < nivel) nivel = soma / pesos;
    } else {
      molhado[i] = 1;
    }
    if (Number.isNaN(nivel)) {
      pos.set([wx, h - 0.01, wz], i * 3);
      continue;
    }
    pos.set([wx, nivel + 0.008, wz], i * 3);
    fluxo.set(fluxoH.subarray(fonte * 4, fonte * 4 + 4), i * 4);
    const d = Math.max(0, nivel - h);
    prof[i] = d;
    cor.copy(rasa).lerp(funda, Math.min(1, d / 0.6));
    const visual = solto?.(wx, wz) ?? 0;
    const peso = typeof visual === 'boolean' ? Number(visual) : Math.min(1, Math.max(0, visual));
    // Água A1: cobertura cheia até a beira (a margem é a interseção com o chão
    // e a `margemAgua` desenha a linha d'água); só a faixa solta esmaece.
    cores.set([cor.r, cor.g, cor.b, 1 - peso], i * 4);
  }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const a = z * lado + x, b = a + 1, s = a + lado, d = s + 1;
    if ((molhado[a] || molhado[d] || molhado[b]) &&
        (cores[a * 4 + 3] + cores[d * 4 + 3] + cores[b * 4 + 3] > 0)) indices.push(a, d, b);
    if ((molhado[a] || molhado[s] || molhado[d]) &&
        (cores[a * 4 + 3] + cores[s * 4 + 3] + cores[d * 4 + 3] > 0)) indices.push(a, s, d);
  }
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 4));
  const margem = margemDoChunk(c) ?? new Float32Array(lado * (nz + 1)).fill(MARGEM_MAX);
  geo.setAttribute('margemAgua', new THREE.BufferAttribute(margem, 1));
  geo.setAttribute('profAgua', new THREE.BufferAttribute(prof, 1));
  geo.setAttribute('fluxoAgua', new THREE.BufferAttribute(fluxo, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
