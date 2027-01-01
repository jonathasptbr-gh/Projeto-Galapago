/** O lugar em que o animal dorme no menu: a regra acha um em toda semente, e nele dá para vê-lo. */
import { describe, expect, it } from 'vitest';
import { deitarNoMenu } from '../src/menu';
import { origemDoSelo } from '../src/mundo_chunks';
import { capimTapa, caraEm, caudaLivre, inclinaNoGiro, INCLINA_MAX, lugarDeDormir, type ChaoDoSono } from '../src/sim/lugar_de_dormir';
import { colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { LARGURA_JANELA } from '../src/sim/mapa/campo';
import { copasParaParticulas } from '../src/sim/mapa/estatico_janela';
import { alturaDosFios } from '../src/sim/grama_estilo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { janelaPronta } from './apoio/janela_do_jogo';

/** O capim desenhado (m), como o jogo o lê (`SistemaGrama.alturaEm`): os fios de cada chunk, por casa de 1 u. */
function capimDaJanela(ox: number, oz: number, semente: number): (x: number, z: number) => number {
  const chunks = new Map<string, Float32Array>();
  return (x, z) => {
    const cx = Math.floor(x / L), cz = Math.floor(z / L), id = `${cx},${cz}`;
    if (x < ox || z < oz || x >= ox + LARGURA_JANELA || z >= oz + LARGURA_JANELA) return 0;
    if (!chunks.has(id)) chunks.set(id, alturaDosFios(gramaDosChunks([[cx, cz]], semente)[0].lote, cx * L, cz * L, L));
    return chunks.get(id)![Math.floor(z - cz * L) * L + Math.floor(x - cx * L)];
  };
}
const L = 16;
export function chaoDoSono(semente: number): { c: ChaoDoSono; meio: { x: number; z: number } } {
  const [ox, oz] = origemDoSelo(semente), { chao, dados } = janelaPronta(ox, oz, semente), altura = (x: number, z: number): number => alturaChao(dados.mapa.relevo, x, z, semente);
  return {
    c: { ...chao, arvores: copasParaParticulas(dados.vegetacao, altura), altura, capim: capimDaJanela(ox, oz, semente) },
    meio: { x: ox + LARGURA_JANELA / 2, z: oz + LARGURA_JANELA / 2 },
  };
}

describe('onde o animal dorme no menu', () => {
  it('o menu escolhe já com as pedras e os troncos da cena no mundo', () => {
    const { c, meio } = chaoDoSono(42), certo = lugarDeDormir(c, meio)!, pedras = colisoresDe(c.mundo).perto({ x: 0, y: 0 }, { x: LARGURA_JANELA * 32, y: LARGURA_JANELA * 32 }, 0);
    colisoresDe(c.mundo).definir('flora', []);
    let onde = { x: 0, z: 0 };
    const nada = (): void => undefined, origem = { x: meio.x - LARGURA_JANELA / 2, y: meio.z - LARGURA_JANELA / 2 };
    deitarNoMenu({
      janela: { mundo: c.mundo, origem },
      chao: { contato: () => colisoresDe(c.mundo).definir('flora', pedras), fundura: c.agua, visivel: c.altura, px: (x: number, z: number) => ({ x, z }) },
      cena: { abrigosPlantas: () => c.plantas, grama: { alturaEm: c.capim } },
      criatura: { corpo: { porEm: (p: typeof onde) => { onde = p; } }, dormir: nada },
      camera: { olharPara: nada, zoom: nada, enquadrar: nada },
    } as never, c.arvores as never);
    expect(onde).toEqual({ x: certo.x, z: certo.z });
    // Sem elas, seria outro: é o que este teste prende.
    colisoresDe(c.mundo).definir('flora', []);
    expect(lugarDeDormir(c, meio)).not.toEqual(certo);
  });

  it('a pedra debaixo do corpo do lobo recusa o lugar; a que só a cauda da cobra alcança, não', () => {
    const { c, meio } = chaoDoSono(909090), l = lugarDeDormir(c, meio)!;
    const comMoita = (longe: number): ChaoDoSono => ({ ...c, plantas: [{ x: l.x - Math.sin(l.rumo) * longe, z: l.z - Math.cos(l.rumo) * longe, raio: 0.4 }] as never });
    expect(caudaLivre({ ...c, plantas: [] }, l.x, l.z, l.rumo)).toBe(1);
    expect(caudaLivre(comMoita(1), l.x, l.z, l.rumo)).toBe(0);
    const longe = caudaLivre(comMoita(3), l.x, l.z, l.rumo);
    expect(longe).toBeGreaterThan(0.7);
    expect(longe).toBeLessThan(1);
  });

  // As quatro últimas começam em mata fechada: sem clareira por perto, quem descobre a cara é a câmera mais de cima.
  it.each([42, 99, 20261130, 7, 101, 5555555, 1618033, 909090, 3100093, 3200096, 987654, 2000000011])('semente %i: um lugar seco, com a cara do animal à vista da câmera', (semente) => {
    const { c, meio } = chaoDoSono(semente), l = lugarDeDormir(c, meio)!;
    expect(l).not.toBeNull();
    // Na janela em que ele nasceu, longe da beira dela.
    expect(Math.max(Math.abs(l.x - meio.x), Math.abs(l.z - meio.z))).toBeLessThanOrEqual(20);
    // A cara, a do maior e a do menor deles, fica virada para a câmera e por cima do capim.
    expect(Math.cos(l.rumo - l.giro)).toBeGreaterThan(0.7);
    const mata = [3100093, 3200096, 987654, 2000000011].includes(semente), cara = caraEm(l.x, l.z, l.rumo);
    if (!mata) for (const p of [l, cara]) expect(capimTapa(c, p.x, p.z, l.giro)).toBeLessThan(0.07);
    expect(l.tapado >= 0.5).toBe(mata);
    // O corpo deitado para trás não entra em pedra, tronco nem moita: o do lobo nunca, e o da cobra quase todo.
    expect(caudaLivre(c, l.x, l.z, l.rumo)).toBeGreaterThan(0.55);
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
    // A volta inteira: da câmera, à altura que ela toma naquele giro, nem chão, nem moita, nem pedra ou tronco ficam na frente do meio dele.
    const solidos = colisoresDe(c.mundo).perto({ x: (l.x - c.mundo.origem.x) * 32, y: (l.z - c.mundo.origem.y) * 32 }, { x: (l.x - c.mundo.origem.x) * 32, y: (l.z - c.mundo.origem.y) * 32 }, 400);
    // E para o corpo comprido ela nunca olha mais de baixo.
    l.voltaDoLongo.forEach((v, k) => expect(v).toBeGreaterThanOrEqual(l.volta[k] - 1e-9));
    for (let giro = -3; giro < 3.3; giro += 0.07) {
      const inclina = inclinaNoGiro(l.volta, giro), sobe = Math.tan((23 * Math.PI) / 180 + inclina), sx = Math.sin(giro), sz = Math.cos(giro);
      expect(inclina).toBeLessThanOrEqual(INCLINA_MAX);
      if (inclina > INCLINA_MAX - 0.01) continue;
      for (let u = 0.6; u < 11; u += 0.3) {
        const x = l.x + sx * u, z = l.z + sz * u, h = y + 0.25 + sobe * u;
        expect(c.altura(x, z), `chão a ${u} no giro ${giro}`).toBeLessThan(h);
        for (const p of c.plantas) if (Math.hypot(p.x - x, p.z - z) < p.raio) expect(c.altura(p.x, p.z) + 0.5 + p.raio, `moita a ${u} no giro ${giro}`).toBeLessThan(h);
        for (const s of solidos) {
          const q = { x: (x - c.mundo.origem.x) * 32, y: (z - c.mundo.origem.y) * 32 };
          if (s.tipo !== 'arvore' && !s.topos && distanciaAoEixo(q, s) < s.raio) expect(y - 0.3 + s.altura, `${s.tipo} a ${u} no giro ${giro}`).toBeLessThan(h + 0.35);
        }
      }
    }
    // A mesma janela dá sempre o mesmo lugar.
    expect(lugarDeDormir(c, meio)).toEqual(l);
  });
});
