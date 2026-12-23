import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  aguaCorrente, EscutaDaAgua, BatidaPassada, CHAVE_SOM_LIGADO, CHAVE_SOM_VOLUME, contatoNosEventos, Dor,
  EstadoSom, escolherPasso, Folego, fogoMaisPerto, ganhoPorDistancia, gravarPrefsSom, lerPrefsSom, matoAlto,
  mixAmbiente, Passada, rotuloSom, rotuloVolume, SEQUENCIA_TESTE,
  type ChaoSom,
} from '../src/sim/som';
import { ARQUIVOS_SOM, DEFS_SOM, SomJogo, type EntradaSom } from '../src/audio/som_jogo';
import { SOB_DEMANDA } from '../build/service_worker';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const L = DEFS_SOM.passos.limiar;
const chao = (c: Partial<ChaoSom>): ChaoSom => ({
  profAgua: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, lama: 0, serapilheira: 0, copa: 0, ...c,
});

describe('AU1 — passo por terreno', () => {
  it('grama, terra, pedra, folhas, neve, água rasa e lama', () => {
    expect(escolherPasso(chao({ campo: 0.8 }), L)).toBe('grama');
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

describe('AU1 — volume pela distância', () => {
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

  describe('a água que se ouve', () => {
    const VOZ = { volume: 0.7, volumeLago: 0.45, limiarRio: 0.15 };
    const ouvir = (agua: (x: number, z: number) => number, corr: (x: number, z: number) => number, x: number, z: number, e = new EscutaDaAgua(24)) => {
      let r = null;
      for (let k = 0; k < 30; k++) r = e.ouvir(agua, corr, x, z, VOZ, D);
      return r;
    };
    /** Um rio que serpenteia, de 3 u, com a corrente fraca na beira. */
    const meio = (z: number, s: number): number => 6 + 2.5 * Math.sin(z / 7 + s) + Math.sin(z / 3.1 + 2 * s);
    const rio = (s: number) => (x: number, z: number): number => (Math.abs(x - meio(z, s)) < 1.5 ? 0.3 : 0);
    const corrente = (s: number) => (x: number, z: number): number => (Math.abs(x - meio(z, s)) < 1.1 ? 0.5 : 0.02);

    it('a distância é a da água, e longe dela não há som', () => {
      const aguaEm = (x: number): number => (x >= 6 ? 0.5 : 0);
      expect(ouvir(aguaEm, () => 0, 0.5, 0.5)!.d).toBeCloseTo(5.5, 6);
      expect(ouvir(aguaEm, () => 0, 7.5, 0.5)!.d).toBe(0);
      expect(ouvir(() => 0, () => 0, 0, 0)).toBeNull();
    });
    it('ao longo do rio o som não pula nem vira lago', () => {
      for (const s of [0, 1, 2, 3, 4]) {
        const e = new EscutaDaAgua(24);
        let antes: number | null = null;
        for (let z = 0; z < 60; z += 0.5) {
          const o = ouvir(rio(s), corrente(s), meio(z, s) - 5, z, e)!;
          expect(o.corrente).toBeGreaterThan(0.95);
          if (antes !== null) expect(Math.abs(20 * Math.log10(o.volume / antes))).toBeLessThan(2);
          antes = o.volume;
        }
      }
    });
    it('a poça e o filme da chuva não tomam o lugar do rio nem soam sozinhos', () => {
      const comPoca = (x: number, z: number): number => rio(0)(x, z) || (Math.hypot(x, z) < 3 ? 0.06 : 0.025);
      const seco = ouvir(rio(0), corrente(0), 1, 0)!, molhado = ouvir(comPoca, (x, z) => (rio(0)(x, z) ? corrente(0)(x, z) : 0), 1, 0)!;
      expect(molhado.volume).toBeCloseTo(seco.volume, 9);
      expect(molhado.corrente).toBeCloseTo(seco.corrente, 9);
      expect(ouvir(() => 0.06, () => 0, 0, 0)).toBeNull();
    });
    it('a chuva que desce a encosta depressa não é rio, e reler as correntes não cala o som', () => {
      const filme = (x: number, z: number): number => rio(0)(x, z) || 0.04;
      expect(ouvir(() => 0.04, () => 1, 0, 0)).toBeNull();
      const e = new EscutaDaAgua(24), lago = (x: number): number => (x < 2 ? 0.4 : 0);
      const agua = (x: number, z: number): number => Math.max(filme(x, z), lago(x));
      for (let k = 0; k < 40; k++) e.ouvir(agua, corrente(0), -8, 0, VOZ, D);
      const v = e.ouvir(agua, corrente(0), -8, 0, VOZ, D)!;
      for (let k = 0; k < 200; k++) expect(e.ouvir(agua, corrente(0), -8, 0, VOZ, D)).toEqual(v);
    });
    it('o lago soa parado, e a água pequena soa menos', () => {
      const lago = ouvir((x) => (x > 4 ? 0.4 : 0), () => 0, 0, 0)!;
      const pocinha = ouvir((x, z) => (Math.hypot(x - 5, z) < 1 ? 0.4 : 0), () => 0, 0, 0)!;
      expect(lago.corrente).toBe(0);
      expect(pocinha.volume).toBeLessThan(lago.volume * 0.5);
    });
  });

  it('rio (correnteza) e lago (parado)', () => {
    expect(aguaCorrente(0, 0.15)).toBe(0);
    expect(aguaCorrente(0.3, 0.15)).toBe(1);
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

describe('AU1 — dia e noite', () => {
  const A = DEFS_SOM.ambiente;
  const base = { vento: 0.5, chuva: 0, neve: 0, distAgua: 5 };
  it('de dia pássaros; à noite insetos e sapos perto da água', () => {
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

  it('sapos só perto da água; a chuva cala os pássaros; o vento segue a força', () => {
    expect(mixAmbiente({ ...base, luzSolar: 0, distAgua: Infinity }, A).sapos).toBe(0);
    expect(mixAmbiente({ ...base, luzSolar: 1, chuva: 1 }, A).passaros).toBeLessThan(0.2);
    const calmo = mixAmbiente({ ...base, luzSolar: 1, vento: 0.25 }, A);
    const forte = mixAmbiente({ ...base, luzSolar: 1, vento: 2.2 }, A);
    expect(forte.vento).toBeGreaterThan(calmo.vento);
    expect(forte.taxaVento).toBeGreaterThan(calmo.taxaVento);
    expect(mixAmbiente({ ...base, luzSolar: 1, chuva: 0.7 }, A).chuva).toBeCloseTo(0.7);
  });
});

describe('AU1 — criatura', () => {
  it('corrida longa ofega; descanso devolve; dormindo não ofega', () => {
    const f = new Folego(DEFS_SOM.criatura.respiracao);
    let v = 0;
    for (let i = 0; i < 600; i++) v = f.quadro(1 / 60, true, 1, false);
    expect(v).toBeGreaterThan(0.5);
    for (let i = 0; i < 60 * 30; i++) v = f.quadro(1 / 60, false, 1, false);
    expect(v).toBe(0);
    expect(f.quadro(1 / 60, false, 0.05, false)).toBeGreaterThan(0);
    expect(f.quadro(1 / 60, false, 0.05, true)).toBe(0);
  });

  it('sem a sobrevivência (sono nulo) a corrida longa não ofega', () => {
    const f = new Folego(DEFS_SOM.criatura.respiracao);
    for (let i = 0; i < 60 * 60; i++) expect(f.quadro(1 / 60, true, null, false)).toBe(0);
  });

  it('ganido quando a vida cai de uma vez ou leva golpe, com pausa', () => {
    const d = new Dor(0.02, 1.5);
    expect(d.quadro(0.016, 1, false)).toBe(false);
    expect(d.quadro(0.016, 0.7, false)).toBe(true);
    expect(d.quadro(0.016, 0.5, false)).toBe(false); // na pausa
    expect(d.quadro(2, 0.5, true)).toBe(true);
    expect(d.quadro(2, 0.499, false)).toBe(false); // gasto lento da fome não gane
  });
});

describe('AU1 — preferências e autoplay', () => {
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

describe('AU1 — arquivos e créditos', () => {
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

  it('o TESTAR SONS passa por todos os grupos do conceito', () => {
    for (const k of ['passo:grama', 'passo:agua', 'comer', 'beber', 'respiracao', 'ganido', 'dormir', 'vento', 'chuva', 'corredeira', 'passaros', 'insetos', 'sapos', 'fogo']) {
      expect(SEQUENCIA_TESTE).toContain(k);
    }
  });
});

describe('AU1b — sons mais sutis', () => {
  const B = DEFS_SOM.passos.batidas;
  const R = DEFS_SOM.passos.rocar;
  /** Um SomJogo audível que conta os golpes (sem Web Audio). */
  const jogo = () => {
    const m = new Map<string, string>();
    const som = new SomJogo((k) => m.get(k) ?? null, (k, v) => m.set(k, v));
    som.estado.toque();
    const golpes: { arquivo: string; volume: number }[] = [];
    som.motor.tocar = (g) => (golpes.push({ arquivo: g.arquivo, volume: g.volume }), true);
    return { som, golpes, m };
  };
  const entrada = (over: Partial<EntradaSom>): EntradaSom => ({
    dt: 1 / 60, camera: { pos: { x: 0, y: 5, z: 5 }, frente: { x: 0, y: 0, z: -1 }, cima: { x: 0, y: 1, z: 0 } },
    criatura: { x: 0, y: 0, z: 0 }, escala: 1, correndo: true, pausa: false, chao: () => chao({ campo: 0.8 }),
    eventos: [], sinais: null, luzSolar: 1, vento: 0.5, chuva: 0, neve: 0, aguaEm: () => 0, correnteEm: () => 0, aguaSom: () => null, bichos: () => [], fogoPerto: () => null,
    ...over,
  });

  it('o passo dispara uma vez por ciclo de passada do trote', () => {
    expect(B.Gallop).toHaveLength(1);
    const b = new BatidaPassada();
    let n = 0;
    // 5 ciclos do Gallop em passos de 1/30 do ciclo, com a fase dando a volta.
    for (let i = 0; i <= 150; i++) if (b.quadro('Gallop', (i / 30) % 1, B)) n++;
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
    expect(golpes.every((g) => g.volume <= DEFS_SOM.passos.volume_correndo)).toBe(true);
    // Sem clipe (animal sem passada), o mesmo trajeto conta pela distância: um passo a cada 0,55 m.
    const sem = jogo();
    for (let i = 0; i <= 90; i++) sem.som.quadro(entrada({ criatura: { x: i * 0.1, y: 0, z: 0 } }));
    expect(sem.som.passos).toBe(16);
  });

  it('o roçar só dispara em mato alto ou no contato', () => {
    const L = DEFS_SOM.passos.limiar;
    expect(matoAlto(chao({ campo: 0.8 }), Infinity, R, L.agua_prof)).toBe(false);
    expect(matoAlto(chao({ mata: 0.7 }), Infinity, R, L.agua_prof)).toBe(true);
    expect(matoAlto(chao({ campo: 0.8, capim: 2.4 }), Infinity, R, L.agua_prof)).toBe(true);
    expect(matoAlto(chao({ campo: 0.8, capim: 1.2 }), Infinity, R, L.agua_prof)).toBe(false);
    expect(matoAlto(chao({ campo: 0.8 }), 1.5, R, L.agua_prof)).toBe(true);
    expect(matoAlto(chao({ campo: 0.8, profAgua: 0.2 }), 0, R, L.agua_prof)).toBe(false);
    expect(contatoNosEventos(['rota:nova', 'sprint:on'], R.contatos)).toBe(false);
    expect(contatoNosEventos(['esbarrao:arvore'], R.contatos)).toBe(true);
    expect(contatoNosEventos(['batida:pedra3'], R.contatos)).toBe(true);
    expect(contatoNosEventos(['pulo:auto'], R.contatos)).toBe(true);
    // No jogo: na grama baixa, só passos; no sub-bosque, só roçar; o contato roça uma vez.
    const ciclo = (som: SomJogo, chaoF: () => ChaoSom, eventos: (i: number) => string[] = () => []) => {
      for (let i = 0; i <= 60; i++) som.quadro(entrada({ chao: chaoF, eventos: eventos(i), passada: { clipe: 'Gallop', fase: (i / 30) % 1 } }));
    };
    const a = jogo();
    ciclo(a.som, () => chao({ campo: 0.8 }));
    expect(a.som.rocares).toBe(0);
    expect(a.som.passos).toBe(2);
    const b = jogo();
    ciclo(b.som, () => chao({ mata: 0.7 }));
    expect(b.som.rocares).toBe(2);
    expect(b.som.passos).toBe(0);
    expect(b.golpes.every((g) => g.arquivo === R.arquivo)).toBe(true);
    const c = jogo();
    ciclo(c.som, () => chao({ campo: 0.8 }), (i) => (i === 10 || i === 12 ? ['esbarrao:arvore'] : []));
    expect(c.som.rocares).toBe(1);
  });

  it('os volumes do AU1b ficam abaixo dos da 0.1.119', () => {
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

  it('T1b: o AU1b aprovado fica fixo — sem o botão SOM: AU1b / AU1 nem os volumes antigos', () => {
    expect('au1' in DEFS_SOM).toBe(false);
    const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
    expect(html).not.toContain('id="testeSomMistura"');
    // O TESTAR SONS fica em TELEPORTE › MOMENTOS (R19).
    const momentos = html.slice(html.indexOf('id="momentosBox"'), html.indexOf('id="grupoMedicao"'));
    expect(momentos).toContain('<button id="testeSons">TESTAR SONS</button>');
  });
});
