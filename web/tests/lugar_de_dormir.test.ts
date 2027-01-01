/** O lugar em que o animal dorme no menu: a regra acha um em toda semente, e nele dá para vê-lo. */
import { describe, expect, it } from 'vitest';
import { origemDoSelo } from '../src/mundo_chunks';
import { capimTapa, caraEm, lugarDeDormir, type ChaoDoSono } from '../src/sim/lugar_de_dormir';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { LARGURA_JANELA } from '../src/sim/mapa/campo';
import { copasParaParticulas } from '../src/sim/mapa/estatico_janela';
import { crescerDaGramaNaArea } from '../src/sim/mapa/regra_grama';
import { janelaPronta } from './apoio/janela_do_jogo';

/** O capim comum (m), que a regra da grama multiplica. */
const FIO = 0.3;
function chaoDoSono(semente: number): { c: ChaoDoSono; meio: { x: number; z: number } } {
  const [ox, oz] = origemDoSelo(semente), { chao, dados } = janelaPronta(ox, oz, semente), altura = (x: number, z: number): number => alturaChao(dados.mapa.relevo, x, z, semente);
  const grama = crescerDaGramaNaArea(ox, oz, LARGURA_JANELA, LARGURA_JANELA, semente);
  return {
    c: { ...chao, arvores: copasParaParticulas(dados.vegetacao, altura), altura, capim: (x, z) => FIO * grama.crescer(x, z) },
    meio: { x: ox + LARGURA_JANELA / 2, z: oz + LARGURA_JANELA / 2 },
  };
}

describe('onde o animal dorme no menu', () => {
  // As quatro últimas começam em mata fechada: sem clareira por perto, quem descobre a cara é a câmera mais de cima.
  it.each([42, 99, 20261130, 7, 101, 5555555, 1618033, 909090, 3100093, 3200096, 987654, 2000000011])('semente %i: um lugar seco, com a cara do animal à vista da câmera', (semente) => {
    const { c, meio } = chaoDoSono(semente), l = lugarDeDormir(c, meio)!;
    expect(l).not.toBeNull();
    // Longe da beira da janela: nada de trocar de janela com o menu aberto por causa dele.
    expect(Math.max(Math.abs(l.x - meio.x), Math.abs(l.z - meio.z))).toBeLessThanOrEqual(20);
    // A cara, a do maior e a do menor deles, fica virada para a câmera e por cima do capim.
    expect(Math.cos(l.rumo - l.giro)).toBeGreaterThan(0.7);
    const mata = [3100093, 3200096, 987654, 2000000011].includes(semente), cara = caraEm(l.x, l.z, l.rumo);
    if (!mata) for (const p of [l, cara]) expect(capimTapa(c, p.x, p.z, l.giro)).toBeLessThan(0.07);
    expect(l.tapado > 0.5).toBe(mata);
    const y = c.altura(l.x, l.z), dx = Math.sin(l.giro), dz = Math.cos(l.giro);
    for (let a = 0; a < 6.28; a += 0.4) for (const r of [0.5, 1]) {
      const x = l.x + r * Math.cos(a), z = l.z + r * Math.sin(a);
      expect(c.agua(x, z)).toBe(0);
      expect(Math.abs(c.altura(x, z) - y)).toBeLessThan(0.5);
    }
    // O raio do dorso dele à câmera (7,2 u, 23° acima): nem chão, nem copa, nem moita.
    for (let u = 0.8; u < 6.6; u += 0.2) {
      const x = l.x + dx * u, z = l.z + dz * u, h = y + 0.4 + 0.42 * u;
      expect(c.altura(x, z), `chão a ${u}`).toBeLessThan(h);
      for (const p of c.arvores) if (Math.hypot(p.x - x, p.z - z) < p.raio) expect(p.topo, `copa a ${u}`).toBeGreaterThan(h);
      if (u < 4) for (const p of c.plantas) expect(Math.hypot(p.x - x, p.z - z), `moita a ${u}`).toBeGreaterThan(p.raio);
    }
    // A mesma janela dá sempre o mesmo lugar.
    expect(lugarDeDormir(c, meio)).toEqual(l);
  });
});
