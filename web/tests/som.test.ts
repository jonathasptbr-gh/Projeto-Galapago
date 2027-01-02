import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BatidaPassada, caiuNaAgua, CHAVE_SOM_LIGADO, CHAVE_SOM_VOLUME, contatoNosEventos, Dor,
  EstadoSom, escolherPasso, fogoMaisPerto, ganhoPorDistancia, gravarPrefsSom, lerPrefsSom,
  mixAmbiente, Passada, rotuloSom, rotuloVolume, SEQUENCIA_TESTE, Trovao, VentoDoPulo,
  type ChaoSom,
} from '../src/sim/som';
import { MotorSom } from '../src/audio/motor_som';
import { ARQUIVOS_SOM, DEFS_SOM, SomJogo, type EntradaSom } from '../src/audio/som_jogo';
import { botoesDoTeste } from '../src/audio/som_ui';
import { passoDoSoproDoBote, type SoproDoBote } from '../src/sim/sopro';
import { SOB_DEMANDA } from '../build/service_worker';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const L = DEFS_SOM.passos.limiar;
const chao = (c: Partial<ChaoSom>): ChaoSom => ({
  profAgua: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, lama: 0, serapilheira: 0, copa: 0, grama: false, arbusto: false, ...c,
});

describe('passo por terreno', () => {
  it('grama, terra, pedra, folhas, neve, água rasa e lama', () => {
    expect(escolherPasso(chao({ campo: 0.8 }), L)).toBe('grama');
    // SM2: a grama desenhada vence o bioma, a estação e a lama; a água e a neve a cobrem.
    expect(escolherPasso(chao({ grama: true, rocha: 0.9, terra: 0.1, serapilheira: 1, lama: 1 }), L)).toBe('grama');
    expect(escolherPasso(chao({ grama: true, neve: 0.6 }), L)).toBe('neve');
    expect(escolherPasso(chao({ grama: true, profAgua: 0.1 }), L)).toBe('agua');
    expect(escolherPasso(chao({ terra: 0.9, campo: 0.05 }), L)).toBe('terra');
    expect(escolherPasso(chao({ rocha: 0.7, campo: 0.2 }), L)).toBe('pedra');
    expect(escolherPasso(chao({ mata: 0.6, campo: 0.2, serapilheira: 0.6 }), L)).toBe('folhas');
    expect(escolherPasso(chao({ mata: 0.6, copa: 0.8 }), L)).toBe('folhas');
    expect(escolherPasso(chao({ campo: 0.8, neve: 0.6 }), L)).toBe('neve');
    expect(escolherPasso(chao({ campo: 0.8, profAgua: 0.1 }), L)).toBe('agua');
    expect(escolherPasso(chao({ terra: 0.8, lama: 0.7 }), L)).toBe('lama');
  });

  it('a água vence a neve e a lama; a neve vence a pedra', () => {
    expect(escolherPasso(chao({ profAgua: 0.2, neve: 1, lama: 1 }), L)).toBe('agua');
    expect(escolherPasso(chao({ rocha: 1, neve: 0.5 }), L)).toBe('neve');
  });

  it('todo tipo tem arquivo e cortes dentro do arquivo', () => {
    for (const [tipo, d] of Object.entries(DEFS_SOM.passos.tipos)) {
      expect(ARQUIVOS_SOM, tipo).toContain(d.arquivo);
      expect(d.cortes.length, tipo).toBeGreaterThan(0);
    }
  });

  it('a passada dá um passo a cada ~0,55 m andados', () => {
    const p = new Passada(0.55);
    let passos = 0;
    for (let i = 0; i < 100; i++) if (p.andar(0.05)) passos++;
    expect(passos).toBe(9);
    expect(p.andar(0)).toBe(false);
  });
});

describe('volume pela distância', () => {
  const D = DEFS_SOM.distancia;
  it('cheio perto, cai com a distância e cala no máximo', () => {
    expect(ganhoPorDistancia(0, D)).toBe(1);
    expect(ganhoPorDistancia(D.ref, D)).toBe(1);
    const g10 = ganhoPorDistancia(10, D), g20 = ganhoPorDistancia(20, D);
    expect(g10).toBeLessThan(1);
    expect(g20).toBeLessThan(g10);
    expect(ganhoPorDistancia(D.max, D)).toBe(0);
    expect(ganhoPorDistancia(D.max + 5, D)).toBe(0);
    expect(ganhoPorDistancia(Infinity, D)).toBe(0);
  });

  it('não cresce em nenhum ponto (monótono)', () => {
    let antes = 1;
    for (let d = 0; d <= D.max; d += 0.25) {
      const g = ganhoPorDistancia(d, D);
      expect(g).toBeLessThanOrEqual(antes + 1e-12);
      antes = g;
    }
  });

  it('o fogo mais perto queimando, e quantos no raio', () => {
    const calor = new Float32Array(100);
    calor[5 * 10 + 5] = 1; // (5,5) queimando
    calor[9 * 10 + 9] = 1; // (9,9) queimando
    const f = fogoMaisPerto([0, 0], 10, calor, [55, 99, 12], 5.5, 5.5, 30)!;
    expect(f.d).toBe(0);
    expect(f.n).toBe(2);
    expect(fogoMaisPerto([0, 0], 10, calor, [12], 0, 0, 30)).toBeNull();
  });
});

describe('dia e noite', () => {
  const A = DEFS_SOM.ambiente;
  const base = { vento: 0.5, chuva: 0, neve: 0 };
  it('de dia pássaros; à noite insetos e sapos', () => {
    const dia = mixAmbiente({ ...base, luzSolar: 1 }, A);
    const noite = mixAmbiente({ ...base, luzSolar: 0 }, A);
    expect(dia.passaros).toBeGreaterThan(0.9);
    expect(dia.insetos).toBe(0);
    expect(dia.sapos).toBe(0);
    expect(noite.passaros).toBe(0);
    expect(noite.insetos).toBeGreaterThan(0.9);
    expect(noite.sapos).toBeGreaterThan(0.9);
  });

  it('a neve caindo cala os insetos e abafa os pássaros', () => {
    const noite = { ...base, luzSolar: 0 }, dia = { ...base, luzSolar: 1 };
    expect(mixAmbiente({ ...noite, neve: 1 }, A).insetos).toBe(0);
    expect(mixAmbiente({ ...dia, neve: 1 }, A).passaros).toBeLessThan(0.6 * mixAmbiente(dia, A).passaros);
  });

  it('a chuva cala os pássaros; o vento segue a força', () => {
    expect(mixAmbiente({ ...base, luzSolar: 1, chuva: 1 }, A).passaros).toBeLessThan(0.2);
    const calmo = mixAmbiente({ ...base, luzSolar: 1, vento: 0.25 }, A);
    const forte = mixAmbiente({ ...base, luzSolar: 1, vento: 2.2 }, A);
    expect(forte.taxaVento).toBeGreaterThan(calmo.taxaVento);
    expect(mixAmbiente({ ...base, luzSolar: 1, chuva: 0.7 }, A).chuva).toBeCloseTo(0.7);
  });
});

describe('criatura', () => {
  it('ganido quando leva golpe, com pausa', () => {
    const d = new Dor(1.5);
    expect(d.quadro(0.016, false)).toBe(false);
    expect(d.quadro(0.016, true)).toBe(true);
    expect(d.quadro(0.016, true)).toBe(false); // na pausa
    expect(d.quadro(2, true)).toBe(true);
  });
});

describe('preferências e autoplay', () => {
  const memoria = (): { ler: (k: string) => string | null; gravar: (k: string, v: string) => void; m: Map<string, string> } => {
    const m = new Map<string, string>();
    return { m, ler: (k) => m.get(k) ?? null, gravar: (k, v) => void m.set(k, v) };
  };

  it('calado até o primeiro toque, mesmo ligado', () => {
    const e = new EstadoSom({ ligado: true, volume: 0.7 });
    expect(e.audivel).toBe(false);
    expect(e.ganhoGeral).toBe(0);
    e.toque();
    expect(e.audivel).toBe(true);
    expect(e.ganhoGeral).toBe(0.7);
  });

  it('o jogo começa calado; o primeiro gesto libera', () => {
    const mem = memoria();
    const som = new SomJogo(mem.ler, mem.gravar);
    expect(som.estado.destravado).toBe(false);
    expect(som.estado.ganhoGeral).toBe(0);
    som.estado.toque();
    expect(som.estado.ganhoGeral).toBeCloseTo(DEFS_SOM.padrao.volume);
  });

  it('desligado ou volume 0: nada sai, mesmo depois do toque', () => {
    const e = new EstadoSom({ ligado: false, volume: 0.7 });
    e.toque();
    expect(e.ganhoGeral).toBe(0);
    e.prefs = { ligado: true, volume: 0 };
    expect(e.audivel).toBe(false);
  });

  it('liga/desliga e volume salvos e relidos', () => {
    const mem = memoria();
    expect(lerPrefsSom(mem.ler, DEFS_SOM.padrao)).toEqual(DEFS_SOM.padrao);
    gravarPrefsSom({ ligado: false, volume: 0.35 }, mem.gravar);
    expect(mem.m.get(CHAVE_SOM_LIGADO)).toBe('0');
    expect(lerPrefsSom(mem.ler, DEFS_SOM.padrao)).toEqual({ ligado: false, volume: 0.35 });
    // pelo jogo
    const som = new SomJogo(mem.ler, mem.gravar);
    expect(som.estado.prefs).toEqual({ ligado: false, volume: 0.35 });
    som.definir({ ligado: true });
    som.definir({ volume: 0.9 });
    expect(new SomJogo(mem.ler, mem.gravar).estado.prefs).toEqual({ ligado: true, volume: 0.9 });
  });

  it('lixo guardado volta ao padrão; volume preso em 0..1', () => {
    const m = new Map([[CHAVE_SOM_LIGADO, 'talvez'], [CHAVE_SOM_VOLUME, 'abc']]);
    expect(lerPrefsSom((k) => m.get(k) ?? null, DEFS_SOM.padrao)).toEqual(DEFS_SOM.padrao);
    m.set(CHAVE_SOM_VOLUME, '7');
    expect(lerPrefsSom((k) => m.get(k) ?? null, DEFS_SOM.padrao).volume).toBe(1);
  });

  it('rótulos do ⚙', () => {
    expect(rotuloSom(true)).toBe('SOM: ON');
    expect(rotuloSom(false)).toBe('SOM: OFF');
    expect(rotuloVolume(0.7)).toBe('70 %');
  });
});

describe('arquivos e créditos', () => {
  const pasta = path.join(RAIZ, 'public/audio');
  const creditos = fs.readFileSync(path.join(pasta, 'CREDITOS.md'), 'utf8');

  it('todo som existe, é pequeno, tem crédito CC0 e baixa sob demanda', () => {
    let total = 0;
    for (const nome of ARQUIVOS_SOM) {
      const f = path.join(pasta, `${nome}.ogg`);
      expect(fs.existsSync(f), nome).toBe(true);
      const b = fs.statSync(f).size;
      expect(b, nome).toBeLessThan(100 * 1024);
      total += b;
      expect(creditos, nome).toContain(`\`${nome}.ogg\``);
      expect(SOB_DEMANDA).toContain(`audio/${nome}.ogg`);
    }
    expect(total).toBeLessThan(500 * 1024);
    expect(creditos).toContain('CC0');
  });

  it('nenhum .ogg sobrando sem uso', () => {
    const ogg = fs.readdirSync(pasta).filter((f) => f.endsWith('.ogg')).map((f) => f.slice(0, -4)).sort();
    expect(ogg).toEqual([...ARQUIVOS_SOM].sort());
  });

  it('todo corte cabe no arquivo dele', () => {
    /** Duração (s) de um Opus: a posição da última página, a 48 kHz. */
    const duracao = (nome: string): number => {
      const b = fs.readFileSync(path.join(pasta, `${nome}.ogg`));
      return Number(b.readBigInt64LE(b.lastIndexOf('OggS') + 6)) / 48000;
    };
    const { passos, criatura, ambiente } = DEFS_SOM;
    const golpes = [
      ...Object.values(passos.tipos), passos.rocar, criatura.comer, criatura.beber, criatura.mergulho, criatura.vento_pulo, DEFS_SOM.estalo, ambiente.sapos,
      { ...ambiente.trovao, cortes: [0] },
      ...[ambiente.passaros, ambiente.insetos, ambiente.cigarra].flatMap((v) => v.cortes.map((c, i) => ({ arquivo: v.arquivo, cortes: [c], golpe: v.golpes[i] }))),
    ];
    for (const g of golpes) for (const c of g.cortes) expect(c + g.golpe, `${g.arquivo} ${c}`).toBeLessThanOrEqual(duracao(g.arquivo) + 0.12);
  });

  it('o TESTAR SONS passa por todos os grupos do conceito', () => {
    for (const k of ['passo:grama', 'passo:agua', 'comer', 'beber', 'respiracao', 'ganido', 'dormir', 'vento', 'chuva', 'corredeira', 'cachoeira', 'coluna', 'passaros', 'insetos', 'cigarra', 'sapos', 'fogo']) {
      expect(SEQUENCIA_TESTE).toContain(k);
    }
  });
});

describe('sons mais sutis', () => {
  const B = DEFS_SOM.passos.batidas;
  const R = DEFS_SOM.passos.rocar;
  /** Um SomJogo audível que conta os golpes (sem Web Audio). */
  const jogo = () => {
    const m = new Map<string, string>();
    const som = new SomJogo((k) => m.get(k) ?? null, (k, v) => m.set(k, v));
    som.estado.toque();
    som.motor.destravar = () => {};
    const golpes: { arquivo: string; volume: number; inicio: number; taxa?: number }[] = [];
    som.motor.tocar = (g) => (golpes.push({ arquivo: g.arquivo, volume: g.volume, inicio: g.inicio, taxa: g.taxa }), true);
    som.motor.cantar = (g) => (golpes.push({ arquivo: g.arquivo, volume: g.volume, inicio: g.inicio }), null);
    return { som, golpes, m };
  };
  const entrada = (over: Partial<EntradaSom>): EntradaSom => ({
    dt: 1 / 60, camera: { pos: { x: 0, y: 5, z: 5 }, frente: { x: 0, y: 0, z: -1 }, cima: { x: 0, y: 1, z: 0 } },
    criatura: { x: 0, y: 0, z: 0 }, escala: 1, correndo: true, chao: () => chao({ campo: 0.8 }),
    eventos: [], luzSolar: 1, vento: 0.5, chuva: 0, neve: 0, sopro: null, baques: [], estalos: [], clarao: 0, aguaEm: () => 0, aguaSom: () => null, quedas: () => [], chaoEm: () => 0, bichos: () => [], fogoPerto: () => null,
    ...over,
  });

  /** O volume pedido ao passo, sem o ganho do corte que saiu. */
  const volumeSemGanho = (tipo: 'grama', g: { volume: number; inicio: number }): number => {
    const d = DEFS_SOM.passos.tipos[tipo];
    return g.volume / d.ganhos[d.cortes.indexOf(g.inicio)];
  };

  it('a árvore que bate no chão soa com as três gravações, mais baixo de longe e nada além do alcance; sem folha, sem o som dela; na água, espirra', () => {
    const { tronco, grave, folhas, distancia } = DEFS_SOM.baque, mergulho = DEFS_SOM.criatura.mergulho.arquivo;
    const bate = (x: number, folha: number, over: Partial<EntradaSom> = {}) => {
      const { som, golpes } = jogo(), baque = { x: x - 5, z: 0, x1: x + 5, z1: 0, raio: 0.3, copa: { x, z: 0, a: 2, b: 1, folhagem: 0, folhas: folha } };
      som.quadro(entrada({ ...over, baques: [baque] }));
      const nomes = [tronco, grave, folhas].map((d) => d.arquivo);
      return { nomes: nomes.filter((n) => golpes.some((g) => g.arquivo === n)), grave: golpes.find((g) => g.arquivo === grave.arquivo)?.volume ?? 0, espirra: golpes.some((g) => g.arquivo === mergulho) };
    };
    const perto = bate(0, 1), longe = bate(20, 1);
    expect(perto).toEqual({ nomes: [tronco, grave, folhas].map((d) => d.arquivo), grave: grave.volume, espirra: false });
    expect(longe.grave).toBeGreaterThan(0);
    expect(longe.grave).toBeLessThan(0.5 * perto.grave);
    expect(bate(distancia.max + 1, 1).nomes).toEqual([]);
    expect(bate(0, 0).nomes).toEqual([tronco, grave].map((d) => d.arquivo));
    expect(bate(0, 1, { aguaEm: () => 1 }).espirra).toBe(true);
  });

  it('o graveto que parte estala uma vez: o fino mais agudo e mais baixo que o grosso, e de longe menos', () => {
    const parte = (x: number, grosso: number) => {
      const { som, golpes } = jogo();
      som.quadro(entrada({ estalos: [{ x, z: 0, grosso }] }));
      som.quadro(entrada({}));
      return golpes.filter((g) => g.arquivo === DEFS_SOM.estalo.arquivo);
    };
    const [fino, grosso, longe] = [parte(0, 0), parte(0, 1), parte(20, 1)];
    for (const g of [fino, grosso, longe]) expect(g).toHaveLength(1);
    expect(fino[0].volume).toBeLessThan(grosso[0].volume);
    expect(fino[0].taxa!).toBeGreaterThan(grosso[0].taxa!);
    expect(longe[0].volume).toBeLessThan(grosso[0].volume);
  });

  it('o passo dispara uma vez por ciclo de passada do trote', () => {
    expect(B.Gallop).toHaveLength(1);
    const b = new BatidaPassada();
    let n = 0;
    // 5 ciclos do Gallop em passos de 1/30 do ciclo, com a fase dando a volta.
    for (let i = 0; i <= 150; i++) if (b.quadro('Gallop', (i / 30) % 1, B)) n++;
    expect(n).toBe(5);
    // O galope mais rápido, a 10 quadros por segundo, não perde passo.
    n = 0;
    for (let i = 0; i <= 50; i++) if (b.quadro('Gallop', (i * 0.738) % 1, B)) n++;
    expect(n).toBe(Math.round(50 * 0.738));
    b.zerar();
    // De costas a fase diminui, e o passo é um por ciclo do mesmo jeito.
    n = 0;
    for (let i = 150; i >= 0; i--) if (b.quadro('Gallop', (i / 30) % 1, B)) n++;
    expect(n).toBe(5);
    // Parado (Idle) não bate; trocar de clipe não dobra o passo.
    for (let i = 0; i < 60; i++) expect(b.quadro('Idle', (i / 30) % 1, B)).toBe(false);
    expect(b.quadro('Gallop', 0.5, B)).toBe(false);
  });

  it('no jogo, o passo segue a fase do clipe e não a distância', () => {
    const { som, golpes } = jogo();
    for (let i = 0; i <= 90; i++) {
      // A distância andada mudaria o passo do AU1 várias vezes por ciclo.
      som.quadro(entrada({ criatura: { x: i * 0.1, y: 0, z: 0 }, passada: { clipe: 'Gallop', fase: (i / 30) % 1 } }));
    }
    expect(som.passos).toBe(3);
    expect(golpes.map((g) => volumeSemGanho('grama', g))).toEqual([1, 1, 1].map(() => expect.closeTo(DEFS_SOM.passos.volume_correndo)));
    // Sem clipe (animal sem passada), o mesmo trajeto conta pela distância: um passo a cada 0,55 m.
    const sem = jogo();
    for (let i = 0; i <= 90; i++) sem.som.quadro(entrada({ criatura: { x: i * 0.1, y: 0, z: 0 } }));
    expect(sem.som.passos).toBe(16);
  });

  it('o passo de quem é pesado sai mais grave e mais forte, na grama e no arbusto', () => {
    for (const onde of [chao({ grama: true }), chao({ arbusto: true })]) {
      const [leve, pesado] = [{}, { taxa: 0.5, ganho: 2 }].map((peso) => {
        const { som, golpes } = jogo();
        for (let i = 0; i <= 60; i++) som.quadro(entrada({ chao: () => onde, passada: { clipe: 'Gallop', fase: (i / 30) % 1, ...peso } }));
        return golpes;
      });
      expect(leve.length).toBeGreaterThan(0);
      expect(pesado).toHaveLength(leve.length);
      for (const [i, g] of pesado.entries()) {
        expect(g.taxa! / leve[i].taxa!).toBeGreaterThan(0.4);
        expect(g.taxa! / leve[i].taxa!).toBeLessThan(0.65);
        expect(g.volume / leve[i].volume).toBeGreaterThan(1.3);
      }
    }
  });

  it('o roçar só dispara ao atravessar um arbusto ou no contato', () => {
    expect(contatoNosEventos(['rota:nova', 'sprint:on'], R.contatos)).toBe(false);
    expect(contatoNosEventos(['esbarrao:arvore'], R.contatos)).toBe(true);
    expect(contatoNosEventos(['batida:pedra3'], R.contatos)).toBe(true);
    expect(contatoNosEventos(['pulo:auto'], R.contatos)).toBe(true);
    // No jogo: na mata e na grama, só passos; no arbusto, só roçar, menos dentro da água; o contato roça uma vez.
    const ciclo = (som: SomJogo, chaoF: () => ChaoSom, eventos: (i: number) => string[] = () => []) => {
      for (let i = 0; i <= 60; i++) som.quadro(entrada({ chao: chaoF, eventos: eventos(i), passada: { clipe: 'Gallop', fase: (i / 30) % 1 } }));
    };
    const a = jogo();
    ciclo(a.som, () => chao({ mata: 0.8, grama: true }));
    expect(a.som.rocares).toBe(0);
    expect(a.som.passos).toBe(2);
    const b = jogo();
    ciclo(b.som, () => chao({ grama: true, arbusto: true }));
    expect(b.som.rocares).toBe(2);
    expect(b.som.passos).toBe(0);
    expect(b.golpes.every((g) => g.arquivo === R.arquivo)).toBe(true);
    const n = jogo();
    ciclo(n.som, () => chao({ arbusto: true, profAgua: 0.2 }));
    expect([n.som.rocares, n.som.ultimoPasso]).toEqual([0, 'agua']);
    const c = jogo();
    ciclo(c.som, () => chao({ campo: 0.8 }), (i) => (i === 10 || i === 12 ? ['esbarrao:arvore'] : []));
    expect(c.som.rocares).toBe(1);
  });

  it('cada corte do passo e do roçar tem o seu ganho e entra suave', () => {
    for (const [nome, d] of [...Object.entries(DEFS_SOM.passos.tipos), ['rocar', R] as const]) {
      expect(d.ganhos.length, nome).toBe(d.cortes.length);
      expect(d.ataque_s, nome).toBeGreaterThanOrEqual(0.015);
    }
    // A grama é a mais macia: entra devagar e sem o agudo do cascalho.
    expect(DEFS_SOM.passos.tipos.grama.ataque_s).toBeGreaterThanOrEqual(0.03);
    expect(DEFS_SOM.passos.tipos.grama.corte_hz).toBeLessThanOrEqual(1400);
  });

  it('o motor sobe o golpe do zero no ataque pedido; sem ele, entra cheio', () => {
    const rampas = (ataqueS?: number): [string, number, number][] => {
      const feito: [string, number, number][] = [];
      const no = { connect: () => {}, disconnect: () => {}, start: () => {}, stop: () => {}, playbackRate: { value: 1 }, frequency: { value: 0 }, gain: {
        setValueAtTime: (v: number, t: number) => feito.push(['fixo', v, t]), linearRampToValueAtTime: (v: number, t: number) => feito.push(['rampa', v, t]),
      } };
      const motor = new MotorSom();
      const ctx = { state: 'running', currentTime: 10, createBufferSource: () => ({ ...no }), createGain: () => no, createBiquadFilter: () => ({ ...no }) };
      Object.assign(motor, { ctx, geral: no, ganhoGeral: 1 });
      (motor as unknown as { buffers: Map<string, unknown> }).buffers.set('a', { duration: 5 });
      expect(motor.tocar({ arquivo: 'a', inicio: 1, dur: 0.4, volume: 0.5, ataqueS })).toBe(true);
      return feito.slice(0, 2);
    };
    expect(rampas(0.04)).toEqual([['fixo', 0, 10], ['rampa', 0.5, 10.04]]);
    expect(rampas()[0]).toEqual(['fixo', 0.5, 10]);
  });

  it('no TESTAR SONS o passo sai nos volumes do jogo, andando e depois correndo', () => {
    let ms = 0;
    const relogio = vi.spyOn(performance, 'now').mockImplementation(() => ms);
    const P = DEFS_SOM.passos;
    const { som, golpes } = jogo();
    som.motor.pronto = () => true;
    som.testar('passo:terra');
    for (let i = 0; i < 400 && som.testando; i++) {
      ms += 20;
      som.quadro(entrada({}));
    }
    const d = P.tipos.terra;
    const volumes = golpes.map((g) => g.volume / d.ganhos[d.cortes.indexOf(g.inicio)]);
    expect(volumes).toEqual([P.volume, P.volume, P.volume, P.volume_correndo, P.volume_correndo, P.volume_correndo].map((v) => expect.closeTo(v)));
    relogio.mockRestore();
  });

  it('o passo fica bem abaixo do de antes (0,1 e 0,14), e o roçar só um pouco acima dele', () => {
    const P = DEFS_SOM.passos;
    expect(P.volume).toBeLessThanOrEqual(0.05);
    expect(P.volume_correndo).toBeLessThanOrEqual(0.07);
    for (const [roca, passo] of [[P.rocar.volume, P.volume], [P.rocar.volume_contato, P.volume_correndo]]) {
      expect(roca).toBeGreaterThan(passo);
      expect(roca).toBeLessThanOrEqual(passo * 2);
    }
  });

  it('os volumes do passo, da criatura e do ambiente ficam abaixo dos de antes', () => {
    const { passos, criatura, ambiente } = DEFS_SOM;
    // Os volumes da 0.1.119 (AU1), antes do AU1b.
    const velho = {
      passos: { volume: 0.5, volume_correndo: 0.8 },
      criatura: { comer: 0.6, beber: 0.45, respiracao: 0.4, dormir: 0.22, ganido: 0.65 },
      ambiente: { passaros: 0.4, insetos: 0.35, sapos: 0.3 },
    };
    expect(passos.volume).toBeLessThan(velho.passos.volume);
    expect(passos.volume_correndo).toBeLessThan(velho.passos.volume_correndo);
    for (const k of ['comer', 'beber', 'respiracao', 'dormir', 'ganido'] as const) expect(criatura[k].volume, k).toBeLessThan(velho.criatura[k]);
    for (const k of ['passaros', 'insetos', 'sapos'] as const) expect(ambiente[k].volume, k).toBeLessThan(velho.ambiente[k]);
    // O roçar também é leve.
    expect(R.volume).toBeLessThan(velho.passos.volume);
    expect(R.volume_contato).toBeLessThan(velho.passos.volume);
  });

  const sopro = (forca: number, metros = DEFS_SOM.criatura.vento_pulo.metros_cheio): SoproDoBote => ({ a: { x: 0, y: 0 }, b: { x: metros, y: 0 }, idade: 0, forca });

  it('o vento do pulo soa uma vez por sopro, com a força dele, e o que ficou para trás não toca', () => {
    const { som, golpes } = jogo();
    const V = DEFS_SOM.criatura.vento_pulo;
    const uniforme = new Float32Array(8);
    const viver = (s: SoproDoBote | null, quadros: number): SoproDoBote | null => {
      for (let i = 0; i < quadros; i++) {
        s = passoDoSoproDoBote(s, 1 / 60, uniforme);
        som.quadro(entrada({ sopro: s }));
      }
      return s;
    };
    const vento = (): { volume: number }[] => golpes.filter((g) => g.arquivo === V.arquivo);
    expect(viver(sopro(V.forca_cheia), 60)).not.toBeNull();
    expect(vento().map((g) => g.volume)).toEqual([V.volume]);
    // Um pulo novo com o sopro do anterior ainda no ar também soa; a metade da força, metade do volume.
    viver(sopro(V.forca_cheia / 2), 600);
    expect(vento()).toHaveLength(2);
    expect(vento()[1].volume).toBeCloseTo(V.volume / 2);
    // Religado o som com o sopro no meio, ele não toca atrasado.
    const v = new VentoDoPulo(V.forca_cheia, V.metros_cheio, V.piso);
    expect(v.quadro({ ...sopro(2), idade: 1 })).toBe(0);
    expect(v.quadro(null)).toBe(0);
    // A força do ar é a mesma em todo pulo: o comprimento distingue a filhote parada da adulta correndo, que toca cheio.
    const acoes = JSON.parse(fs.readFileSync(path.join(RAIZ, '../dados/acoes.json'), 'utf8')).pular;
    const adulta = acoes.bote.distancia_px / 32;
    const [parada, filhote] = [1, 0.6].map((fase) => v.quadro(sopro(V.forca_cheia, adulta * fase)));
    expect(v.quadro(sopro(V.forca_cheia, adulta * acoes.sprint_fator))).toBe(1);
    expect(v.quadro(sopro(V.forca_cheia, 0))).toBeCloseTo(V.piso);
    expect(filhote).toBeGreaterThan(V.piso + 0.1);
    expect(parada).toBeGreaterThan(filhote + 0.1);
  });

  it('o pulo que acaba em água funda respinga uma vez; no raso e no seco, não', () => {
    const M = DEFS_SOM.criatura.mergulho;
    expect(caiuNaAgua(['pulo:off'], () => M.prof, M.prof)).toBe(true);
    expect(caiuNaAgua(['pulo:off'], () => M.prof / 2, M.prof)).toBe(false);
    expect(caiuNaAgua(['pulo:on'], () => 2, M.prof)).toBe(false);
    const { som, golpes } = jogo();
    for (let i = 0; i < 30; i++) som.quadro(entrada({ aguaEm: () => 1, eventos: i === 5 ? ['bote:pouso', 'pulo:off'] : [] }));
    expect(golpes.map((g) => g.arquivo)).toEqual([M.arquivo]);
  });

  it('o trovão vem depois do clarão, um por raio, e o mais longe é mais baixo', () => {
    const T = DEFS_SOM.ambiente.trovao;
    const ouvir = (k: number): { s: number; v: number }[] => {
      const t = new Trovao(T.atraso_s, T.volume_longe), saiu: { s: number; v: number }[] = [];
      let c = 0;
      for (let i = 0; i < 600; i++) {
        c = i === 0 || i === 300 ? 1 : Math.max(0, c - 2.8 / 60);
        const v = t.quadro(1 / 60, c, () => k);
        if (v > 0) saiu.push({ s: i / 60, v });
      }
      return saiu;
    };
    const perto = ouvir(0), longe = ouvir(1);
    expect(perto).toHaveLength(2);
    expect(perto[0].s).toBeCloseTo(T.atraso_s[0], 1);
    expect(longe[0].s).toBeCloseTo(T.atraso_s[1], 1);
    expect(perto[0].v).toBe(1);
    expect(longe[0].v).toBeCloseTo(T.volume_longe);
    // Sem atraso, o clarão que ainda se apaga não troveja de novo.
    const ja = new Trovao([0, 0], 1), jogado = jogo(), trovoes = (): number => jogado.golpes.filter((g) => g.arquivo === T.arquivo).length;
    const passar = (s: number, clarao = 0): void => {
      for (let i = 0; i < s * 60; i++) jogado.som.quadro(entrada({ clarao }));
    };
    // No jogo: um por raio; com o SOM desligado no meio, ele não fica para depois.
    passar(0.02, 1);
    passar(4);
    expect(trovoes()).toBe(1);
    // Nem com o teste no meio.
    passar(0.02, 1);
    jogado.som.testar('ganido');
    passar(0.1);
    (jogado.som as unknown as { acabarTeste(tocou: boolean): void }).acabarTeste(true);
    passar(4);
    expect(trovoes()).toBe(1);
    passar(0.02, 1);
    jogado.som.definir({ ligado: false });
    passar(0.1);
    jogado.som.definir({ ligado: true });
    passar(4);
    expect(trovoes()).toBe(1);
    expect([0.5, 1, 0.9, 0.8, 0.7, 0].filter((c) => ja.quadro(1 / 60, c, () => 0) > 0)).toHaveLength(1);
  });

  it('TESTAR SONS: um botão por som, e o último toca todos', () => {
    const botoes = botoesDoTeste();
    expect(botoes.map((b) => b.item)).toEqual([...SEQUENCIA_TESTE, undefined]);
    expect(new Set(botoes.map((b) => b.rotulo)).size).toBe(botoes.length);
  });

  it('o som pedido com outros ainda baixando entra na mesma fila', async () => {
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      pedidos.push(url);
      return Promise.resolve(new Response(new Uint8Array(4)));
    });
    const m = new MotorSom();
    const jogoTodo = m.carregar(['vento', 'rio']);
    void m.carregar(['fogo']);
    await jogoTodo;
    vi.unstubAllGlobals();
    expect(pedidos.map((u) => u.replace(/^.*audio\/|\.ogg.*$/g, ''))).toEqual(['vento', 'rio', 'fogo']);
  });

  it('cada botão toca o arquivo dele', () => {
    let ms = 0;
    const relogio = vi.spyOn(performance, 'now').mockImplementation(() => ms);
    for (const b of botoesDoTeste()) {
      if (!b.item) continue;
      const { som, golpes } = jogo();
      som.motor.pronto = () => true;
      const lacos = new Set<string>();
      const camadas = (som.motor as unknown as { camadas: Map<string, { arquivo: string; alvo: number }> }).camadas;
      const fins: boolean[] = [];
      som.testar(b.item, (tocou) => fins.push(tocou));
      for (let i = 0; i < 600 && som.testando; i++) {
        ms += 20;
        som.quadro(entrada({}));
        for (const c of camadas.values()) if (c.alvo > 0) lacos.add(c.arquivo);
      }
      expect(som.testando, b.rotulo).toBeNull();
      expect(fins, b.rotulo).toEqual([true]);
      // Acabado o teste, nenhuma camada fica soando.
      for (const [id, c] of camadas) expect(c.alvo, id).toBe(0);
      const tocou = new Set([...golpes.map((g) => g.arquivo), ...lacos]);
      // A árvore que cai é a batida, o grave dela e a copa.
      expect(tocou.size, b.rotulo).toBe(b.item === 'baque' ? 3 : 1);
      expect(ARQUIVOS_SOM).toContain([...tocou][0]);
    }
    // Desligar o som no meio também cala a camada; o arquivo que não vem encerra o teste com aviso, e a sequência passa por todos.
    const { som } = jogo();
    som.motor.pronto = () => true;
    som.testar('vento');
    som.quadro(entrada({}));
    const vento = (som.motor as unknown as { camadas: Map<string, { alvo: number; taxa: number }> }).camadas.get('vento')!;
    expect(vento.alvo).toBeGreaterThan(0);
    som.definir({ ligado: false });
    som.quadro(entrada({}));
    expect([vento.alvo, som.testando]).toEqual([0, null]);
    som.definir({ ligado: true });
    som.motor.pronto = () => false;
    const veio: boolean[] = [];
    som.testar('vento', (tocou) => veio.push(tocou));
    for (let i = 0; i < 1000 && som.testando; i++) {
      ms += 20;
      som.quadro(entrada({}));
      expect(vento.alvo).toBe(0);
    }
    expect(veio).toEqual([false]);
    som.motor.pronto = () => true;
    const vistos = new Set<string>();
    som.testar();
    for (let i = 0; i < 6000 && som.testando; i++) {
      ms += 20;
      vistos.add(som.testando);
      som.quadro(entrada({}));
    }
    expect([...vistos]).toEqual([...SEQUENCIA_TESTE]);
    relogio.mockRestore();
  });

  it('o som aprovado fica fixo — sem o botão SOM nem os volumes antigos', () => {
    expect('au1' in DEFS_SOM).toBe(false);
    const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
    expect(html).not.toContain('id="testeSomMistura"');
    // O TESTAR SONS fica em TELEPORTE › MOMENTOS (R19).
    const momentos = html.slice(html.indexOf('id="momentosBox"'), html.indexOf('id="grupoMedicao"'));
    expect(momentos).toContain('<button id="testeSons">TESTAR SONS</button>');
  });
});
