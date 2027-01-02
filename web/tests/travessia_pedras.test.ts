/**
 * PT1: a travessia de pedras no corpo — ela pula de pedra em pedra quando o
 * traço passa por ali, em qualquer porte, e um golpe no meio a derruba na água.
 */
import { afterEach, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { PROF_NADO } from '../src/sim/agua';
import { ATRAI_PONTA_M, atrair } from '../src/sim/atracao_travessia';
import { type ColisorMundo, colisoresDaFlora, colisoresDe, colisoresLocais, distanciaAoEixo, marcarPontes } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { lugaresDaMontanha } from './apoio/lugares_montanha';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { colisoresDasTravessias, travessiasDaMontanha, type Travessia } from '../src/sim/mapa/travessias_montanha';
import { mundoDaJanela } from '../src/mundo_chunks';
import { Mundo as MundoPlano, type Mundo, type Terrenos } from '../src/sim/mundo';
import { PREFIXO_PEDRA } from '../src/sim/pedra_malha';
import { Rng } from '../src/sim/rng';
import { comprimento, pontoEm } from '../src/sim/trajetoria';
import { distance, dot, normalized, sub, type Vec2, v2 } from '../src/sim/vec';

/** Nas de 3, 11 e 1234, uma pedra comum da montanha tapava uma das margens. */
const SEMENTES = [42, 99, 3, 11, 1234];
const FASES = [{ nome: 'pequena', porte: 0.5 }, { nome: 'média', porte: 0.75 }, { nome: 'adulta', porte: 1 }];
const PX = 32;
const DT = 1 / 60;

afterEach(() => { MONTANHA.ligada = false; });

interface Cena { t: Travessia; s: number; m: Mundo; flora: ColisorMundo[]; em: (x: number, z: number) => Vec2; naAgua: (p: Vec2) => boolean; /** Entre as duas margens (a curva do rio pode voltar além delas)? */ entre: (p: Vec2) => boolean; pedra: (p: Vec2) => number }

const guardadas = new Map<string, { mapa: ReturnType<typeof gerarJanela>; flora: ColisorMundo[]; laminas: Map<number, number | null> }>();
const listas = new Map<number, Travessia[]>();
function travessias(s: number): Travessia[] {
  MONTANHA.ligada = true;
  if (!listas.has(s)) listas.set(s, travessiasDaMontanha(s));
  return listas.get(s)!;
}
/** A travessia `i` da semente no mapa de verdade: relevo, água, as pedras que barram e a travessia, como o chunk as entrega. */
function cena(s: number, i: number, porte = 1): Cena {
  const t = travessias(s)[i], chao = (x: number, z: number): number => alturaJogoEm(x, z, s), chave = `${s},${i}`;
  let g = guardadas.get(chave);
  if (!g) {
    const x = Math.round((t.pedras[0].x - 40) / 16) * 16, z = Math.round((t.pedras[0].z - 40) / 16) * 16, mapa = gerarJanela(x, z, s);
    const itens = pedrasDaMontanha(x, z, x + 80, z + 80, s, chao).filter((p) => p.barra)
      .map((p) => ({ tipo: 'rocha', malha: `${PREFIXO_PEDRA[p.forma]}_0`, x: p.x, z: p.z, giro: p.giro, escala: [p.escala, p.escala * p.alto, p.escala] }));
    const flora = marcarPontes([...colisoresDaFlora(itens), ...colisoresDasTravessias(x, z, 80, s)], () => false);
    guardadas.set(chave, g = { mapa, flora, laminas: new Map() });
  }
  const { mapa, flora, laminas } = g, [ox, oz] = mapa.origem, m = mundoDaJanela(mapa, terrenosJson as unknown as Terrenos, { arvores: [] } as never);
  const topo = (p: Vec2): number => t.pedras.findIndex((q) => Math.hypot(ox + p.x / PX - q.x, oz + p.y / PX - q.z) <= q.raio) + 1;
  // A lâmina de px em px, guardada: o corpo a lê dezenas de vezes por passo.
  const agua = (p: Vec2): number | null => {
    if (topo(p)) return null;
    const i = Math.round(p.x), j = Math.round(p.y), c = i * 8192 + j;
    if (!laminas.has(c)) laminas.set(c, aguaFixaEm(ox + i / PX, oz + j / PX, s)?.nivel ?? null);
    return laminas.get(c)!;
  };
  m.agua = { lamina: agua, profNado: () => PROF_NADO * porte };
  colisoresDe(m).definir('arvores', []);
  colisoresDe(m).definir('flora', colisoresLocais(flora, { x: ox, y: oz }, PX));
  const [a, b] = t.margens, entre = (p: Vec2): boolean => {
    const u = ((ox + p.x / PX - a[0]) * (b[0] - a[0]) + (oz + p.y / PX - a[1]) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2;
    return u > 0 && u < 1;
  };
  return { t, s, m, flora, entre, em: (x, z) => v2((x - ox) * PX, (z - oz) * PX), naAgua: (p) => agua(p) !== null, pedra: topo };
}

function criatura(fase: { porte: number }, pos: Vec2): Corpo {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(5);
  c.porte = fase.porte;
  c.pos = { ...pos };
  return c;
}

/** Pontos de `a` a `b` (u) com `fora` u além das margens; `onda`: quanto (u) o dedo treme para os lados. */
function traco(k: Cena, volta: boolean, fora = 1.5, onda = 0, ate = 1): Vec2[] {
  const [a, b] = volta ? [k.t.margens[1], k.t.margens[0]] : k.t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  const total = (l + 2 * fora) * ate, n = 40;
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = -fora + (total * i) / n, e = onda * Math.sin(q * 1.7);
    return k.em(a[0] + ux * q - uz * e, a[1] + uz * q + ux * e);
  });
}

interface Volta { eventos: string[]; molhou: boolean; pedras: Set<number>; segundos: number }
function andar(k: Cena, c: Corpo, segundos = 15, cada?: () => void): Volta {
  const v: Volta = { eventos: [], molhou: false, pedras: new Set(), segundos: 0 };
  while (v.segundos < segundos && (c.emRota() || c.noAr())) {
    c.passo(DT, k.m, []);
    v.eventos.push(...c.drenarEventos());
    if (!c.noAr()) {
      if (k.pedra(c.pos)) v.pedras.add(k.pedra(c.pos));
      v.molhou ||= k.naAgua(c.pos) && k.entre(c.pos);
    }
    cada?.();
    v.segundos += DT;
  }
  return v;
}

/** O traço de um dedo: cruza a linha a `fora` u do meio dela, `graus` torto, treme `ruido` u e acaba 1,5 u terra adentro; `null` se ali o rio não tem as duas margens. */
const deDedo = (k: Cena, volta: boolean, fora: number, graus: number, ruido: number, r: Rng): Vec2[] | null => {
  const [a, b] = volta ? [k.t.margens[1], k.t.margens[0]] : k.t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  const g = (graus * Math.PI) / 180, dx = ux * Math.cos(g) - uz * Math.sin(g), dz = ux * Math.sin(g) + uz * Math.cos(g);
  const mx = (a[0] + b[0]) / 2 - uz * fora, mz = (a[1] + b[1]) / 2 + ux * fora, em = (q: number, e = 0): Vec2 => k.em(mx + dx * q - dz * e, mz + dz * q + dx * e);
  const borda = (e: number): number => { let q = 0; for (let seco = 0; seco < 1 && q < 9; q += 0.1) seco = k.naAgua(em(e * q)) || k.pedra(em(e * q)) ? 0 : seco + 0.1; return q + 0.5; };
  const antes = borda(-1), depois = borda(1), n = Math.round((antes + depois) / 0.25);
  if (antes > 9 || depois > 9) return null;
  let e = 0;
  return Array.from({ length: n + 1 }, (_, i) => em(-antes + ((antes + depois) * i) / n, (e = e * 0.7 + (r.next() - 0.5) * 2 * ruido * 0.7)));
};
/** O dedo desenha a `dedo` u/s, ela atrás dele, e ele solta no fim. */
const seguirDedo = (k: Cena, c: Corpo, pts: readonly Vec2[], dedo: number): Volta => {
  const v: Volta = { eventos: [], molhou: false, pedras: new Set(), segundos: 0 };
  let n = 0;
  for (; v.segundos < 25; v.segundos += DT) {
    const m = Math.min(pts.length, 2 + Math.floor((v.segundos * dedo) / 0.25));
    if (m > n) {
      c.tracar(pts.slice(0, m), k.m, n === 0, []);
      c.dedoNoTraco = m < pts.length;
      if (m === pts.length) c.finalizarRota([]);
      n = m;
    }
    if (n === pts.length && !c.emRota() && !c.noAr()) break;
    c.passo(DT, k.m, []);
    v.eventos.push(...c.drenarEventos());
    if (!c.noAr()) {
      if (k.pedra(c.pos)) v.pedras.add(k.pedra(c.pos));
      v.molhou ||= k.naAgua(c.pos) && k.entre(c.pos);
    }
  }
  return v;
};

describe('a travessia de pedras', () => {
  it.each(SEMENTES)('semente %i: nos dois sentidos e em todas as fases ela vai de pedra em pedra sem tocar a água', (s) => {
    const n = travessias(s).length, falhas: string[] = [];
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 3))) for (const fase of FASES) for (const volta of [false, true]) for (const [onda, correndo] of [[0, true], [0.3, false]] as const) {
      const k = cena(s, i, fase.porte), pts = traco(k, volta, 1.5, onda), c = criatura(fase, pts[0]);
      c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
      if (correndo) c.comandar({ acao: 'segurar' }, k.m, []);
      const v = andar(k, c), fim = pts[pts.length - 1];
      if (c.emRota() || v.molhou || v.pedras.size !== k.t.pedras.length || distance(c.pos, fim) > PX) {
        falhas.push(`${i} ${fase.nome} ${volta ? 'volta' : 'ida'} onda ${onda} ${correndo ? 'corre' : 'anda'}: rota ${c.emRota()} molhou ${v.molhou} pedras ${[...v.pedras]}/${k.t.pedras.length} fim ${(distance(c.pos, fim) / PX).toFixed(1)} ${v.eventos.join(' ')}`);
      }
    }
    expect(falhas).toEqual([]);
  }, 120_000);

  /** Vai pelas pedras até estar de pé na de número `ate`. */
  const naPedra = (k: Cena, c: Corpo, ate: number): void => {
    const pts = traco(k, false);
    c.pos = { ...pts[0] };
    c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
    for (let t = 0; t < 10 && (c.noAr() || k.pedra(c.pos) !== ate); t += DT) c.passo(DT, k.m, []);
    expect(k.pedra(c.pos)).toBe(ate);
    c.drenarEventos();
  };

  it.each(SEMENTES)('semente %i: um golpe em cima de qualquer pedra, de qualquer lado, a derruba na água, e ela segue a nado', (s) => {
    const falhas: string[] = [];
    for (const fase of FASES) for (let p = 1; p <= cena(s, 0).t.pedras.length; p++) for (let r = 0; r < 8; r++) {
      const k = cena(s, 0, fase.porte), c = criatura(fase, v2(0, 0));
      naPedra(k, c, p);
      expect(c.levarGolpe(v2(Math.cos((r * Math.PI) / 4), Math.sin((r * Math.PI) / 4)), 20, 0.25)).toBe(true);
      const eventos: string[] = [];
      do { c.passo(DT, k.m, []); eventos.push(...c.drenarEventos()); } while (c.noAr());
      const caiu = k.naAgua(c.pos) && !k.pedra(c.pos) && eventos.includes('ponte:cai'), v = andar(k, c, 20);
      if (!caiu || c.emRota() || v.pedras.size) falhas.push(`${fase.nome} pedra ${p} rumo ${r}: caiu ${caiu}, rota ${c.emRota()}, pedras ${[...v.pedras]} ${eventos.join(' ')}`);
    }
    expect(falhas).toEqual([]);
  }, 60_000);

  it.each(SEMENTES)('semente %i: o traço que acaba no rio a deixa de pé numa pedra, e ali ela não cai nem passeia', (s) => {
    for (const fase of FASES) for (const ate of [0.4, 0.5, 0.6]) {
      const k = cena(s, 0, fase.porte), pts = traco(k, false, 1.5, 0, ate), c = criatura(fase, pts[0]);
      c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
      expect(andar(k, c).molhou).toBe(false);
      expect(c.emRota()).toBe(false);
      const onde = k.pedra(c.pos);
      expect(onde).toBeGreaterThan(0);
      for (let t = 0; t < 40; t += DT) c.passo(DT, k.m, []);
      expect(k.pedra(c.pos)).toBe(onde);
      // De pé ali, um caminho novo de volta a leva pelas pedras até a terra.
      const volta = traco(k, true);
      c.comandar({ acao: 'mover', pontos: [k.em(...k.t.margens[0]), volta[volta.length - 1]] }, k.m, []);
      expect(andar(k, c).molhou).toBe(false);
      expect(k.naAgua(c.pos)).toBe(false);
      expect(k.pedra(c.pos)).toBe(0);
    }
  }, 60_000);

  it.each(SEMENTES)('semente %i: o traço que não passa pelas pedras dá o mesmo caminho com e sem a travessia', (s) => {
    const k = cena(s, 0), { margens: [a, b] } = k.t, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    const em = (q: number, e: number): Vec2 => k.em(a[0] + ux * q - uz * e, a[1] + uz * q + ux * e);
    // Ao lado delas, de atravessado no meio do rio e na margem.
    const casos: [Vec2, Vec2][] = [[em(-2, 3), em(l + 2, 3)], [em(l / 2, -5), em(l / 2, 5)], [em(-1, -4), em(-1, 4)]];
    for (const [de, para] of casos) {
      const caminho = (com: boolean): Vec2[] => {
        const c = criatura(FASES[2], de), pts = Array.from({ length: 31 }, (_, i) => v2(de.x + ((para.x - de.x) * i) / 30, de.y + ((para.y - de.y) * i) / 30)), out: Vec2[] = [];
        colisoresDe(k.m).definir('flora', colisoresLocais(com ? k.flora : k.flora.filter((f) => f.tipo !== 'travessia'), { x: k.m.origem.x, y: k.m.origem.y }, PX));
        c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
        andar(k, c, 10, () => out.push({ ...c.pos }));
        return out;
      };
      const com = caminho(true);
      expect(com.length).toBeGreaterThan(20);
      expect(com).toEqual(caminho(false));
    }
  });

  it.each([42, 7, 1])('semente %i: o traço que o dedo ainda desenha, com a janela do mapa trocando no meio, atravessa igual', (s) => {
    for (const fase of FASES) {
      const k = cena(s, 0, fase.porte), pts = traco(k, false, 1.5, 0.2), c = criatura(fase, pts[0]);
      const v: number[] = [];
      let n = 3, trocou = false, molhou = false;
      const desvio = v2(0, 0);
      for (let t = 0; t < 20 && (n < pts.length || c.emRota()); t += DT) {
        if (n < pts.length) c.tracar(pts.slice(0, (n = Math.min(pts.length, n + 1))).map((p) => v2(p.x - desvio.x, p.y - desvio.y)), k.m, n === 4, []);
        c.passo(DT, k.m, []);
        const p = v2(c.pos.x + desvio.x, c.pos.y + desvio.y);
        if (!trocou && c.noAr() && v.length) {
          // A janela anda um chunk no meio do salto: tudo o que é local desloca, e os colisores são refeitos.
          trocou = true;
          desvio.x = 16 * PX;
          c.rebasear(desvio.x, 0);
          const { x, y } = k.m.origem, novo = mundoDaJanela(gerarJanela(x + 16, y, s), terrenosJson as unknown as Terrenos, { arvores: [] } as never), agua = k.m.agua!;
          novo.agua = { lamina: (q) => agua.lamina(v2(q.x + desvio.x, q.y)), profNado: agua.profNado };
          colisoresDe(novo).definir('arvores', []);
          colisoresDe(novo).definir('flora', colisoresLocais(k.flora, { x: x + 16, y }, PX));
          k.m = novo;
          continue;
        }
        if (c.noAr()) continue;
        if (k.pedra(p) && !v.includes(k.pedra(p))) v.push(k.pedra(p));
        molhou ||= k.naAgua(p) && k.entre(p);
      }
      expect(trocou).toBe(true);
      expect(molhou, `${s} ${fase.nome}`).toBe(false);
      expect(v).toEqual(k.t.pedras.map((_, i) => i + 1));
    }
  }, 30_000);

  it.each(SEMENTES)('semente %i: com o dedo devagar, ou parado um pouco na beira, ela espera na margem e vai pelas pedras', (s) => {
    const falhas: string[] = [];
    for (const fase of FASES) for (const [vel, pausa] of [[1, -1], [1.5, -1], [2.5, -1], [2, 0], [2, 0.3], [2, 0.7]]) for (const fora of [1.5, 4]) {
      const k = cena(s, 0, fase.porte), pts = traco(k, false, fora), c = criatura(fase, pts[0]), passo = distance(pts[0], pts[1]) / PX, eventos: string[] = [], pedras = new Set<number>();
      let andado = 0.4, espera = pausa < 0 ? 0 : 1.5, n = 0, molhou = false;
      for (let t = 0; t < 40 && (n < pts.length || c.emRota() || c.noAr()); t += DT) {
        if (n < pts.length) {
          if (espera > 0 && andado >= fora + pausa) espera -= DT;
          else andado += vel * DT;
          n = Math.min(pts.length, 1 + Math.floor(andado / passo));
          if (n >= 2) c.tracar(pts.slice(0, n), k.m, c.traco.length === 0 && !c.tracoFeito(), []);
          if (n === pts.length) c.dedoNoTraco = false;
        }
        c.passo(DT, k.m, []);
        eventos.push(...c.drenarEventos());
        if (c.noAr()) continue;
        if (k.pedra(c.pos)) pedras.add(k.pedra(c.pos));
        // Só o meio do rio: na beira ela pode molhar os pés.
        molhou ||= k.naAgua(c.pos) && k.entre(c.pos) && !k.pedra(c.pos) && Math.min(...k.t.margens.map(([x, z]) => distance(c.pos, k.em(x, z)))) > PX;
      }
      if (molhou || pedras.size !== k.t.pedras.length || eventos.filter((v) => v === 'pulo:auto').length !== 1) falhas.push(`${fase.nome} a ${vel} m/s, pausa ${pausa}, de ${fora}: molhou ${molhou}, pedras ${[...pedras]} ${eventos.join(' ')}`);
    }
    expect(falhas).toEqual([]);
  }, 60_000);

  it.each(SEMENTES)('semente %i: com o dedo parado no fim do traço, em terra, ela atravessa e chega a ele', (s) => {
    for (const fase of FASES) for (const volta of [false, true]) for (const vel of [2, Infinity]) {
      // O traço acaba no chão livre: dentro de uma pedra ela para na beira dela.
      const k = cena(s, 0, fase.porte), livre = (p: Vec2[]): boolean => colisoresDe(k.m).perto(p[p.length - 1], p[p.length - 1], 4 * PX).every((q) => distance(q.a, p[p.length - 1]) > q.raio);
      const pts = [4, 3, 2].map((fora) => traco(k, volta, fora)).find(livre)!, c = criatura(fase, pts[0]), passo = distance(pts[0], pts[1]) / PX, fim = pts[pts.length - 1];
      for (let t = 0; t < 25 && distance(c.pos, fim) > PX * 0.9; t += DT) {
        const n = Math.min(pts.length, 3 + Math.floor((vel * (t + DT)) / passo));
        c.tracar(pts.slice(0, n), k.m, t === 0, []);
        c.passo(DT, k.m, []);
      }
      expect(distance(c.pos, fim), `${fase.nome} ${volta} ${vel}`).toBeLessThan(PX);
      expect(c.drenarEventos().filter((v) => v === 'pulo:auto')).toEqual(['pulo:auto']);
    }
  }, 30_000);

  it('à espera na margem, solto o dedo ela vai até o fim do traço; desfeito o caminho, fica onde está; nada disso gasta o pulo', () => {
    const k = cena(42, 0), pts = traco(k, false, 1.5, 0, 0.28), fim = pts[pts.length - 1], margem = k.em(...k.t.margens[0]);
    const esperando = (): Corpo => {
      const c = criatura(FASES[2], pts[0]);
      c.tracar(pts, k.m, true, []);
      for (let t = 0; t < 4; t += DT) c.passo(DT, k.m, []);
      expect(distance(c.pos, margem)).toBeLessThan(2);
      expect(c.emRota()).toBe(true);
      return c;
    };
    const solto = esperando();
    solto.dedoNoTraco = false;
    expect(andar(k, solto, 5).eventos).not.toContain('pulo:auto');
    expect(distance(solto.pos, fim)).toBeLessThan(PX);
    const c = esperando();
    c.cancelarRota();
    const onde = { ...c.pos };
    for (let t = 0; t < 60; t += DT) c.passo(DT, k.m, []);
    expect(c.pos).toEqual(onde);
    expect(c.drenarEventos()).not.toContain('pulo:auto');
  });

  it.each(SEMENTES)('semente %i: de pé numa pedra, a direção direta a tira dela; o caminho seguinte continua pelas pedras', (s) => {
    for (const fase of [FASES[0], FASES[2]]) {
      const k = cena(s, 0, fase.porte), c = criatura(fase, traco(k, false)[0]), fim = k.em(...k.t.margens[1]);
      c.tracar(traco(k, false), k.m, true, []);
      c.finalizarRota([]);
      for (let t = 0; t < 20 && !(k.pedra(c.pos) && !c.noAr()); t += DT) c.passo(DT, k.m, []);
      const onde = { ...c.pos }, rumo = normalized(sub(fim, c.pos));
      expect(k.pedra(onde)).toBeGreaterThan(0);
      c.cancelarRota();
      const pts = [{ ...c.pos }, ...traco(k, false).filter((p) => dot(sub(p, c.pos), rumo) > 0)];
      c.tracar(pts, k.m, true, []);
      c.finalizarRota([]);
      expect(andar(k, c).molhou, fase.nome).toBe(false);
      expect(distance(c.pos, pts.at(-1)!)).toBeLessThan(PX);
    }
    // As teclas, para qualquer lado; o joystick, para o lado: no rumo das pedras ele segue por elas.
    for (const marcha of ['trote', 'livre'] as const) {
      const k = cena(s, 0), c = criatura(FASES[2], traco(k, false)[0]), eventos: string[] = [];
      c.tracar(traco(k, false), k.m, true, []);
      c.finalizarRota([]);
      for (let t = 0; t < 20 && !(k.pedra(c.pos) && !c.noAr()); t += DT) c.passo(DT, k.m, []);
      const onde = { ...c.pos };
      const r = normalized(sub(k.em(...k.t.margens[1]), c.pos));
      c.dirigir(marcha === 'trote' ? r : v2(-r.y, r.x), marcha);
      for (let t = 0; t < 1.2; t += DT) { c.passo(DT, k.m, []); eventos.push(...c.drenarEventos()); }
      expect(eventos, marcha).toContain('ponte:desce');
      expect(distance(c.pos, onde), marcha).toBeGreaterThan(PX / 2);
    }
  }, 30_000);

  describe('pela direção do joystick', () => {
    /** A cena, a linha das pedras (`volta`: da outra margem), e ela 2,5 m antes dela, `lado` m fora. */
    const posta = (s: number, i: number, fase: { porte: number }, volta: boolean, graus = 0, lado = 0) => {
      const k = cena(s, i, fase.porte), [a, b] = (volta ? [1, 0] : [0, 1]).map((m) => k.em(...k.t.margens[m])), eixo = normalized(sub(b, a)), g = (graus * Math.PI) / 180;
      const u = v2(eixo.x * Math.cos(g) - eixo.y * Math.sin(g), eixo.x * Math.sin(g) + eixo.y * Math.cos(g));
      const de = v2(a.x - (u.x * 2.5 + eixo.y * lado) * PX, a.y - (u.y * 2.5 - eixo.x * lado) * PX), c = criatura(fase, de);
      /** Anda `s` segundos com o dedo em `u` (`null`, solto), ou até `ate`; diz se molhou. */
      const anda = (dir: Vec2 | null, seg: number, ate = (): boolean => false): boolean => {
        let molhou = false;
        if (!dir) c.dirigir(v2(0, 0));
        for (let t = 0; t < seg && !ate(); t += DT) {
          if (dir) c.dirigir(dir, 'livre');
          c.passo(DT, k.m, []);
          molhou ||= !c.noAr() && k.naAgua(c.pos) && k.entre(c.pos);
        }
        return molhou;
      };
      return { k, c, a, b, eixo, u, anda, dePe: (n: number) => () => !c.noAr() && k.pedra(c.pos) === n, alem: () => !c.noAr() && dot(sub(c.pos, b), eixo) > PX / 2 };
    };

    it.each(SEMENTES)('semente %i: com o dedo torto ou ao lado, ela vai às pedras e atravessa a seco', (s) => {
      const falhas: string[] = [];
      for (const fase of FASES) for (const volta of [false, true]) for (const [graus, lado, quanto] of [[0, 0, 1], [10, 0.5, 1], [-10, -0.5, 1], [0, 0.8, 0.5]]) {
        const { anda, u, alem } = posta(s, 0, fase, volta, graus, lado), molhou = anda(v2(u.x * quanto, u.y * quanto), 14, alem);
        if (molhou || !alem()) falhas.push(`${fase.nome} ${volta} ${graus} ${lado}: molhou ${molhou}, chegou ${alem()}`);
      }
      expect(falhas).toEqual([]);
    }, 30_000);

    it.each(SEMENTES)('semente %i: virar o dedo no meio a traz de volta; soltá-lo a deixa numa pedra; de lado, só se ele fica ali', (s) => {
      for (const fase of FASES) {
        const v = posta(s, 0, fase, false), para = v2(-v.u.x, -v.u.y), lado = v2(-v.u.y, v.u.x);
        expect(v.anda(v.u, 6, v.dePe(1))).toBe(false);
        expect(v.anda(para, 4, () => dot(sub(v.c.pos, v.a), v.eixo) < -PX / 2), 'volta').toBe(false);
        expect(dot(sub(v.c.pos, v.a), v.eixo), 'volta').toBeLessThan(0);

        const ar = posta(s, 0, fase, false);
        ar.anda(ar.u, 6, ar.dePe(1));
        ar.anda(ar.u, 2, () => ar.c.noAr());
        expect(ar.anda(null, 3), 'solto no ar').toBe(false);
        expect(ar.k.pedra(ar.c.pos) || Number(!ar.k.naAgua(ar.c.pos))).toBeGreaterThan(0);

        const d = posta(s, 0, fase, false);
        d.anda(d.u, 6, d.dePe(1));
        d.anda(null, 1);
        expect(d.k.pedra(d.c.pos)).toBe(1);
        expect(d.anda(lado, 0.4), 'de passagem').toBe(false);
        expect(d.k.pedra(d.c.pos)).toBe(1);
        d.anda(lado, 1.5);
        expect(d.k.pedra(d.c.pos), 'de lado').toBe(0);
      }
    }, 30_000);

    it('com PULO AUTO desligado ela não vai às pedras', () => {
      const { c, anda, u } = posta(42, 0, FASES[2], false, 0, 0.8);
      c.puloAuto = false;
      expect(anda(u, 4)).toBe(true);
      expect(c.drenarEventos().filter((e) => /pulo|ponte/.test(e))).toEqual([]);
    });
  });

  it('se a cratera leva uma pedra com ela em cima de outra, a travessia se desfaz e ela segue a nado', () => {
    for (const s of SEMENTES) {
      const k = cena(s, 0), c = criatura(FASES[2], v2(0, 0));
      naPedra(k, c, 1);
      const resto = k.flora.filter((f) => !(f.passo && Math.hypot(f.ax - k.t.pedras[1].x, f.az - k.t.pedras[1].z) < 0.01)).map((f) => ({ ...f, ponte: undefined }));
      colisoresDe(k.m).definir('flora', colisoresLocais(marcarPontes(resto, () => false), { x: k.m.origem.x, y: k.m.origem.y }, PX));
      const v = andar(k, c, 25);
      expect(v.eventos).not.toContain('pulo:pedra');
      expect(v.eventos).toContain('ponte:desce');
      expect(c.emRota(), `${s}`).toBe(false);
      expect(v.molhou).toBe(true);
    }
  });

  it('a linha do caminho se apaga até onde ela está em cima das pedras', () => {
    for (const fase of FASES) {
      const k = cena(42, 0, fase.porte), pts = traco(k, false), c = criatura(fase, pts[0]);
      c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
      for (let t = 0; t < 10 && !(k.pedra(c.pos) === 2 && !c.noAr()); t += DT) c.passo(DT, k.m, []);
      for (let t = 0; t < 0.1 && !c.noAr(); t += DT) c.passo(DT, k.m, []);
      expect(Math.abs(c.tracoT - distance(pts[0], c._boteDe)), fase.nome).toBeLessThan(PX);
    }
  });

  it('se a pedra some com ela no ar, ela cai ali na água e não volta às pedras', () => {
    const k = cena(42, 0), c = criatura(FASES[2], v2(0, 0));
    naPedra(k, c, 1);
    while (!c.noAr()) c.passo(DT, k.m, []);
    const resto = k.flora.filter((f) => !(f.passo && Math.hypot(f.ax - k.t.pedras[1].x, f.az - k.t.pedras[1].z) < 0.01)).map((f) => ({ ...f, ponte: undefined }));
    colisoresDe(k.m).definir('flora', colisoresLocais(marcarPontes(resto, () => false), { x: k.m.origem.x, y: k.m.origem.y }, PX));
    c.drenarEventos();
    const v = andar(k, c, 25);
    expect(v.eventos).toContain('ponte:desce');
    expect(v.eventos).not.toContain('pulo:pedra');
    expect(c.emRota()).toBe(false);
  });

  it('posta noutro lugar no meio do salto, ela fica lá', () => {
    const k = cena(42, 0), pts = traco(k, false), c = criatura(FASES[2], pts[0]);
    c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
    while (!c.noAr()) c.passo(DT, k.m, []);
    c.porEm(pts[0]);
    for (let t = 0; t < 1; t += DT) c.passo(DT, k.m, []);
    expect(c.noAr()).toBe(false);
    expect(distance(c.pos, pts[0])).toBeLessThan(PX);
  });

  it('o traço que sai para o lado no meio do rio a leva para a água; o salto não para no ar com um tiro', () => {
    const k = cena(42, 0), c = criatura(FASES[2], v2(0, 0)), [a, b] = k.t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    naPedra(k, c, 1);
    const p = k.t.pedras[0], lado = k.em(p.x - ((b[1] - a[1]) / l) * 5, p.z + ((b[0] - a[0]) / l) * 5);
    c.comandar({ acao: 'mover', pontos: [lado] }, k.m, []);
    const v = andar(k, c, 8);
    expect(v.eventos).toContain('pulo:ponte:desce');
    expect(v.molhou).toBe(true);
    expect(c.emRota()).toBe(false);
    expect(distance(c.pos, lado)).toBeLessThan(PX);

    const d = criatura(FASES[0], v2(0, 0));
    naPedra(k, d, 1);
    for (let t = 0; t < 3 && !d.noAr(); t += DT) d.passo(DT, k.m, []);
    d._pausaT = 0.3;
    while (d.noAr()) d.passo(DT, k.m, []);
    expect(k.pedra(d.pos)).toBe(2);
  });

  it('o bote do jogador pousa em cima da pedra, e dela ela sai de bote', () => {
    const k = cena(42, 0), [a] = k.t.margens, c = criatura(FASES[2], v2(0, 0)), pedra = k.em(k.t.pedras[0].x, k.t.pedras[0].z);
    const rumo = normalized(sub(pedra, k.em(...a))), L = c.comprimentoBote(), de = v2(pedra.x - rumo.x * L, pedra.y - rumo.y * L);
    c.porEm(de);
    c.olhar = { ...rumo };
    expect(c.comandar({ acao: 'pular' }, k.m, [])).toBe('ok: bote');
    while (c.noAr()) c.passo(DT, k.m, []);
    expect(k.pedra(c.pos)).toBe(1);
    for (let t = 0; t < 20; t += DT) c.passo(DT, k.m, []);
    expect(k.pedra(c.pos)).toBe(1);
    c.olhar = v2(-rumo.x, -rumo.y);
    expect(c.comandar({ acao: 'pular' }, k.m, [])).toBe('ok: bote');
    while (c.noAr()) c.passo(DT, k.m, []);
    expect(k.pedra(c.pos)).toBe(0);
    expect(k.naAgua(c.pos)).toBe(false);
  });

  it('com o PULO AUTO desligado ou sem uma das pedras (a cratera a levou), ela não entra na travessia', () => {
    const casos: ((k: Cena, c: Corpo) => void)[] = [
      (_, c) => { c.puloAuto = false; },
      (k) => {
        const semUma = k.flora.filter((f) => !(f.passo && Math.hypot(f.ax - k.t.pedras[1].x, f.az - k.t.pedras[1].z) < 0.01)).map((f) => ({ ...f, ponte: undefined }));
        colisoresDe(k.m).definir('flora', colisoresLocais(marcarPontes(semUma, () => false), { x: k.m.origem.x, y: k.m.origem.y }, PX));
      },
    ];
    for (const [i, muda] of casos.entries()) {
      const k = cena(42, 0), pts = traco(k, false), c = criatura(FASES[2], pts[0]);
      muda(k, c);
      c.comandar({ acao: 'mover', pontos: pts }, k.m, []);
      const v = andar(k, c, 20);
      expect(v.eventos, `caso ${i}`).not.toContain('ponte:sobe');
      expect([...v.pedras].filter((p) => i < 1 || p !== 2), `caso ${i}`).toEqual([]);
    }
  });

  /** Os traços da medida: por fase, desvio (u) e ângulo (graus), com lado, sentido e pressa do dedo sorteados. */
  const RUIDO_U = 0.25;
  const sorteio = (i: number, fora: number, graus: number): { r: Rng; fora: number; graus: number; volta: boolean; dedo: number } => {
    const r = new Rng(Math.round(fora * 10) + graus * 100 + i), lado = r.next() < 0.5 ? -1 : 1, volta = r.next() < 0.5, dedo = r.next() < 0.5 ? 6 : 20;
    return { r, fora: fora * lado, graus: graus * (r.next() < 0.5 ? -1 : 1), volta, dedo };
  };

  it.each(SEMENTES)('semente %i: o traço de dedo, torto e até 2 u para o lado, a leva pelas pedras com as patas secas', (s) => {
    const n = travessias(s).length, falhas: string[] = [];
    let certos = 0, todos = 0, certosPerto = 0, todosPerto = 0;
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 2))) for (const fora of [0, 0.5, 1, 1.5, 2]) for (const graus of [0, 25, 45]) {
      const fase = FASES[(todos + i) % FASES.length];
      const q = sorteio(i, fora, graus), k = cena(s, i, fase.porte), pts = deDedo(k, q.volta, q.fora, q.graus, RUIDO_U, q.r);
      if (!pts) continue;
      const c = criatura(fase, pts[0]), v = seguirDedo(k, c, pts, q.dedo);
      const certo = v.pedras.size === k.t.pedras.length && !v.molhou && !c.emRota() && distance(c.pos, pts[pts.length - 1]) < 1.5 * PX;
      todos++;
      certos += +certo;
      if (fora <= 1 && graus === 0) { todosPerto++; certosPerto += +certo; }
      if (!certo) falhas.push(`${i} ${fase.nome} ${q.fora} u ${q.graus}°: pedras ${v.pedras.size}/${k.t.pedras.length} molhou ${v.molhou}`);
    }
    expect(todos).toBeGreaterThan(20);
    // Sem a atração, só o traço reto em cima da linha passava: perto de 1 em cada 7. O que falha é quase só o de 45° em rio largo, que entra na água longe das pedras.
    expect(certos / todos, falhas.join('\n')).toBeGreaterThanOrEqual(0.75);
    expect(certosPerto, falhas.join('\n')).toBe(todosPerto);
  }, 120_000);

  it.each(SEMENTES)('semente %i: a rota atraída não dá volta grande nem laço, e o traço que cresce não muda o que ela já andou', (s) => {
    for (const fora of [0, 0.5, 1, 1.5, 2]) for (const graus of [0, 25, 45]) {
      const q = sorteio(0, fora, graus), k = cena(s, 0), pts = deDedo(k, q.volta, q.fora, q.graus, RUIDO_U, q.r);
      if (!pts) continue;
      const linhas = colisoresDe(k.m).travessias.filter((t) => t.ponte), inteira = atrair(pts, linhas, k.naAgua, () => true, { vai: 0, cortes: [], emCima: false }, PX);
      expect(comprimento(inteira.rota)).toBeLessThan(comprimento(pts) + 2 * ATRAI_PONTA_M * PX);
      // Ao longo do rumo do traço ela só avança, fora o recuo curto na margem.
      const u = normalized(sub(pts[pts.length - 1], pts[0]));
      let frente = -Infinity, recuo = 0;
      for (const p of inteira.rota) { frente = Math.max(frente, dot(p, u)); recuo = Math.max(recuo, frente - dot(p, u)); }
      expect(recuo / PX, `${fora} u ${graus}°`).toBeLessThan(3);
      let cortes: number[] = [], antes: Vec2[] | null = null;
      for (let m = 2; m <= pts.length; m++) {
        const vai = antes ? comprimento(antes) * 0.6 : 0, r = atrair(pts.slice(0, m), linhas, k.naAgua, () => true, { vai, cortes, emCima: false }, PX);
        // Depois da outra margem, a volta ao traço ainda se ajusta ao dedo.
        const saida = k.em(...k.t.margens[q.volta ? 0 : 1]);
        if (antes && cortes.length) for (let x = 0; x <= vai && distance(pontoEm(antes, x)!, saida) > PX / 2; x += PX / 2) expect(distance(pontoEm(antes, x)!, pontoEm(r.rota, x)!), `${m} pontos, ${x / PX} u`).toBeLessThan(1);
        antes = cortes.length || r.cortes.length ? r.rota : null;
        cortes = r.cortes;
      }
    }
  });

  it.each(SEMENTES)('semente %i: o traço longe, ao longo do rio, que volta à mesma margem ou que acaba na água fica como está', (s) => {
    const k = cena(s, 0), linhas = colisoresDe(k.m).travessias.filter((t) => t.ponte), [a, b] = k.t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    /** `q` ao longo da travessia desde a margem, `e` para o lado (u). */
    const em = (q: number, e: number): Vec2 => k.em(a[0] + ux * q - uz * e, a[1] + uz * q + ux * e);
    const linha = (...ps: [number, number][]): Vec2[] => ps.flatMap(([q, e], i) => i === 0 ? [em(q, e)] : Array.from({ length: 20 }, (_, j) => em(ps[i - 1][0] + ((q - ps[i - 1][0]) * (j + 1)) / 20, ps[i - 1][1] + ((e - ps[i - 1][1]) * (j + 1)) / 20)));
    const casos: Record<string, Vec2[]> = {
      longe: linha([-1.5, 6], [l + 1.5, 6]),
      'pela margem': linha([-1.5, -6], [-1.5, 6]),
      'ao longo do rio': linha([-1.5, 6], [l / 2, 5], [l / 2, -5]),
      'volta à mesma margem': linha([-1.5, 1], [l / 2, 0.8], [-1.5, -1]),
      'acaba na água': linha([-1.5, 1], [l * 0.6, 1]),
    };
    for (const [nome, pts] of Object.entries(casos)) expect(atrair(pts, linhas, k.naAgua, () => true, { vai: 0, cortes: [], emCima: false }, PX).rota, nome).toBe(pts);
  });

  it('o tronco-ponte puxa igual: o traço que cruza a água ao lado dele a leva por cima; o de longe, a nado', () => {
    for (const [fora, sobe] of [[0.3, true], [1, true], [1.8, true], [4.5, false]] as const) for (const lado of [-1, 1]) {
      const m = MundoPlano.criar({ celula_px: PX, celulas: Array.from({ length: 16 }, () => ','.repeat(24)) }, terrenosJson as unknown as Terrenos);
      const tronco = { tipo: 'tronco' as const, a: v2(8 * PX, 8 * PX), b: v2(14 * PX, 8 * PX), raio: 0.15 * PX, altura: 0.3, ponte: true };
      m.agua = { lamina: (p) => (p.x > 9 * PX && p.x < 13 * PX ? 1 : null), profNado: () => 0.4 };
      colisoresDe(m).definir('flora', [tronco]);
      const z = (8 + fora * lado) * PX, pts = Array.from({ length: 41 }, (_, i) => v2((6 + i * 0.25) * PX, z + Math.sin(i) * 0.1 * PX)), c = criatura(FASES[2], pts[0]);
      c.tracar(pts, m, true, []);
      c.finalizarRota([]);
      const eventos: string[] = [];
      for (let t = 0; t < 15 && (c.emRota() || c.noAr()); t += DT) { c.passo(DT, m, []); eventos.push(...c.drenarEventos()); }
      expect(eventos.includes('ponte:sobe'), `${fora * lado} u`).toBe(sobe);
      expect(distance(c.pos, pts[40]) / PX).toBeLessThan(1);
    }
  });

  it.each(SEMENTES)('semente %i: o traço lento que entra longe e chega às pedras não a prende na água nem a faz voltar', (s) => {
    for (const longe of [3.6, 5.5]) for (const para of [true, false]) {
      const k = cena(s, 0), [a, b] = k.t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      const n = 48, pts = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, q = -1.5 + (l + 3) * u, e = longe * Math.max(0, 1 - u * 1.6); return k.em(a[0] + ux * q - uz * e, a[1] + uz * q + ux * e); });
      const c = criatura(FASES[2], pts[0]), ate = para ? Math.round(n * 0.6) : n, passo = distance(pts[0], pts[n]) / PX / n, rumo = normalized(sub(pts[n], pts[0]));
      let frente = -Infinity, recuo = 0, parada = 0;
      for (let t = 0, m = 0; t < 14; t += DT) {
        const novo = Math.min(ate + 1, 2 + Math.floor((t * 4) / passo));
        if (novo > m) { c.tracar(pts.slice(0, (m = novo)), k.m, t === 0, []); if (m === n + 1) { c.dedoNoTraco = false; c.finalizarRota([]); } }
        const antes = { ...c.pos };
        c.passo(DT, k.m, []);
        frente = Math.max(frente, dot(c.pos, rumo));
        recuo = Math.max(recuo, frente - dot(c.pos, rumo));
        if (c.emRota() && !c.noAr() && k.naAgua(c.pos) && k.entre(c.pos) && distance(antes, c.pos) < 0.01) parada += DT;
      }
      expect(parada, `${longe} u, para ${para}`).toBeLessThan(0.3);
      expect(recuo / PX, `${longe} u, para ${para}`).toBeLessThan(2);
    }
  });

  it('se o desvio até as pedras dá num barranco que a fase não desce, ela segue o traço em vez de travar', () => {
    const q = sorteio(0, 2, 25), k = cena(99, 0, FASES[0].porte), pts = deDedo(k, q.volta, q.fora, q.graus, RUIDO_U, q.r)!, c = criatura(FASES[0], pts[0]);
    // O que barra só quem vai pelo desvio: a parede que se abriu depois de ele ser escolhido.
    const passo = k.m.passoIngreme.bind(k.m);
    let barrou = 0;
    k.m.passoIngreme = (a, b, camada) => passo(a, b, camada) || (c._atraiCortes.length > 0 && !c._semAtracao && !c.noAr() && ++barrou > 0);
    seguirDedo(k, c, pts, q.dedo);
    expect(barrou).toBeGreaterThan(0);
    expect(c._semAtracao).toBe(true);
    expect(c.emRota()).toBe(false);
    expect(distance(c.pos, pts[pts.length - 1])).toBeLessThan(PX);
  });

  it('o tronco-ponte em diagonal sobre o rio puxa o traço que cruza reto, e ela entra e sai dele em terra', () => {
    for (const graus of [-50, -40, 0, 40, 50]) for (const fora of [-0.8, 0.8]) for (const dedo of [3, 1000]) {
      const m = MundoPlano.criar({ celula_px: PX, celulas: Array.from({ length: 24 }, () => ','.repeat(24)) }, terrenosJson as unknown as Terrenos);
      const naAgua = (p: Vec2): boolean => p.x > 10 * PX && p.x < 13 * PX, g = (graus * Math.PI) / 180, meio = 1.5 / Math.cos(g) + 0.8;
      const ponta = (e: number): Vec2 => v2((11.5 + e * meio * Math.cos(g)) * PX, (12 + e * meio * Math.sin(g)) * PX);
      const tronco = { tipo: 'tronco' as const, a: ponta(-1), b: ponta(1), raio: 0.15 * PX, altura: 0.3, ponte: true };
      m.agua = { lamina: (p) => (naAgua(p) ? 1 : null), profNado: () => 0.4 };
      colisoresDe(m).definir('flora', [tronco]);
      const pts = Array.from({ length: 41 }, (_, i) => v2((6.5 + i * 0.25) * PX, (12 + fora) * PX)), c = criatura(FASES[2], pts[0]);
      let nadou = 0, n = 0;
      const eventos: string[] = [];
      for (let t = 0; t < 30 && (n < pts.length || c.emRota() || c.noAr()); t += DT) {
        const ate = Math.min(pts.length, 2 + Math.floor((t * dedo) / 0.25));
        if (ate > n) c.tracar(pts.slice(0, ate), m, n === 0, []);
        if (ate > n && ate === pts.length) { c.dedoNoTraco = false; c.finalizarRota([]); }
        n = ate;
        c.passo(DT, m, []);
        eventos.push(...c.drenarEventos());
        if (!c.noAr() && naAgua(c.pos) && distanciaAoEixo(c.pos, tronco) > 0.4 * PX) nadou += DT;
      }
      expect(eventos, `${graus}° ${fora} u`).toContain('ponte:sobe');
      expect(nadou, `${graus}° ${fora} u`).toBeLessThan(0.1);
      expect(distance(c.pos, pts[40]) / PX).toBeLessThan(1);
    }
  });

  it('os limites da atração: espera de longe, encaixe de perto, folga depois de encaixada, e nada se ela já nada ou não passa', () => {
    const t = { tipo: 'travessia' as const, a: v2(10 * PX, 12 * PX), b: v2(14 * PX, 12 * PX), passos: [v2(11.3 * PX, 12 * PX), v2(12.7 * PX, 12 * PX)], raio: 0.5 * PX, altura: 1, ponte: true };
    const naAgua = (p: Vec2): boolean => p.x > 10.2 * PX && p.x < 13.8 * PX, livre = { vai: 0, cortes: [], emCima: false };
    const traco = (fora: number, ate = 40): Vec2[] => Array.from({ length: ate + 1 }, (_, i) => v2((7 + i * 0.25) * PX, (12 + fora) * PX));
    const puxa = (fora: number, a: Parameters<typeof atrair>[4], passa = true): boolean => atrair(traco(fora), [t], naAgua, () => passa, a, PX).cortes.length > 0;
    expect(puxa(2, livre)).toBe(true);
    expect(puxa(3, livre)).toBe(false);
    expect(puxa(3, { ...livre, cortes: [2 * PX] })).toBe(true);
    expect(puxa(3, { ...livre, emCima: true })).toBe(true);
    expect(puxa(1, livre, false)).toBe(false);
    // A água começa a 3,2 u do começo do traço.
    expect(puxa(1, { ...livre, vai: 3.4 * PX })).toBe(true);
    expect(puxa(1, { ...livre, vai: 5 * PX })).toBe(false);
    expect(atrair(traco(3, 20), [t], naAgua, () => true, livre, PX).espera).not.toBeNull();
    expect(atrair(traco(4.5, 20), [t], naAgua, () => true, livre, PX).espera).toBeNull();
  });

  it('a espera do dedo é em terra: já na água, ela segue', () => {
    const k = cena(42, 0), pts = traco(k, false).map((p) => v2(p.x, p.y)), i = pts.findIndex((p) => k.naAgua(p)), c = criatura(FASES[2], pts[i]);
    for (const [de, anda] of [[pts[i + 1], true], [pts[0], false]] as const) {
      c.pos = { ...de };
      c.puloAuto = false;
      c.tracar([de, ...pts.slice(i + 2, i + 12)], k.m, true, []);
      c._atraiEspera = 0;
      for (let t = 0; t < 0.5; t += DT) c.passo(DT, k.m, []);
      expect(distance(c.pos, de) > 1).toBe(anda);
    }
  });

  it('o tronco-ponte quase paralelo à margem não puxa quem só molha a pata na beira', () => {
    for (const fora of [0.8, 1.4, 2]) {
      const m = MundoPlano.criar({ celula_px: PX, celulas: Array.from({ length: 20 }, () => ','.repeat(24)) }, terrenosJson as unknown as Terrenos);
      // A água é a metade de baixo; o tronco sai da margem quase ao longo dela e chega à outra.
      m.agua = { lamina: (p) => (p.y > 8 * PX && p.y < 11 * PX ? 1 : null), profNado: () => 0.4 };
      colisoresDe(m).definir('flora', [{ tipo: 'tronco' as const, a: v2(6 * PX, 7.5 * PX), b: v2(16 * PX, 11.5 * PX), raio: 0.15 * PX, altura: 0.3, ponte: true }]);
      const pts = Array.from({ length: 41 }, (_, i) => v2((6 + i * 0.2 + fora) * PX, (7.6 + 0.6 * Math.sin((Math.PI * i) / 40)) * PX)), c = criatura(FASES[2], pts[0]);
      c.tracar(pts, m, true, []);
      expect(c.rota.every((p) => pts.some((q) => distance(p, q) < 0.6 * PX)), `${fora} u`).toBe(true);
    }
  });

  it('a ida sozinha com o dedo parado no fim do traço já andado não trava na margem', () => {
    for (const s of SEMENTES) {
      const k = cena(s, 0), [a, b] = k.t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      const em = (q: number, e: number): Vec2 => k.em(a[0] + ux * q - uz * e, a[1] + uz * q + ux * e), pts = Array.from({ length: 9 }, (_, i) => em(-3.5 + i * 0.25, 0.5)), c = criatura(FASES[2], pts[0]);
      for (let t = 0; t < 5; t += DT) { c.tracar(pts, k.m, t === 0, []); c.passo(DT, k.m, []); }
      expect(c.tracoFeito()).toBeTruthy();
      c.comandar({ acao: 'mover', pontos: [em(l / 2, 1)] }, k.m, []);
      let t = 0;
      for (; t < 8 && (c.emRota() || c.noAr()); t += DT) { c.tracar(pts, k.m, false, []); c.passo(DT, k.m, []); }
      expect(t, `semente ${s}`).toBeLessThan(6);
    }
  });

  it('com o dedo parado no meio da água, ela espera em terra; o dedo que segue a leva pelas pedras, e o que solta ali a leva a nado, também ao corpo largo, que não cabe entre a pedra e o fim', () => {
    for (const animal of ['lobo', 'bisao'] as const) for (const segue of [true, false]) {
      const k = cena(42, 0), q = sorteio(0, 1, 0), pts = deDedo(k, false, 1, 0, 0.1, q.r)!, c = criatura(FASES[2], pts[0]), meio = Math.round(pts.length * 0.4);
      c.vestir(animal);
      c.tracar(pts.slice(0, meio), k.m, true, []);
      c.dedoNoTraco = true;
      expect(k.naAgua(pts[meio - 1])).toBe(true);
      for (let t = 0; t < 4; t += DT) c.passo(DT, k.m, []);
      expect(k.naAgua(c.pos)).toBe(false);
      expect(c.emRota()).toBe(true);
      if (segue) c.tracar(pts, k.m, false, []);
      c.dedoNoTraco = false;
      c.finalizarRota([]);
      const v = andar(k, c);
      expect(c.emRota(), animal).toBe(false);
      expect(v.pedras.size).toBe(segue ? k.t.pedras.length : 0);
      expect(v.molhou).toBe(!segue);
    }
  });

  it.each(SEMENTES)('semente %i: cada travessia sai de um chunk só, e a parada da travessia a põe junto da margem, no seco e virada para a outra', (s) => {
      const todas = travessias(s), t = todas[0], x = Math.floor(t.pedras[0].x / 16) * 16, z = Math.floor(t.pedras[0].z / 16) * 16;
      let vezes = 0;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) vezes += colisoresDasTravessias(x + 16 * i, z + 16 * j, 16, s).filter((c) => c.ax === t.margens[0][0]).length;
      expect(vezes).toBe(1);
      const p = lugaresDaMontanha(s).find((k) => k.nome === 'travessia')!, daqui = (m: readonly [number, number]): number => Math.hypot(m[0] - p.x, m[1] - p.z);
      const la = [...todas].sort((a, b) => daqui(a.margens[0]) - daqui(b.margens[0]))[0];
      expect(daqui(la.margens[0])).toBeLessThan(6);
      expect((la.margens[1][0] - p.x) * p.olhar[0] + (la.margens[1][1] - p.z) * p.olhar[1]).toBeCloseTo(daqui(la.margens[1]), 6);
      expect(aguaFixaEm(p.x, p.z, s)).toBeNull();
      MONTANHA.ligada = false;
      expect(colisoresDasTravessias(x, z, 16, s)).toEqual([]);
  });
});
