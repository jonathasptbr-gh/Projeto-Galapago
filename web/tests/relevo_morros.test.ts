import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarChao } from '../src/chao_view';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { PitchSemOclusaoMemo, SEM_OCLUSAO_PADRAO } from '../src/sim/camera3d';
import { pitchSemOclusao, soChao } from './apoio/pitch';
import { alturaEm, inclinacaoEm } from '../src/sim/niveis';
import { SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { NIVEL_MAR_RELEVO } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, type ChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { ENCOSTA_MAX_ARVORE, gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { hash2 } from '../src/sim/mapa/ruido';
import { celulaInicial, gerarVegetacaoDaJanela, mundoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { compilar } from './apoio/shader';

const SEMENTE = 20261130;
const terrenos = terrenosJson as unknown as Terrenos;

/**
 * Histograma de área do relevo: um ponto no interior de CADA triângulo (sem
 * duplicar bordas entre chunks); máximo e mínimo também incluem os vértices.
 * Alturas: <mar, mar..1, 1..2, 2..5, 5..8, 8..12, >=12 u; inclinações (só
 * terra): <5, 5..15, 15..35, 35..45, >=45 graus.
 */
function medirRelevo(chunks: readonly ChunkRelevo[]) {
  const out = { amostras: 0, terra: 0, min: Infinity, max: -Infinity, alturas: Array<number>(7).fill(0), inclinacoes: Array<number>(5).fill(0) };
  const faixa = (v: number, limites: number[]): number => {
    const i = limites.findIndex((limite) => v < limite);
    return i < 0 ? limites.length : i;
  };
  for (const { campo: c } of chunks) {
    const r = c.resolucao, n = c.largura * r;
    for (let z = 0; z <= c.altura * r; z++) for (let x = 0; x <= n; x++) {
      const h = c.base[(z + 1) * (n + 3) + x + 1];
      out.min = Math.min(out.min, h); out.max = Math.max(out.max, h);
    }
    for (let z = 0; z < c.altura * r; z++) for (let x = 0; x < n; x++) {
      for (const [fx, fz] of [[2 / 3, 1 / 3], [1 / 3, 2 / 3]]) {
        const wx = c.origem[0] + (x + fx) / r, wz = c.origem[1] + (z + fz) / r;
        const h = alturaEm(c, wx, wz);
        out.amostras++;
        out.alturas[faixa(h, [NIVEL_MAR_RELEVO, 1, 2, 5, 8, 12])]++;
        if (h >= NIVEL_MAR_RELEVO) {
          out.terra++;
          out.inclinacoes[faixa(inclinacaoEm(c, wx, wz), [5, 15, 35, 45])]++;
        }
      }
    }
  }
  return out;
}

describe('T4 — morros de verdade', () => {
  it('escala D1 e encosta D2 no perfil do jogo (amostra espalhada do mundo)', () => {
    const chunks = [], cume = primeiraMontanha(SEMENTE);
    for (let cz = -48; cz < 48; cz += 12) for (let cx = -48; cx < 48; cx += 12) {
      // A montanha tem altura e parede próprias (`ma1_montanha`).
      if (Math.hypot(cx * 16 + 8 - cume.x, cz * 16 + 8 - cume.z) > RAIO_MACICO + 12) chunks.push(gerarChunkRelevo(cx, cz, SEMENTE));
    }
    const m = medirRelevo(chunks);
    // serras de 6 a 20 u, teto 24
    expect(m.max).toBeGreaterThan(6);
    expect(m.max).toBeLessThanOrEqual(24);
    // colinas e serras ocupam parte real da terra (antes: tudo abaixo de 3 u)
    const acima2 = m.alturas[3] + m.alturas[4] + m.alturas[5] + m.alturas[6];
    expect(acima2 / m.amostras).toBeGreaterThan(0.2);
    // encosta: a maior parte andável sem pressa; falésia rara
    const [ate5, ate15, ate35, ate45, acima45] = m.inclinacoes.map((v) => v / m.terra);
    process.stdout.write(`D2 ${[ate5, ate15, ate35, ate45, acima45].map((v) => v.toFixed(3)).join(' ')}\n`);
    expect(ate5 + ate15).toBeGreaterThan(0.6);
    expect(ate35).toBeGreaterThan(0.02); // há morro de verdade
    // As colinas, os barrancos e as ravinas do relevo novo.
    expect(ate45 + acima45).toBeLessThan(0.05);
  });

  it('início em terra andável e baixa; rio divide a janela sem ilhar o início', () => {
    for (const origem of [origemDoSelo(SEMENTE), [32, -144] as [number, number], [400, 240] as [number, number]]) {
      const mapa = gerarJanela(origem[0], origem[1], SEMENTE);
      const mundo = mundoDaJanela(mapa, terrenos, gerarVegetacaoDaJanela(mapa));
      const ini = celulaInicial(mapa, mundo, SEMENTE);
      expect(mundo.andavel(ini, SUPERFICIE)).toBe(true);
      expect(mundo.falesiaEm({ x: ini.x * 32 + 16, y: ini.y * 32 + 16 })).toBe(false);
      const vis = new Uint8Array(80 * 80);
      const fila = [ini.y * 80 + ini.x];
      vis[fila[0]] = 1;
      let terra = 0;
      for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) if (mundo.andavel({ x, y: z }, SUPERFICIE)) terra++;
      for (let h = 0; h < fila.length; h++) {
        const x = fila[h] % 80;
        const z = (fila[h] - x) / 80;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= 80 || nz >= 80) continue;
          const j = nz * 80 + nx;
          if (vis[j] || !mundo.andavel({ x: nx, y: nz }, SUPERFICIE)) continue;
          if (!mundo.caminhoLivre({ x: x * 32 + 16, y: z * 32 + 16 }, { x: nx * 32 + 16, y: nz * 32 + 16 }, SUPERFICIE)) continue;
          vis[j] = 1;
          fila.push(j);
        }
      }
      // Rios e lagos separam margens, mas o início deve ter uma área
      // navegável real, não nascer num fragmento isolado de poucas células.
      expect(fila.length, `janela ${origem}`).toBeGreaterThan(400);
      expect(fila.length / terra, `janela ${origem}`).toBeGreaterThan(0.25);
    }
  });

  it('árvore só em encosta de até 30°; a inclinação direta é a do campo', () => {
    const mapa = gerarJanela(...origemDoSelo(SEMENTE), SEMENTE);
    const veg = gerarVegetacao(mapa, SEMENTE);
    expect(veg.arvores.length).toBeGreaterThan(50);
    for (const a of veg.arvores) expect(inclinacaoJogoEm(a.x, a.z, SEMENTE)).toBeLessThanOrEqual(ENCOSTA_MAX_ARVORE);
    for (let i = 0; i < 200; i++) {
      const x = mapa.origem[0] + hash2(i, 1, 3) * 80;
      const z = mapa.origem[1] + hash2(i, 2, 3) * 80;
      expect(inclinacaoJogoEm(x, z, SEMENTE)).toBeCloseTo(inclinacaoEm(mapa.relevo!, x, z), 4);
    }
  });

  it('rocha pela encosta entra no patch, antes da cor do chão', () => {
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    const u = comBiomasRelevo(mat);
    const v = u.uRochaNormalY.value as THREE.Vector2;
    // cos(32°) < cos(22°): o smoothstep vai do ângulo cheio ao de início
    expect(v.x).toBeCloseTo(Math.cos((32 * Math.PI) / 180), 9);
    expect(v.y).toBeCloseTo(Math.cos((22 * Math.PI) / 180), 9);
    expect(v.x).toBeLessThan(v.y);
    const f = compilar(mat).fragmentShader;
    expect(f.indexOf('rochaEncosta')).toBeGreaterThan(0);
    expect(f.indexOf('rochaEncosta')).toBeLessThan(f.indexOf('corBioma *= luzBioma'));
  });
});

describe('T4 — câmera não deixa o morro tapar (D4)', () => {
  const pitch = (-35 * Math.PI) / 180;
  const foco = { x: 0, y: 1.55, z: 0 };

  it('chão plano: a câmera não mexe', () => {
    expect(pitchSemOclusao(() => 1, foco, 0, pitch)).toBe(pitch);
  });

  it('morro atrás do foco (lado da câmera): sobe só o necessário e o raio passa', () => {
    // yaw 0: a câmera fica para +z. Morro de 6 u a 4 u atrás.
    const morro = (x: number, z: number): number => 1 + 5 * Math.exp(-((z - 4) ** 2 + x * x) / 4);
    const p = pitchSemOclusao(morro, foco, 0, pitch);
    expect(p).toBeLessThan(pitch);
    const tan = Math.tan(-p);
    for (let s = 0.5; s <= 24; s += 0.5) {
      expect(morro(0, s) + SEM_OCLUSAO_PADRAO.margem - foco.y).toBeLessThanOrEqual(tan * s + 1e-9);
    }
    // o mesmo morro NA FRENTE (para −z) não mexe na câmera
    expect(pitchSemOclusao((x, z) => morro(x, -z), foco, 0, pitch)).toBe(pitch);
    // de lado, a câmera do lado do morro sobe o mesmo, e a do outro lado não
    const aoLado = (x: number, z: number): number => morro(z, x);
    expect(pitchSemOclusao(aoLado, foco, Math.PI / 2, pitch)).toBeCloseTo(p, 9);
    expect(pitchSemOclusao(aoLado, foco, -Math.PI / 2, pitch)).toBeCloseTo(pitch, 12);
    // girando 180°, o morro fica na frente
    expect(pitchSemOclusao(morro, foco, Math.PI, pitch)).toBeCloseTo(pitch, 12);
  });

  it('paredão colado: para no limite', () => {
    const p = pitchSemOclusao((_x, z) => (z > 0.2 ? 40 : 1), foco, 0, pitch);
    expect(p).toBeCloseTo(SEM_OCLUSAO_PADRAO.limite, 12);
  });

  it('D-L4: a memória dá o mesmo pitch e só refaz quando foco, giro, pitch, janela ou edição mudam', () => {
    const morro = (x: number, z: number): number => 1 + 5 * Math.exp(-((z - 4) ** 2 + x * x) / 4);
    let consultas = 0;
    const chao = soChao((x, z) => { consultas++; return morro(x, z); });
    const memo = new PitchSemOclusaoMemo();
    const janelaA = {}, janelaB = {};
    const f = { ...foco };
    const casos: Array<[typeof f, number, number, object, number]> = [
      [f, 0, pitch, janelaA, 0],
      [f, 0, pitch, janelaA, 0],
      [{ ...f, x: f.x + 0.25 }, 0, pitch, janelaA, 0],
      [{ ...f, x: f.x + 0.25 }, 0.3, pitch, janelaA, 0],
      [{ ...f, x: f.x + 0.25 }, 0.3, pitch - 0.1, janelaA, 0],
      [{ ...f, x: f.x + 0.25 }, 0.3, pitch - 0.1, janelaB, 0],
      [{ ...f, x: f.x + 0.25 }, 0.3, pitch - 0.1, janelaB, 1],
      [{ ...f, x: f.x + 0.25 }, 0.3, pitch - 0.1, janelaB, 1],
    ];
    const refez = [true, false, true, true, true, true, true, false];
    casos.forEach(([fo, yaw, p, jan, versao], i) => {
      const antes = consultas;
      expect(memo.calcular(chao, fo, yaw, p, jan, versao)).toBe(pitchSemOclusao(morro, fo, yaw, p));
      expect(consultas > antes).toBe(refez[i]);
    });
    expect(memo.contas).toBe(6);
  });
});
