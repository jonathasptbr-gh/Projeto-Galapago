import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import acoesJson from '../src/data/acoes.json';
import terrenosJson from '../src/data/terrenos.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Colisor, colisoresDe, corridaContraArvore } from '../src/sim/contato';
import { Esbarrao } from '../src/sim/derrubar';
import {
  BATIDA_RAIO, BATIDA_VAGAS, type Batida, GLSL_SOPRO, SOPRO_VIDA_ARVORE, baterArvore, dadosDaBatida,
  empurraoDasParcelas, parcelasDaBatida, passoDasBatidas, soproEm,
} from '../src/sim/sopro';
import { soproBaixoNaPonta } from '../src/sim/sopro_baixo';
import { type ObjetoMapa, type Terrenos, Mundo, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';
import { ventoVisivelEm } from '../src/sim/vento_visivel';

// B48 (operador, 2026-12-17, sobre a 0.1.122): a batida na árvore na corrida
// não gera vento; só aquela árvore balança; o esbarrão para e desfaz o caminho.
const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;
const PX = 32;

function mapa(objetos: ObjetoMapa[] = []): Mundo {
  return Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 9 }, () => ','.repeat(24)), objetos }, terrenos);
}

function corpo(pos: Vec2): Corpo {
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = { ...pos };
  return c;
}

/** Corre (ou anda) em linha reta até `b`; devolve os eventos e quantos quadros andou depois do esbarrão. */
function correr(m: Mundo, c: Corpo, b: Vec2, rapido = true): { eventos: string[]; depois: number; parouEm: Vec2 | null } {
  const pts: Vec2[] = [];
  for (let i = 1; i <= 30; i++) pts.push(v2(c.pos.x + ((b.x - c.pos.x) * i) / 30, c.pos.y + ((b.y - c.pos.y) * i) / 30));
  c.comandar({ acao: 'mover', pontos: pts }, m, []);
  if (rapido) c.comandar({ acao: 'segurar' }, m, []);
  const eventos: string[] = [];
  let parouEm: Vec2 | null = null;
  let depois = 0;
  for (let t = 0; t < 12; t += DT) {
    c.energia = 1;
    c.passo(DT, m, []);
    const ev = c.drenarEventos();
    eventos.push(...ev);
    if (ev.includes('esbarrao:arvore')) parouEm = { ...c.pos };
    else if (parouEm && Math.hypot(c.pos.x - parouEm.x, c.pos.y - parouEm.y) > 0.5) depois++;
    if (!c.emRota() && !c.emDeslocamento()) break;
  }
  return { eventos, depois, parouEm };
}

describe('B48 — o esbarrão na árvore para e desfaz o caminho', () => {
  const ARVORE = { tipo: 'arvore', celula: [10, 4] } as ObjetoMapa;

  it('correndo contra a árvore: um esbarrão, o caminho cancelado, ela parada antes do tronco', () => {
    const m = mapa([ARVORE]);
    const tronco = m.centro({ x: 10, y: 4 });
    const c = corpo(v2(4 * PX, tronco.y));
    const r = correr(m, c, v2(18 * PX, tronco.y));
    expect(r.eventos.filter((e) => e === 'esbarrao:arvore')).toHaveLength(1);
    expect(r.eventos).toContain('rota:cancelada');
    expect(r.parouEm).not.toBeNull();
    expect(c.emRota()).toBe(false);
    expect(c.rota).toHaveLength(0);
    expect(c.traco).toHaveLength(0);
    expect(c._correndo()).toBe(false);
    // parada: não anda mais depois da batida (o jogador traça de novo)
    expect(r.depois).toBe(0);
    expect(c.pos.x).toBeLessThan(tronco.x);
    // a árvore batida e de onde ela vinha (o `main` balança só esta)
    expect(c.esbarraoEm?.arvore.x).toBeCloseTo(tronco.x);
    expect(c.esbarraoEm?.arvore.y).toBeCloseTo(tronco.y);
    expect(c.esbarraoEm!.de.x).toBeLessThan(tronco.x);
  });

  it('a troca de janela no quadro da batida leva junto o ponto e a árvore (no mundo, o mesmo lugar)', () => {
    // `main`: o passo do corpo bate, a janela troca (`rebasear`) e só então a batida é lida.
    for (const [dx, dz] of [[16 * PX, 0], [-16 * PX, 0], [0, 16 * PX], [16 * PX, -16 * PX]]) {
      const m = mapa([ARVORE]);
      const tronco = m.centro({ x: 10, y: 4 });
      const c = corpo(v2(4 * PX, tronco.y));
      correr(m, c, v2(18 * PX, tronco.y));
      const antes = { pos: { ...c.pos }, de: { ...c.esbarraoEm!.de }, arvore: { ...c.esbarraoEm!.arvore } };
      c.rebasear(dx, dz);
      expect(c.pos).toEqual(v2(antes.pos.x - dx, antes.pos.y - dz));
      expect(c.esbarraoEm!.de).toEqual(v2(antes.de.x - dx, antes.de.y - dz));
      expect(c.esbarraoEm!.arvore).toEqual(v2(antes.arvore.x - dx, antes.arvore.y - dz));
    }
  });

  it('o fruto ainda cai: o E3c conta a batida', () => {
    const m = mapa([ARVORE]);
    const tronco = m.centro({ x: 10, y: 4 });
    const c = corpo(v2(4 * PX, tronco.y));
    const esb = new Esbarrao();
    const fruto = { chave: 'macieira', x: tronco.x / PX, z: tronco.y / PX };
    const caiu: string[] = [];
    const pts: Vec2[] = [];
    for (let i = 1; i <= 30; i++) pts.push(v2(4 * PX + (14 * PX * i) / 30, tronco.y));
    c.comandar({ acao: 'mover', pontos: pts }, m, []);
    c.comandar({ acao: 'segurar' }, m, []);
    for (let t = 0; t < 6; t += DT) {
      c.energia = 1;
      c.passo(DT, m, []);
      const batida = c.drenarEventos().includes('esbarrao:arvore');
      // como o `main`: a batida conta como corrida no quadro em que ela parou
      for (const a of esb.passo((c._correndo() && c.emDeslocamento()) || batida, c.pos.x / PX, c.pos.y / PX, [fruto])) caiu.push(a.chave);
    }
    expect(caiu).toEqual(['macieira']);
  });

  it('andando, não esbarra nem para: contorna e chega', () => {
    const m = mapa([ARVORE]);
    const tronco = m.centro({ x: 10, y: 4 });
    const c = corpo(v2(4 * PX, tronco.y));
    const r = correr(m, c, v2(18 * PX, tronco.y), false);
    expect(r.eventos).not.toContain('esbarrao:arvore');
    expect(r.eventos).not.toContain('rota:cancelada');
    expect(c.pos.x).toBeGreaterThan(16 * PX);
  });

  it('pedra e tronco caído não mudam: correndo, ela não para nem cancela', () => {
    for (const col of [
      { tipo: 'pedra', a: v2(10 * PX, 4.5 * PX), b: v2(10 * PX, 4.5 * PX), raio: 0.4 * PX, altura: 0.3 },
      { tipo: 'tronco', a: v2(10 * PX, 2 * PX), b: v2(10 * PX, 7 * PX), raio: 0.15 * PX, altura: 0.3 },
      { tipo: 'pedra', a: v2(10 * PX, 4.5 * PX), b: v2(10 * PX, 4.5 * PX), raio: 0.3 * PX, altura: 2 },
    ] as Colisor[]) {
      const m = mapa();
      colisoresDe(m).definir('teste', [col]);
      const c = corpo(v2(4 * PX, 4.5 * PX));
      const r = correr(m, c, v2(18 * PX, 4.5 * PX));
      expect(r.eventos, col.tipo).not.toContain('esbarrao:arvore');
      expect(r.eventos, col.tipo).not.toContain('rota:cancelada');
      expect(c.esbarraoEm, col.tipo).toBeNull();
      expect(c.pos.x, col.tipo).toBeGreaterThan(16 * PX);
    }
  });
});

describe('B48 — a batida balança só a árvore batida, sem vento', () => {
  /** O empurrão do tronco que a batida dá no ponto (o que o campo das árvores soma). */
  const batidaNaCopa = (d: ArrayLike<number>, x: number, z: number): { x: number; z: number } =>
    empurraoDasParcelas(parcelasDaBatida(d, x, z)).tronco;
  const de = { x: 10, z: 10 };
  const arv = { x: 11, z: 10 };
  const vizinha = { x: 11, z: 12.2 };

  it('nada no sopro: grama, flora e vento visível não veem a batida', () => {
    const lista = baterArvore([], de, arv);
    const sopro = new Float32Array(8); // o `uSopro` fica como estava (sem sopro)
    const d = new Float32Array(8 * BATIDA_VAGAS);
    for (let t = 0; t < SOPRO_VIDA_ARVORE; t += 0.05) {
      passoDasBatidas(lista, 0.05);
      dadosDaBatida(d, lista);
      for (const p of [de, arv, { x: 10.5, z: 10.4 }]) {
        expect(soproEm(sopro, p.x, p.z)).toEqual({ x: 0, z: 0 });
        expect(soproBaixoNaPonta(sopro, p.x, p.z, 0.5)).toEqual({ x: 0, z: 0 });
        expect(ventoVisivelEm({ bandas: [], base: 0, dirX: 1, dirZ: 0, sopro }, p.x, p.z).sopro).toBe(false);
      }
    }
    // a batida não entra em shader nenhum: a CPU a lê no campo das árvores (`sim/vento_arvores`)
    expect(GLSL_SOPRO).not.toContain('uBatida');
  });

  it('a árvore batida curva com um tempinho, para longe de quem bateu, e volta devagar; a vizinha não mexe', () => {
    const lista: Batida[] = baterArvore([], de, arv);
    const d = new Float32Array(8 * BATIDA_VAGAS);
    const serie: number[] = [];
    let vizMax = 0;
    // B50b: a subida no ritmo da volta deixa o pico mais tarde; a vaga vive SOPRO_VIDA_ARVORE (5,4 s).
    for (let i = 0; i < 120; i++) {
      passoDasBatidas(lista, 0.05);
      dadosDaBatida(d, lista);
      const s = batidaNaCopa(d, arv.x, arv.z);
      expect(Math.abs(s.z)).toBeLessThan(1e-9);
      serie.push(s.x);
      const v = batidaNaCopa(d, vizinha.x, vizinha.z);
      vizMax = Math.max(vizMax, Math.hypot(v.x, v.z));
    }
    expect(vizMax).toBe(0);
    const pico = Math.max(...serie);
    const iPico = serie.indexOf(pico);
    expect(pico).toBeGreaterThan(0.15);
    expect(serie[0]).toBeLessThan(pico * 0.3); // sem salto: começa parada
    expect(iPico * 0.05).toBeGreaterThan(0.2); // o tempinho para curvar
    expect(Math.min(...serie)).toBeLessThan(0); // volta com um balanço do outro lado
    expect(Math.min(...serie)).toBeGreaterThan(-pico * 0.5);
    expect(lista).toHaveLength(0); // assentou e soltou a vaga
    expect(Math.abs(batidaNaCopa(d, arv.x, arv.z).x)).toBeLessThan(0.01);
  });

  it('fora do raio nada; a mesma árvore não recomeça na hora; duas vagas', () => {
    const lista = baterArvore([], de, arv);
    passoDasBatidas(lista, 0.3);
    baterArvore(lista, de, arv);
    expect(lista).toHaveLength(1);
    expect(lista[0].idade).toBeCloseTo(0.3);
    baterArvore(lista, de, vizinha);
    baterArvore(lista, de, { x: 20, z: 20 });
    expect(lista).toHaveLength(BATIDA_VAGAS);
    const d = new Float32Array(8 * BATIDA_VAGAS);
    passoDasBatidas(lista, 0.5);
    dadosDaBatida(d, lista);
    const longe = batidaNaCopa(d, arv.x + BATIDA_RAIO + 0.01, arv.z);
    expect(Math.hypot(longe.x, longe.z)).toBe(0);
  });
});

describe('B48 — a ligação no main: o esbarrão não cria sopro', () => {
  const MAIN = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  it('o gancho do esbarrão (E3c e R7) bate a árvore, sem `soproBote` nem fonte de vento', () => {
    const gancho = MAIN.split('aoEsbarrar:')[1].split('\n  },\n')[0];
    expect(gancho).toContain('baterArvore(');
    expect(gancho).not.toContain('soproBote');
    expect(gancho).not.toContain('adicionarFonte');
    const r7 = MAIN.split("const batidaArvore = ")[1].split('quedaFrutos.quadro(')[0];
    expect(r7).toContain('baterArvore(');
    expect(r7).not.toContain('soproBote');
    // o botão de teste da versão
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('id="testeCorrerArvore">CORRER CONTRA ÁRVORE<');
  });
});

describe('B48 — CORRER CONTRA ÁRVORE (teste da versão)', () => {
  it('acha a árvore perto com corredor livre e a corrida esbarra nela', () => {
    const m = mapa();
    const arv: Colisor = { tipo: 'arvore', a: v2(12 * PX, 4.5 * PX), b: v2(12 * PX, 4.5 * PX), raio: 0.3 * PX, altura: 99 };
    const pedra: Colisor = { tipo: 'pedra', a: v2(8 * PX, 4.5 * PX), b: v2(8 * PX, 4.5 * PX), raio: 0.4 * PX, altura: 0.6 };
    colisoresDe(m).definir('teste', [arv, pedra]);
    const c = corpo(v2(3 * PX, 4.5 * PX));
    const r = corridaContraArvore(colisoresDe(m).lista(), c.pos, PX, (a, b) => m.caminhoLivre(a, b, SUPERFICIE), 7, 3);
    expect(r).not.toBeNull();
    expect(r!.arvore).toBe(arv);
    // o corredor não passa pela pedra
    expect(Math.hypot(r!.de.x - arv.a.x, r!.de.y - arv.a.y) / PX).toBeCloseTo(7);
    c.pos = { ...r!.de };
    const v = correr(m, c, r!.ate);
    expect(v.eventos).toContain('esbarrao:arvore');
    expect(c.emRota()).toBe(false);
  });

  it('sem árvore: null', () => {
    expect(corridaContraArvore([], v2(0, 0), PX, () => true)).toBeNull();
  });
});
