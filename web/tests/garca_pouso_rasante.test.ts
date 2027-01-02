/** O rasante que pousa: a garça solta no ar cai de asas fechadas até o chão, em vez de voltar a subir. */
import { describe, expect, it } from 'vitest';
import ACOES from '../../dados/acoes.json';
import DADOS from '../../dados/corpos.json';
import { criarComandos } from '../src/sim/comandos';
import { colisoresDe, distanciaAoEixo, type Colisor } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import type { Vec2 } from '../src/sim/vec';
import { chaoEmVolta } from './apoio/janela_do_jogo';
import { pedaco, PX } from './apoio/subida_barranco';

const V = DADOS.garca.medidas.voo, DT = 1 / 60, LADO = 80, MEIO = LADO / 2;
const campo = (h: (x: number, z: number) => number): Mundo => pedaco(criarCampoNiveis([0, 0], LADO, LADO, 4, h));
interface Quadro { t: number; x: number; z: number; y: number; acima: number; sobe: number; jeito: string; vel: number; fecha: number }
interface Pede {
  /** Por quanto tempo (s) ela é levada, e por quanto dele corre. */
  leva?: number; sobe?: number;
  /** Quanto depois de solta (s) vêm os dois toques (negativo: antes de soltar; `null`, nunca), e quanto depois deles o controle volta. */
  toque: number | null; retoma?: number;
  de?: Vec2; rumo?: number; marcha?: 'trote' | 'livre'; quanto?: number;
}
/** Levada pela direção e solta: o que se vê desde que a soltam até ela parar, e quanto tempo (s) ficou no ar. */
function solta(mundo: Mundo, { leva = 4, sobe = 0, toque, retoma = Infinity, de = { x: 8, y: MEIO }, rumo = 0, marcha = 'trote', quanto = 1 }: Pede): { q: Corpo; l: Quadro[]; ar: number; deu: string; voava: boolean } {
  const q = new Corpo(ACOES as unknown as Defs), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), u = { x: Math.cos(rumo) * quanto, y: Math.sin(rumo) * quanto }, l: Quadro[] = [];
  q.vestir('garca');
  q.pos = { x: de.x * PX, y: de.y * PX };
  q.olhar = { x: Math.cos(rumo), y: Math.sin(rumo) };
  let deu = '', ar = 0;
  const passo = (t: number, dirige: boolean): void => {
    c.dirigir(dirige ? u : { x: 0, y: 0 }, marcha);
    if (toque !== null && !deu && t >= toque) deu = c.pular();
    q.passo(DT, mundo, []);
  };
  for (let t = -leva; t < -DT / 2; t += DT) { if (t + leva < sobe) c.correr(); else c.pararDeCorrer(); passo(t, true); }
  c.pararDeCorrer();
  const voava = q.voando();
  for (let t = 0; t < 9; t += DT) {
    passo(t, t > (toque ?? 0) + retoma);
    const v = q.voo();
    if (v) { ar = t; l.push({ t, x: q.pos.x / PX, z: q.pos.y / PX, y: q.altitude(1)!, acima: q.z / PX, sobe: v.sobe, jeito: v.jeito, vel: q['_vel'] / PX, fecha: v.fecha }); }
    else if (!q.emDeslocamento()) break;
  }
  return { q, l, ar, deu, voava };
}
/** O que se viu desde os dois toques. */
const caindo = (l: Quadro[], toque: number): Quadro[] => l.filter((f) => f.t > toque + DT / 2);
/** Sem o quadro solto em que o caminho do pouso acaba e outro começa: na ladeira a pique ela ainda não tocou. */
const semEmenda = (l: Quadro[]): Quadro[] => l.filter((f, i) => !(f.vel === 0 && l[i - 1]?.vel > 1.2 && l[i + 1]?.vel > 1.2));
/** Ela só desce, sem parar nem dar tranco, e chega ao chão devagar. */
function desceBem(l: Quadro[], caso: string): void {
  for (let i = 1; i < l.length; i++) {
    const f = l[i], a = l[i - 1], onde = `${caso}, aos ${f.t.toFixed(2)} s, ${f.jeito}`;
    expect(f.vel, onde).toBeGreaterThan(1.2);
    expect(Math.abs(f.vel - a.vel), onde).toBeLessThan(0.3);
    expect(Math.abs(f.sobe - a.sobe), onde).toBeLessThan(0.75);
    expect(f.acima, onde).toBeGreaterThan(0);
  }
  // Contra o chão que há embaixo dela: na ladeira que desce, ela desce junto.
  const [a, f] = l.slice(-2);
  expect((f.acima - a.acima) / DT, caso).toBeGreaterThan(-1.2);
}
const ALTURAS = [['do voo comum', 4, 0], ['de um pouco acima', 4, 2], ['do alto', 5, 5]] as const;

describe('solta no ar, os dois toques a fazem pousar pelo rasante', () => {
  it.each(ALTURAS)('%s: logo ao soltar ou com o pouso em curso, ela fecha as asas, cai e chega ao chão bem antes', (_n, leva, sobe) => {
    const mundo = campo(() => 5);
    for (const [marcha, quanto] of [['trote', 1], ['livre', 1], ['livre', 0.4]] as const) {
      const comum = solta(mundo, { leva, sobe, marcha, quanto, toque: null });
      expect(comum.l.every((f) => f.fecha === 0)).toBe(true);
      for (const toque of [DT, 0.2, 0.4, 0.8]) {
        const r = solta(mundo, { leva, sobe, marcha, quanto, toque }), caso = `${marcha} ${quanto}, toque aos ${toque.toFixed(2)} s`, l = caindo(r.l, toque);
        expect(r.deu, caso).toBe('ok: rasante');
        // Do que faltava do pouso comum, ela gasta no máximo dois terços.
        expect(r.ar - toque, caso).toBeLessThan((comum.ar - toque) * 0.66);
        expect(r.q.z).toBe(0);
        if (l[0].acima > 1.3) expect(Math.max(...l.map((f) => f.fecha)), caso).toBe(1);
        expect(l.filter((f) => f.acima < V.rasante.rente_m + 0.3).every((f) => f.fecha < 0.01), caso).toBe(true);
        expect(l.every((f) => /rasante|rente|pousa/.test(f.jeito)), caso).toBe(true);
        desceBem(l, caso);
        // No chão ela anda o resto de um pouso, não uma corrida.
        expect(r.q.pos.x / PX - l[l.length - 1].x, caso).toBeLessThan(2.3);
      }
    }
  });

  it.each(ALTURAS)('%s: solta no meio da queda, ela acaba no chão sem tornar a subir, antes do pouso comum', (_n, leva, sobe) => {
    const mundo = campo(() => 5), comum = solta(mundo, { leva, sobe, toque: null });
    for (const antes of [0.05, 0.15, 0.3, 0.5]) {
      const r = solta(mundo, { leva, sobe, toque: -antes }), caso = `solta ${antes} s depois do toque`;
      expect(r.deu, caso).toBe('ok: rasante');
      expect(r.ar, caso).toBeLessThan(comum.ar * 0.75);
      expect(Math.max(...r.l.map((f) => f.y)), caso).toBeLessThan(r.l[0].y + 0.15);
      desceBem(r.l, caso);
    }
  });

  it.each(ALTURAS)('%s: retomado o controle na queda, ele volta a ser o rasante comum: passa rente e torna à altura normal, sem tocar o chão', (_n, leva, sobe) => {
    const mundo = campo(() => 5);
    for (const [toque, retoma] of [[0.1, 0.1], [0.1, 0.25], [0.1, 0.4], [-0.35, 0.4], [-0.45, 0.55]]) {
      const { l } = solta(mundo, { leva, sobe, toque, retoma }), caso = `toque aos ${toque} s, retomado ${retoma} s depois`, depois = l.slice(0, Math.round(4 / DT));
      expect(depois.length, caso).toBe(Math.round(4 / DT));
      expect(Math.min(...depois.map((f) => f.acima)), caso).toBeLessThan(V.rasante.rente_m + 0.1);
      expect(Math.min(...depois.map((f) => f.acima)), caso).toBeGreaterThan(V.rasante.rente_m - 0.12);
      expect(depois[depois.length - 1].acima, caso).toBeGreaterThan(V.cruza_m[0] - 0.1);
      for (let i = 1; i < depois.length; i++) expect(Math.abs(depois[i].vel - depois[i - 1].vel), caso).toBeLessThan(0.32);
    }
  });

  it('onde não cabe ela segue rente, sem voltar a voar alto, e pousa no primeiro lugar em que cabe', () => {
    for (const longe of [14, 20]) for (const leva of [5, 5.6, 6.2, 7]) {
      const mundo = campo(() => 5), pedras: Colisor[] = [];
      for (let x = 18; x < 20 + longe; x += 0.8) for (let z = MEIO - 28; z < MEIO + 28; z += 0.8) pedras.push({ tipo: 'pedra', a: { x: x * PX, y: z * PX }, b: { x: x * PX, y: z * PX }, raio: 0.6 * PX, altura: 0.8 });
      colisoresDe(mundo).definir('teste', pedras);
      const r = solta(mundo, { leva, toque: 0.1 }), l = caindo(r.l, 0.1), fundo = l.findIndex((f) => f.acima < 1.1);
      // Sem ninguém a levá-la, o rasante não lhe dá velocidade.
      expect(Math.max(...l.map((f) => f.vel))).toBeLessThan(l[0].vel + 0.1);
      expect(l[0].x).toBeGreaterThan(18);
      expect(r.deu).toBe('ok: rasante');
      expect(Math.max(...l.slice(fundo).map((f) => f.acima))).toBeLessThan(1.25);
      expect(r.q.voando()).toBe(false);
      expect(r.q['_daPouso'](mundo, r.q.pos)).toBe(true);
    }
  });

  it('caindo sobre a árvore ou diante dela, ela não entra na copa nem no tronco', () => {
    let sobre = 0;
    for (const sobe of [0, 2, 3.5]) for (const copa of [3, 4.5, 6]) for (let d = 1, k = 0; d < 11; d += 0.35, k++) for (const toque of [[-0.25, 0.1, 0.4][k % 3]]) {
      const mundo = campo(() => 5), x = 19 + 2 * sobe + d, a = { x: x * PX, y: MEIO * PX };
      colisoresDe(mundo).definir('teste', [{ tipo: 'arvore', a, b: a, raio: 0.35 * PX, altura: 99, copa }]);
      const { l, q } = solta(mundo, { sobe, toque }), caso = `corrida de ${sobe} s, copa de ${copa} m em ${x.toFixed(1)}, toque ${toque}`;
      expect(q.z, caso).toBe(0);
      for (const f of l) if (Math.hypot(f.x - x, f.z - MEIO) < 0.35) { sobre++; expect(f.y, `${caso}, aos ${f.t.toFixed(2)} s`).toBeGreaterThan(5 + copa - 0.3); }
    }
    expect(sobre).toBeGreaterThan(50);
  });

  it('logo depois de um rasante, solta na subida, os dois toques também valem', () => {
    const mundo = campo(() => 5), q = new Corpo(ACOES as unknown as Defs), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    q.vestir('garca');
    q.pos = { x: 8 * PX, y: MEIO * PX };
    let fim = 0;
    for (let t = 0; t < 9 && !(t > 6 && !q.voando()); t += DT) {
      c.dirigir({ x: t < 6 ? 1 : 0, y: 0 }, 'trote');
      if (Math.abs(t - 4) < DT / 2) expect(c.pular()).toBe('ok: rasante');
      if (Math.abs(t - 6.15) < DT / 2) expect(c.pular()).toBe('ok: rasante');
      q.passo(DT, mundo, []);
      fim = t;
    }
    expect(fim).toBeLessThan(6.9);
  });

  it('um caminho novo depois de solta é dele que ela vai: os dois toques não o apagam', () => {
    const mundo = campo(() => 5), q = new Corpo(ACOES as unknown as Defs), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    q.vestir('garca');
    q.pos = { x: 8 * PX, y: MEIO * PX };
    let fim = 0;
    for (let t = 0; t < 20; t += DT) {
      if (t < 4.2) c.dirigir({ x: t < 4 ? 1 : 0, y: 0 }, 'trote');
      if (Math.abs(t - 4.2) < DT / 2) { const x = q.pos.x / PX; fim = x + 20; c.seguir(Array.from({ length: 21 }, (_, i) => ({ x: (x + i) * PX, y: MEIO * PX }))); }
      if (Math.abs(t - 4.4) < DT / 2) c.pular();
      q.passo(DT, mundo, []);
    }
    expect(q.z).toBe(0);
    expect(Math.abs(q.pos.x / PX - fim)).toBeLessThan(0.5);
  });

  const formas: Record<string, (x: number, z: number) => number> = {
    'ladeira que sobe': (x) => 5 + 0.3 * Math.max(0, x - 14),
    'ladeira forte que sobe': (x) => 5 + 0.55 * Math.max(0, x - 14),
    'ladeira quase a pique que sobe': (x) => 5 + 0.8 * Math.max(0, x - 14),
    'ladeira de 45 graus que sobe': (x) => 5 + Math.min(20, Math.max(0, x - 20)),
    'ladeira de 58 graus que sobe': (x) => 5 + 1.6 * Math.min(14, Math.max(0, x - 20)),
    'ladeira que desce': (x) => 30 - 0.4 * Math.max(0, x - 14),
    'encosta ao lado': (_x, z) => 5 + 0.4 * z,
    vale: (x) => 12 - 5 * Math.min(1, Math.max(0, (x - 18) / 2)),
    ondas: (x) => 5 + 0.35 * Math.sin(x / 1.8),
    'água funda': () => -6,
  };
  it.each(Object.entries(formas))('a forma do chão não a põe dentro dele, nem a para no ar: %s', (nome, h) => {
    const mundo = campo(h), molha = nome === 'água funda';
    if (molha) mundo.agua = { lamina: (p: Vec2) => (p.x > 11 * PX ? -0.5 : null), profNado: () => 1 } as unknown as Mundo['agua'];
    let provas = 0;
    for (const [, leva, sobe] of ALTURAS) for (let mais = 0; mais < 1.5; mais += 0.3) {
      const comum = solta(mundo, { leva: leva + mais, sobe, toque: null }), r = solta(mundo, { leva: leva + mais, sobe, toque: 0.15 }), caso = `${nome}, de ${r.l[0].acima.toFixed(1)} m em ${r.l[0].x.toFixed(1)}`;
      // Rente à ladeira a pique ela já ia pousar na hora.
      if (comum.ar < 0.6) continue;
      provas++;
      expect(r.deu, caso).toBe('ok: rasante');
      expect(r.ar, caso).toBeLessThan(comum.ar);
      desceBem(/graus/.test(nome) ? semEmenda(caindo(r.l, 0.15)) : caindo(r.l, 0.15), caso);
      expect(r.q.z, caso).toBe(0);
      expect(mundo.sustentadoEm(r.q.pos), caso).toBe(molha);
    }
    expect(provas).toBeGreaterThan(8);
  });

  it.each([[118, 64, 7], [291, -291, 42], [900, -420, 99], [-210, 340, 21]])('no mundo de verdade ela pousa onde cabe, toque ela depois de solta ou já caindo, sem entrar no chão, em pedra, tronco nem árvore, e sem parar no ar (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), cols = colisoresDe(mundo);
    let n = 0, antes = 0;
    for (const [, leva, sobe] of [ALTURAS[0], ALTURAS[2]]) for (let k = 0; k < 8; k++) {
      const rumo = k * 2.4, de = { x: 26 + (k % 4) * 9, y: 28 + Math.floor(k / 4) * 11 }, p = { x: de.x * PX, y: de.y * PX };
      if (mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) || mundo.falesiaEm(p) || cols.perto(p, p, PX).some((c) => distanciaAoEixo(p, c) < c.raio + 0.4 * PX)) continue;
      const pede = { leva, sobe, de, rumo }, comum = solta(mundo, { ...pede, toque: null }), r = solta(mundo, { ...pede, toque: k % 2 ? 0.2 : -0.25 }), caso = `rumo ${k}, corrida de ${sobe} s`;
      if (!r.voava || r.deu !== 'ok: rasante') continue;
      n++;
      if (r.ar < comum.ar * 0.75) antes++;
      let parada = 0;
      for (const f of r.l) {
        const onde = { x: f.x * PX, y: f.z * PX };
        parada = f.vel < 0.3 ? parada + DT : 0;
        expect(parada, caso).toBeLessThan(0.5);
        for (const c of cols.perto(onde, onde, PX)) if (distanciaAoEixo(onde, c) < c.raio) expect(f.y, `${caso}, ${c.tipo} aos ${f.t.toFixed(2)} s`).toBeGreaterThan(mundo.alturaEm(c.a) + (c.tipo === 'arvore' ? c.copa! : c.altura) - 0.35);
      }
      expect(r.q.voando(), caso).toBe(false);
      const fim = r.l[r.l.length - 1];
      expect(r.q['_daPouso'](mundo, { x: fim.x * PX, y: fim.z * PX }), caso).toBe(true);
    }
    expect(n).toBeGreaterThan(5);
    expect(antes / n).toBeGreaterThan(0.85);
  });
});
