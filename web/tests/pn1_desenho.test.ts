import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { indiceNivel } from '../src/sim/niveis';
import { deltaEm, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { pedraDoChunk } from '../src/sim/mapa/malha_pedra';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, pedraEm } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, naPedraDaMontanha, planoDoRelevo, rampasDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, type ChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { geometriaTerrenoRelevo } from '../src/terreno_relevo_view';

beforeAll(() => { MONTANHA.ligada = PAREDOES_NOVOS.ligada = true; });
afterAll(() => { MONTANHA.ligada = PAREDOES_NOVOS.ligada = false; });

/** O maior erro (u) entre o chão desenhado e o do jogo onde não há bloco, e quantos cantos têm bloco. */
function conferir(c: ChunkRelevo): { erro: number; comBloco: number } {
  const pos = geometriaTerrenoRelevo(c).getAttribute('position');
  let erro = 0, comBloco = 0;
  for (let z = 0; z <= 32; z++) for (let x = 0; x <= 32; x++) {
    const i = z * 33 + x;
    if (pedraEm(pos.getX(i), pos.getZ(i), c.semente, LONGE_DO_RELEVO).bloco) comBloco++;
    else erro = Math.max(erro, Math.abs(pos.getY(i) - c.campo.base[indiceNivel(c.campo, x, z)]));
  }
  return { erro, comBloco };
}

describe('MONTANHA DE PEDRA: o chão desenhado é o do jogo', () => {
  it.each([20261130, 7])('o plano da montanha %i sai', (s) => { expect(planoDoRelevo(s)).toBeTruthy(); });

  it.each([[20261130, 0], [7, 0], [20261130, 1], [7, 1], [20261130, 2], [7, 2]])('semente %i, parte %i: sem bloco no ponto, do meio até a beira da montanha', (s, parte) => {
    const m = primeiraMontanha(s);
    let comBloco = 0;
    // O anel de 455 a 537 u do cume também tem as formas do relevo novo.
    for (let k = parte; k < 14; k += 3) for (const d of [120, 470, 510]) {
      const c = gerarChunkRelevo(Math.floor((m.x + d * Math.cos(k * 0.45)) / 16), Math.floor((m.z + d * Math.sin(k * 0.45)) / 16), s), r = conferir(c);
      expect(r.erro).toBeLessThan(1e-3);
      comBloco += r.comBloco;
    }
    expect(comBloco).toBeGreaterThan(50);
  });

  it('a cratera se vê no chão do caminho, e os blocos em volta cedem com ele', () => {
    const s = 42, livre = rampasDoRelevo(s).flat().find(([x, z]) => caminhoEm(x, z, s, LONGE_DO_RELEVO).beira < -2.2 && !naPedraDaMontanha(x, z, 2.1, s))!;
    const cova: EdicaoRelevo = { x: livre[0], z: livre[1], raio: 3, altura: -0.8 }, cx = Math.floor(cova.x / 16), cz = Math.floor(cova.z / 16);
    const antes = gerarChunkRelevo(cx, cz, s), depois = gerarChunkRelevo(cx, cz, s, { edicoes: [cova] });
    expect(conferir(depois).erro).toBeLessThan(1e-3);
    const y = (c: ChunkRelevo): ArrayLike<number> => geometriaTerrenoRelevo(c).getAttribute('position').array, a = y(antes), b = y(depois);
    expect(Math.max(...Array.from(a, (v, i) => v - b[i]))).toBeGreaterThan(0.6);
    const inteira = pedraDoChunk(cx, cz, s, LONGE_DO_RELEVO)!, cedida = pedraDoChunk(cx, cz, s, LONGE_DO_RELEVO, [cova])!;
    expect(cedida.pos).toHaveLength(inteira.pos.length);
    for (let i = 0; i < inteira.pos.length; i += 3) expect(cedida.pos[i + 1] - inteira.pos[i + 1]).toBeCloseTo(deltaEm([cova], cx * 16 + inteira.pos[i], cz * 16 + inteira.pos[i + 2]), 6);
  });

  it('em cima da rocha não se cava', () => {
    const m = primeiraMontanha(42), i = Array.from({ length: 200 }, (_, k) => k).find((k) => pedraEm(m.x + 60 + k, m.z, 42, LONGE_DO_RELEVO).bloco)!;
    expect(naPedraDaMontanha(m.x + 60 + i, m.z, 2.1, 42)).toBe(true);
    PAREDOES_NOVOS.ligada = false;
    expect(naPedraDaMontanha(m.x + 60 + i, m.z, 2.1, 42)).toBe(false);
    PAREDOES_NOVOS.ligada = true;
  });
});
