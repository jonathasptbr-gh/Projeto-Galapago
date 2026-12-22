import { describe, expect, it } from 'vitest';
import defsJson from '../../dados/necessidades.json';
import calendario from '../../dados/calendario.json';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import {
  ICONES,
  NECESSIDADES,
  Necessidades,
  energiaDoSprint,
  fraseDaMorte,
  porteDoLobo,
  sobrevivenciaLigada,
  type DefsNecessidades,
} from '../src/sim/necessidades';
import { CicloDeVida } from '../src/sim/fases';
import {
  CAIXA_SIMBOLO,
  COR_SIMBOLO,
  SIMBOLOS,
  formaFisica,
  geometriaBarra,
  passoRastro,
  rastroInicial,
  svgDoSimbolo,
  CORES_BARRA,
  coresNoTom,
  contraste,
  difMatiz,
  passoTom,
  rgbParaHsl,
  tomDoBioma,
  type DefsTomBarra,
  type LugarBarraTopo,
  type Retangulo,
  type TomBioma,
} from '../src/sim/barra';
import { hexParaRgb } from '../src/sim/cor';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { distance, v2 } from '../src/sim/vec';

// E1b — barra unificada (conceito: docs/conceito/nucleo.md#necessidades-e-barra-unificada).
const DEFS = defsJson as unknown as DefsNecessidades;
const B = DEFS.barra;
const S_DIA = calendario.escala.segundos_reais_por_dia;
/** O tom neutro (as cores originais, sem mudança): a régua do `coresNoTom`. */
const TOM_ORIGINAL: TomBioma = { saturacao: 1, brilho: 1, matiz: '#000000', puxa: 0 };

/** Roda `seg` segundos reais (1×) numa ação; devolve a criatura. */
function rodar(n: Necessidades, seg: number, acao: Parameters<Necessidades['passo']>[1]): Necessidades {
  for (let t = 0; t < seg && !n.morta; t += 1 / 30) n.passo(1 / 30, acao);
  return n;
}
const gasto = (n: Necessidades) => ({ fome: 1 - n.fome, sede: 1 - n.sede, sono: 1 - n.sono });

describe('E1b — receitas: cada ação gasta o seu trecho', () => {
  it('sede = movimento: andar, trotar, correr e nadar puxam sobretudo a sede; parado quase não gasta', () => {
    const parado = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, 'parado'));
    for (const acao of ['andando', 'trote', 'sprint', 'nado'] as const) {
      const g = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, acao));
      expect(g.sede).toBeGreaterThan(g.fome);
      expect(g.sede).toBeGreaterThan(parado.sede * 2);
    }
    const correr = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, 'sprint'));
    const andar = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, 'andando'));
    expect(correr.sede).toBeGreaterThan(andar.sede * 4);
  });

  it('fome = habilidades: cratera, fogo, vento e água puxam sobretudo a fome', () => {
    for (const h of ['cratera', 'fogo', 'vento'] as const) {
      const n = new Necessidades(DEFS, S_DIA);
      expect(n.gastar(h)).toBe(true);
      const g = gasto(n);
      expect(g.fome).toBeGreaterThan(g.sede);
      expect(g.fome).toBeGreaterThan(g.sono);
    }
    const n = new Necessidades(DEFS, S_DIA);
    expect(n.gastarContinuo('agua', 10)).toBe(true);
    expect(gasto(n).fome).toBeCloseTo((B.gasto_s.agua.fome ?? 0) * 10, 9);
  });

  it('sono = acordada e cada comando: o comando só custa sono; dormir repõe', () => {
    const n = new Necessidades(DEFS, S_DIA);
    for (let i = 0; i < 10; i++) expect(n.gastar('comando')).toBe(true);
    expect(gasto(n)).toEqual({ fome: 0, sede: 0, sono: expect.closeTo((B.gasto_evento.comando.sono ?? 0) * 10, 9) });
    // Quanto mais se controla, mais cansa: mesmo tempo, com comandos, menos sono.
    const quieta = rodar(new Necessidades(DEFS, S_DIA), 60, 'parado');
    const mandada = new Necessidades(DEFS, S_DIA);
    for (let t = 0; t < 60; t += 1 / 30) {
      mandada.passo(1 / 30, 'parado');
      if (Math.round(t * 30) % 30 === 0) mandada.gastar('comando');
    }
    expect(mandada.sono).toBeLessThan(quieta.sono);
    // O pulo é movimento: puxa a sede.
    const p = new Necessidades(DEFS, S_DIA);
    p.gastar('pulo');
    expect(gasto(p).sede).toBeGreaterThan(gasto(p).fome);
  });
});

describe('E1b — trecho zerado: tira vida, anula a regeneração e bloqueia', () => {
  it('fome zerada: não usa habilidades (não gasta nada) e tira vida', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.fome = 0;
    expect(n.bloqueios().habilidades).toBe(true);
    expect(n.gastar('cratera')).toBe(false);
    expect(n.gastarContinuo('agua', 1)).toBe(false);
    expect(n.sede).toBe(1);
    rodar(n, 30, 'parado');
    expect(n.vida).toBeLessThan(1);
    expect(n.causa).toBe('fome');
    // Comando e pulo seguem valendo.
    expect(n.gastar('comando')).toBe(true);
    expect(n.gastar('pulo')).toBe(true);
  });

  it('sede zerada: não corre nem pula, e andar sai fraco', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.sede = 0;
    expect(n.bloqueios()).toMatchObject({ correr: true, pular: true, habilidades: false });
    expect(n.gastar('pulo')).toBe(false);
    expect(n.fatorAndar()).toBe(B.fraco_velocidade);
    expect(energiaDoSprint(true, n, 1)).toBe(0);
    n.sede = 0.5;
    expect(n.fatorAndar()).toBe(1);
  });

  it('sono zerado: ela apaga, ignora os comandos e só acorda sozinha com o sono cheio (E1b, c)', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.sono = 0.0001;
    n.passo(1, 'andando');
    expect(n.apagada).toBe(true);
    expect(n.bloqueios().semControle).toBe(true);
    expect(n.gastar('comando')).toBe(false);
    // Apagada, o passo é o de dormindo (o sono sobe mesmo andando no pedido).
    let t = 0;
    let passou25 = false;
    while (n.apagada && t < 3600) {
      n.passo(1 / 30, 'andando');
      t += 1 / 30;
      // Passar de 25 % (a regra antiga) não a acorda mais.
      if (n.sono > 0.3 && !passou25) {
        passou25 = true;
        expect(n.apagada).toBe(true);
      }
    }
    expect(passou25).toBe(true);
    expect(n.apagada).toBe(false);
    expect(n.sono).toBeCloseTo(Math.min(1, n.vida), 6);
    expect(n.gastar('comando')).toBe(true);
  });

  it('apagada, o toque do jogador a acorda a partir de 25 % do sono (da caixa)', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.sono = 0;
    n.passo(1 / 30, 'parado');
    expect(n.apagada).toBe(true);
    n.sono = 0.2;
    expect(n.acordarPorToque()).toBe(false);
    expect(n.apagada).toBe(true);
    n.sono = B.sono_acorda_toque;
    expect(n.acordarPorToque()).toBe(true);
    expect(n.apagada).toBe(false);
    // Acordada, o passo seguinte não a apaga de novo (o sono não está zerado).
    n.passo(1 / 30, 'parado');
    expect(n.apagada).toBe(false);
    expect(n.gastar('comando')).toBe(true);
    // Ferida a 60 %, os 25 % são da caixa: 0,15 já basta.
    const f = new Necessidades(DEFS, S_DIA);
    f.ferir(0.4, 'predador');
    f.sono = 0;
    f.passo(1 / 30, 'parado');
    f.sono = 0.15;
    expect(f.acordarPorToque()).toBe(true);
    // Ferida, ela acorda sozinha com o sono na caixa (não espera 100 %).
    const g = new Necessidades(DEFS, S_DIA);
    g.ferir(0.4, 'predador');
    g.sono = 0;
    for (let t = 0; t < 3600 && (t === 0 || g.apagada); t += 1 / 30) g.passo(1 / 30, 'parado');
    expect(g.apagada).toBe(false);
    // Acordada (não apagada), o toque não faz nada aqui.
    expect(new Necessidades(DEFS, S_DIA).acordarPorToque()).toBe(false);
  });

  it('o corpo obedece aos bloqueios: sem sede não pula nem corre; apagada não anda', () => {
    const terrenos = terrenosJson as unknown as Terrenos;
    const m = Mundo.criar({ celula_px: 32, celulas: Array(8).fill(',,,,,,,,,,,,'), subsolo: [] }, terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(5);
    c.pos = v2(48, 48);
    c.bloqueio.pular = true;
    expect(c.comandar({ acao: 'pular' }, m, [])).toBe('recusado: sem sede');
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    c.bloqueio.correr = true;
    expect(c.comandar({ acao: 'segurar' }, m, [])).toBe('recusado: sem sede');
    // Correndo, a sede que zera corta a corrida.
    c.bloqueio.correr = false;
    expect(c.comandar({ acao: 'segurar' }, m, [])).toBe('ok: sprint');
    c.bloqueio.correr = true;
    c.passo(1 / 30, m, []);
    expect(c.correndo()).toBe(false);
    // Apagada, fica parada mesmo com rota.
    c.bloqueio.quieta = true;
    const p0 = { ...c.pos };
    for (let i = 0; i < 30; i++) c.passo(1 / 30, m, []);
    expect(distance(c.pos, p0)).toBe(0);
    c.bloqueio.quieta = false;
    for (let i = 0; i < 30; i++) c.passo(1 / 30, m, []);
    expect(distance(c.pos, p0)).toBeGreaterThan(5);
  });
});

describe('E1b — regeneração passiva pela carga dos trechos', () => {
  it('mais rápida com os trechos cheios, mais lenta com eles vazios; trecho zerado anula', () => {
    const regen = (carga: number, zera?: 'fome') => {
      const n = new Necessidades(DEFS, S_DIA);
      n.vida = 0.5;
      n.fome = n.sede = n.sono = carga;
      if (zera) n.fome = 0;
      n.passo(10, 'parado');
      return n.vida - 0.5;
    };
    expect(regen(0.5)).toBeGreaterThan(0);
    expect(regen(0.5)).toBeGreaterThan(regen(0.2) * 2);
    expect(regen(0.5, 'fome')).toBeLessThan(0);
    // Com os três cheios (até a caixa), a vida volta inteira em ~`regenera_dias`.
    const n = new Necessidades(DEFS, S_DIA);
    n.vida = 0.9;
    n.passo(S_DIA * 0.05, 'parado');
    expect(n.vida).toBeGreaterThan(0.9);
  });
});

describe('E1b (a) — frio e calor não cortam a regeneração', () => {
  const FS = DEFS.frio_sono;
  const regen = (amb?: { sentidaC: number; calorC?: number }) => {
    const n = new Necessidades(DEFS, S_DIA);
    n.vida = 0.6;
    n.fome = n.sede = n.sono = 0.6;
    n.passo(10, 'parado', amb ? { ...amb, dormindo: false, ritmoSono: 1 } : undefined);
    return n;
  };
  it('com frio, a vida sobe pela regeneração menos o dano baixo do frio, e o frio gasta fome', () => {
    const ameno = regen({ sentidaC: 20 });
    const frio = regen({ sentidaC: FS.limiar_c - 5 });
    expect(frio.frio).toBe(true);
    expect(frio.fome).toBeLessThan(ameno.fome);
    // Tirado o dano do frio, a regeneração continua (quase a mesma; a fome
    // gasta pelo frio baixa um pouco a carga média).
    const danoFrio = (FS.frio_vida_dia * 10) / S_DIA;
    const regenAmeno = ameno.vida - 0.6;
    expect(regenAmeno).toBeGreaterThan(0);
    expect(frio.vida - (0.6 - danoFrio)).toBeGreaterThan(regenAmeno * 0.9);
  });
  it('com calor, o mesmo: dano baixo e sede, sem cortar a regeneração', () => {
    const ameno = regen({ sentidaC: 20 });
    const calor = regen({ sentidaC: 20, calorC: FS.limiar_calor_c + 5 });
    expect(calor.calor).toBe(true);
    expect(calor.sede).toBeLessThan(ameno.sede);
    expect(calor.vida - (0.6 - (FS.calor_vida_dia * 10) / S_DIA)).toBeGreaterThan((ameno.vida - 0.6) * 0.9);
  });
  it('só um trecho zerado anula a regeneração', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.vida = 0.6;
    n.fome = n.sede = 0.6;
    n.sono = 0.6;
    n.sede = 0;
    n.passo(10, 'parado', { sentidaC: 20, dormindo: false, ritmoSono: 1 });
    expect(n.vida).toBeLessThan(0.6);
  });
});

describe('E1b (b) — o gasto é absoluto', () => {
  it('ferida, cada ação gasta a mesma quantidade; os trechos menores esvaziam antes', () => {
    const inteira = new Necessidades(DEFS, S_DIA);
    const ferida = new Necessidades(DEFS, S_DIA);
    ferida.ferir(0.5, 'predador');
    const f0 = ferida.fome;
    ferida.gastar('cratera');
    inteira.gastar('cratera');
    expect(f0 - ferida.fome).toBeCloseTo(1 - inteira.fome, 12);
    const a = new Necessidades(DEFS, S_DIA);
    const b = new Necessidades(DEFS, S_DIA);
    b.ferir(0.5, 'predador');
    const sa = a.sede, sb = b.sede;
    a.passo(5, 'andando');
    b.passo(5, 'andando');
    expect(sb - b.sede).toBeCloseTo(sa - a.sede, 9);
    // Até zerar: a ferida (metade da caixa) zera a sede na metade do tempo.
    const ate = (n: Necessidades) => {
      let t = 0;
      while (n.sede > 0 && t < 3600) {
        n.passo(1, 'sprint');
        t += 1;
      }
      return t;
    };
    const ti = ate(new Necessidades(DEFS, S_DIA));
    const fe = new Necessidades(DEFS, S_DIA);
    fe.ferir(0.5, 'predador');
    expect(ate(fe)).toBeLessThanOrEqual(Math.ceil(ti / 2) + 1);
  });
});

describe('R9 — geometria da barra minimalista', () => {
  it('a linha corre por dentro da vida: três terços da vida, cheios pela fração da caixa', () => {
    const g = geometriaBarra({ fome: 0.3, sede: 0.6, sono: 0.05, vida: 0.6, icones: [] }, 0.6, B.alerta_baixo);
    expect(g.sombra).toBe(1);
    expect(g.vida).toBeCloseTo(0.6, 12);
    const fim = g.trechos[2].inicio + g.trechos[2].largura;
    expect(fim).toBeCloseTo(g.vida, 12);
    for (const t of g.trechos) {
      expect(t.inicio).toBeGreaterThanOrEqual(0);
      expect(t.inicio + t.largura).toBeLessThanOrEqual(g.vida + 1e-12);
      expect(t.largura).toBeCloseTo(0.2, 12);
    }
    expect(g.trechos.map((t) => t.nome)).toEqual(['fome', 'sede', 'sono']);
    expect(g.trechos[0].cheio).toBeCloseTo(0.5, 12);
    expect(g.trechos[1].cheio).toBeCloseTo(1, 12);
    // Alerta: só o baixo (abaixo de `alerta_baixo` da caixa) e o zerado mostram ícone.
    expect(g.trechos.map((t) => t.alerta)).toEqual(['nenhum', 'nenhum', 'baixo']);
    const z = geometriaBarra({ fome: 0, sede: 1, sono: 1, vida: 1, icones: ['frio', 'veneno'] }, 1, B.alerta_baixo);
    expect(z.trechos[0].alerta).toBe('zerado');
    expect(z.estados).toEqual(['frio', 'veneno']);
  });

  it('o rastro: o golpe fica claro um instante e some; a sombra é sempre o máximo', () => {
    let r = rastroInicial(1);
    r = passoRastro(r, 0.7, 1 / 60, B.rastro_segura_s, B.rastro_cai_s);
    expect(r.valor).toBe(1);
    const g = geometriaBarra({ fome: 0.7, sede: 0.7, sono: 0.7, vida: 0.7, icones: [] }, r.valor, B.alerta_baixo);
    expect(g.rastro).toBe(1);
    expect(g.sombra).toBe(1);
    // Segura enquanto `rastro_segura_s`…
    for (let t = 0; t < B.rastro_segura_s - 0.05; t += 1 / 60) r = passoRastro(r, 0.7, 1 / 60, B.rastro_segura_s, B.rastro_cai_s);
    expect(r.valor).toBe(1);
    // …e some em ~`rastro_cai_s`.
    for (let t = 0; t < 0.05 + B.rastro_cai_s * 1.5; t += 1 / 60) r = passoRastro(r, 0.7, 1 / 60, B.rastro_segura_s, B.rastro_cai_s);
    expect(r.valor).toBeCloseTo(0.7, 9);
    // O dreno contínuo (trecho zerado, veneno) não prende o rastro: ele some.
    r = rastroInicial(1);
    let vida = 1;
    for (let t = 0; t < B.rastro_segura_s + B.rastro_cai_s * 2; t += 1 / 60) {
      vida -= 0.0005;
      r = passoRastro(r, vida, 1 / 60, B.rastro_segura_s, B.rastro_cai_s);
    }
    expect(r.valor - vida).toBeLessThan(0.01);
    r = rastroInicial(0.7);
    // A vida que sobe leva o rastro junto (sem tom claro).
    r = passoRastro(r, 0.8, 1 / 60, B.rastro_segura_s, B.rastro_cai_s);
    expect(r.valor).toBeCloseTo(0.8, 12);
  });
});

describe('E1b — a caixa ferida aperta os três trechos', () => {
  it('ferida a 60 %, cada trecho só enche até 60 %', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.ferir(0.4, 'predador');
    expect(n.vida).toBeCloseTo(0.6, 9);
    for (const k of ['fome', 'sede', 'sono'] as const) expect(n[k]).toBeCloseTo(0.6, 9);
    n.comer(1);
    n.beber(10, 1);
    expect(n.fome).toBeCloseTo(0.6, 9);
    expect(n.sede).toBeCloseTo(0.6, 9);
    n.repor();
    expect(n.sono).toBeCloseTo(0.6, 9);
    // A vida volta e a caixa cresce; os trechos não enchem sozinhos.
    n.passo(30, 'parado');
    expect(n.vida).toBeGreaterThan(0.6);
    expect(n.fome).toBeLessThanOrEqual(0.6);
    n.comer(1);
    expect(n.fome).toBeCloseTo(n.vida, 9);
  });

  it('o dano e a fome zerada também apertam', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.ferir(0.25, 'predador');
    expect(n.sede).toBeCloseTo(0.75, 9);
    n.fome = 0;
    rodar(n, 60, 'parado');
    expect(Math.max(n.fome, n.sede, n.sono)).toBeLessThanOrEqual(n.vida + 1e-12);
  });
});

describe('E1b — dá para morrer disso e dá para evitar', () => {
  it('sem beber, andando, morre de sede; bebendo de tempos em tempos, segue viva', () => {
    const seco = rodar(new Necessidades(DEFS, S_DIA), 3600, 'andando');
    expect(seco.morta).toBe(true);
    expect(fraseDaMorte(seco.causa)).toBe('MORREU DE SEDE');
    const cuidada = new Necessidades(DEFS, S_DIA);
    for (let t = 0; t < 3600; t += 1 / 30) {
      cuidada.passo(1 / 30, 'andando');
      // Come, bebe e dorme quando o trecho baixa.
      if (cuidada.sede < 0.3) cuidada.beber(5, 0.2);
      if (cuidada.fome < 0.3) cuidada.comer(0.6);
      if (cuidada.sono < 0.3) for (let i = 0; i < 30 * 120; i++) cuidada.passo(1 / 30, 'parado', { sentidaC: 15, dormindo: true, ritmoSono: 1 });
    }
    expect(cuidada.morta).toBe(false);
    expect(cuidada.vida).toBeGreaterThan(0.5);
  });

  it('gastar à toa (habilidades sem parar) zera a fome e mata de fome', () => {
    const n = new Necessidades(DEFS, S_DIA);
    let t = 0;
    while (!n.morta && t < 3600) {
      n.passo(1 / 30, 'parado');
      n.gastar('cratera');
      t += 1 / 30;
    }
    expect(n.morta).toBe(true);
    expect(n.causa).toBe('fome');
  });
});

describe('B35 — desligar a SOBREVIVÊNCIA volta o lobo ao tamanho normal', () => {
  it('o porte sai sempre da medida de nascença: desligada é a escala de sempre, por mais trocas que haja', () => {
    const base = { escala: 0.25, foot: -0.0026 };
    const c = new CicloDeVida(DEFS.fases, S_DIA);
    let p = porteDoLobo(true, c.fase().escala, base);
    expect(p.escala).toBeCloseTo(0.125, 12);
    // Liga e desliga várias vezes, passando pelas fases do E5.
    for (let i = 0; i < 6; i++) {
      c.passo(S_DIA * 0.7, 1, false);
      p = porteDoLobo(true, c.fase().escala, base);
      expect(p.escala).toBeLessThanOrEqual(base.escala);
      p = porteDoLobo(false, c.fase().escala, base);
      expect(p).toEqual(base);
    }
    expect(porteDoLobo(true, 1, base)).toEqual(base);
  });

  it('a opção nasce desligada', () => {
    expect(sobrevivenciaLigada(null)).toBe(false);
  });
});

describe('R12 — barra física: a linha dentro do corpo, cantos e símbolos', () => {
  const F = B.fisica;
  const dentro = (a: Retangulo, b: Retangulo): boolean =>
    a.x >= b.x - 1e-9 && a.y >= b.y - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.y + a.h <= b.y + b.h + 1e-9;

  it('a linha interna fica dentro da vermelha, com margem nos quatro lados', () => {
    // 411 px CSS de tela (o celular do operador), a barra em 76 % dela.
    for (const vida of [1, 0.6, 0.3, 0.1]) {
      const g = formaFisica(F, 312, vida);
      expect(dentro(g.linha, g.corpo)).toBe(true);
      const esq = g.linha.x - g.corpo.x;
      const dir = g.corpo.x + g.corpo.w - (g.linha.x + g.linha.w);
      const cima = g.linha.y - g.corpo.y;
      const baixo = g.corpo.y + g.corpo.h - (g.linha.y + g.linha.h);
      for (const m of [esq, dir, cima, baixo]) expect(m).toBeGreaterThan(0);
      expect(cima).toBeCloseTo(F.margem_topo_px, 9);
      expect(baixo).toBeCloseTo(F.margem_topo_px, 9);
      expect(esq).toBeCloseTo(dir, 9);
      // Os trechos ficam na linha, em ordem, com o vão entre eles.
      for (const t of g.trechos) expect(dentro(t, g.linha)).toBe(true);
      expect(g.trechos[1].x).toBeGreaterThan(g.trechos[0].x + g.trechos[0].w);
      expect(g.trechos[2].x + g.trechos[2].w).toBeCloseTo(g.linha.x + g.linha.w, 9);
    }
    // Cheia, a margem das pontas é a do dado; vida curta encolhe a margem, não a inverte.
    expect(formaFisica(F, 312, 1).linha.x).toBeCloseTo(F.margem_lado_px, 9);
    const curta = formaFisica(F, 312, 0.05);
    expect(curta.linha.x).toBeLessThan(F.margem_lado_px);
    expect(curta.linha.w).toBeGreaterThan(0);
    // A linha da R12 tem altura de sobra para o símbolo não engolir a pista.
    expect(F.altura_px - 2 * F.margem_topo_px).toBeGreaterThanOrEqual(8);
  });

  it('os raios dos cantos: corpo retangular só suavizado (R15b), linha e trechos', () => {
    const g = formaFisica(F, 312, 1);
    expect(g.corpo.r).toBe(F.raio_corpo_px);
    // R15b: retangular — o raio só suaviza, longe da cápsula (metade da altura).
    expect(g.corpo.r).toBeLessThanOrEqual(g.corpo.h / 4);
    expect(g.sombra.r).toBe(g.corpo.r);
    expect(g.linha.r).toBeCloseTo(F.raio_linha_px ?? F.raio_corpo_px - F.margem_topo_px, 9);
    expect(g.linha.r).toBeGreaterThan(0);
    expect(g.linha.r).toBeLessThanOrEqual(g.corpo.r);
    // Sem o raio próprio, volta o concêntrico da R12.
    expect(formaFisica({ ...F, raio_corpo_px: 9, raio_linha_px: undefined }, 312, 1).linha.r).toBeCloseTo(9 - F.margem_topo_px, 9);
    expect(g.linha.r).toBeLessThanOrEqual(g.linha.h / 2);
    for (const t of g.trechos) expect(t.r).toBe(g.linha.r);
    // Vida curtíssima: nenhum raio passa da metade do lado.
    const z = formaFisica(F, 312, 0.01);
    for (const r of [z.corpo, z.linha, ...z.trechos]) expect(r.r).toBeLessThanOrEqual(Math.min(r.w, r.h) / 2 + 1e-9);
    expect(formaFisica(F, 312, 0).corpo.w).toBe(0);
  });

  it('a sombra do máximo e o rastro continuam: a sombra é a largura inteira, o rastro cobre o golpe', () => {
    const g = formaFisica(F, 312, 0.4);
    expect(g.sombra.w).toBe(312);
    expect(g.corpo.w).toBeCloseTo(312 * 0.4, 9);
    let r = rastroInicial(1);
    r = passoRastro(r, 0.4, 1 / 60, B.rastro_segura_s, B.rastro_cai_s);
    const geo = geometriaBarra({ fome: 0.4, sede: 0.4, sono: 0.4, vida: 0.4, icones: [] }, r.valor, B.alerta_baixo);
    expect(geo.sombra).toBe(1);
    expect(geo.rastro).toBe(1);
    expect(geo.vida).toBe(0.4);
  });

  it('os símbolos existem para cada necessidade e cada estado, só formas básicas na caixa 12 × 12', () => {
    for (const nome of [...NECESSIDADES, ...ICONES]) {
      const s = SIMBOLOS[nome];
      expect(s.length).toBeGreaterThan(0);
      expect(COR_SIMBOLO[nome]).toMatch(/^#[0-9a-f]{6}$/);
      for (const t of s) {
        expect(t.d).toMatch(/^M/);
        const nums = t.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
        for (const n of nums) {
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(CAIXA_SIMBOLO);
        }
      }
      const svg = svgDoSimbolo(nome, B.fisica.simbolo_px);
      expect(svg).toContain(`viewBox="0 0 ${CAIXA_SIMBOLO} ${CAIXA_SIMBOLO}"`);
      expect(svg).toContain(COR_SIMBOLO[nome]);
    }
    // Os de necessidade usam a cor sólida do trecho (a do R9).
    expect(COR_SIMBOLO).toMatchObject({ fome: '#ffc61a', sede: '#1e9bff', sono: '#c38cff' });
    // Cada símbolo é diferente dos outros.
    const formas = new Set(Object.values(SIMBOLOS).map((s) => s.map((t) => t.d).join('|')));
    expect(formas.size).toBe(NECESSIDADES.length + ICONES.length);
  });
});

describe('R15 — tons pelo bioma e a barra no topo', () => {
  const T = (defsJson as unknown as { barra: { tom: DefsTomBarra } }).barra.tom;
  const TOPO = (defsJson as unknown as { barra: { topo: LugarBarraTopo } }).barra.topo;
  const matiz = (hex: string): number => rgbParaHsl(hexParaRgb(hex))[0];
  const BIOMAS = ['planicie', 'floresta', 'pantano', 'montanha', 'margem', 'oceano'];

  it('o tom muda com o bioma, mas o matiz fica perto do original', () => {
    const vistos = new Set<string>();
    for (const b of BIOMAS) {
      const c = coresNoTom(tomDoBioma(b, T), T);
      vistos.add(c.vida.base + c.sede.base);
      for (const nome of Object.keys(CORES_BARRA) as (keyof typeof CORES_BARRA)[]) {
        expect(Math.abs(difMatiz(matiz(CORES_BARRA[nome]), matiz(c[nome].base)))).toBeLessThanOrEqual(T.matiz_max_graus + 0.6);
        // Menos chamativa: nunca mais saturada que o original.
        expect(rgbParaHsl(hexParaRgb(c[nome].base))[1]).toBeLessThanOrEqual(rgbParaHsl(hexParaRgb(CORES_BARRA[nome]))[1] + 0.01);
      }
    }
    // Cada bioma tem o seu tom; o original é a cor de antes.
    expect(vistos.size).toBe(BIOMAS.length);
    const o = coresNoTom(TOM_ORIGINAL, T);
    for (const nome of Object.keys(CORES_BARRA) as (keyof typeof CORES_BARRA)[]) {
      const a = hexParaRgb(o[nome].base), b = hexParaRgb(CORES_BARRA[nome]);
      for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i])).toBeLessThanOrEqual(1);
    }
    // Bioma desconhecido (ou nenhum) cai no padrão.
    expect(tomDoBioma('xyz', T)).toBe(T.padrao);
    expect(tomDoBioma(null, T)).toBe(T.padrao);
  });

  it('o contraste mínimo: cada cor lê contra a pista (o alerta piscando) e a vida contra o fundo escuro', () => {
    for (const b of [...BIOMAS, null]) {
      const c = coresNoTom(tomDoBioma(b, T), T);
      for (const v of Object.values(c)) expect(contraste(v.base, T.pista)).toBeGreaterThanOrEqual(T.contraste_min);
      expect(contraste(c.vida.base, '#000000')).toBeGreaterThanOrEqual(T.contraste_min);
      // As quatro necessidades e a vida seguem distintas entre si.
      const bases = [c.vida.base, c.fome.base, c.sede.base, c.sono.base];
      expect(new Set(bases).size).toBe(4);
    }
  });

  it('a troca de bioma é suave e assenta em ~transicao_s', () => {
    const a = tomDoBioma('planicie', T), b = tomDoBioma('pantano', T);
    let t = a;
    t = passoTom(t, b, 1 / 60, T);
    expect(Math.abs(t.saturacao - a.saturacao)).toBeLessThan(Math.abs(b.saturacao - a.saturacao) * 0.05);
    for (let s = 0; s < T.transicao_s; s += 1 / 60) t = passoTom(t, b, 1 / 60, T);
    expect(Math.abs(t.saturacao - b.saturacao)).toBeLessThanOrEqual(Math.abs(b.saturacao - a.saturacao) * 0.06);
    // Para o ORIGINAL também (o matiz não pula para preto).
    let o = a;
    for (let s = 0; s < 4 * T.transicao_s; s += 1 / 60) o = passoTom(o, TOM_ORIGINAL, 1 / 60, T);
    expect(o.puxa).toBeLessThan(0.002);
    expect(o.saturacao).toBeGreaterThan(0.99);
  });

  it('a cor chega ao tom do bioma, de qualquer bioma e em qualquer FPS, e no meio do caminho o FPS não muda a cor', () => {
    const tons = [...BIOMAS, null].map((b) => tomDoBioma(b, T));
    const andar = (de: TomBioma, para: TomBioma, fps: number, seg: number): TomBioma => {
      let t = de;
      for (let i = 0; i < Math.round(seg * fps); i++) t = passoTom(t, para, 1 / fps, T);
      return t;
    };
    for (const a of tons) for (const b of tons) {
      const alvo = coresNoTom(b, T);
      for (const fps of [30, 60, 120]) {
        const fim = andar(a, b, fps, 3 * T.transicao_s);
        expect(coresNoTom(fim, T)).toEqual(alvo);
        // Assentada: o passo seguinte devolve o mesmo tom.
        expect(passoTom(fim, b, 1 / fps, T)).toBe(fim);
      }
      const c60 = coresNoTom(andar(a, b, 60, T.transicao_s / 2), T), c120 = coresNoTom(andar(a, b, 120, T.transicao_s / 2), T);
      for (const nome of Object.keys(c60) as (keyof typeof c60)[]) {
        const x = hexParaRgb(c60[nome].base), y = hexParaRgb(c120[nome].base);
        for (let i = 0; i < 3; i++) expect(Math.abs(x[i] - y[i])).toBeLessThanOrEqual(1);
      }
    }
  });

  it('assentada, a transição devolve o mesmo tom (a barra não se repinta); trocando o alvo, volta a andar', () => {
    const a = tomDoBioma('planicie', T), b = tomDoBioma('pantano', T);
    expect(passoTom(a, a, 1 / 60, T)).toBe(a);
    let t = a;
    for (let s = 0; s < 20 * T.transicao_s; s += 1 / 60) t = passoTom(t, b, 1 / 60, T);
    expect(passoTom(t, b, 1 / 60, T)).toBe(t);
    const volta = passoTom(t, a, 1 / 60, T);
    expect(volta).not.toBe(t);
    expect(volta.saturacao).toBeGreaterThan(t.saturacao);
  });

  it('as medidas do topo: da borda esquerda até o ⚙ (R15b, sem o cartão)', () => {
    // O CSS (variáveis postas por barra_tom.ts) põe a barra de
    // `esquerda_px` + `estado_px` × estados acesos até `direita_px` da borda.
    // RT2 (TG2): sem estado aceso a barra começa na borda (era 10 + 48 px reservados).
    expect(TOPO.esquerda_px).toBeLessThanOrEqual(10);
    // O ⚙ (30 px a 10 px da borda) fica fora da barra.
    expect(TOPO.direita_px).toBeGreaterThanOrEqual(10 + 30 + 4);
    // RT2: na tela de 360 px, a barra passa de 300 px (era ~256).
    expect(360 - TOPO.esquerda_px - TOPO.direita_px).toBeGreaterThan(300);
    // Cada estado aceso (símbolo de 12 px e 2 px de vão) abre o lugar dele e a barra encolhe.
    expect(TOPO.estado_px).toBeGreaterThanOrEqual(12 + 2);
    // Os quatro juntos ainda deixam a barra com mais de 2/3 da tela de 360 px.
    expect(360 - TOPO.esquerda_px - 4 * TOPO.estado_px - TOPO.direita_px).toBeGreaterThan(240);
    // RT2: mais alta (grossa) para ler melhor (era 18 px), centrada no ⚙ (30 px, 8 px abaixo da área segura).
    const F = (defsJson as unknown as { barra: { fisica: { altura_px: number } } }).barra.fisica;
    expect(F.altura_px).toBeGreaterThanOrEqual(22);
    expect(TOPO.topo_px + F.altura_px / 2).toBeCloseTo(8 + 15, 0);
  });
});
