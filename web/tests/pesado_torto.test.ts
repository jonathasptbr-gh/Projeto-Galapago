/** O tronco pesado como ele é no jogo: a casca desenhada é torta, e o que barra o corpo dela é reto. Ela chega e puxa de qualquer lado, ou larga logo. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { eixoDaCaida } from '../src/sim/caidas';
import { colisoresDaFlora, colisoresDe } from '../src/sim/contato';
import type { CaidaDoPlano } from '../src/sim/corte';
import { floraTipada, type ItemFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { pesoDoTronco } from '../src/sim/tronco_levado';
import { v2, type Vec2 } from '../src/sim/vec';
import { criarGolpes } from '../src/sistemas/golpes';
import type { FatosDoCorpo, Jogo, Quadro } from '../src/sistemas/tipos';
import { criarTroncos } from '../src/sistemas/troncos';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { DT, Mesa } from './apoio/mesa';

const PX = 32, SEMENTES = [1, 7, 23, 42], LEVA = golpesDe('lobo').carrega!.leva_kg, ADIANTE = 0.66;
const MALHAS = ['Troncos_caidos', 'Troncos_caidos_2', 'Troncos_caidos_3', 'Troncos_caidos_recente_0', 'Troncos_caidos_recente_1'];
let flora: ReturnType<typeof criarFloraDeTeste>;
beforeAll(() => { flora = criarFloraDeTeste(floraDoJogo()); });

/** Ela ao lado do tronco, na parte `t` dele, a `longe` m da casca, no `lado` (1, -1), com o contato, a malha e os dois sistemas de verdade. */
function palco(it0: CaidaDoPlano, t: number, lado: number, longe: number) {
  const m = new Mesa(), { corpo } = m, e = eixoDaCaida(it0), ax = (e.x1 - it0.x) / e.L, az = (e.z1 - it0.z) / e.L, d = (e.raio + longe) * lado;
  const alvo = { x: it0.x + ax * e.L * t, z: it0.z + az * e.L * t };
  corpo.pos = v2((alvo.x - az * d) * PX, (alvo.z + ax * d) * PX);
  corpo.olhar = v2(az * lado, -ax * lado);
  colisoresDe(m.mundo).definir('flora', colisoresDaFlora([it0]).map((c) => ({ tipo: c.tipo, a: v2(c.ax * PX, c.az * PX), b: v2(c.bx * PX, c.bz * PX), raio: c.raio * PX, altura: c.altura })));
  const chao = {
    leito: () => 0, visivel: () => 0, comLaje: () => 0, apoioAlto: () => null, fundura: () => 0, dentro: () => true, aguaDoMapa: () => null, lajes: { topo: () => -Infinity },
    px: (x: number, z: number) => v2(x * PX, z * PX), cena: (p: Vec2, s = { x: 0, z: 0 }) => Object.assign(s, { x: p.x / PX, z: p.y / PX }),
  };
  const jogo = {
    palco: new THREE.Scene(), chao, janela: { mundo: m.mundo }, corte: { dePe: (a: unknown) => a, deitados: () => [], levadas: () => [] }, fauna: { alvos: () => {} }, pedras: { alvos: () => {}, andando: () => [] },
    criatura: { corpo, sobra: () => 0, nado: () => 0.6, medidas: () => ({ meio_m: 0.5 }), ator: () => ({ adiante: () => ADIANTE }) },
    cena: {
      troncos: () => [it0], colisoresCorpo: () => colisoresDaFlora([it0]), vegetacao: { arvores: [] }, porLevados: () => {},
      montarFlora: (lista: readonly ItemFlora[]) => flora.montarPreparada(floraTipada({ itens: [...lista], arvores: 0, subBosque: 0, contagens: {} as PlanoFlora['contagens'], malhas: [...new Set(lista.map((i) => i.malha))].sort(), triangulos: 0, frutos: [] })),
    },
  } as unknown as Jogo & { troncos: unknown };
  const troncos = (jogo.troncos = criarTroncos(jogo)), golpes = criarGolpes(jogo), q = { dt: DT } as Quadro;
  const quadro = (): void => {
    m.quadro();
    golpes.passo(q, { corpo, eventos: [] } as unknown as FatosDoCorpo);
    troncos.passo(q);
  };
  return { corpo, alvo, quadro };
}

describe('o tronco pesado, torto como se desenha', () => {
  it.each(SEMENTES)('ela chega e puxa de qualquer lado, também onde a casca foge para dentro, sem andar no lugar; semente %i', (s) => {
    const r = new Rng(s);
    for (const malha of MALHAS) for (const lado of [1, -1]) for (let k = 0; k < 4; k++) {
      const escala = r.range(1, 1.15), it0 = { tipo: 'tronco_caido', malha, x: 25, y: 0, z: 20, giro: r.range(0, 6.28), escala: [escala, escala, escala], cor: 1 } as CaidaDoPlano;
      if (!(pesoDoTronco(it0) > LEVA)) continue;
      const t = 0.2 + 0.2 * k + r.range(0, 0.06), p = palco(it0, t, lado, r.range(0.25, 1)), onde = `${malha} ${escala} ${t} ${lado}`, { golpes } = p.corpo;
      for (let i = 0; i < 20; i++) p.quadro();
      p.corpo.golpear(p.alvo);
      p.quadro();
      let indo = 0;
      for (; golpes.chegando && indo < 200; indo++) p.quadro();
      // Um metro a 1,1 m/s, a virada e a desconfiança de que algo a barra.
      expect(indo * DT, onde).toBeLessThan(1.2);
      for (let i = 0; i < 12; i++) p.quadro();
      const { puxada } = golpes;
      expect(puxada, onde).not.toBeNull();
      // E a boca chega lá sem sair do lugar.
      expect(Math.hypot(puxada!.x - p.corpo.pos.x / PX, puxada!.z - p.corpo.pos.y / PX), onde).toBeLessThan(ADIANTE * 1.35);
      // Um golpe levado no meio a solta dele.
      p.corpo.levarGolpe(v2(1, 0), 40, 0.4);
      expect([golpes.puxada, golpes.pose, golpes.finca], onde).toEqual([null, null, false]);
    }
  });
});
