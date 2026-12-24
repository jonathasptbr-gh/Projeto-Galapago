import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import {
  CONTATO_DADOS, type Colisor, colisoresDaFlora, colisoresDe, decidir, distanciaAoEixo, limitesDoPorte,
} from '../src/sim/contato';
import { arvoreBatida } from '../src/sim/derrubar';
import { type ObjetoMapa, type Terrenos, Mundo, REGRA_RELEVO } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

// R7 (docs/guias/criatura.md#contato-e-pulo-automático-r7): contato fino e pulo automático.
const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;
const PX = 32;

function mapa(larg = 24, alt = 9, objetos: ObjetoMapa[] = []): Mundo {
  return Mundo.criar({ celula_px: PX, celulas: Array.from({ length: alt }, () => ','.repeat(larg)), objetos }, terrenos);
}

function corpo(pos: Vec2, porte = 1): Corpo {
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = { ...pos };
  c.porte = porte;
  return c;
}

/** Tronco caído (px) de a até b, raio e altura em m. */
function tronco(a: Vec2, b: Vec2, raioM: number, alturaM: number): Colisor {
  return { tipo: 'tronco', a, b, raio: raioM * PX, altura: alturaM };
}

function pedra(p: Vec2, raioM: number, alturaM: number): Colisor {
  return { tipo: 'pedra', a: p, b: { ...p }, raio: raioM * PX, altura: alturaM };
}

interface Volta {
  eventos: string[];
  t: number;
  /** Menor distância do centro dela ao eixo do colisor dado. */
  perto: number;
  boteNoAr: boolean;
  passou: boolean;
}

/** Anda uma rota reta de `a` a `b` até o fim (ou `seg` s). */
function andar(m: Mundo, c: Corpo, b: Vec2, seg = 12, vigiar?: Colisor, correr = false): Volta {
  const pts: Vec2[] = [];
  for (let i = 1; i <= 30; i++) pts.push(v2(c.pos.x + ((b.x - c.pos.x) * i) / 30, c.pos.y + ((b.y - c.pos.y) * i) / 30));
  c.comandar({ acao: 'mover', pontos: pts }, m, []);
  if (correr) {
    c.comandar({ acao: 'segurar' }, m, []);
  }
  const eventos: string[] = [];
  let t = 0;
  let perto = Infinity;
  let boteNoAr = false;
  while (c.emRota() && t < seg) {
    c.passo(DT, m, []);
    eventos.push(...c.drenarEventos());
    if (vigiar && !c.noAr()) perto = Math.min(perto, distanciaAoEixo(c.pos, vigiar));
    boteNoAr ||= c._bote;
    t += DT;
  }
  return { eventos, t, perto, boteNoAr, passou: !c.emRota() };
}

describe('R7 — limites pelo porte', () => {
  it('a régua: adulto, filhote e bola de pelo', () => {
    const adulto = limitesDoPorte(CONTATO_DADOS, 1);
    const filhote = limitesDoPorte(CONTATO_DADOS, 0.75);
    const bola = limitesDoPorte(CONTATO_DADOS, 0.5);
    expect(adulto.sobe).toBeCloseTo(0.45);
    expect(filhote.sobe).toBeCloseTo(0.3375);
    expect(bola.sobe).toBeCloseTo(0.225);
    expect(adulto.passaPorCima).toBeCloseTo(0.12);
    expect(bola.contorna).toBeCloseTo(0.175);
    expect(adulto.desce).toBeCloseTo(0.9);
  });

  it('contorna ou pula: árvore, pedra estreita, tronco atravessado, alto, pisa por cima', () => {
    const lim = limitesDoPorte(CONTATO_DADOS, 1);
    const dir = v2(1, 0);
    const arvore: Colisor = { tipo: 'arvore', a: v2(0, 0), b: v2(0, 0), raio: 10, altura: 99 };
    expect(decidir(arvore, dir, lim, PX)).toBe('contorna');
    expect(decidir(pedra(v2(0, 0), 0.25, 0.3), dir, lim, PX)).toBe('contorna');
    expect(decidir(pedra(v2(0, 0), 0.5, 0.35), dir, lim, PX)).toBe('pula');
    expect(decidir(pedra(v2(0, 0), 0.6, 0.55), dir, lim, PX)).toBe('alto');
    expect(decidir(pedra(v2(0, 0), 0.3, 0.08), dir, lim, PX)).toBe('passa');
    // o mesmo tronco: atravessado ela pula; ao comprido (estreito de frente) contorna
    const t = tronco(v2(0, -64), v2(0, 64), 0.15, 0.3);
    expect(decidir(t, dir, lim, PX)).toBe('pula');
    expect(decidir(t, v2(0, 1), lim, PX)).toBe('contorna');
  });

  it('porte pequeno × grande: o tronco de 30 cm é baixo para o adulto e alto para a bola de pelo', () => {
    const t = tronco(v2(0, -64), v2(0, 64), 0.15, 0.3);
    expect(decidir(t, v2(1, 0), limitesDoPorte(CONTATO_DADOS, 1), PX)).toBe('pula');
    expect(decidir(t, v2(1, 0), limitesDoPorte(CONTATO_DADOS, 0.75), PX)).toBe('pula');
    expect(decidir(t, v2(1, 0), limitesDoPorte(CONTATO_DADOS, 0.5), PX)).toBe('alto');
  });
});

describe('R7 — pulo automático no obstáculo', () => {
  // um tronco caído atravessando o mapa inteiro (não dá para contornar)
  const atravessado = (alturaM: number): Colisor => tronco(v2(10 * PX, -PX), v2(10 * PX, 10 * PX), alturaM / 2, alturaM);

  it('pula sozinha o tronco baixo, sem gastar o bote, e o caminho segue', () => {
    const m = mapa();
    const log = atravessado(0.3);
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(4 * PX, 4.5 * PX));
    expect(c.puloAuto).toBe(true); // R7: o padrão volta a ser ligado
    const r = andar(m, c, v2(18 * PX, 4.5 * PX), 12, log);
    expect(r.eventos).toContain('pulo:auto');
    expect(r.eventos).toContain('pulo:obstaculo:tronco');
    expect(r.boteNoAr).toBe(false);
    expect(r.passou).toBe(true);
    expect(c.pos.x).toBeGreaterThan(16 * PX);
  });

  it('o alto bloqueia sem o bote; o bote passa', () => {
    const m = mapa();
    const log = atravessado(0.6);
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(4 * PX, 4.5 * PX));
    const r = andar(m, c, v2(18 * PX, 4.5 * PX), 6, log);
    expect(r.eventos).not.toContain('pulo:auto');
    expect(c.pos.x).toBeLessThan(10 * PX);
    expect(c.emRota()).toBe(true); // a rota fica guardada
    // o bote do jogador cruza
    expect(c.comandar({ acao: 'pular' }, m, [])).toBe('ok: bote');
    for (let t = 0; t < 4 && c.emRota(); t += DT) c.passo(DT, m, []);
    expect(c.pos.x).toBeGreaterThan(10 * PX);
  });

  it('pulo automático desligado: o tronco baixo também bloqueia', () => {
    const m = mapa();
    const log = atravessado(0.3);
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(4 * PX, 4.5 * PX));
    c.puloAuto = false;
    const r = andar(m, c, v2(18 * PX, 4.5 * PX), 5, log);
    expect(r.eventos).not.toContain('pulo:auto');
    expect(c.pos.x).toBeLessThan(10 * PX);
  });

  it('porte: a bola de pelo não pula sozinha o tronco que o adulto pula', () => {
    const m = mapa();
    const log = atravessado(0.3);
    colisoresDe(m).definir('flora', [log]);
    const bola = corpo(v2(4 * PX, 4.5 * PX), 0.5);
    const r = andar(m, bola, v2(18 * PX, 4.5 * PX), 6, log);
    expect(r.eventos).not.toContain('pulo:auto');
    expect(bola.pos.x).toBeLessThan(10 * PX);
    const filhote = corpo(v2(4 * PX, 4.5 * PX), 0.75);
    const r2 = andar(m, filhote, v2(18 * PX, 4.5 * PX), 12, log);
    expect(r2.eventos).toContain('pulo:auto');
    expect(r2.passou).toBe(true);
  });

  it('pedra pequena estreita: contorna sem pular e a rota termina', () => {
    const m = mapa();
    const p = pedra(v2(10 * PX, 4.5 * PX), 0.25, 0.3);
    colisoresDe(m).definir('flora', [p]);
    const c = corpo(v2(4 * PX, 4.5 * PX));
    const r = andar(m, c, v2(18 * PX, 4.5 * PX), 12, p);
    expect(r.passou).toBe(true);
    expect(r.eventos).not.toContain('pulo:auto');
    expect(r.perto).toBeGreaterThan(p.raio);
    expect(c.pos.x).toBeGreaterThan(16 * PX);
  });
});

describe('R7 — árvore: contorna andando, esbarra correndo', () => {
  const ARVORE = { tipo: 'arvore', celula: [10, 4] } as ObjetoMapa;

  it('o estreito (árvore) não trava: a rota termina, rente ou com folga', () => {
    for (const y of [4.5, 4.3, 4.7, 4.95]) {
      const m = mapa(24, 9, [ARVORE]);
      const c = corpo(v2(4 * PX, y * PX));
      const r = andar(m, c, v2(18 * PX, y * PX));
      expect(r.passou, `y=${y}`).toBe(true);
      expect(c.pos.x, `y=${y}`).toBeGreaterThan(16 * PX);
    }
  });

  it('duas árvores com vão estreito: passa entre elas (sem a folga), sem travar', () => {
    // troncos a 1,6 m um do outro: o vão de ~0,6 m cabe o corpo só sem a folga
    const m = mapa(24, 9);
    const a1: Colisor = { tipo: 'arvore', a: v2(10 * PX, 3.7 * PX), b: v2(10 * PX, 3.7 * PX), raio: 0.3 * PX, altura: 99 };
    const a2: Colisor = { tipo: 'arvore', a: v2(10 * PX, 5.3 * PX), b: v2(10 * PX, 5.3 * PX), raio: 0.3 * PX, altura: 99 };
    colisoresDe(m).definir('arvores', [a1, a2]);
    const c = corpo(v2(4 * PX, 4.5 * PX));
    const r = andar(m, c, v2(18 * PX, 4.5 * PX));
    expect(r.passou).toBe(true);
    expect(c.pos.x).toBeGreaterThan(16 * PX);
  });

  it('andando (ou trotando), contorna a árvore com folga e não esbarra', () => {
    const m = mapa(24, 9, [ARVORE]);
    const tronco0 = m.centro({ x: 10, y: 4 });
    const arv: Colisor = { tipo: 'arvore', a: tronco0, b: tronco0, raio: CONTATO_DADOS.raio_arvore_m * PX, altura: 99 };
    const c = corpo(v2(4 * PX, tronco0.y));
    const r = andar(m, c, v2(18 * PX, tronco0.y), 12, arv);
    expect(r.passou).toBe(true);
    expect(r.eventos).not.toContain('esbarrao:arvore');
    const lim = limitesDoPorte(CONTATO_DADOS, 1);
    expect(r.perto).toBeGreaterThanOrEqual(arv.raio + (lim.raioCorpo + lim.folgaArvore) * PX - 1);
  });

  it('na corrida acelerada, esbarra na árvore (tranco) e o esbarrão do E3c derruba fruto', () => {
    const m = mapa(24, 9, [ARVORE]);
    const tronco0 = m.centro({ x: 10, y: 4 });
    const c = corpo(v2(4 * PX, tronco0.y));
    const arvoreFruto = { chave: 'macieira', x: tronco0.x / PX, z: tronco0.y / PX };
    const pts: Vec2[] = [];
    for (let i = 1; i <= 30; i++) pts.push(v2(4 * PX + (14 * PX * i) / 30, tronco0.y));
    c.comandar({ acao: 'mover', pontos: pts }, m, []);
    c.comandar({ acao: 'segurar' }, m, []);
    const eventos: string[] = [];
    const derrubadas: string[] = [];
    let noEsbarrao = -1;
    for (let t = 0; t < 12 && c.emRota(); t += DT) {
      c.passo(DT, m, []);
      const ev = c.drenarEventos();
      eventos.push(...ev);
      if (ev.includes('esbarrao:arvore')) {
        noEsbarrao = Math.hypot(c.pos.x - tronco0.x, c.pos.y - tronco0.y) / PX;
        const a = arvoreBatida({ x: c.esbarraoEm!.arvore.x / PX, z: c.esbarraoEm!.arvore.y / PX }, [arvoreFruto]);
        if (a) derrubadas.push(a.chave);
      }
    }
    expect(eventos.filter((e) => e === 'esbarrao:arvore')).toHaveLength(1);
    // encostou no tronco (o corpo sem folga), a menos de um passo dele
    expect(noEsbarrao).toBeGreaterThan(0);
    expect(noEsbarrao).toBeLessThan(CONTATO_DADOS.raio_arvore_m + CONTATO_DADOS.raio_corpo_m + 0.35);
    expect(derrubadas).toEqual(['macieira']);
    // B48: o esbarrão para o animal e desfaz o caminho (antes ela dava a volta e seguia)
    expect(c.emRota()).toBe(false);
    expect(c.pos.x).toBeLessThan(tronco0.x);
    expect(eventos).toContain('rota:cancelada');
  });
});

describe('R7 — busca dos colisores perto', () => {
  /** A regra: as células do retângulo, linha a linha; cada colisor uma vez, na primeira em que aparece. */
  const naForca = (lista: readonly Colisor[], a: Vec2, b: Vec2, margem: number): Colisor[] => {
    const cel = (v: number): number => Math.floor(v / PX);
    const out: Colisor[] = [];
    for (let y = cel(Math.min(a.y, b.y) - margem); y <= cel(Math.max(a.y, b.y) + margem); y++) {
      for (let x = cel(Math.min(a.x, b.x) - margem); x <= cel(Math.max(a.x, b.x) + margem); x++) {
        for (const c of lista) {
          const toca = x >= cel(Math.min(c.a.x, c.b.x) - c.raio) && x <= cel(Math.max(c.a.x, c.b.x) + c.raio)
            && y >= cel(Math.min(c.a.y, c.b.y) - c.raio) && y <= cel(Math.max(c.a.y, c.b.y) + c.raio);
          if (toca && !out.includes(c)) out.push(c);
        }
      }
    }
    return out;
  };

  it('acha os mesmos, na mesma ordem e sem repetir, dentro e fora da grade; a lista nova vale na hora', () => {
    const rng = new Rng(9);
    const ponto = (de: number, ate: number): Vec2 => v2(de + rng.next() * (ate - de), de + rng.next() * (ate - de));
    const semear = (n: number): Colisor[] => Array.from({ length: n }, () => {
      const p = ponto(-300, 900);
      return rng.next() < 0.5 ? pedra(p, 0.2 + rng.next(), 0.5) : tronco(p, v2(p.x + rng.next() * 200 - 100, p.y + rng.next() * 200 - 100), 0.3, 0.6);
    });
    const col = colisoresDe({ celulaPx: PX });
    expect(col.perto(v2(0, 0), v2(9, 9), 40)).toEqual([]);
    let achados = 0;
    for (const n of [60, 5, 0, 90]) {
      const lista = semear(n);
      col.definir('flora', lista);
      for (let k = 0; k < 200; k++) {
        const a = ponto(-600, 1200), b = v2(a.x + rng.next() * 120 - 60, a.y + rng.next() * 120 - 60);
        const r = col.perto(a, b, 48);
        const e = naForca(lista, a, b, 48);
        expect(r.length).toBe(e.length);
        expect(r.every((c, i) => c === e[i])).toBe(true);
        achados += r.length;
      }
    }
    expect(achados).toBeGreaterThan(200);
  });
});

describe('R7 — colisores da flora', () => {
  it('pedra e tronco caído do plano viram colisores; o escombro da cratera não', () => {
    const cols = colisoresDaFlora([
      { tipo: 'rocha', malha: 'Rochas_0', x: 5, z: 6, giro: 0, escala: [0.5, 0.4, 0.5] },
      { tipo: 'rocha', malha: 'Rochas_1', x: 9, z: 9, giro: 0, escala: [0.5, 0.5, 0.5], escombro: true },
      { tipo: 'tronco_caido', malha: 'Troncos_caidos', x: 1, z: 2, giro: Math.PI / 2, escala: [0.62, 0.62, 0.62] },
      { tipo: 'samambaia', malha: 'Samambaias_0', x: 3, z: 3, giro: 0, escala: [1, 1, 1] },
    ]);
    expect(cols).toHaveLength(2);
    const [p, t] = cols;
    expect(p.tipo).toBe('pedra');
    expect(p.raio).toBeCloseTo(0.425);
    expect(p.altura).toBeCloseTo(0.312);
    expect(t.tipo).toBe('tronco');
    // +X da malha girado 90° em Y aponta para −Z
    expect(t.bx).toBeCloseTo(1);
    expect(t.bz).toBeCloseTo(2 - 3.7 * 0.62);
    // B44(a): o raio médio da malha (`RAIO_CAIDO`, 0,27; antes 0,28)
    expect(t.altura).toBeCloseTo(2 * 0.27 * 0.62);
    // o caído antigo, de ~35 cm, é baixo para o adulto
    expect(t.altura).toBeLessThanOrEqual(limitesDoPorte(CONTATO_DADOS, 1).sobe);
  });
});

describe('R7 — degrau do relevo', () => {
  // O degrau é um corte a pique; a treliça mais fina ainda o desenha a 50–67°, que ela já sobe a pé.
  const teto = REGRA_RELEVO.andarMaxGraus;
  beforeAll(() => { REGRA_RELEVO.andarMaxGraus = 45; });
  afterAll(() => { REGRA_RELEVO.andarMaxGraus = teto; });

  const LARG = 16;
  const GRAMA = Array.from({ length: 4 }, () => ','.repeat(LARG));
  /** Degrau de `dh` m em x = 5–5,1 células (falésia). */
  const degrau = (dh: number) => (x: number): number => (x <= 5 ? 0.4 : x >= 5.1 ? 0.4 + dh : 0.4 + (x - 5) * 10 * dh);

  function subir(dh: number, porte = 1): { c: Corpo; eventos: string[] } {
    const relevo = criarCampoNiveis([0, 0], LARG, 4, 4, degrau(dh));
    const m = Mundo.criar({ celula_px: PX, celulas: GRAMA, relevo }, terrenos);
    const c = corpo(v2(100, 48), porte);
    c.comandar({ acao: 'mover', pontos: [v2(400, 48)] }, m, []);
    const eventos: string[] = [];
    for (let t = 0; t < 8 && c.emRota(); t += DT) {
      c.passo(DT, m, []);
      eventos.push(...c.drenarEventos());
    }
    return { c, eventos };
  }

  it('o degrau baixo (0,3 m) ela sobe sozinha, andando, sem o bote', () => {
    const { c, eventos } = subir(0.3);
    expect(eventos).toContain('pulo:degrau');
    expect(c.pos.x).toBeGreaterThan(5.5 * PX);
  });

  it('o degrau alto (0,6 m) para o adulto; o de 0,3 m é alto para a bola de pelo', () => {
    const alto = subir(0.6);
    expect(alto.eventos).not.toContain('pulo:auto');
    expect(alto.c.pos.x).toBeLessThan(5.2 * PX);
    const bola = subir(0.3, 0.5);
    expect(bola.eventos).not.toContain('pulo:auto');
    expect(bola.c.pos.x).toBeLessThan(5.2 * PX);
  });
});
