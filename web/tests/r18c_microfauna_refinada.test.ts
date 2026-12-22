import { describe, expect, it } from 'vitest';
import {
  DEFS_MICRO, Microfauna, alturaNoVoo, avancoDoVoo, novoBicho, type Bicho, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro,
} from '../src/sim/microfauna';
import { paradaNoTronco, CenarioVivo, DEFS_CENA, raioDoTroncoEm, type ContextoCena, type MundoCena } from '../src/sim/cenario_vivo';
import {
  DEFS_CLIMA_FAUNA, abrigadoNoClima, condicoesDoClima, limiarDoBicho, presencaNoClima, type Condicoes,
} from '../src/sim/clima_fauna';
import { INCLINACAO_MAX, orientarAve, poseDoPassaro, type AveDesenhada } from '../src/microfauna_view';
import { Clima, opcoesDeForcar, type ClimaConfig } from '../src/sim/clima';
import { Tempo, type CalendarioConfig } from '../src/sim/tempo';
import { raioDoTroncoEmPe } from '../src/sim/contato';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';

/**
 * R18c (TG1, operador 2026-12-18): o voo aponta para onde vai e o corpo
 * reage à batida; no chão o pássaro bica e saltita; quem foge demora a
 * confiar e volta aos poucos; o esquilo sobe colado no tronco; o clima muda
 * quem sai e quem aparece.
 */
const A = DEFS_MICRO.ave;
const vazio: MundoMicro = { prof: () => 0, bioma: () => 'oceano', junco: () => null, abrigo: () => false };
const ctx = (o: Partial<ContextoMicro> = {}): ContextoMicro => ({ estacao: 0, noite: false, dias: 0, come: () => true, comFome: true, ...o });
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 15, z: 15, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o,
});
function por(mf: Microfauna, esp: EspecieMicro, x: number, z: number, fase = 0.5): Bicho {
  const id = `t:${esp}:${x}:${z}`;
  const b = novoBicho(id, esp, x, z, x + 1.5, z, fase, true);
  mf.bichos.set(id, b);
  return b;
}
const DT = 1 / 30;

describe('R18c — o voo aponta para onde vai', () => {
  it('o arco do voo é contínuo: sai da altura de partida (o poleiro), sobe e pousa na de chegada sem salto', () => {
    const v = { sx: 0, sz: 0, ex: 6, ez: 0, p: 0, dur: 2, h: 2, deY: 5, paraY: null };
    let antes = alturaNoVoo(v, 0), maxPasso = 0, topo = 0;
    expect(antes).toBeCloseTo(5, 6);
    for (let k = 1; k <= 60; k++) {
      v.p = k / 60;
      const y = alturaNoVoo(v, 0);
      maxPasso = Math.max(maxPasso, Math.abs(y - antes));
      topo = Math.max(topo, y);
      antes = y;
    }
    expect(antes).toBeCloseTo(0, 6);
    expect(maxPasso).toBeLessThan(0.25);
    expect(topo).toBeGreaterThan(5);
    // A saída acelera e o pouso desacelera (sem parar no ar).
    expect(avancoDoVoo(0.05) / 0.05).toBeLessThan(0.6);
    expect((1 - avancoDoVoo(0.95)) / 0.05).toBeLessThan(0.6);
  });

  it('subindo o corpo inclina para cima, descendo para baixo, e o rumo segue o movimento no chão', () => {
    const a: AveDesenhada = { x: 0, y: 0, z: 0, rumo: 0, incl: 0, asa: 1 };
    // Sobe a 2 m/s indo para +z a 3 m/s.
    for (let k = 0; k < 30; k++) orientarAve(a, a.x, a.y + 2 * DT, a.z + 3 * DT, DT, true, 0);
    expect(a.incl).toBeGreaterThan(0.4);
    expect(a.incl).toBeLessThanOrEqual(INCLINACAO_MAX);
    expect(a.rumo).toBeCloseTo(Math.PI / 2, 1);
    // Desce planando para −x.
    for (let k = 0; k < 30; k++) orientarAve(a, a.x - 3 * DT, a.y - 1.5 * DT, a.z, DT, true, 0);
    expect(a.incl).toBeLessThan(-0.3);
    expect(Math.abs(Math.abs(a.rumo) - Math.PI)).toBeLessThan(0.15);
    // Pousado: de nível, no rumo que a sim manda; sem tranco (a inclinação vai aos poucos).
    const antes = a.incl;
    orientarAve(a, a.x, a.y, a.z, DT, false, 1);
    expect(Math.abs(a.incl - antes)).toBeLessThan(Math.abs(antes) * 0.4);
    for (let k = 0; k < 30; k++) orientarAve(a, a.x, a.y, a.z, DT, false, 1);
    expect(Math.abs(a.incl)).toBeLessThan(0.01);
  });

  it('subindo bate as asas; descendo plana com batidas curtas', () => {
    let batendoSubindo = 0, planandoDescendo = 0;
    for (let t = 0; t < 10; t += 0.05) {
      if (Math.abs(poseDoPassaro(t, 0.3, false, 0, false, { subida: 1.5 }).batida - 0.12) > 0.05) batendoSubindo++;
      if (Math.abs(poseDoPassaro(t, 0.3, false, 0, false, { subida: -1.5 }).batida - 0.12) < 0.05) planandoDescendo++;
    }
    expect(batendoSubindo / 200).toBeGreaterThan(0.8);
    expect(planandoDescendo / 200).toBeGreaterThan(0.5);
  });

  it('a fuga é um voo em arco pela sim: sobe, segue e pousa a `refugio_m`, sem saltos de posição', () => {
    const mf = new Microfauna(1);
    const b = por(mf, 'passaro', 0, 0);
    mf.passo(DT, jog({ x: 1, z: 0, movendo: true }), ctx(), vazio, null);
    expect(b.estado).toBe('fugindo');
    let px = b.x, maxPasso = 0, maxVoo = 0;
    for (let k = 0; k < 90; k++) {
      mf.passo(DT, jog({ x: 1, z: 0 }), ctx(), vazio, null);
      maxPasso = Math.max(maxPasso, Math.abs(b.x - px));
      maxVoo = Math.max(maxVoo, b.voo);
      px = b.x;
    }
    expect(b.estado).toBe('livre');
    expect(Math.hypot(b.x, b.z)).toBeCloseTo(DEFS_MICRO.especies.passaro.refugio_m, 1);
    expect(maxVoo).toBeGreaterThan(2);
    // A velocidade passa um pouco da média no meio (o arco acelera e freia), nunca um pulo.
    expect(maxPasso * 30).toBeLessThan(DEFS_MICRO.especies.passaro.fuga_ms * 1.6);
  });
});

describe('R18c — o pássaro no chão procura comida', () => {
  it('nunca fica parado esperando: bica, saltita e caminha com batida de asa, perto do lugar dele', () => {
    const mf = new Microfauna(1);
    const b = por(mf, 'passaro', 0, 0, 0.37);
    let saltos = 0, comAsa = 0, bicando = 0, parado = 0, maxParado = 0, maxLonge = 0;
    let antes: unknown = null;
    for (let k = 0; k < 30 * 60; k++) {
      mf.passo(DT, jog(), ctx(), vazio, null);
      if (b.salto && b.salto !== antes) {
        saltos++;
        if (b.salto.asa) comAsa++;
      }
      antes = b.salto;
      if (b.acao === 'bica') bicando++;
      parado = !b.salto && b.acao !== 'bica' ? parado + DT : 0;
      maxParado = Math.max(maxParado, parado);
      maxLonge = Math.max(maxLonge, Math.hypot(b.x, b.z));
    }
    expect(b.estado).toBe('livre');
    expect(saltos).toBeGreaterThan(30);
    expect(comAsa).toBeGreaterThan(8);
    expect(bicando * DT).toBeGreaterThan(10);
    expect(maxParado).toBeLessThan(A.parado_s[1] + 0.3);
    expect(maxLonge).toBeLessThan(A.raio_m + A.passo_m[1] * 2);
  });

  it('no poleiro (copa) fica no alto: não saltita no ar', () => {
    const mf = new Microfauna(2);
    const b = por(mf, 'passaro', 0, 0);
    b.poleiroY = b.casaY = 6;
    for (let k = 0; k < 30 * 20; k++) mf.passo(DT, jog(), ctx(), vazio, null);
    expect(b.salto).toBeNull();
    expect(b.poleiroY).toBe(6);
    expect(Math.hypot(b.x, b.z)).toBe(0);
  });
});

describe('R18c — quem foge demora a confiar e volta aos poucos', () => {
  it('o pássaro pousa longe, desconfia `confia_s` e volta para casa em voos curtos com pausa', () => {
    const mf = new Microfauna(3);
    const b = por(mf, 'passaro', 0, 0, 0.61);
    mf.passo(DT, jog({ x: 1, z: 0, movendo: true }), ctx(), vazio, null);
    let pousos = 0, voando = false, chegou = -1, saiuEm = -1;
    for (let k = 0; k < 30 * 90; k++) {
      mf.passo(DT, jog({ x: 15, z: 15 }), ctx(), vazio, null);
      const agora = b.trajeto !== null;
      if (voando && !agora) pousos++;
      if (!voando && agora && pousos >= 1 && saiuEm < 0) saiuEm = k * DT;
      voando = agora;
      if (chegou < 0 && !b.fora && pousos > 0) chegou = k * DT;
    }
    // A fuga é o primeiro pouso; a volta, pelo menos mais dois (aos poucos).
    expect(pousos).toBeGreaterThanOrEqual(3);
    expect(saiuEm).toBeGreaterThan(A.confia_s);
    expect(chegou).toBeGreaterThan(A.confia_s + A.pausa_s[0]);
    // Em casa de novo, volta a ciscar em volta dela.
    expect(b.fora).toBe(false);
    expect(Math.hypot(b.x, b.z)).toBeLessThan(A.raio_m + A.passo_m[1] * 2);
  });

  it('ela por perto andando zera a confiança: o pássaro não volta', () => {
    const mf = new Microfauna(3);
    const b = por(mf, 'passaro', 0, 0, 0.61);
    mf.passo(DT, jog({ x: 1, z: 0, movendo: true }), ctx(), vazio, null);
    for (let k = 0; k < 30 * 3; k++) mf.passo(DT, jog({ x: 15, z: 15 }), ctx(), vazio, null);
    expect(b.fora).toBe(true);
    // Ela anda a ~4,5 m dele (fora do susto, dentro do "perto"): ele fica onde está, desconfiado.
    for (let k = 0; k < 30 * 40; k++) mf.passo(DT, jog({ x: b.x + 4.5, z: b.z, movendo: true }), ctx(), vazio, null);
    expect(b.fora).toBe(true);
    expect(b.confiaS).toBeLessThan(A.confia_s);
  });

  it('o rato sai da toca depois de 12 s seguros e volta a pé, em arrancadas com pausa', () => {
    const mf = new Microfauna(4);
    const b = por(mf, 'rato', 0, 0);
    let pausas = 0, andando = false, vMax = 0, px = 0;
    b.estado = 'fugindo';
    while (b.estado === 'fugindo') mf.passo(DT, jog(), ctx(), vazio, null);
    expect(b.estado).toBe('escondido');
    // Antes (E3d) saía em 5 s e aparecia já em casa; agora espera 12 s e sai da toca.
    for (let k = 0; k < 30 * (DEFS_MICRO.volta.lenta.seguro_s - 0.5); k++) mf.passo(DT, jog(), ctx(), vazio, null);
    expect(b.estado).toBe('escondido');
    for (let k = 0; k < 30; k++) mf.passo(DT, jog(), ctx(), vazio, null);
    expect(b.estado).toBe('livre');
    expect(Math.hypot(b.x - b.refX, b.z - b.refZ)).toBeLessThan(1e-6);
    px = b.x;
    for (let k = 0; k < 30 * 20; k++) {
      mf.passo(DT, jog(), ctx(), vazio, null);
      if (b.estado !== 'livre') continue;
      vMax = Math.max(vMax, Math.abs(b.x - px) / DT);
      px = b.x;
      if (andando && !b.passo) pausas++;
      andando = b.passo !== null;
    }
    expect(b.fora).toBe(false);
    expect(Math.hypot(b.x, b.z)).toBeLessThan(0.06);
    expect(pausas).toBeGreaterThanOrEqual(2);
    expect(vMax).toBeLessThanOrEqual(DEFS_MICRO.volta.lenta.anda_ms + 1e-6);
  });
});

describe('R18c — o esquilo sobe colado no tronco', () => {
  const mundo: MundoCena = {
    prof: () => 0, bioma: () => 'floresta', junco: () => null,
    tronco: (x, z) => ({ x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8, raio: 0.42 }),
  };
  const dia = (o: Partial<ContextoCena> = {}): ContextoCena => ({ posicao: 0, noite: false, ...o });

  it('corre à casca, sobe na casca (no raio do tronco, do lado de onde veio) e desce aos poucos', () => {
    const c = new CenarioVivo(5);
    c.refazer(0, 0, mundo, dia());
    const s = [...c.seres.values()].find((x) => x.esp === 'esquilo')!;
    expect(s.trR).toBe(0.42);
    const lado = Math.atan2(s.z - s.trZ, s.x - s.trX);
    const longe = (): JogadorMicro => jog({ x: s.casaX + 15, z: s.casaZ });
    c.passo(DT, jog({ x: s.x + 1, z: s.z, movendo: true }), dia(), mundo);
    expect(s.estado).toBe('fugindo');
    let maxErro = 0;
    for (let k = 0; k < 30 * 4; k++) {
      c.passo(DT, longe(), dia(), mundo);
      if (s.estado === 'no_tronco') maxErro = Math.max(maxErro, Math.abs(Math.hypot(s.x - s.trX, s.z - s.trZ) - (raioDoTroncoEm(s.trR, s.sobe) + 0.07)));
    }
    expect(s.estado).toBe('no_tronco');
    expect(s.sobe).toBeCloseTo(paradaNoTronco(s), 5);
    expect(maxErro).toBeLessThan(1e-9);
    expect(Math.abs(Math.atan2(s.z - s.trZ, s.x - s.trX) - lado)).toBeLessThan(1e-6);
    // Desce aos poucos: com pausas, colado na casca, e em 10 s ainda não está no chão.
    for (let k = 0; k < 30 * (DEFS_CENA.esquilo.seguro_s + 2); k++) c.passo(DT, longe(), dia(), mundo);
    expect(s.estado).toBe('livre');
    expect(s.sobe).toBeGreaterThan(0);
    let parado = 0;
    for (let k = 0; k < 30 * 30; k++) {
      const antes = s.sobe;
      c.passo(DT, longe(), dia(), mundo);
      if (s.sobe > 0) {
        expect(Math.abs(Math.hypot(s.x - s.trX, s.z - s.trZ) - (raioDoTroncoEm(s.trR, s.sobe) + 0.07))).toBeLessThan(1e-9);
        if (s.sobe === antes) parado += DT;
      }
    }
    expect(parado).toBeGreaterThan(DEFS_CENA.esquilo.desce.pausa_s[0]);
    expect(s.sobe).toBe(0);
    expect(Math.hypot(s.x - s.casaX, s.z - s.casaZ)).toBeLessThan(0.06);
  });

  it('o raio do tronco é o do contato (× o porte), e afina com a altura', () => {
    expect(raioDoTroncoEmPe(1)).toBeCloseTo(0.3, 6);
    expect(raioDoTroncoEmPe(3)).toBe(0.6);
    expect(raioDoTroncoEmPe(0.2)).toBe(0.2);
    expect(raioDoTroncoEm(0.4, 3)).toBeLessThan(0.4);
  });
});

describe('R18c — a microfauna por clima', () => {
  const calendario = calendarioJson as unknown as CalendarioConfig;
  const cfg = climaJson as unknown as ClimaConfig;
  /** As condições de cada clima do botão CLIMA (o estado forçado, a estação e a hora dele). */
  function condicoesForcadas(): Record<string, Condicoes> {
    const out: Record<string, Condicoes> = {};
    for (const op of opcoesDeForcar(cfg)) {
      const clima = new Clima(cfg);
      clima.forcar(op.estado, op.frioC);
      const t = new Tempo(calendario, { segundos: (op.estacao * 28 + 12) * 86400 + op.hora * 3600 });
      let e = clima.atualizar(t.estado());
      for (let k = 0; k < 40; k++) e = clima.atualizar(t.estado());
      out[op.id] = condicoesDoClima(e);
    }
    return out;
  }
  const TABELA = Object.keys(DEFS_CLIMA_FAUNA.tabela);

  it('na tempestade quase todos se abrigam; no tempo bom ninguém', () => {
    const c = condicoesForcadas();
    expect(c.tempestade.tempestade).toBeGreaterThan(0.8);
    for (const esp of TABELA) {
      expect(presencaNoClima(esp, c.tempestade)).toBeLessThan(0.06);
      expect(presencaNoClima(esp, c.limpo)).toBe(1);
    }
    // Fora da tabela: o sapo (gosta de chuva), o peixe (debaixo d'água) — o B51c fica.
    for (const esp of ['sapo', 'peixe']) expect(presencaNoClima(esp, c.tempestade)).toBe(1);
  });

  it('cada clima filtra do seu jeito (chuva, ventania, neve, neblina, calor)', () => {
    const c = condicoesForcadas();
    const p = (esp: string, k: string): number => presencaNoClima(esp, c[k]);
    // Chuva: a borboleta some quase toda; rato e esquilo ficam pela metade.
    expect(p('borboleta', 'chuva')).toBeLessThan(0.2);
    expect(p('rato', 'chuva')).toBeGreaterThan(0.4);
    expect(p('esquilo', 'chuva')).toBeGreaterThan(p('borboleta', 'chuva'));
    // Ventania: os voadores pequenos saem; o rato fica.
    expect(c.ventania.vento).toBeGreaterThan(0.6);
    expect(p('insetos', 'ventania')).toBeLessThan(0.5);
    expect(p('rato', 'ventania')).toBeGreaterThanOrEqual(0.8);
    // Neve: nada de inseto nem borboleta; poucos pássaros e esquilos.
    expect(c.neve.neve).toBeGreaterThan(0.5);
    for (const esp of ['insetos', 'cigarra', 'borboleta', 'libelula']) expect(p(esp, 'neve')).toBeLessThan(0.3);
    expect(p('passaro', 'neve')).toBeGreaterThan(0.2);
    // Neblina: os voadores somem mais que os do chão.
    expect(p('borboleta', 'neblina')).toBeLessThan(p('rato', 'neblina'));
    // Calor do meio-dia no verão ensolarado: a cigarra fica; o rato e o pássaro se escondem um pouco.
    expect(c.ensolarado.calor).toBeGreaterThan(0.3);
    expect(p('cigarra', 'ensolarado')).toBe(1);
    expect(p('rato', 'ensolarado')).toBeLessThan(1);
  });

  it('o limiar de cada um espalha a saída; a folga não deixa piscar', () => {
    const lim = Array.from({ length: 400 }, (_, i) => limiarDoBicho(i / 400 + 0.0013));
    const media = lim.reduce((a, b) => a + b, 0) / lim.length;
    expect(media).toBeGreaterThan(0.4);
    expect(media).toBeLessThan(0.6);
    expect(abrigadoNoClima(0.5, 0.52, false)).toBe(false);
    expect(abrigadoNoClima(0.5, 0.52, true)).toBe(true);
    expect(abrigadoNoClima(0.5, 0.44, false)).toBe(true);
    expect(abrigadoNoClima(0.5, 0.58, true)).toBe(false);
  });

  it('B61: vagalume nenhum voa com chuva ou temporal, nem com a chuva fraca que já se vê; seco, voa', () => {
    const c = condicoesForcadas();
    const m: MundoCena = { prof: (x) => (x > 2 ? 0.3 : 0), bioma: () => 'planicie', junco: () => null, tronco: () => null };
    const seco = { chuva: 0, neve: 0, vento: 0.7, neblina: 0.1, temperatura: 18 };
    for (const semente of [1, 5, 42, 1234]) {
      const voando = (clima: Condicoes, segundos: number): number => {
        const cv = new CenarioVivo(semente);
        const j = jog({ x: 0, z: 0 });
        // Começa no seco: a chuva chega com eles no ar.
        for (let k = 0; k < 10; k++) cv.passo(0.1, j, { posicao: 1, noite: true, clima: condicoesDoClima(seco) }, m);
        cv.chamar(0, 0, m, true);
        const antes = [...cv.seres.values()].filter((s) => s.esp === 'vagalume').length;
        expect(antes).toBeGreaterThan(20);
        for (let k = 0; k < segundos * 10; k++) cv.passo(0.1, j, { posicao: 1, noite: true, clima }, m);
        return [...cv.seres.values()].filter((s) => s.esp === 'vagalume' && s.alfa > 0.02).length;
      };
      expect(voando(c.chuva, 25)).toBe(0);
      expect(voando(c.tempestade, 25)).toBe(0);
      // 0,077 é onde a primeira gota se desenha (`intensidadesDe` acima do limiar das partículas).
      expect(voando(condicoesDoClima({ ...seco, chuva: 0.077 }), 25)).toBe(0);
      expect(voando(c.nublado, 25)).toBeGreaterThan(15);
    }
  });

  it('B61: presença zero esconde todos, qualquer que seja o limiar', () => {
    // Nunca negativa: a volta suavizada demoraria mais.
    expect(presencaNoClima('vagalume', condicoesForcadas().chuva)).toBe(0);
    for (let k = 0; k <= 100; k++) for (const antes of [false, true]) expect(abrigadoNoClima(k / 100, 0, antes)).toBe(true);
  });

  it('a tempestade esconde a população aos poucos (pássaro para longe, bicho para a toca, nuvem apaga) e ela volta aos poucos', () => {
    const c = condicoesForcadas();
    const mf = new Microfauna(9);
    const m: MundoMicro = { prof: () => 0, bioma: () => 'planicie', junco: () => null, abrigo: () => false };
    const j = jog({ x: 0, z: 0 });
    for (let k = 0; k < 10; k++) mf.passo(0.1, j, ctx(), m, null);
    const visiveis = (): number => [...mf.bichos.values()].filter((b) => b.estado !== 'escondido' && b.alfa > 0.05 && !b.abrigo).length;
    const n0 = visiveis();
    expect(n0).toBeGreaterThan(15);
    // Tempestade: em 1 s ainda há muitos; em 25 s quase ninguém fora.
    const serie: number[] = [];
    for (let k = 0; k < 250; k++) {
      mf.passo(0.1, j, ctx({ clima: c.tempestade }), m, null);
      if (k % 10 === 9) serie.push(visiveis());
    }
    expect(serie[0]).toBeGreaterThan(n0 * 0.5);
    const fora = [...mf.bichos.values()].filter((b) => b.estado !== 'escondido' && b.alfa > 0.05).length;
    expect(fora).toBeLessThanOrEqual(Math.ceil(n0 * 0.08));
    // Ninguém sumiu de uma vez: a contagem cai aos poucos (não há um quadro em que caia mais que 40 %).
    let antes = n0;
    for (const v of serie) {
      expect(antes - v).toBeLessThanOrEqual(Math.ceil(n0 * 0.4));
      antes = v;
    }
    // O tempo abre: voltam aos poucos (a presença suaviza e quem se escondeu espera e sai devagar).
    const volta: number[] = [];
    for (let k = 0; k < 600; k++) {
      mf.passo(0.1, j, ctx({ clima: c.limpo }), m, null);
      if (k % 50 === 49) volta.push(visiveis());
    }
    expect(volta[0]).toBeLessThan(volta[volta.length - 1]);
    expect(volta[volta.length - 1]).toBeGreaterThan(n0 * 0.7);
  });

  it('o esquilo na tempestade sobe até o buraco e entra nele (R18e); sai quando o clima deixa', () => {
    const c = condicoesForcadas();
    const mundo: MundoCena = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null,
      tronco: (x, z) => ({ x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8, raio: 0.3 }),
    };
    const cv = new CenarioVivo(5);
    const j = jog({ x: 0, z: 0 });
    cv.passo(DT, j, { posicao: 0, noite: false }, mundo);
    const es = [...cv.seres.values()].filter((s) => s.esp === 'esquilo');
    expect(es.length).toBeGreaterThan(3);
    for (let k = 0; k < 30 * 30; k++) cv.passo(DT, j, { posicao: 0, noite: false, clima: c.tempestade }, mundo);
    // Quase todos (o limiar de cada um: um ou outro mais corajoso pode ficar).
    const abrigados = es.filter((s) => s.abrigo);
    expect(abrigados.length).toBeGreaterThanOrEqual(Math.floor(es.length * 0.85));
    for (const s of abrigados) {
      expect(s.estado).toBe('no_tronco');
      expect(s.sobe).toBeCloseTo(paradaNoTronco(s), 3);
      expect(s.toca).toBe(1);
    }
    // Com o tempo bom, quem ficou no anel sai pelo buraco (o que ficou fora do anel, dentro do buraco, sai da lista).
    for (let k = 0; k < 30 * 40; k++) cv.passo(DT, jog({ x: 30, z: 30 }), { posicao: 0, noite: false }, mundo);
    for (const s of es) if (cv.seres.has(s.id)) expect(s.toca).toBe(0);
  });
});
