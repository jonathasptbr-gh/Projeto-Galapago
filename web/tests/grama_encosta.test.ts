import { describe, expect, it } from 'vitest';
import estiloJson from '../../dados/estilo.json';
import superficieJson from '../../dados/superficie.json';
import { estiloTerra } from '../src/sim/grama_estilo';
import { criarSistemaGrama } from '../src/grama_view';
import { ENCOSTA_MAX, subidaDoChao, type LoteGrama } from '../src/sim/grama_lote';
import { alturaChaoGrampeada, campoDoJogo } from '../src/sim/mapa/altura_jogo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { gramaNaTrilha } from '../src/sim/mapa/mata_zonas';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import { inclinacaoEm } from '../src/sim/niveis';
import { coberturaDaGrama } from './apoio/cobertura_grama';
import { Glsl } from './apoio/glsl';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';

/**
 * BG2 (operador, 2026-12-24): na encosta de frente para a câmera o chão aparecia
 * entre os tufos. Mede, com a grama do jogo, a fração do quadro em que se vê o chão.
 */
const e = estiloJson.chao;
const estilo = { manchaEscala: e.mancha_escala, terraEscala: e.terra_escala, terraLimiar: e.terra_limiar };
/** A câmera na altura de partida (`pitchDaAltura`). */
const PITCH = (50.8 * Math.PI) / 180;
const LADO = 32;

/** Os pontos no meio do gramado (longe da borda, da clareira de terra, da trilha e da parede) e quanto chão se vê, a câmera morro acima. */
function medir(semente: number, cx: number, cz: number): { graus: number; nu: number; maiorVao: number }[] {
  const x0 = cx * 16, z0 = cz * 16, campo = campoDoJogo(x0, z0, LADO, LADO, semente);
  const gs = gramaDosChunks([[cx, cz], [cx + 1, cz], [cx, cz + 1], [cx + 1, cz + 1]], semente, undefined, campo, estilo);
  const junta = (k: 'matrizesCartoes' | 'matrizesTufos'): Float32Array => Float32Array.from(gs.flatMap((g) => Array.from(g.lote[k])));
  const c = junta('matrizesCartoes'), t = junta('matrizesTufos');
  const lote: Pick<LoteGrama, 'matrizesCartoes' | 'cartoes' | 'matrizesTufos' | 'tufos'> = { matrizesCartoes: c, cartoes: c.length / 16, matrizesTufos: t, tufos: t.length / 16 };
  const chao = (x: number, z: number): number => alturaChaoGrampeada(campo, x, z);
  const { celulas } = gerarRegiao(x0, z0, LADO, LADO, semente), out = [];
  for (let z = 4; z < LADO - 3; z += 3) for (let x = 4; x < LADO - 3; x += 3) {
    let serve = true, graus = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) serve &&= celulas[z + dz]?.[x + dx] === ',';
    for (let dz = -1.5; dz <= 1.5; dz += 0.5) for (let dx = -1.5; dx <= 1.5; dx += 0.5) {
      const g = inclinacaoEm(campo, x0 + x + dx, z0 + z + dz);
      graus += g / 49;
      // LC5: no miolo da trilha de bicho não há fio, de propósito.
      serve &&= g < 40 && estiloTerra(x0 + x + dx, z0 + z + dz, estilo) === 0 && gramaNaTrilha(x0 + x + dx, z0 + z + dz, semente) === 1;
    }
    if (!serve) continue;
    const [sx, sz] = subidaDoChao(chao, x0 + x, z0 + z, [0, 0]);
    out.push({ graus, ...coberturaDaGrama(lote, chao, x0 + x, z0 + z, { pitch: PITCH, yaw: Math.atan2(sx, sz) }, 1.2, 0.04) });
  }
  return out;
}

describe('o gramado fecha o chão também na encosta', () => {
  const tudo: ReturnType<typeof medir> = [];
  it.each([[42, 21, 5], [7, 21, 5], [9, 7, -4], [2024, -10, 20], [31337, 12, 12]])('semente %i, chunk %i,%i', (s, cx, cz) => {
    const m = medir(s, cx, cz);
    tudo.push(...m);
    expect(m.length).toBeGreaterThanOrEqual(5);
    for (const p of m) expect(p.nu, `${p.graus.toFixed(0)}°`).toBeLessThan(0.1);
  });
  it('acima de 15° aparece tão pouco chão quanto no plano, em média', () => {
    const media = (l: typeof tudo): number => l.reduce((a, p) => a + p.nu, 0) / l.length;
    const plano = tudo.filter((p) => p.graus < 10), encosta = tudo.filter((p) => p.graus >= 15);
    process.stdout.write(`BG2 chão à vista: plano ${(media(plano) * 100).toFixed(1)} % (${plano.length}), encosta ${(media(encosta) * 100).toFixed(1)} % (${encosta.length}), pior ${(Math.max(...tudo.map((p) => p.nu)) * 100).toFixed(1)} %\n`);
    expect(plano.length).toBeGreaterThan(20);
    expect(encosta.length).toBeGreaterThan(20);
    expect(media(plano)).toBeLessThan(0.018);
    expect(media(encosta)).toBeLessThan(0.02);
  });
});

describe('a planta acompanha o chão', () => {
  it('a subida é a do triângulo em que o ponto está, dos dois lados da diagonal', () => {
    const chao = (x: number, z: number): number => (x === 0.5 ? (z === 0.5 ? 0.9 : 0.2) : x === 0 ? (z === 0.5 ? 0.35 : 0.1) : NaN);
    const s = (x: number, z: number): number[] => subidaDoChao(chao, x, z, [0, 0]).map((v) => Number(v.toFixed(9)));
    expect(s(0.4, 0.1)).toEqual([0.2, 1.4]);
    expect(s(0.1, 0.4)).toEqual([1.1, 0.5]);
  });

  it('a base do cartão e da cerda fica no plano do chão', () => {
    const [cx, cz, semente] = [-9, 5, 7], campo = campoDoJogo(cx * 16, cz * 16, 16, 16, semente);
    const [{ lote }] = gramaDosChunks([[cx, cz]], semente, undefined, campo, estilo);
    const chao = (x: number, z: number): number => alturaChaoGrampeada(campo, x, z);
    for (const m of [lote.matrizesCartoes, lote.matrizesTufos]) {
      let inclinadas = 0, pior = 0;
      for (let o = 0; o < m.length; o += 16) {
        const x = m[o + 12], z = m[o + 14];
        // Fora do meio da célula da treliça o float32 pode cair no triângulo vizinho; tombada, não segue o chão.
        const fx = (x * 2) % 1, fz = (z * 2) % 1;
        if (m[o + 4] || m[o + 6] || Math.min(Math.abs(fx), 1 - Math.abs(fx), Math.abs(fz), 1 - Math.abs(fz), Math.abs(fx - fz)) < 1e-3) continue;
        const [sx, sz] = subidaDoChao(chao, x, z, [0, 0]);
        if (Math.hypot(sx, sz) > ENCOSTA_MAX) continue;
        if (Math.hypot(sx, sz) > 0.3) inclinadas++;
        for (const c of [o, o + 8]) pior = Math.max(pior, Math.abs(m[c + 1] - sx * m[c] - sz * m[c + 2]));
      }
      expect(inclinadas).toBeGreaterThan(200);
      expect(pior).toBeLessThan(1e-5);
    }
  });

  it('na quina, onde o triângulo é quase parede, a planta não estica pendurada', () => {
    // Um barranco do mapa (semente 42).
    const campo = campoDoJogo(64, -224, 64, 64, 42), chunks: [number, number][] = [[5, -13], [6, -13], [5, -12], [6, -12]];
    let naParede = 0;
    for (const { lote } of gramaDosChunks(chunks, 42, undefined, campo, estilo)) {
      const m = lote.matrizesCartoes;
      for (let o = 0; o < m.length; o += 16) {
        if (m[o + 4] || m[o + 6]) continue;
        const s = Math.hypot(...subidaDoChao((x, z) => alturaChaoGrampeada(campo, x, z), m[o + 12], m[o + 14], [0, 0]));
        if (s > 1.45) naParede++;
        for (const c of [o, o + 8]) expect(Math.abs(m[c + 1])).toBeLessThanOrEqual((s > 1.45 ? 0.25 : 1.05) * Math.hypot(m[c], m[c + 2]) + 1e-6);
      }
    }
    expect(naParede).toBeGreaterThan(5);
  });

  it('o vento e a passagem empurram o mesmo tanto na encosta e no plano', () => {
    const { cartoes, tufos } = materiaisDaGrama(criarSistemaGrama({}, superficieJson));
    for (const mat of [cartoes, tufos]) {
      const vs = compilar(mat).vertexShader, i = vs.indexOf('vec2 paraLocalXZ');
      const paraLocal = new Glsl(vs.slice(i, vs.indexOf('}', i) + 1)).funcao<number[]>('paraLocalXZ');
      const w = [0.12, -0.07];
      for (const [sx, sz] of [[0, 0], [0.5, 0], [0.4, -0.9], [0.7, 0.7]]) for (const giro of [0, 0.7, 2.5]) {
        const c = Math.cos(giro), s = Math.sin(giro), lx = 0.6, lz = 0.9;
        const r = [[c * lx, lx * (sx * c - sz * s), -s * lx], [0, 0.5, 0], [s * lz, lz * (sx * s + sz * c), c * lz]];
        const [a, b] = paraLocal(r, w);
        expect(a * r[0][0] + b * r[2][0]).toBeCloseTo(w[0], 5);
        expect(a * r[0][2] + b * r[2][2]).toBeCloseTo(w[1], 5);
        // A ponta anda ao longo do chão, dentro da folga da caixa.
        expect(Math.abs(a * r[0][1] + b * r[2][1])).toBeLessThanOrEqual(Math.hypot(...w) + 1e-6);
      }
      // A da borda da beira tomba só o eixo y: na encosta, o empurrão também vale inteiro.
      for (const [sx, sz] of [[0, 0], [0.7, 0.7], [1, -0.4]]) {
        const giro = 0.7, c = Math.cos(giro), s = Math.sin(giro), l = 0.6, r = [[c * l, l * (sx * c - sz * s), -s * l], [0.2, 0.4, -0.15], [s * l, l * (sx * s + sz * c), c * l]];
        const [a, b] = paraLocal(r, w);
        expect(a * r[0][0] + b * r[2][0]).toBeCloseTo(w[0], 5);
        expect(a * r[0][2] + b * r[2][2]).toBeCloseTo(w[1], 5);
      }
      // Tombada (a touceira, o fio deitado na água), o empurrão segue a coluna inteira, sem estourar.
      const t = 1.5, [a, b] = paraLocal([[0.6, 0, 0], [0, 0.5 * Math.cos(t), 0.5 * Math.sin(t)], [0, -0.9 * Math.sin(t), 0.9 * Math.cos(t)]], w);
      expect(a).toBeCloseTo(w[0] / 0.6, 5);
      expect(b).toBeCloseTo((w[1] * Math.cos(t)) / 0.9, 5);
    }
  });
});
