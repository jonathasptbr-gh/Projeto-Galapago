import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { UNIFORMES_QUEIMA_CHAO, brasaDoChao } from '../src/queima_chao';
import { AMBIENTE_NEUTRO, fichaDaCelula, securaDoTempo } from '../src/sim/fogo';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import { SELO_RELEVO, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import type { EstaticoJanela } from '../src/sim/mapa/estatico_janela';
import type { MapaGerado } from '../src/sim/mapa/janela';
import type { VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import { criarFogo } from '../src/sistemas/fogo';
import type { Jogo, Quadro } from '../src/sistemas/tipos';

const LADO = 48, PX = 32, DT = 1 / 30;

/** Uma janela só de campo, com uma fila de árvores na coluna 20 do mundo. */
function janelaEm(x0: number, z0: number, semente: number): { mapa: MapaGerado; vegetacao: VegetacaoMapa } {
  const linha = <T,>(v: T): T[] => Array.from({ length: LADO }, () => v);
  const mapa = { origem: [x0, z0], largura: LADO, altura: LADO, semente, biomas: linha(linha('planicie')), celulas: linha(linha('.')) } as unknown as MapaGerado;
  const vegetacao = { arvores: Array.from({ length: LADO }, (_, k) => ({ x: 20.5, z: z0 + k + 0.5, especie: 'mata' })) } as unknown as VegetacaoMapa;
  return { mapa, vegetacao };
}

function montar(semente = 7) {
  const palco = new THREE.Scene(), grupoChunks = new THREE.Group(), edicoes: EdicaoRelevo[] = [], abalos: unknown[][] = [], queimadas: number[] = [], lidos: [number, number][] = [];
  const primeira = janelaEm(0, 0, semente), mudancas = { edicoes, queimadaDoSave: (_semente: number): string | undefined => undefined };
  const janela = { origem: { x: 0, y: 0 }, mapa: primeira.mapa, superficie: { neveEm: (_x: number, _z: number) => 0 }, agua: undefined };
  const clima = { agora: { tipo: 'limpo', chuva: 0, neve: 0 }, get chuva() { return clima.agora.chuva; } };
  const tempo = { velocidade: 1, estacao: 0, estado: () => ({ estacao: tempo.estacao, diaDaEstacao: 14, diasDaEstacao: 28 }) };
  const corpo = { pos: { x: 20 * PX, y: 20 * PX } }, cortadas: { x: number; z: number }[] = [];
  const fogo = criarFogo({
    troncos: { levados: () => ({ versao: 0, celulas: new Map(), copas: new Set() }) },
    corte: { derrubadas: () => cortadas, desenho: () => ({ versao: cortadas.length, derrubadas: new Set(), entalhadas: new Set(), mato: new Set() }) },
    palco, cena: { grupoChunks, vegetacao: primeira.vegetacao }, janela, mudancas, clima, tempo, criatura: { corpo },
    vento: { em: (x: number, z: number) => (lidos.push([x, z]), { x: 0, y: 0 }) },
    camera: { rig: { focus: { x: 20, z: 20 } } }, fauna: { abalar: (...a: unknown[]) => void abalos.push(a) },
    chao: { visivel: () => 0, cena: (p: { x: number; y: number }) => ({ x: janela.origem.x + p.x / PX, z: janela.origem.y + p.y / PX }) },
    avisar: { queimada: ({ comCopa }: { comCopa: readonly unknown[] }) => void queimadas.push(comCopa.length) },
  } as unknown as Jogo);
  const q = (calendario = 0): Quadro => ({ real: DT, dt: DT, tempo: 0, calendario, agora: 0 });
  const passo = (segundos: number, calendario = 0): void => { for (let t = 0; t < segundos; t += DT) fogo.passo(q(calendario)); };
  const trocar = (x0: number, z0: number, antesDaTroca = (): void => {}, serra?: Uint8Array): MapaGerado => {
    const nova = janelaEm(x0, z0, semente);
    fogo.preparar({ ...nova, estatico: serra && ({ serra } as unknown as EstaticoJanela) });
    antesDaTroca();
    Object.assign(janela, { origem: { x: x0, y: z0 }, mapa: nova.mapa });
    fogo.mudou.janela();
    return nova.mapa;
  };
  const tiro = (x: number, z: number): void => fogo.impactos({ corpo: null as never, eventos: [], impactos: [{ x, z }], crateras: [] });
  return { fogo, cortadas, tiro, primeira, janela, mudancas, edicoes, abalos, queimadas, lidos, clima, tempo, grupoChunks, palco, q, passo, trocar };
}
const comecar = (semente?: number): ReturnType<typeof montar> => { const m = montar(semente); m.fogo.preparar({ ...m.primeira, estatico: undefined }); return m; };

describe('a grade do fogo', () => {
  it('não se lê antes de haver janela, e a primeira preparada já vale', () => {
    const m = montar();
    expect(() => m.fogo.testes.queimando(1, 1)).toThrow('antes de haver janela');
    m.fogo.preparar({ ...m.primeira, estatico: undefined });
    expect(m.fogo.testes.grade().carga).toEqual(fogoDaJanela(m.primeira.mapa, m.primeira.vegetacao, [], fogoJson).carga);
    expect(m.fogo.testes.grade().nAtivos).toBe(0);
  });

  it.each([['natural', false], ['artistico', true]] as const)('no %s, o chão em chamas é o da facetada: %s', (modo, sim) => {
    const m = comecar();
    m.fogo.tela({ modo, largura: 1, altura: 1, toque: true });
    m.tiro(20.5, 20.5);
    m.passo(2);
    expect(m.fogo.testes.grade().queimando()).toBeGreaterThan(0);
    // Debaixo da chama líquida o chão em chamas é carvão, não o vermelho da facetada.
    expect(UNIFORMES_QUEIMA_CHAO.uQueimaChaoPo.value).toBe(Number(!sim));
  });

  it('a janela em preparo não toma o lugar da de agora', () => {
    const m = comecar(), agora = m.fogo.testes.grade();
    m.fogo.preparar({ ...janelaEm(16, 0, 7), estatico: undefined });
    expect(m.fogo.testes.grade()).toBe(agora);
  });

  it.each([1, 7, 42])('na troca, o fogo aceso e a queimada seguem no mesmo lugar do mundo (semente %i)', (s) => {
    const m = comecar(s);
    m.tiro(24.5, 24.5);
    m.passo(30);
    const chamas = (): string[] => { const out: string[] = []; for (let x = 16; x < 40; x++) for (let z = 8; z < 40; z++) if (m.fogo.testes.queimando(x + 0.5, z + 0.5)) out.push(`${x},${z}`); return out; };
    const antes = chamas();
    expect(antes.length).toBeGreaterThan(3);
    m.trocar(16, 8);
    expect(chamas()).toEqual(antes);
    // A queimada fria também passa.
    m.passo(250);
    const grade = m.fogo.testes.grade(), marca = grade.queimado[(24 - 8) * LADO + 24 - 16];
    expect([chamas(), marca]).toEqual([[], 1]);
    m.trocar(8, 16);
    expect(m.fogo.testes.grade().queimado[(24 - 16) * LADO + 24 - 8]).toBe(marca);
  });

  it('o selo que chega com a janela já preparada vale nela também', () => {
    // Fora da parte comum: a grade da janela anterior não a traz.
    const m = comecar(), selo = { x: 56, z: 30, raio: 3, altura: -1.2 } as EdicaoRelevo;
    m.trocar(16, 0, () => { m.edicoes.push(selo); m.fogo.mudou.relevo({ selo }); });
    m.tiro(56, 30);
    expect(m.fogo.testes.queimando(56, 30)).toBe(false);
    m.tiro(40, 30);
    expect(m.fogo.testes.queimando(40, 30)).toBe(true);
  });

  it('usa a serra que o Worker mandou, no boot e na troca com os extras vencidos por uma cratera', () => {
    const URZAL = 2, m = montar(), serra = new Uint8Array(LADO * LADO).fill(URZAL), urze = (): number => m.fogo.testes.grade().carga.arbusto[5 * LADO + 5];
    m.fogo.preparar({ ...m.primeira, estatico: { serra } as unknown as EstaticoJanela });
    expect(urze()).toBeCloseTo(fogoJson.biomas.urzal.arbusto);
    m.trocar(16, 0, () => m.edicoes.push({ x: 40, z: 20, raio: 3, altura: -1.2 } as EdicaoRelevo), serra);
    expect(urze()).toBeCloseTo(fogoJson.biomas.urzal.arbusto);
  });

  it('a cratera que veio do save já é terra exposta na primeira grade', () => {
    const m = montar();
    m.edicoes.push({ x: 30, z: 30, raio: 3, altura: -1.2 } as EdicaoRelevo);
    m.fogo.preparar({ ...m.primeira, estatico: undefined });
    m.tiro(30, 30);
    m.tiro(40, 30);
    expect([m.fogo.testes.queimando(30, 30), m.fogo.testes.queimando(40, 30)]).toEqual([false, true]);
  });

  it('a cratera apaga o que queimava nela', () => {
    const m = comecar(), selo = { x: 30, z: 30, raio: 3, altura: -1.2 } as EdicaoRelevo;
    m.tiro(30, 30);
    m.edicoes.push(selo);
    m.fogo.mudou.relevo({ selo });
    expect(m.fogo.testes.queimando(30, 30)).toBe(false);
  });
});

describe('o quadro do fogo', () => {
  it('o tiro acende onde bate e abala os bichos dali', () => {
    const m = comecar();
    m.fogo.impactos({ corpo: null as never, eventos: [], impactos: [{ x: 24.5, z: 24.5 }, { x: 8.2, z: 30.1 }], crateras: [] });
    expect([m.fogo.testes.queimando(24.5, 24.5), m.fogo.testes.queimando(8.2, 30.1)]).toEqual([true, true]);
    expect(m.abalos).toEqual([['fogo', 24.5, 24.5], ['fogo', 8.2, 30.1]]);
  });

  it('apagado, não lê o vento; aceso, lê o do lugar da chama no mundo', () => {
    const m = comecar();
    m.trocar(16, 8);
    m.passo(1);
    expect(m.lidos).toEqual([]);
    m.tiro(24.5, 24.5);
    m.passo(0.2);
    expect(m.lidos[0]).toEqual([24.5, 24.5]);
  });

  it('o raio da tempestade seca acende sozinho; com o céu limpo, nada acende', () => {
    const acendeu = (tipo: string): boolean => {
      const m = comecar();
      Object.assign(m.clima.agora, { tipo, chuva: 0.1 });
      for (let s = 0; s < 3000 && !m.fogo.testes.grade().nAtivos; s++) m.fogo.passo({ ...m.q(), dt: 1 });
      return m.fogo.testes.grade().nAtivos > 0;
    };
    expect([acendeu('tempestade'), acendeu('limpo')]).toEqual([true, false]);
  });

  it('a neve funda não deixa acender no lugar dela', () => {
    const m = comecar();
    m.trocar(16, 8);
    m.janela.superficie.neveEm = (x: number, z: number) => (x === 24.5 && z === 26.5 ? 1 : 0);
    m.tiro(24.5, 26.5);
    m.tiro(34.5, 30.5);
    expect([m.fogo.testes.queimando(24.5, 26.5), m.fogo.testes.queimando(34.5, 30.5)]).toEqual([false, true]);
  });

  it('a chuva que passou ainda umedece, e seca com os dias de jogo', () => {
    const secura = (diasDepois: number): number => {
      const m = comecar(), lidas: number[] = [];
      m.tempo.estacao = 1;
      m.clima.agora.chuva = 0.8;
      m.passo(0.1);
      m.clima.agora.chuva = 0;
      m.fogo.passo(m.q(diasDepois * 86400));
      const grade = m.fogo.testes.grade(), acender = grade.acender.bind(grade);
      grade.acender = (c, amb, agua) => (lidas.push(amb!.secura), acender(c, amb, agua));
      m.tiro(24.5, 24.5);
      return lidas[0];
    };
    expect(secura(0)).toBeCloseTo(securaDoTempo(1, 0.5, 0.8, fogoJson));
    expect(secura(2)).toBeCloseTo(securaDoTempo(1, 0.5, 0.8 * Math.exp(-2), fogoJson));
  });

  it('com o tempo voltando, a queimada não rebrota', () => {
    const resta = (velocidade: number): number => {
      const m = comecar();
      m.tiro(24.5, 24.5);
      m.passo(70);
      m.tempo.velocidade = velocidade;
      m.passo(4, 1800);
      const g = m.fogo.testes.grade();
      return g.resta.capim[24 * LADO + 24];
    };
    expect(resta(-1)).toBeLessThan(0.05);
    expect(resta(1)).toBeGreaterThan(0.5);
  });

  it('avisa as copas que o fogo levou e as entrega a quem ainda não ouve, uma vez', () => {
    const m = comecar(), todas = Array.from({ length: LADO }, (_, k) => ({ x: 20.5, z: k + 0.5, raio: 1 })) as never[];
    expect(m.fogo.copasDePe(todas, false)).toEqual({ comCopa: todas, refazerChao: false });
    m.tiro(20.5, 24.5);
    m.passo(120);
    const comCopa = m.fogo.copas({ ...m.q(), dt: 1 });
    expect(comCopa!.length).toBeLessThan(LADO);
    expect(m.queimadas).toEqual([comCopa!.length]);
    expect(m.fogo.copas({ ...m.q(), dt: 1 })).toBeNull();
    // A lista da janela que troca já sai sem elas, e o chão que nasceu com todas se refaz.
    expect(m.fogo.copasDePe(todas, false)).toEqual({ comCopa, refazerChao: true });
  });

  it('o chunk que entra na cena recebe a queima no mesmo quadro', () => {
    const m = comecar();
    m.fogo.aquecer();
    m.fogo.aquecer();
    m.tiro(20.5, 24.5);
    m.passo(120);
    const copa = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    copa.name = 'flora:copa';
    copa.userData.tipo = 'copa';
    copa.setMatrixAt(0, new THREE.Matrix4().makeTranslation(20.5, 0, 24.5));
    m.palco.add(m.grupoChunks);
    m.grupoChunks.add(copa);
    m.fogo.passo(m.q());
    const e = new THREE.Matrix4();
    copa.getMatrixAt(0, e);
    expect(new THREE.Vector3().setFromMatrixScale(e).y).toBeLessThan(0.5);
  });
});

it('o verdor que o Worker mandou vale em toda montagem: a primeira, a da troca e a refeita por um selo', () => {
  const m = montar(), verdor = new Float32Array(LADO * LADO).fill(0.37), estatico = { verdor } as unknown as EstaticoJanela;
  m.fogo.preparar({ ...m.primeira, estatico });
  expect(m.fogo.testes.grade().verdor).toEqual(verdor);
  const nova = janelaEm(16, 0, 7);
  m.fogo.preparar({ ...nova, estatico });
  m.edicoes.push({ x: 40, z: 24, ...SELO_RELEVO.cratera } as never);
  Object.assign(m.janela, { origem: { x: 16, y: 0 }, mapa: nova.mapa });
  m.fogo.mudou.janela();
  expect(m.fogo.testes.grade().verdor).toEqual(verdor);
});

it('INCÊNDIO NO MATO SECO começa onde há seco em volta, e não na ilha seca mais perto', () => {
  const m = montar(), verdor = new Float32Array(LADO * LADO), corpo = 20;
  // Tudo verde até 14 m dela, menos uma célula aqui e ali; dali em diante, seco.
  for (let i = 0; i < verdor.length; i++) if (Math.hypot((i % LADO) - corpo, Math.floor(i / LADO) - corpo) < 14 && i % 5) verdor[i] = 0.6;
  m.fogo.preparar({ ...m.primeira, estatico: { verdor } as unknown as EstaticoJanela });
  m.tempo.estacao = 1;
  m.passo(0.1);
  expect(m.fogo.testes.incendio()).toBe(true);
  expect(m.fogo.maisPerto(20, 20, 60)!.d).toBeGreaterThan(11);
});

describe('a queimada que fica', () => {
  const foto = (m: ReturnType<typeof montar>, em: (n: number) => number): string[] => {
    const g = m.fogo.testes.grade(), [ox, oz] = g.origem, out: string[] = [];
    g.queimado.forEach((q, i) => { if (q > 0) out.push(`${ox + (i % LADO)},${oz + Math.floor(i / LADO)}:${em(g.resta.capim[i]).toFixed(1)}`); });
    return out.sort();
  };

  it('o que saiu da janela volta igual, mesmo passando por uma janela já preparada antes', () => {
    const m = comecar();
    m.tiro(24.5, 24.5);
    m.passo(300);
    const antes = foto(m, (n) => n);
    expect(antes.length).toBeGreaterThan(10);
    const longe = m.trocar(480, 0);
    expect(foto(m, (n) => n)).toEqual([]);
    m.trocar(0, 0);
    expect(foto(m, (n) => n)).toEqual(antes);
    // Volta à mesma janela de longe, sem prepará-la de novo: o que queimou nela já rebrotou, e a grade velha não vale.
    const deLonge = (): void => { Object.assign(m.janela, { origem: { x: 480, y: 0 }, mapa: longe }); m.fogo.mudou.janela(); };
    deLonge();
    m.tiro(500.5, 10.5);
    m.passo(300);
    expect(foto(m, (n) => n).length).toBeGreaterThan(10);
    m.trocar(0, 0);
    m.passo(1, 86400);
    deLonge();
    expect(foto(m, (n) => n)).toEqual([]);
  });

  it('o fogo de fora não entra no que a água de agora molha, na troca e ao abrir', () => {
    const alem = (m: ReturnType<typeof montar>, x: number): number => foto(m, (n) => n).filter((k) => Number(k.split(',')[0]) >= x).length;
    const molhada = { largura: LADO, altura: LADO, umidade: new Float32Array(LADO * LADO).fill(1), agua: new Float32Array(LADO * LADO) };
    const naBorda = (): ReturnType<typeof montar> => { const m = comecar(); m.tempo.estacao = 1; m.trocar(-16, 0); m.tiro(27.5, 24.5); m.passo(300); return m; };
    const abrir = (texto: string, agua: unknown): number => { const n = montar(); n.tempo.estacao = 1; Object.assign(n.janela, { agua }); n.mudancas.queimadaDoSave = () => texto; n.fogo.preparar({ ...n.primeira, estatico: undefined }); return alem(n, 32); };
    const [seco, molhado] = [naBorda(), naBorda()], texto = seco.fogo.guardar();
    expect(abrir(texto, undefined)).toBeGreaterThan(20);
    expect(abrir(texto, molhada)).toBe(0);
    seco.trocar(0, 0);
    Object.assign(molhado.janela, { agua: molhada });
    molhado.trocar(0, 0);
    expect(alem(seco, 32)).toBeGreaterThan(20);
    expect(alem(molhado, 32)).toBe(0);
  });

  it('o que queimou no seco longe dela volta com a hora de apagar e com o que já rebrotou', () => {
    const m = comecar();
    m.tempo.estacao = 1;
    m.tiro(24.5, 24.5);
    m.passo(120);
    m.trocar(480, 0);
    const saiu = m.fogo.testes.grade().relogio;
    m.passo(200, 60);
    m.trocar(0, 0);
    const g = m.fogo.testes.grade(), longe = [...g.ativos()].filter((i) => g.apagouEm[i] > saiu && g.apagouEm[i] < g.relogio - 5 && g.calor[i] <= 0);
    expect(longe.length).toBeGreaterThan(5);
    for (const i of longe) expect(g.rebrotou[i]).toBeGreaterThan(0);
  });

  it('a beira da janela que saiu volta com o que já rebrotou', () => {
    const m = comecar();
    m.tempo.estacao = 1;
    m.tiro(3.5, 24.5);
    m.passo(300);
    m.passo(8, 600);
    m.trocar(480, 0);
    m.trocar(-16, 0);
    // A coluna 0 do mundo, a beira de antes: queimou inteira, e o que voltou é o que já não falta.
    const g = m.fogo.testes.grade(), beira = Array.from({ length: LADO }, (_, z) => z * LADO + 16).filter((i) => g.apagouEm[i] > 0 && g.calor[i] <= 0);
    expect(beira.length).toBeGreaterThan(10);
    expect(Math.max(...beira.map((i) => g.rebrotou[i]))).toBeGreaterThan(0.3);
    for (const i of beira) expect(Math.abs(g.rebrotou[i] + g.capimQueimado(i) - 1)).toBeLessThan(0.1);
  });

  it('longe dela a queimada rebrota no ritmo da estação', () => {
    const m = comecar();
    m.tiro(24.5, 24.5);
    m.passo(300);
    m.trocar(480, 0);
    // 30 dias de primavera.
    m.passo(1, 86400);
    m.trocar(0, 0);
    expect(foto(m, (n) => n)).toEqual([]);
  });

  it('vai ao save e volta dele no começo, com a janela e o que está longe', () => {
    const m = comecar();
    expect([montar().fogo.guardar(), m.fogo.guardar()]).toEqual(['', '']);
    m.tiro(24.5, 24.5);
    m.passo(300);
    const antes = foto(m, Math.round), texto = m.fogo.guardar();
    const n = montar();
    n.mudancas.queimadaDoSave = (s) => (s === 7 ? texto : undefined);
    n.fogo.preparar({ ...n.primeira, estatico: undefined });
    expect(foto(n, Math.round)).toEqual(antes);
    // Só o começo lê o save: a janela seguinte não o soma de novo.
    n.trocar(480, 0);
    expect(foto(n, Math.round)).toEqual([]);
  });
});

describe('ferir e fumaça', () => {
  it('uma pergunta só diz quem o fogo queima: o impacto, a chama e a exceção do elemento', () => {
    const m = comecar();
    expect(m.fogo.fere({ x: 24.5, z: 24.5 })).toBe(false);
    m.tiro(24.5, 24.5);
    // A 1,5 m do impacto ainda não há chama, mas o tiro queima.
    expect([m.fogo.testes.queimando(26, 24.5), m.fogo.fere({ x: 26, z: 24.5 })]).toEqual([false, true]);
    expect(m.fogo.fere({ x: 24.5, z: 24.5, elemento: 'fogo' })).toBe(false);
    m.passo(4.2);
    let chama: [number, number] | null = null;
    for (let x = 0; x < LADO; x++) for (let z = 0; z < LADO; z++) if (m.fogo.testes.queimando(x + 0.5, z + 0.5)) chama = [x + 0.5, z + 0.5];
    const [x, z] = chama!;
    expect([m.fogo.fere({ x, z }), m.fogo.fere({ x, z, alto: 2 }), m.fogo.fere({ x: 40, z: 40 })]).toEqual([true, false, false]);
  });

  it.each([1, 7])('a fumaça aparece no fogo, espanta os bichos dali e segue no lugar na troca de janela (semente %i)', (s) => {
    const m = comecar(s);
    expect([m.fogo.fumaca(24.5, 24.5), m.fogo.temFumaca()]).toEqual([0, false]);
    m.tiro(24.5, 24.5);
    m.abalos.length = 0;
    m.passo(45);
    expect(m.fogo.temFumaca()).toBe(true);
    const antes = m.fogo.fumaca(24.5, 24.5);
    expect(antes).toBeGreaterThan(0.4);
    expect(m.abalos.length).toBeGreaterThan(0);
    for (const [tipo, x, z] of m.abalos as [string, number, number][]) {
      expect(tipo).toBe('fumaca');
      expect(Math.hypot(x - 24.5, z - 24.5)).toBeLessThan(9);
    }
    m.trocar(16, 8);
    expect(m.fogo.fumaca(24.5, 24.5)).toBe(antes);
    // E a que nasce depois fica no fogo dela, no pedaço que só a janela nova tem.
    m.tiro(56.5, 48.5);
    m.passo(45);
    expect(m.fogo.fumaca(56.5, 48.5)).toBeGreaterThan(0.4);
  });

  it('apagado o fogo, a fumaça some e os bichos têm paz', () => {
    const m = comecar();
    m.tiro(24.5, 24.5);
    m.passo(400);
    m.abalos.length = 0;
    m.passo(5);
    expect([m.fogo.testes.grade().queimando(), m.fogo.fumaca(24.5, 24.5), m.abalos.length, m.fogo.temFumaca()]).toEqual([0, 0, 0, false]);
  });
});

it('INCÊNDIO NO MATO SECO acende perto dela, fora do alcance do pé, e só se há mato seco', () => {
  const m = comecar();
  expect([m.fogo.testes.incendio(), m.fogo.testes.grade().nAtivos]).toEqual([false, 0]);
  m.tempo.estacao = 1;
  // Chovia até este toque: o céu limpo só chega no quadro seguinte.
  m.clima.agora.chuva = 1;
  m.passo(0.1);
  expect(m.fogo.testes.incendio()).toBe(true);
  m.clima.agora.chuva = 0;
  const perto = m.fogo.maisPerto(20, 20, 12)!;
  expect(perto.n).toBe(1);
  expect(perto.d).toBeGreaterThan(5);
  m.passo(200);
  expect(m.fogo.maisPerto(20, 20, 60)!.n).toBeGreaterThan(40);
});

it('ÁRVORE EM CHAMAS acende a mais perto dela, fora do pé, e a cada toque outra', () => {
  const m = comecar(), g = m.fogo.testes.grade();
  m.tempo.estacao = 1;
  m.passo(0.1);
  for (const n of [1, 2]) {
    expect(m.fogo.testes.arvore()).toBe(true);
    const acesas = [...g.ativos()].filter((i) => g.calor[i] > 0);
    expect(acesas.length).toBe(n);
    for (const i of acesas) expect([g.carga.arvore[i] > 0, Math.abs(Math.floor(i / LADO) - 20)]).toEqual([true, 5]);
  }
});

it('ÁRVORE EM CHAMAS pega como no seco, mesmo que chovesse até o toque', () => {
  const secura = (chuva: number): number => {
    const m = comecar(), acender = vi.spyOn(m.fogo.testes.grade(), 'acender');
    m.tempo.estacao = 1;
    m.clima.agora.chuva = chuva;
    m.passo(0.1);
    m.fogo.testes.arvore();
    return acender.mock.calls[0][1]!.secura;
  };
  expect(secura(0)).toBeGreaterThan(0.5);
  expect(secura(1)).toBe(secura(0));
});

it('a queimada de teste mostra a mesma mancha em cada idade; só a fresca tem brasa', () => {
  const m = comecar(), g = m.fogo.testes.grade(), i = 22 * LADO + 24;
  let celulas: number[] | null = null;
  for (const capim of [0, 0.34, 0.76]) {
    expect(m.fogo.testes.queimada(capim)).toBe(true);
    const tem = [...g.ativos()].sort((a, b) => a - b);
    expect(tem.length).toBeGreaterThan(150);
    expect(tem).toEqual(celulas ?? tem);
    celulas = tem;
    expect(1 - g.capimQueimado(i)).toBeCloseTo(capim, 5);
    // O arbusto e a árvore levam mais dias: na mesma idade, voltaram menos.
    expect(1 - g.arbustoQueimado(i)).toBeCloseTo((capim * 3) / 7, 5);
    expect(brasaDoChao(g, i)).toBe(capim > 0 ? 0 : 1);
    expect(m.fogo.miuda(24.5, 22.5) < 1).toBe(true);
  }
  expect(g.queimando()).toBe(0);
});

it('a queimada de teste não pinta o que o fogo não queima, e diz quando não há mato', () => {
  const m = comecar(), g = m.fogo.testes.grade(), brejo = 22 * LADO + 24;
  g.definirCelula({ x: 24, y: 22 }, fichaDaCelula('margem', null, false, fogoJson));
  expect(m.fogo.testes.queimada(0)).toBe(true);
  expect(g.queimado[brejo]).toBe(0);
  expect(g.queimado[brejo + 1]).toBeGreaterThan(0);
  g.carga.capim.fill(0);
  expect(m.fogo.testes.queimada(0)).toBe(false);
});

it('o jogo: a flor e a folhagem do cenário vivo leem o fogo', () => {
  expect(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')).toMatch(/cenarioVivo\.quadro\([^;]*miuda: [^;]*jogo\.fogo\.miuda\b/);
});

it('o ensaio reacende o fogo em volta dela só quando ele míngua', () => {
  const m = comecar();
  m.fogo.testes.manterAceso();
  const n = m.fogo.testes.grade().queimando();
  expect(n).toBeGreaterThan(200);
  // Já crescido: a cena se mede nos primeiros segundos.
  expect(m.fogo.testes.grade().calor.reduce((s, c) => s + c)).toBeGreaterThan(0.5 * n);
  for (let x = 0; x < LADO; x++) for (let z = 0; z < LADO; z++) if (m.fogo.testes.queimando(x + 0.5, z + 0.5)) { const r = Math.hypot(x + 0.5 - 20, z + 0.5 - 20); expect(r).toBeGreaterThan(1); expect(r).toBeLessThan(9.8); }
  for (let k = 0; k < LADO; k++) m.fogo.testes.grade().acender({ x: k, y: 40 }, AMBIENTE_NEUTRO);
  const cheio = m.fogo.testes.grade().queimando();
  m.fogo.testes.manterAceso();
  expect(m.fogo.testes.grade().queimando()).toBe(cheio);
});

it('a árvore cortada enquanto o fogo a seca segue seca, na janela nova também, e no lugar dela só o capim arde', () => {
  const m = comecar(), a = m.primeira.vegetacao.arvores[24];
  const aqui = (): { g: ReturnType<typeof m.fogo.testes.grade>; i: number } => { const g = m.fogo.testes.grade(); return { g, i: g.indice({ x: Math.floor(a.x - g.origem[0]), y: Math.floor(a.z - g.origem[1]) }) }; };
  m.tempo.estacao = 1;
  // Além do que o foco alcança no verde.
  m.tiro(a.x + 5, a.z);
  const antes = aqui();
  antes.g.verdor[antes.i] = 0.6;
  for (let t = 0; t < 300 && antes.g.ressecado[antes.i] < 0.05; t++) m.passo(1);
  const secou = antes.g.ressecado[antes.i];
  expect(secou).toBeGreaterThan(0);
  m.cortadas.push(a);
  m.fogo.derrubou(a);
  m.trocar(4, 0);
  const { g, i } = aqui();
  expect([g.ressecado[i], g.carga.arvore[i], g.resta.arvore[i]]).toEqual([secou, 0, 0]);
  m.tiro(a.x, a.z);
  for (let t = 0; t < 5; t++) { m.passo(1); expect(g.acesas[i] & 4).toBe(0); }
  expect(g.calor[i]).toBeGreaterThan(0);
  m.passo(60);
  expect([g.calor[i], g.resta.capim[i]]).toEqual([0, 0]);
});

it('a árvore cortada não tem copa que arda: na hora, na grade que chega e ao abrir o jogo', () => {
  const m = comecar(), [a, b] = m.primeira.vegetacao.arvores.filter((v) => v.x > 18 && v.x < 60 && v.z > 18 && v.z < 60);
  const copa = (p: { x: number; z: number }): number => { const g = m.fogo.testes.grade(); return g.carga.arvore[g.indice({ x: Math.floor(p.x - g.origem[0]), y: Math.floor(p.z - g.origem[1]) })]; };
  expect(copa(a)).toBeGreaterThan(0);
  const g0 = m.fogo.testes.grade(), cel = g0.indice({ x: Math.floor(b.x - g0.origem[0]), y: Math.floor(b.z - g0.origem[1]) }), resta = g0.resta.arvore[cel];
  Object.assign(g0.resta.arvore, { [cel]: 0 });
  g0.queimado[cel] = 1;
  expect([m.fogo.semCopa(a), m.fogo.semCopa(b), m.fogo.semCopa({ x: -1e4, z: 0 })]).toEqual([false, true, false]);
  Object.assign(g0.resta.arvore, { [cel]: resta });
  g0.queimado[cel] = 0;
  m.cortadas.push(a);
  m.fogo.derrubou(a);
  expect([copa(a), copa(b) > 0]).toEqual([0, true]);
  m.trocar(16, 0);
  expect([copa(a), copa(b) > 0]).toEqual([0, true]);
  const outro = montar();
  outro.cortadas.push(a);
  outro.fogo.preparar({ ...outro.primeira, estatico: undefined });
  const g = outro.fogo.testes.grade();
  expect(g.carga.arvore[g.indice({ x: Math.floor(a.x), y: Math.floor(a.z) })]).toBe(0);
});
