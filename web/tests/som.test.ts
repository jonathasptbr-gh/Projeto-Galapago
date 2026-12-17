import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  aguaCorrente, aguaMaisPerta, CHAVE_SOM_LIGADO, CHAVE_SOM_VOLUME, Dor, EstadoSom, escolherPasso, Folego, fogoMaisPerto,
  ganhoPorDistancia, gravarPrefsSom, lerPrefsSom, mixAmbiente, Passada, rotuloSom, rotuloVolume, SEQUENCIA_TESTE,
  type ChaoSom,
} from '../src/sim/som';
import { ARQUIVOS_SOM, DEFS_SOM, SomJogo } from '../src/audio/som_jogo';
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

  it('a água mais perto: o anel do centro para fora', () => {
    // um rio reto em x ≥ 6
    const aguaEm = (x: number): number => (x >= 6 ? 0.5 : 0);
    const a = aguaMaisPerta(aguaEm, 0, 0, 24);
    expect(a).not.toBeNull();
    expect(a!.d).toBe(8);
    expect(aguaMaisPerta(aguaEm, 7, 0, 24)!.d).toBe(0);
    expect(aguaMaisPerta(() => 0, 0, 0, 24)).toBeNull();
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
  const base = { vento: 0.5, chuva: 0, distAgua: 5 };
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
    for (const k of ['passo:grama', 'passo:agua', 'comer', 'beber', 'respiracao', 'ganido', 'dormir', 'vento', 'chuva', 'rio', 'lago', 'passaros', 'insetos', 'sapos', 'fogo']) {
      expect(SEQUENCIA_TESTE).toContain(k);
    }
  });
});
