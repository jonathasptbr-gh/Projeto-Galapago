/** A altitude da garça: o que o terreno faz dela, a corrida que a leva ao teto e o rasante que a traz de volta, por cima de que árvore passa, e o mergulho até o destino. */
import { describe, expect, it } from 'vitest';
import ACOES from '../../dados/acoes.json';
import DADOS from '../../dados/corpos.json';
import { chaoMedio } from '../src/sim/chao_medio';
import { criarComandos } from '../src/sim/comandos';
import { colisoresDe, type Colisor } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import type { Vec2 } from '../src/sim/vec';
import { chaoEmVolta } from './apoio/janela_do_jogo';
import { pedaco, PX } from './apoio/subida_barranco';

const V = DADOS.garca.medidas.voo, DT = 1 / 60, LADO = 80, MEIO = LADO / 2;
const [baixa, alta] = V.cruza_m;
/** Um campo liso com o relevo \`h(x)\`, em metros. */
const campo = (h: (x: number, z: number) => number): Mundo => pedaco(criarCampoNiveis([0, 0], LADO, LADO, 4, h));
const rampa = (x: number, de: number, ate: number, alto: number): number => alto * Math.min(1, Math.max(0, (x - de) / (ate - de)));
const nova = (x = 8, z = MEIO): Corpo => { const c = new Corpo(ACOES as unknown as Defs); c.vestir('garca'); c.pos = { x: x * PX, y: z * PX }; c.olhar = { x: 1, y: 0 }; return c; };
const reta = (de: number, ate: number, z = MEIO): Vec2[] => Array.from({ length: 1 + Math.ceil(Math.abs(ate - de)) }, (_, i, a = Math.ceil(Math.abs(ate - de))) => ({ x: (de + ((ate - de) * i) / a) * PX, y: z * PX }));
interface Quadro { x: number; z: number; y: number; acima: number; sobe: number; jeito: string; vel: number }
/** Ela vai pelo caminho; `alto`: a corrida segurada entre estes segundos; `cai`: os dois toques, tentados sem parar depois deste. */
function voa(mundo: Mundo, q: Corpo, pontos: Vec2[], { alto = [0, 0], cai = Infinity, s = 30, corre = false }: { alto?: readonly number[]; cai?: number; s?: number; corre?: boolean } = {}): Quadro[] {
  const c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), tudo: Quadro[] = [];
  c.seguir(pontos);
  for (let t = 0; t < s && (q.emRota() || q.voando() || t < 1); t += DT) {
    q.comandar({ acao: corre || (t >= alto[0] && t < alto[1]) ? 'segurar' : 'soltar_segurar' }, mundo);
    if (q.voando() && t > cai) q.comandar({ acao: 'pular' }, mundo);
    q.passo(DT, mundo, []);
    const v = q.voo();
    if (v) tudo.push({ x: q.pos.x / PX, z: q.pos.y / PX, y: q.altitude(1)!, acima: q.z / PX, sobe: v.sobe, jeito: v.jeito, vel: q['_vel'] / PX });
  }
  return tudo;
}
const arvore = (x: number, copa: number, z = MEIO): Colisor => ({ tipo: 'arvore', a: { x: x * PX, y: z * PX }, b: { x: x * PX, y: z * PX }, raio: 0.35 * PX, altura: 99, copa });

/** No voo comum e no planeio, do jeito que o operador o aprovou: depois da decolagem e antes do pouso. */
const noVoo = (l: Quadro[]): Quadro[] => l.slice(60).filter((f) => f.jeito !== 'pousa' && f.jeito !== 'mergulha');
const chegou = (q: Corpo, x: number): void => { expect(q.z).toBe(0); expect(Math.hypot(q.pos.x / PX - x, q.pos.y / PX - MEIO)).toBeLessThan(0.5); };

describe('a altitude é dela', () => {
  it.each([[2, false], [6, false], [14, false], [6, true]] as const)('o vale de %i m não a faz descer nem mudar de rumo (correndo: %s)', (fundo, corre) => {
    const liso = nova(), plano = noVoo(voa(campo(() => 20), liso, reta(8, 62), { corre }));
    const q = nova(), l = noVoo(voa(campo((x) => 20 - rampa(x, 24, 26, fundo) + rampa(x, 40, 42, fundo)), q, reta(8, 62), { corre }));
    chegou(q, 62);
    expect(Math.max(...l.map((f) => f.acima))).toBeGreaterThan(fundo + baixa * 0.8);
    for (const f of l) {
      expect(Math.abs(f.z - MEIO), `em ${f.x}`).toBeLessThan(0.05);
      // Nada além do planeio a faz perder altura; correndo, nada além da volta suave ao teto.
      expect(f.sobe, `em ${f.x}`).toBeGreaterThan(corre ? -1.45 : -0.6);
    }
    expect(Math.min(...l.map((f) => f.y))).toBeGreaterThan(Math.min(...plano.map((f) => f.y)) - 1.2);
    expect(l.length).toBeCloseTo(plano.length, -2);
  });

  it('sobre o vale ela plana até a altura mínima do fundo, bate as asas até a normal e repete', () => {
    const q = nova(), l = voa(campo((x) => 9 - rampa(x, 18, 20, 3)), q, reta(8, 74)).filter((f) => f.x > 21 && f.jeito !== 'pousa');
    const baixou = l.findIndex((f) => f.acima < baixa + 0.05);
    expect(baixou).toBeGreaterThan(60);
    for (const f of l.slice(0, baixou)) expect(f.jeito).toBe('plana');
    const depois = l.slice(baixou);
    expect(Math.max(...depois.map((f) => f.acima))).toBeLessThan(alta + 0.25);
    expect(Math.min(...depois.map((f) => f.acima))).toBeGreaterThan(baixa - 0.2);
    expect(new Set(depois.map((f) => f.jeito))).toEqual(new Set(['plana', 'bate']));
  });

  it.each([[15, false], [25, false], [35, false], [25, true], [35, true]] as const)('a encosta de %i graus ela vê de longe: bate as asas, passa com folga e sem tranco (correndo: %s)', (graus, corre) => {
    const q = nova(), l = voa(campo((x) => rampa(x, 25, 45, 20 * Math.tan((graus * Math.PI) / 180))), q, reta(8, 62), { corre });
    chegou(q, 62);
    const voo = noVoo(l);
    expect(Math.min(...voo.map((f) => f.acima))).toBeGreaterThan(baixa * 0.8);
    for (let i = 1; i < voo.length; i++) expect(Math.abs(voo[i].sobe - voo[i - 1].sobe), `em ${voo[i].x}`).toBeLessThan(0.45);
    for (const f of voo) expect(f.vel).toBeGreaterThan(1.3);
  });

  it.each([[1, false], [3, false], [5.5, false], [3, true], [5.5, true]] as const)('a parede de %i m, menor que o voo ativo, ela sobrevoa em linha reta (correndo: %s)', (alto, corre) => {
    const q = nova(), l = voa(campo((x) => rampa(x, 30, 30 + alto / 4, alto)), q, reta(8, 60), { corre });
    chegou(q, 60);
    for (const f of noVoo(l)) { expect(Math.abs(f.z - MEIO)).toBeLessThan(0.05); expect(f.acima).toBeGreaterThan(0.5); expect(f.vel).toBeGreaterThan(1.2); }
  });

  it('a parede mais alta que o voo ativo a barra, e no teto, a mais alta que ele, que ao pé dela já conta o alto; ela pousa deste lado', () => {
    for (const [alto, corre] of [[V.teto_m * 1.5, false], [V.teto_m * 2.5, true]] as const) {
      const q = nova(), l = voa(campo((x) => rampa(x, 34, 34 + alto / 4.5, alto)), q, reta(8, 60), { corre });
      expect(q.z).toBe(0);
      expect(Math.max(...l.map((f) => f.x))).toBeLessThan(38);
      let parada = 0;
      for (const f of l) { parada = f.vel < 0.3 ? parada + DT : 0; expect(parada).toBeLessThan(1); }
    }
  });

  it.each([[118, 64, 7], [-210, 340, 21], [900, -420, 99]])('no mundo de verdade o terreno só a faz subir: fora do pouso ela não desce mais que o planeio (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), fundos: number[] = [];
    let voos = 0;
    for (let k = 0; k < 14; k++) {
      const de = { x: (24 + (k % 5) * 8) * PX, y: (24 + Math.floor(k / 5) * 12) * PX }, rumo = k * 2.4, q = nova();
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de)) continue;
      q.pos = { ...de };
      const l = noVoo(voa(mundo, q, [0, 1, 2, 3, 4].map((i) => ({ x: de.x + Math.cos(rumo) * 3.4 * i * PX, y: de.y + Math.sin(rumo) * 3.4 * i * PX }))));
      if (l.length < 20) continue;
      voos++;
      for (const f of l) { expect(f.sobe, `k ${k} em ${f.x}, ${f.z}`).toBeGreaterThan(-0.6); expect(f.acima, `k ${k} em ${f.x}, ${f.z}`).toBeGreaterThan(0.3); }
      fundos.push(Math.max(...l.map((f) => f.acima)));
    }
    expect(voos).toBeGreaterThan(4);
    // Algum deles passou por cima de um fundo.
    expect(Math.max(...fundos)).toBeGreaterThan(alta + 0.3);
  });

  it('a troca de janela no alto não lhe muda a altitude', () => {
    const { mundo } = chaoEmVolta(118, 64, 7), outra = chaoEmVolta(134, 64, 7).mundo, q = nova(40, 40), dx = (outra.origem.x - mundo.origem.x) * PX;
    expect(dx).not.toBe(0);
    const c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    for (let t = 0; t < 4; t += DT) { c.dirigir({ x: Math.cos(t), y: Math.sin(t) }, 'livre'); q.comandar({ acao: 'segurar' }, mundo); q.passo(DT, mundo, []); }
    expect(q.z / PX).toBeGreaterThan(2);
    const antes = q.altitude(1)!;
    q.rebasear(dx, 0);
    q.passo(DT, outra, []);
    expect(Math.abs(q.altitude(1)! - antes)).toBeLessThan(0.06);
  });
});

describe('a corrida segurada', () => {
  it('a leva bem acima das árvores médias, e por cima da maioria delas', () => {
    const meio = { x: MEIO * PX, y: MEIO * PX }, copas = [[118, 64, 7], [900, -420, 99], [420, 150, 42]].flatMap(([x, z, s]) => colisoresDe(chaoEmVolta(x, z, s).mundo).perto(meio, meio, MEIO * PX).flatMap((c) => c.copa ?? [])).sort((a, b) => a - b), media = copas[Math.floor(copas.length / 2)];
    expect(copas.length).toBeGreaterThan(150);
    expect(V.teto_m - media).toBeGreaterThan(2.5);
    expect(copas.filter((c) => c < V.teto_m - 0.3).length / copas.length).toBeGreaterThan(0.75);
  });

  it('no teto ela passa por cima da árvore mais baixa, em linha reta, e a mais alta ainda a barra, mas correndo ela a contorna sem bater', () => {
    for (const [copa, corre, desvia] of [[5, true, false], [V.teto_m - 1, true, false], [V.teto_m + 2, true, true], [5, false, true]] as const) {
      const m = campo(() => 0), q = nova();
      colisoresDe(m).definir('teste', [arvore(34, copa)]);
      const l = voa(m, q, reta(8, 62), { corre });
      expect(q.eventos).not.toContain('esbarrao:arvore');
      chegou(q, 62);
      expect(Math.max(...l.map((f) => Math.abs(f.z - MEIO))) > 0.3, `copa ${copa}`).toBe(desvia);
      for (const f of l) if (Math.hypot(f.x - 34, f.z - MEIO) < 0.35) expect(f.y).toBeGreaterThan(copa - 0.3);
    }
  });

  /** O teto dela em `q` (m). */
  const teto = (m: Mundo, q: Corpo): number => chaoMedio(m, q.pos) + V.teto_m;
  /** Ela vai pelo caminho de corrida segurada; `olha` a vê depois de cada passo no ar, antes do pouso. */
  function segurando(m: Mundo, q: Corpo, pontos: Vec2[], s: number, olha: (sobe: number, y: number, jeito: string) => void): void {
    const c = criarComandos(() => ({ corpo: q, mundo: m, alvos: [] }));
    c.seguir(pontos);
    for (let t = 0; t < s && (q.emRota() || q.voando() || t < 1); t += DT) {
      c.correr();
      q.passo(DT, m, []);
      const v = q.voo();
      if (v && v.jeito !== 'pousa' && v.jeito !== 'mergulha') olha(v.sobe, q.altitude(1)!, v.jeito);
    }
  }

  it.each([[0.15, 1.8], [0.3, 3.4]])('descendo a encosta longa de %f, correndo ela se firma pouco acima do teto e desce com o chão, sem tranco', (cai, sobra) => {
    const m = campo((x) => 60 - cai * x), q = nova();
    let antes = 0, maior = 0, n = 0;
    segurando(m, q, reta(8, 74), 17, (sobe, y, jeito) => {
      maior = Math.max(maior, y - teto(m, q));
      if (n++) expect(Math.abs(sobe - antes)).toBeLessThan(0.35);
      if (jeito === 'plana') expect(sobe).toBeGreaterThan(-1.45);
      antes = sobe;
    });
    expect(n).toBeGreaterThan(340);
    expect(maior).toBeGreaterThan(0.3);
    expect(maior).toBeLessThan(sobra);
  });

  it.each([6, 10])('sobre o vale largo de %i m a corrida não a sobe acima do teto, e ela desce suave até ele', (fundo) => {
    const m = campo((x) => 20 - rampa(x, 24, 26, fundo)), q = nova();
    let y = 0, acima = 0, ha = 0;
    segurando(m, q, reta(8, 74), 17, (sobe, agora) => {
      ha = agora > teto(m, q) + 0.2 && q.pos.x / PX > 20 ? ha + DT : 0;
      // A subida que ela trazia passa logo.
      if (ha > 0.4) { expect(sobe).toBeLessThan(0.1); acima++; }
      y = agora - teto(m, q);
    });
    expect(acima).toBeGreaterThan(100);
    expect(Math.abs(y)).toBeLessThan(0.8);
  });

  it.each([false, true])('no penhasco de 20 m, correndo ela desce para o teto de baixo sempre no mesmo passo, sem cair (rente a uma crista antes dele: %s)', (crista) => {
    const m = campo((x) => 40 - rampa(x, 30, 33, 20) + (crista ? rampa(x, 26, 29.5, 6) - rampa(x, 29.5, 30, 6) : 0)), q = nova();
    let menor = 0, n = 0;
    segurando(m, q, reta(8, 74), 17, (v) => {
      menor = Math.min(menor, v);
      if (q.pos.x / PX > 36) { expect(v).toBeLessThan(-1.2); n++; }
    });
    expect(menor).toBeGreaterThan(-1.45);
    expect(n).toBeGreaterThan(50);
  });

  it('a água conta pela lâmina, não pelo fundo', () => {
    const m = campo((x) => (x > 30 ? -6 : 0)), p = { x: 50 * PX, y: MEIO * PX };
    expect(chaoMedio(m, p)).toBeCloseTo(-6, 1);
    m.agua = { lamina: (q: Vec2) => (q.x > 30 * PX ? -0.5 : null) } as unknown as Mundo['agua'];
    expect(chaoMedio(m, p)).toBeCloseTo(-0.5, 1);
  });

  // A terceira é quase plana: ali ela mal o passa.
  it.each([[118, 64, 7, 30], [291, -291, 42, 30], [900, -420, 99, 0], [-210, 340, 21, 30]])('no mundo de verdade, acima do teto só o que vem à frente a sobe (janela %i, %i, semente %i)', (x, z, semente, passa) => {
    const { mundo } = chaoEmVolta(x, z, semente);
    let acima = 0, n = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, q = nova(40 - 24 * Math.cos(a), 40 - 24 * Math.sin(a)), de = { ...q.pos };
      q.olhar = { x: Math.cos(a), y: Math.sin(a) };
      let livre = 0;
      segurando(mundo, q, Array.from({ length: 48 }, (_, i) => ({ x: de.x + Math.cos(a) * i * PX, y: de.y + Math.sin(a) * i * PX })), 18, (sobe, y) => {
        n++;
        const r = q['_relevoAdiante'](mundo);
        // Depois de tanto sem nada que a faça subir, ela não sobe mais.
        livre = y > teto(mundo, q) + 0.2 && r.sobe < 0.8 && y > r.minima + V.cruza_m[1] - V.cruza_m[0] ? livre + DT : 0;
        if (livre > 0.5) { expect(sobe, `rumo ${k}`).toBeLessThan(0.05); acima++; }
      });
    }
    expect(n).toBeGreaterThan(1500);
    expect(acima).toBeGreaterThanOrEqual(passa);
  });

  it('o chão médio não oscila com vala nem barranco, é contínuo, e a janela não o muda', () => {
    const em = (m: Mundo, x: number): number => chaoMedio(m, { x: x * PX, y: MEIO * PX });
    const vala = campo((x) => (x > 39 && x < 41 ? -2 : 0)), barranco = campo((x) => rampa(x, 40, 40.5, 6)), encosta = campo((x) => 0.3 * x);
    for (let x = 22; x < 58; x += 0.1) {
      expect(Math.abs(em(vala, x))).toBeLessThan(0.45);
      expect(Math.abs(em(barranco, x + 0.1) - em(barranco, x))).toBeLessThan(0.05);
      expect(em(encosta, x)).toBeCloseTo(0.3 * x, 1);
    }
    const a = chaoEmVolta(118, 64, 7).mundo, b = chaoEmVolta(134, 64, 7).mundo;
    expect(b.origem.x).not.toBe(a.origem.x);
    for (let x = 110; x < 140; x += 1.7) {
      const la = (m: Mundo): number => chaoMedio(m, { x: (x - m.origem.x) * PX, y: (64.3 - m.origem.y) * PX });
      expect(la(b)).toBeCloseTo(la(a), 2);
    }
  });

  it.each(['livre', 'trote'] as const)('levada pela direção contra o que a barra, no voo comum e no teto, ela desvia ou desce: nunca para no ar (%s)', (marcha) => {
    const arvores = (): Mundo => { const m = campo(() => 0); colisoresDe(m).definir('teste', Array.from({ length: 24 }, (_, i) => arvore(30, 12, 28 + i))); return m; };
    const formas = [() => campo((x) => rampa(x, 30, 31, 12)), () => campo((x, z) => rampa(x + Math.sin(z / 2), 30, 31, 12)), () => campo((x, z) => rampa(x + Math.abs(z - 40) * 0.8, 30, 31, 12)), arvores,
      // O fundo de um canto fechado, de rocha e de árvores.
      () => campo((x, z) => rampa(x + Math.abs(z - 40) * 1.73, 30, 31, 12)),
      () => { const m = campo(() => 0); colisoresDe(m).definir('teste', Array.from({ length: 31 }, (_, i) => arvore(30 - Math.abs(i - 15) * 1.21, 12, 40 + (i - 15) * 0.7))); return m; }];
    for (const [i, forma] of formas.entries()) for (const corre of [false, true]) for (const rumo of [0, 0.1, -0.15]) {
      const m = forma(), q = nova(8, MEIO - 22 * Math.tan(rumo)), c = criarComandos(() => ({ corpo: q, mundo: m, alvos: [] })), caso = `forma ${i}, corre ${corre}, rumo ${rumo}`;
      let parada = 0, voou = 0;
      for (let t = 0; t < 13; t += DT) {
        c.dirigir({ x: Math.cos(rumo), y: Math.sin(rumo) }, marcha);
        if (corre) c.correr();
        q.passo(DT, m, []);
        if (q.voando()) voou++;
        parada = q.voando() && q['_vel'] / PX < 0.3 ? parada + DT : 0;
        expect(parada, caso).toBeLessThan(0.3);
      }
      expect(voou, caso).toBeGreaterThan(200);
      // Solta, ela pousa.
      c.pararDeCorrer();
      for (let t = 0; t < 8 && (!t || q.voando()); t += DT) { c.dirigir({ x: 0, y: 0 }, marcha); q.passo(DT, m, []); }
      expect(q.voando(), caso).toBe(false);
    }
  });

  it('planando por cima de uma árvore ela não afunda nela', () => {
    for (let x = 24; x < 44; x += 1.5) {
      const m = campo(() => 0), q = nova();
      colisoresDe(m).definir('teste', [arvore(x, 3), arvore(x + 0.6, 3), arvore(x + 1.2, 3)]);
      for (const f of voa(m, q, reta(8, 62), { alto: [0, 4] })) for (const a of [x, x + 0.6, x + 1.2]) if (Math.hypot(f.x - a, f.z - MEIO) < 0.35) expect(f.y, `árvore em ${x}`).toBeGreaterThan(2.7);
    }
  });
});

describe('o rasante', () => {
  /** Voos retos em rumos de `mundo`, subindo na corrida por `sobe` segundos e depois nos dois toques sem parar; `olha` vê cada passo no ar antes do pouso. */
  function voos(mundo: Mundo, sobe: number, corre: boolean, olha: (q: Corpo, t: number, rumo: number) => void): number {
    let n = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + 0.2, u = { x: Math.cos(a), y: Math.sin(a) }, q = nova(40 - 24 * u.x, 40 - 24 * u.y), de = { ...q.pos }, c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de)) continue;
      q.olhar = { ...u };
      c.seguir(Array.from({ length: 52 }, (_, i) => ({ x: de.x + u.x * i * PX, y: de.y + u.y * i * PX })));
      n++;
      for (let t = 0; t < 20 && (q.emRota() || q.voando() || t < 1); t += DT) {
        if (t < sobe || corre) c.correr(); else c.pararDeCorrer();
        if (t > sobe && q.voando()) c.pular();
        q.passo(DT, mundo, []);
        const v = q.voo();
        if (v && v.jeito !== 'pousa' && v.jeito !== 'mergulha') olha(q, t, k);
      }
    }
    return n;
  }

  it.each([[118, 64, 7], [291, -291, 42], [900, -420, 99], [-210, 340, 21]])('no mundo de verdade ele a traz rente ao chão e a devolve ao voo comum sem pousar, sem entrar no chão, na água nem na pedra, e sem atravessar árvore (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), cols = colisoresDe(mundo);
    for (const corre of [false, true]) {
      let caiu = 0, rente = 0, estava = false, chegou = false, antes = 0;
      const n = voos(mundo, 3.5, corre, (q, t, k) => {
        const { jeito, sobe } = q.voo()!, caso = `rumo ${k}, ${t.toFixed(2)} s, corre ${corre}, ${jeito}`, y = q.altitude(1)!, cai = jeito === 'rasante' || jeito === 'rente';
        if (t > 2) expect(q.z / PX, caso).toBeGreaterThan(0.02);
        for (const c of cols.perto(q.pos, q.pos, PX)) {
          const d = Math.hypot(c.a.x - q.pos.x, c.a.y - q.pos.y);
          if (c.copa !== undefined && d < c.raio) expect(y, caso).toBeGreaterThan(mundo.alturaEm(c.a) + c.copa - 0.3);
          if (c.tipo === 'pedra' && c.a === c.b && d < c.raio && t > 2) expect(y, caso).toBeGreaterThan(mundo.alturaEm(c.a) + c.altura - 0.05);
        }
        if (cai && !estava) { caiu++; chegou = false; }
        if (q.aoAlcanceDoChao() && !chegou) { chegou = true; rente++; }
        // A queda e a freada não vêm de uma vez, apareça o que aparecer à frente.
        if (cai || jeito === 'golpe') expect(Math.abs(sobe - antes), caso).toBeLessThan(0.75);
        antes = sobe;
        estava = cai;
      });
      expect(n).toBeGreaterThan(3);
      expect(caiu).toBeGreaterThan(n * 0.7);
      expect(rente / caiu).toBeGreaterThan(0.6);
    }
  });

  it.each([[118, 64, 7], [291, -291, 42], [900, -420, 99], [-210, 340, 21]])('a corrida segurada sobe ao teto e fica nele, no mundo de verdade (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente);
    let nele = 0, antes = -1, chegou = false;
    expect(voos(mundo, 99, true, (q, t, k) => {
      if (k !== antes) { antes = k; chegou = false; }
      const falta = chaoMedio(mundo, q.pos) + V.teto_m - q.altitude(1)!, caso = `rumo ${k}, ${t.toFixed(2)} s`;
      // Da decolagem ao teto ela não para de subir; nele, só o chão que sobe depressa a deixa um pouco abaixo.
      if (t > 2 && falta > 1) expect(q.voo()!.sobe, caso).toBeGreaterThan(1);
      chegou ||= falta < 0.5;
      if (chegou) { nele++; expect(falta, caso).toBeLessThan(1); }
    })).toBeGreaterThan(3);
    expect(nele).toBeGreaterThan(400);
  });

  it('sobre a água ele vai rente à lâmina, sem tocá-la, e entra e sai dela pela margem', () => {
    for (let cai = 2.5; cai < 6; cai += 0.25) for (const sobe of [0, cai]) {
      const m = campo((x) => (x > 24 && x < 50 ? -6 : 0)), q = nova();
      m.agua = { lamina: (p: Vec2) => (p.x > 24 * PX && p.x < 50 * PX ? -0.5 : null), profNado: () => 1 } as unknown as Mundo['agua'];
      const l = noVoo(voa(m, q, reta(8, 74), { alto: [0, sobe], cai })).filter((f) => f.jeito === 'rente');
      expect(l.length, `desde ${cai}`).toBeGreaterThan(30);
      expect(Math.min(...l.map((f) => f.acima)), `desde ${cai}`).toBeGreaterThan(0.05);
      expect(Math.min(...l.map((f) => f.acima)), `desde ${cai}`).toBeLessThan(0.25);
    }
  });
  const formas = { vala: (x: number) => -0.8 * Math.sin(Math.PI * Math.min(1, Math.max(0, (x - 30) / 6))) ** 2, lombada: (x: number) => 0.7 * Math.sin(Math.PI * Math.min(1, Math.max(0, (x - 32) / 5))) ** 2, sobe: (x: number) => rampa(x, 20, 60, 10), desce: (x: number) => 12 - rampa(x, 20, 60, 12) };
  it.each(Object.entries(formas))('rente, ela acompanha a forma do chão, e o bico não entra no que sobe: %s', (nome, h) => {
    for (let cai = 2.6; cai < 7; cai += 0.4) for (const sobe of [0, cai]) {
      const l = noVoo(voa(campo(h), nova(), reta(8, 74), { alto: [0, sobe], cai })), rente = l.filter((f) => f.jeito === 'rente'), caso = `${nome}, desde ${cai}`;
      expect(Math.min(...rente.map((f) => f.acima)), caso).toBeLessThan(0.5);
      for (const f of rente) { expect(f.acima, `${caso}, em ${f.x}`).toBeGreaterThan(0.05); expect(f.y, `${caso}, em ${f.x}`).toBeGreaterThan(h(f.x + 0.75) - 0.05); }
    }
  });
  it.each([0.2, 0.3, 0.4, 0.45, 0.5, 0.57, 0.7])('na ladeira comprida que sobe %f por metro ela também chega rente, decole antes dela ou já nela', (s) => {
    for (const x0 of [4, 26]) for (const cai of [3.6, 4.4]) {
      const h = (x: number): number => Math.max(0, x - x0) * s, mundo = campo(h), q = nova(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), caso = `desde ${x0} m, aos ${cai} s`;
      let deu = 0, rente = 0;
      for (let t = 0; t < 8; t += DT) {
        c.dirigir({ x: 1, y: 0 }, 'trote');
        if (t > cai && !deu && q.voando() && c.pular().startsWith('ok')) deu = t;
        q.passo(DT, mundo, []);
        if (!deu || t > deu + 2.5) continue;
        expect(q.z / PX, caso).toBeGreaterThan(0.1);
        if (q.aoAlcanceDoChao()) { rente += DT; expect(q.altitude(1)! - h(q.pos.x / PX + 0.75), caso).toBeLessThan(0.6); }
      }
      expect(deu, caso).toBeLessThan(cai + 0.1);
      expect(rente, caso).toBeGreaterThan(0.6);
    }
  });
  it.each([['rampa de 1,85 m', 1.85, 1.5], ['degrau de 1,85 m', 1.85, 4], ['rampa de 3 m', 3, 1], ['pedra de 1,85 m', 0, 1]] as const)('correndo ou a toda, rumo ao que sobe de repente, ela sobe a tempo e não para no ar: %s', (nome, alto, s) => {
    const pedra: Colisor = { tipo: 'pedra', a: { x: 34 * PX, y: MEIO * PX }, b: { x: 34 * PX, y: MEIO * PX }, raio: 0.8 * PX, altura: 1.85 };
    for (const corre of [false, true]) for (let cai = 2.4; cai < 5.4; cai += 0.15) {
      const mundo = campo((x) => rampa(x, 34, 34 + Math.max(alto, 0.1) / s, alto)), q = nova(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), caso = `${nome}, aos ${cai.toFixed(2)} s, corre ${corre}`;
      if (!alto) colisoresDe(mundo).definir('teste', [pedra]);
      for (let t = 0; t < 9 && q.pos.x / PX < 42; t += DT) {
        const x = q.pos.x;
        c.dirigir({ x: 1, y: 0 }, 'livre');
        if (corre) c.correr();
        if (t > cai && q.voando()) c.pular();
        q.passo(DT, mundo, []);
        if (t < cai) continue;
        expect(q.z / PX, caso).toBeGreaterThan(0.05);
        expect((q.pos.x - x) / PX / DT, caso).toBeGreaterThan(0.5);
      }
      expect(q.pos.x / PX, caso).toBeGreaterThan(41);
    }
  });
  it('por cima da pedra e do tronco baixos ela passa com pouca folga, e a árvore ela contorna', () => {
    for (const altura of [0.2, 0.5, 1]) for (let x = 24; x < 34; x++) {
      const m = campo(() => 0), a = { x: x * PX, y: MEIO * PX };
      colisoresDe(m).definir('teste', [{ tipo: 'pedra', a, b: a, raio: 0.5 * PX, altura }, arvore(x + 9, 5)]);
      const q = nova(), l = noVoo(voa(m, q, reta(8, 74), { cai: 3 })), caso = `pedra de ${altura} em ${x}`, em = l.filter((f) => Math.hypot(f.x - x, f.z - MEIO) < 0.5);
      for (const f of em) expect(f.y, caso).toBeGreaterThan(altura);
      if (em.some((f) => f.jeito === 'rente')) expect(Math.min(...em.map((f) => f.y)), caso).toBeLessThan(altura + 0.55);
      chegou(q, 74);
      for (const f of l) if (f.y < 4.7) expect(Math.hypot(f.x - x - 9, f.z - MEIO), caso).toBeGreaterThan(0.35);
    }
  });
  it.each([4, 6, 7, 8, 8.8])('rumo ao paredão de %f m, a investida dada em qualquer ponto não a põe no chão, nem ele a empurra para cima', (alto) => {
    for (let cai = 7.6; cai < 10; cai += 0.1) {
      const q = nova(), l = voa(campo((x) => rampa(x, 40, 40 + alto / 4, alto)), q, reta(8, 70), { cai });
      for (const f of noVoo(l)) { expect(f.acima, `desde ${cai}, em ${f.x}`).toBeGreaterThan(0.02); expect(f.sobe, `desde ${cai}, em ${f.x}`).toBeLessThan(3); }
    }
  });
  it.each([['do voo comum', 0], ['do alto', 3.5]])('perto do fim do caminho ele ainda cabe inteiro, ou não vem: começado o pouso, ela não torna a voar (%s)', (_, sobe) => {
    let deu = 0, negou = 0;
    for (let resta = 4; resta < 26; resta += 0.5) {
      const mundo = campo(() => 0), q = nova(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), jeitos: string[] = [];
      c.seguir(reta(8, 70));
      let pediu = false, baixou = Infinity;
      for (let t = 0; t < 30 && (q.emRota() || t < 1); t += DT) {
        if (t < sobe) c.correr(); else c.pararDeCorrer();
        if (!pediu && t > sobe && q.voando() && 70 - q.pos.x / PX < resta) { pediu = true; if (c.pular() === 'ok: rasante') deu++; else negou++; baixou = q.altitude(1)!; }
        q.passo(DT, mundo, []);
        const j = q.voo()?.jeito;
        if (pediu && j && j !== jeitos.at(-1)) jeitos.push(j);
      }
      const caso = `a ${resta} m, de ${baixou.toFixed(1)}: ${jeitos.join(' ')}`, pousou = jeitos.findIndex((j) => j === 'pousa' || j === 'mergulha');
      chegou(q, 70);
      for (const j of jeitos.slice(pousou)) expect(j, caso).toMatch(/pousa|mergulha/);
      if (jeitos[0] === 'golpe') expect(jeitos[1], caso).toBe('rasante');
      // Do alto, ele chega rente: não vira mergulho no meio.
      if (jeitos[0] === 'rasante') expect(jeitos[1], caso).toBe('rente');
    }
    expect(Math.min(deu, negou)).toBeGreaterThan(5);
  });
  it('solta a direção no meio dele, ela pousa sem tornar a subir: caindo, segue a queda até o chão; já rente, pousa dali', () => {
    for (const alto of [false, true]) for (const depois of [0.1, 0.3, 0.5, 0.8, 1, 1.4]) {
      const mundo = campo(() => 0), q = nova(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      for (let t = 0; t < 4; t += DT) { c.dirigir({ x: 1, y: 0 }, 'trote'); if (alto) c.correr(); q.passo(DT, mundo, []); }
      c.pararDeCorrer();
      expect(q.z / PX > 6).toBe(alto);
      expect(c.pular()).toBe('ok: rasante');
      for (let t = 0; t < depois; t += DT) { c.dirigir({ x: 1, y: 0 }, 'trote'); q.passo(DT, mundo, []); }
      c.dirigir({ x: 0, y: 0 }, 'trote');
      const rente = q.aoAlcanceDoChao();
      q.passo(DT, mundo, []);
      for (let t = 0, y = q.altitude(1) ?? 0; q.voando(); t += DT) {
        q.passo(DT, mundo, []);
        if (!q.voando()) break;
        expect(q.voo()!.jeito, `${depois} s, ${t.toFixed(2)}`).toMatch(rente ? /pousa/ : /golpe|rasante|rente|pousa/);
        expect(q.altitude(1)!, `${depois} s, ${t.toFixed(2)}`).toBeLessThan(y + 0.01);
        y = q.altitude(1)!;
        expect(t).toBeLessThan(alto ? 2 : 1.3);
      }
    }
  });
  it('com o dedo ainda desenhando, o fim do traço logo ali não o nega', () => {
    const mundo = campo(() => 0), q = nova(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    q.dedoNoTraco = true;
    let deu = '';
    for (let t = 0, x = 20; t < 12 && !deu; t += DT, x += 2 * DT) {
      // O traço cresce mais devagar do que ela vai, até faltar menos do que o rasante e o pouso pedem.
      c.tracar([...reta(8, 20), { x: x * PX, y: MEIO * PX }], t === 0);
      if (x - q.pos.x / PX < 6) { expect(q.voando()).toBe(true); deu = c.pular(); }
      q.passo(DT, mundo, []);
    }
    expect(deu).toBe('ok: rasante');
  });
  it('a árvore logo ali, sob ele, ela passa por cima; da que está mais longe, desvia', () => {
    const passa = (longe: number): { lado: number; sobre: number } => {
      const mundo = campo(() => 0), q = nova(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), x = 40, copa = 5;
      colisoresDe(mundo).definir('teste', [arvore(x, copa)]);
      c.seguir(reta(8, 74));
      let caiu = false, lado = 0, sobre = Infinity;
      for (let t = 0; t < 30 && q.emRota(); t += DT) {
        if (!caiu) c.correr(); else c.pararDeCorrer();
        if (!caiu && q.voando() && x - q.pos.x / PX < longe) { expect(c.pular()).toBe('ok: rasante'); caiu = true; }
        q.passo(DT, mundo, []);
        if (Math.abs(q.pos.x / PX - x) < 1 && q.voando()) { lado = Math.max(lado, Math.abs(q.pos.y / PX - MEIO)); sobre = Math.min(sobre, q.altitude(1)! - copa); }
      }
      return { lado, sobre };
    };
    for (const longe of [2, 5, 8]) { const { lado, sobre } = passa(longe); expect(lado, `${longe} m`).toBeLessThan(0.1); expect(sobre, `${longe} m`).toBeGreaterThan(0); }
    for (const longe of [12, 15]) { const { lado, sobre } = passa(longe); expect(lado, `${longe} m`).toBeGreaterThan(0.35); expect(sobre, `${longe} m`).toBeLessThan(0); }
  });
  it('rumo à encosta ou ao barranco ele não a põe contra o chão, comece onde começar', () => {
    for (const forma of [(x: number) => rampa(x, 40, 60, 8), (x: number) => rampa(x, 44, 45, 4)]) for (let cai = 3.6; cai < 7; cai += 0.3) {
      const q = nova(), l = voa(campo(forma), q, reta(8, 74), { alto: [0, 3.5], cai });
      expect(q.z).toBe(0);
      for (const f of noVoo(l)) { expect(f.acima, `desde ${cai}, em ${f.x}`).toBeGreaterThan(0.02); expect(f.vel).toBeGreaterThan(1.2); }
    }
  });
});

describe('o mergulho até o destino', () => {
  /** No teto, o caminho que ela voa dá lugar a um que acaba a `m` metros à frente. */
  function encurta(m: number, corre: boolean): { l: Quadro[]; erro: number } {
    const mundo = campo(() => 0), q = nova();
    voa(mundo, q, reta(8, 72), { alto: [0, 9], s: 6 });
    expect(q.z / PX).toBeGreaterThan(V.teto_m - 0.3);
    const de = q.pos.x / PX, l = voa(mundo, q, reta(de, de + m), { corre });
    expect(q.z).toBe(0);
    return { l, erro: Math.hypot(q.pos.x / PX - de - m, q.pos.y / PX - MEIO) };
  }

  it.each([false, true])('com caminho, desce em diagonal, freia e pousa no ponto (correndo: %s)', (corre) => {
    for (const m of [10, 14, 20]) {
      const { l, erro } = encurta(m, corre), fim = l[l.length - 1];
      expect(erro, `${m} m`).toBeLessThan(0.5);
      expect(l.some((f) => f.jeito === 'mergulha')).toBe(true);
      // Nem a prumo, nem parada, nem batendo no chão.
      for (const f of l) { expect(Math.atan2(-f.sobe, f.vel)).toBeLessThan(0.95); expect(f.vel).toBeGreaterThan(1.2); }
      expect(fim.sobe).toBeGreaterThan(-1);
      expect(fim.vel).toBeLessThan(1.8);
    }
  });

  it.each([false, true])('curto demais, o mergulho é mais fechado, mas ela não para no ar nem bate no chão (correndo: %s)', (corre) => {
    for (const [m, perto] of [[0.5, 7], [1, 3], [2, 1.5], [3, 0.5], [5, 0.5], [7, 0.5]]) {
      const { l, erro } = encurta(m, corre);
      expect(erro, `${m} m`).toBeLessThan(perto);
      let parada = 0;
      for (const f of l) { parada = f.vel < 0.3 ? parada + 1 : 0; expect(parada, `${m} m`).toBeLessThan(3); }
      expect(l[l.length - 1].sobe).toBeGreaterThan(-1.5);
    }
  });

  it('a altura conta do destino: do alto do vale ao fundo ela mergulha, e ao outro lado, não', () => {
    const vale = campo((x) => 12 - rampa(x, 24, 26, 7) + rampa(x, 50, 52, 7)), fundo = nova(), la = voa(vale, fundo, reta(8, 42));
    chegou(fundo, 42);
    expect(la.some((f) => f.jeito === 'mergulha')).toBe(true);
    const alem = nova();
    for (const f of voa(vale, alem, reta(8, 58))) if (f.x < 51) expect(f.jeito).not.toMatch(/mergulha|pousa/);
    chegou(alem, 58);
  });
});
