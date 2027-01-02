import * as THREE from 'three';
import { colisoresDaFlora, colisoresDe, colisoresLocais, type ColisorMundo } from '../../src/sim/contato';
import type { CaidaDoPlano } from '../../src/sim/corte';
import { floraTipada, type ItemFlora, type PlanoFlora } from '../../src/sim/flora_plano';
import { FICAM } from '../../src/sim/tronco_levado';
import { type Vec2, v2 } from '../../src/sim/vec';
import type { Animal } from '../../src/sim/animal';
import type { Levados, PedrasLevadas } from '../../src/mundo_chunks';
import { PEDRAS_QUE_FICAM, type PedraDoPlano } from '../../src/sim/pedra_solta';
import { criarPedras } from '../../src/sistemas/pedras';
import { criarTroncos } from '../../src/sistemas/troncos';
import type { ForaDoLugar, Jogo, Ponto, Quadro } from '../../src/sistemas/tipos';
import type { criarFloraDeTeste } from './flora';
import { DT, Mesa } from './mesa';

const PX = 32;
export interface Arvore extends Ponto { raio: number; altura: number; porte?: number }
/** O corpo de verdade num chão plano de 60 m por 40, com troncos, árvores e pedras, na ordem do quadro do jogo. */
export function criarPalcoDaForca(flora: ReturnType<typeof criarFloraDeTeste>, { animal = 'bisao', troncos: itens = [], arvores = [], pedras = [], soltas = [], cortadas = [], jaLevadas = () => [], chao = () => 0, agua = () => -9, de = { x: 10, z: 20 }, rumo = 0 }: {
  animal?: Animal; troncos?: CaidaDoPlano[]; arvores?: Arvore[]; pedras?: ColisorMundo[]; soltas?: PedraDoPlano[]; /** As que alguém cortou, onde caíram. */ cortadas?: ForaDoLugar[]; /** E as que o save diz que já saíram dali. */ jaLevadas?: () => ForaDoLugar[] | null; chao?: (x: number, z: number) => number; agua?: (x: number, z: number) => number; de?: Ponto; rumo?: number;
}) {
  const m = new Mesa(), { corpo, mundo } = m, palco = new THREE.Scene(), eventos: string[] = [], caidas: { p: Ponto; rumo: Ponto }[] = [];
  let l: Levados = { fora: new Set(), itens: [], formas: [], colisores: [], naAgua: [] }, trocas = 0, corteMudou = 0, deitadas = cortadas.map((c) => c.de), dePe = arvores, lp: PedrasLevadas = { fora: new Set(), colisores: [], naAgua: [] };
  corpo.vestir(animal);
  corpo.pos = v2(de.x * PX, de.z * PX);
  corpo.olhar = v2(Math.cos(rumo), Math.sin(rumo));
  const cena = (p: Vec2, s: Ponto = { x: 0, z: 0 }) => Object.assign(s, { x: p.x / PX, z: p.y / PX });
  const colisores = (): ColisorMundo[] => [...colisoresDaFlora(itens).filter((c) => FICAM.colisores(c, l.fora)), ...pedras, ...colisoresDaFlora(deitadas), ...l.colisores, ...colisoresDaFlora(soltas).filter((c) => PEDRAS_QUE_FICAM.colisores(c, lp.fora)), ...lp.colisores];
  const pintar = (): void => {
    colisoresDe(mundo).definir('flora', colisoresLocais(colisores(), { x: 0, y: 0 }, PX));
    colisoresDe(mundo).definir('arvores', dePe.map((a) => ({ tipo: 'arvore' as const, a: v2(a.x * PX, a.z * PX), b: v2(a.x * PX, a.z * PX), raio: Math.max(0.2, a.raio) * PX, altura: 99 })));
  };
  const jogo = {
    palco, janela: { mundo },
    chao: {
      cena, px: (x: number, z: number) => v2(x * PX, z * PX), leito: chao, visivel: (x: number, z: number) => Math.max(chao(x, z), agua(x, z)), comLaje: chao, apoioAlto: () => null, lajes: { topo: () => -Infinity },
      aguaDoMapa: () => null, dentro: (x: number, z: number) => x > 0.5 && z > 0.5 && x < 59.5 && z < 39.5, fundura: () => 0,
    },
    corte: { dePe: () => dePe.map((a) => ({ ...a, porte: a.porte ?? 1 })), deitados: () => deitadas, levadas: jaLevadas, desenho: () => ({ versao: corteMudou }),
      levar: (it: Ponto) => {
        const c = cortadas.find(({ de }) => de.x === it.x && de.z === it.z) ?? null;
        deitadas = deitadas.filter((d) => d !== c?.de);
        corteMudou++;
        return c;
      },
    },
    criatura: { corpo }, fauna: {},
    cena: {
      pedras: () => soltas.filter((i) => PEDRAS_QUE_FICAM.itens(i, lp.fora)), porPedras: (n: PedrasLevadas) => { lp = n; pintar(); }, florasDaJanela: () => [],
      troncos: () => [...itens.filter((i) => FICAM.itens(i, l.fora)), ...l.itens], colisoresCorpo: colisores, vegetacao: { arvores },
      porLevados: (n: Levados) => { l = n; trocas++; pintar(); },
      montarFlora: (lista: readonly ItemFlora[]) => flora.montarPreparada(floraTipada({ itens: [...lista], arvores: 0, subBosque: 0, contagens: {} as PlanoFlora['contagens'], malhas: [...new Set(lista.map((i) => i.malha))].sort(), triangulos: 0, frutos: [] })),
    },
  } as unknown as Jogo;
  const troncos = criarTroncos(jogo), blocos = criarPedras(jogo);
  Object.assign(jogo, { troncos, pedras: blocos });
  pintar();
  const arvoreEm = (p: Vec2): Arvore | null => dePe.find((a) => Math.hypot(a.x - p.x / PX, a.z - p.y / PX) < 0.02) ?? null;
  corpo.forca.mundo = {
    arvore: arvoreEm,
    derrubar: (p, r) => {
      caidas.push({ p: cena(p), rumo: { x: r.x, z: r.y } });
      dePe = dePe.filter((a) => a !== arvoreEm(p));
      pintar();
    },
    solto: (p, tipo) => (tipo === 'pedra' ? blocos.solta(cena(p)) : troncos.solto(cena(p))), versao: () => troncos.versaoDosSoltos() + blocos.versaoDasSoltas(),
    empurrar: (quem, a, b, r, corre, dt, salvo) => {
      const la = cena(b), vai = blocos.empurrar(quem, cena(a), troncos.empurrar(quem, cena(a), la, { x: r.x, z: r.y }, corre, dt, salvo && cena(salvo)), { x: r.x, z: r.y }, corre, dt);
      return vai === la ? b : v2(vai.x * PX, vai.z * PX);
    },
  };
  /** Anda `s` segundos para o rumo (rad), ou fica parado. */
  const andar = (s: number, para: number | null, corre = false, cada: () => void = () => {}): void => {
    for (let t = 0; t < s; t += DT) {
      if (para !== null) m.comandos.dirigir(v2(Math.cos(para), Math.sin(para)), 'trote');
      if (corre && !corpo.correndo()) m.comandos.correr();
      corpo.passo(DT, mundo, []);
      eventos.push(...corpo.drenarEventos());
      troncos.passo({ dt: DT } as Quadro);
      blocos.passo({ dt: DT } as Quadro);
      cada();
    }
  };
  return { m, corpo, mundo, palco, troncos, pedras: blocos, jogo, eventos, caidas, andar, cena: jogo.cena, aqui: () => cena(corpo.pos), trocas: () => trocas, grupo: () => palco.getObjectByName('tronco-levado'), parar: () => { m.comandos.interromper(); m.comandos.dirigir(v2(0, 0), 'trote'); } };
}
