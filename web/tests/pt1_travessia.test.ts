/**
 * PT1: a travessia de pedras no corpo — ela pula de pedra em pedra quando o
 * traço passa por ali, em qualquer fase, e um golpe no meio a derruba na água.
 */
import { afterEach, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import necessidadesJson from '../../dados/necessidades.json';
import terrenosJson from '../../dados/terrenos.json';
import { PROF_NADO } from '../src/sim/agua';
import { type ColisorMundo, colisoresDaFlora, colisoresDe, colisoresLocais, marcarPontes } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { lugaresDaMontanha } from '../src/sim/mapa/lugares_montanha';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { colisoresDasTravessias, travessiasDaMontanha, type Travessia } from '../src/sim/mapa/travessias_montanha';
import { mundoDaJanela } from '../src/mundo_chunks';
import { type Mundo, type Terrenos } from '../src/sim/mundo';
import { PREFIXO_PEDRA } from '../src/sim/pedra_malha';
import { Rng } from '../src/sim/rng';
import { distance, type Vec2, v2 } from '../src/sim/vec';

/** Nas de 3, 11 e 1234, uma pedra comum da montanha tapava uma das margens. */
const SEMENTES = [42, 99, 3, 11, 1234];
const FASES = necessidadesJson.fases.fases.map((f) => ({ nome: f.nome, porte: f.escala, pulo: f.pulo, velocidade: f.velocidade }));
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

function criatura(fase: { porte: number; pulo: number; velocidade: number }, pos: Vec2): Corpo {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(5);
  c.porte = fase.porte;
  c.fatorPulo = fase.pulo;
  c.fatorVelocidade = fase.velocidade;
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

describe('PT1: a travessia de pedras', () => {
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

  it('o traço que o dedo ainda desenha, com a janela do mapa trocando no meio, atravessa igual', () => {
    for (const s of [42, 7, 1]) for (const fase of FASES) {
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
      const k = cena(s, 0, fase.porte), pts = traco(k, volta, 4), c = criatura(fase, pts[0]), passo = distance(pts[0], pts[1]) / PX, fim = pts[pts.length - 1];
      for (let t = 0; t < 25 && distance(c.pos, fim) > PX * 0.9; t += DT) {
        const n = Math.min(pts.length, 3 + Math.floor((vel * (t + DT)) / passo));
        c.tracar(pts.slice(0, n), k.m, t === 0, []);
        c.passo(DT, k.m, []);
      }
      expect(distance(c.pos, fim), `${fase.nome} ${volta} ${vel}`).toBeLessThan(PX);
      expect(c.drenarEventos().filter((v) => v === 'pulo:auto')).toEqual(['pulo:auto']);
    }
  }, 30_000);

  it('à espera na margem, solto o dedo ela vai até o fim do traço; desfeito o caminho, volta a passear; nada disso gasta o pulo', () => {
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
    let longe = 0;
    for (let t = 0; t < 60; t += DT) { c.passo(DT, k.m, []); longe = Math.max(longe, distance(c.pos, margem)); }
    expect(longe).toBeGreaterThan(PX);
    expect(c.drenarEventos()).not.toContain('pulo:auto');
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
    const k = cena(42, 0), [a] = k.t.margens, c = criatura(FASES[2], k.em(...a)), alvo = k.em(k.t.pedras[0].x, k.t.pedras[0].z);
    c.miraAuto = () => alvo;
    expect(c.comandar({ acao: 'pular' }, k.m, [])).toBe('ok: bote');
    while (c.noAr()) c.passo(DT, k.m, []);
    expect(k.pedra(c.pos)).toBe(1);
    for (let t = 0; t < 20; t += DT) c.passo(DT, k.m, []);
    expect(k.pedra(c.pos)).toBe(1);
    c.miraAuto = () => k.em(...a);
    expect(c.comandar({ acao: 'pular' }, k.m, [])).toBe('ok: bote');
    while (c.noAr()) c.passo(DT, k.m, []);
    expect(distance(c.pos, k.em(...a))).toBeLessThan(1);
  });

  it('com o PULO AUTO desligado, sem sede para pular ou sem uma das pedras (a cratera a levou), ela não entra na travessia', () => {
    const casos: ((k: Cena, c: Corpo) => void)[] = [
      (_, c) => { c.puloAuto = false; },
      (_, c) => { c.bloqueio.pular = true; },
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
      expect([...v.pedras].filter((p) => i < 2 || p !== 2), `caso ${i}`).toEqual([]);
    }
  });

  it('cada travessia sai de um chunk só, e o TELEPORTE › MONTANHA a põe junto da margem, no seco e virada para a outra', () => {
    for (const s of SEMENTES) {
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
    }
  }, 30_000);
});
