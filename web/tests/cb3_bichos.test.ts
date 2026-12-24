import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';
import { aguaSobreSelo, alturaDoLeito, campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { consultasComSelos } from '../src/sim/agua_editada';
import { CenarioVivo, type ContextoCena, type MundoCena } from '../src/sim/cenario_vivo';
import { SEM_CLIMA } from '../src/sim/clima_fauna';
import { chover } from '../src/sim/chuva_agua';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { DEFS_MICRO, Microfauna, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { DEFS_REACAO } from '../src/sim/abalo';

/** Os bichos à vista dela não somem, não trocam e não viram de estalo; o pássaro da copa não se pega do chão. */

const SEMENTES = [42, 7, 1234, 5, 9001];
const DT = 1 / 15;
const VISTA = DEFS_MICRO.populacao.vista_m;
const ctx = (o: Partial<ContextoMicro> = {}): ContextoMicro => ({ estacao: 0, noite: false, dias: 0, come: () => true, comFome: true, ...o });
const parada = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true, ...o,
});
/** Uma mata rala: uma copa a cada 9 m, com o poleiro a 2,5 m do chão. */
const copa = (x: number, z: number, raio: number): { x: number; z: number; raio: number; topo: number } | null => {
  const c = { x: Math.round(x / 9) * 9, z: Math.round(z / 9) * 9, raio: 1.5, topo: 2.5 };
  return Math.hypot(c.x - x, c.z - z) <= raio ? c : null;
};
const mata: MundoMicro = { prof: () => 0, bioma: () => 'floresta', junco: () => null, altura: () => 0, copa };

type Visto = { x: number; z: number; alfa: number; oculto: boolean };
/** Onde está cada um, e se dá para vê-lo (`oculto`: já dentro do refúgio). */
function vistos(lista: Iterable<{ id: string; esp: string; x: number; z: number; alfa: number; estado: string }>): Map<string, Visto> {
  const out = new Map<string, Visto>();
  for (const b of lista) if (b.esp !== 'peixe') out.set(b.id, { x: b.x, z: b.z, alfa: b.alfa, oculto: b.estado === 'escondido' || b.estado === 'no_tronco' });
  return out;
}
/** De um quadro para o outro: quem saiu ou entrou já visível, a até `raio` m de `(x, z)`. */
function estalos(antes: Map<string, Visto>, agora: Map<string, Visto>, x: number, z: number, raio: number): string[] {
  const out: string[] = [];
  const perto = (v: Visto): boolean => !v.oculto && v.alfa > 0.15 && Math.hypot(v.x - x, v.z - z) < raio;
  for (const [id, v] of antes) if (!agora.has(id) && perto(v)) out.push(`${id} sumiu`);
  for (const [id, v] of agora) if (!antes.has(id) && perto(v)) out.push(`${id} surgiu`);
  return out;
}

describe('r2_fauna-1 — o vento não esvazia a mata', () => {
  it.each(SEMENTES)('semente %i: numa ventania de 100 s os pássaros ficam perto de casa e voltam', (semente) => {
    const mf = new Microfauna(semente);
    const passaros = (): Bicho[] => [...mf.bichos.values()].filter((b) => b.esp === 'passaro');
    const deCasa = (): number => Math.max(...passaros().map((b) => Math.hypot(b.x - b.casaX, b.z - b.casaZ)));
    for (let t = 0; t < 3; t += DT) mf.passo(DT, parada(), ctx(), mata, null);
    const antes = passaros().length;
    expect(antes).toBeGreaterThan(5);
    let voou = false;
    for (let t = 0; t < 100; t += DT) {
      // (rajadas de 8 s sobre um vento que nunca para)
      const f = DEFS_REACAO.limiar * (t % 16 < 8 ? 2.2 : 1.1);
      mf.passo(DT, parada(), ctx(), mata, null, { vento: () => ({ x: f, z: f * 0.3 }) });
      voou ||= passaros().some((b) => b.trajeto);
      expect(deCasa()).toBeLessThanOrEqual(DEFS_REACAO.deriva_max_m + 2);
    }
    expect(voou).toBe(true);
    expect(passaros().length).toBe(antes);
    for (let t = 0; t < 90; t += DT) mf.passo(DT, parada(), ctx(), mata, null);
    expect(passaros().filter((b) => Math.hypot(b.x - b.casaX, b.z - b.casaZ) < 3).length).toBeGreaterThan(antes * 0.6);
  });
});

describe('r2_fauna-2 — a virada do dia não troca os bichos à vista', () => {
  it.each(SEMENTES)('semente %i: ninguém some nem surge de estalo, e no fim são os da hora nova', (semente) => {
    for (const noite of [true, false]) {
      const mf = new Microfauna(semente), cv = new CenarioVivo(semente);
      const m: MundoCena & MundoMicro = { ...mata, tronco: (x, z, r) => copa(x, z, r) };
      let antes: Map<string, Visto> | null = null;
      const passo = (n: boolean): string[] => {
        const c: ContextoCena = { posicao: 1, noite: n };
        mf.passo(DT, parada(), ctx({ noite: n, estacao: 1 }), m, null);
        cv.passo(DT, parada(), c, m);
        const agora = vistos([...mf.bichos.values(), ...cv.seres.values()]);
        const out = antes ? estalos(antes, agora, 0, 0, VISTA - 1) : [];
        antes = agora;
        return out;
      };
      for (let t = 0; t < 4; t += DT) passo(!noite);
      const erros: string[] = [];
      for (let t = 0; t < 60; t += DT) erros.push(...passo(noite));
      expect(erros).toEqual([]);
      // A mesma população que nasceria agora.
      const novo = new Microfauna(semente), cvNovo = new CenarioVivo(semente);
      novo.refazer(0, 0, m, ctx({ noite, estacao: 1 }));
      cvNovo.refazer(0, 0, m, { posicao: 1, noite });
      expect([...mf.bichos.keys()].sort()).toEqual([...novo.bichos.keys()].sort());
      expect([...cv.seres.keys()].sort()).toEqual([...cvNovo.seres.keys()].sort());
    }
  });
});

describe('vento, chuva, sustos e a virada do dia juntos', () => {
  it.each(SEMENTES)('semente %i: com ou sem copa, nenhum bicho some nem surge à vista', (semente) => {
    for (const m of [mata, { ...mata, copa: undefined }]) {
      const mf = new Microfauna(semente), erros: string[] = [];
      let antes: Map<string, Visto> | null = null, abrigos = 0, x = 0;
      const naCopa = new Map<string, boolean>();
      for (let t = 0; t < 150; t += DT) {
        const temporal = t % 70 > 35, anda = t % 20 < 8;
        const clima = { ...SEM_CLIMA, ...(temporal ? { chuva: 1, tempestade: 1, vento: 0.9 } : {}) };
        if (anda) x += 3 * DT;
        const abalos = Math.abs(t % 11) < DT ? [{ tipo: 'agua' as const, x: x + 3, z: 1 }] : [];
        mf.passo(DT, parada({ x, movendo: anda, escondida: !anda }), ctx({ noite: t % 80 > 45, clima, come: () => false }), m, null, {
          abalos, vento: () => ({ x: temporal && t % 16 < 8 ? DEFS_REACAO.limiar * 2.2 : 0, z: 0 }),
        });
        const agora = vistos(mf.bichos.values());
        if (antes && t > 3) {
          erros.push(...estalos(antes, agora, x, 0, VISTA - 2));
          // (o pássaro só se esconde dentro de uma copa ou fora da vista)
          for (const b of mf.bichos.values()) {
            const a = antes.get(b.id);
            if (b.esp !== 'passaro' || !a || a.oculto === (b.estado === 'escondido')) continue;
            abrigos++;
            // (quem se escondeu pousou numa copa; quem apareceu saiu de uma)
            if (!(a.oculto ? naCopa.get(b.id) : b.poleiroY !== null) && Math.hypot(a.x - x, a.z) < VISTA - 2 && Math.hypot(b.x - x, b.z) < VISTA - 2) erros.push(`${b.id} trocou no aberto`);
          }
        }
        antes = agora;
        for (const b of mf.bichos.values()) naCopa.set(b.id, b.poleiroY !== null);
      }
      expect(erros).toEqual([]);
      expect(abrigos).toBeGreaterThan(0);
    }
  });
});

describe('r3_codigo_novo-1 — a poça da chuva perto de cratera', () => {
  it.each(SEMENTES)('semente %i: não faz sumir quem não é bicho da água', (semente) => {
    const [ox, oz] = origemDoSelo(semente), mapa = gerarJanela(ox, oz, semente), agua = campoAguaDaJanela(mapa, aguaJson);
    const selos: EdicaoRelevo[] = [];
    const idx = (x: number, z: number): number => {
      const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) };
      return agua.dentro(c) ? agua.indice(c) : -1;
    };
    const m: MundoCena & MundoMicro = {
      ...consultasComSelos({
        prof: (x, z) => (idx(x, z) < 0 ? 0 : agua.agua[idx(x, z)]),
        borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
        junco: (x, z, r) => juncoMaisPerto(x, z, r, semente),
        lama: () => 0,
        altura: (x, z) => alturaVisivel(mapa, x, z),
        leito: (x, z) => alturaDoLeito(mapa, x, z),
        lamina: (x, z) => {
          const i = idx(x, z);
          return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null;
        },
      }, () => selos, () => crateras(selos)),
      bioma: () => 'planicie', tronco: () => null,
    };
    // Ela no ponto mais longe da água.
    let em = { d: -1, x: 0, z: 0 };
    for (let z = 28; z < mapa.altura - 28; z += 6) for (let x = 28; x < mapa.largura - 28; x += 6) {
      let d = 99;
      for (let b = -24; b <= 24; b += 3) for (let a = -24; a <= 24; a += 3) if (m.prof(ox + x + a, oz + z + b) > 0.02) d = Math.min(d, Math.hypot(a, b));
      if (d > em.d) em = { d, x: ox + x, z: oz + z };
    }
    const mf = new Microfauna(semente), cv = new CenarioVivo(semente), j = parada({ x: em.x, z: em.z });
    const erros: string[] = [];
    let antes: Map<string, Visto> | null = null, poca = 0;
    const rodar = (s: number, chuva: number): void => {
      for (let t = 0; t < s; t += DT) {
        chover(agua, chuva, DT, Math.round(t / DT));
        agua.passo(DT);
        mf.passo(DT, j, ctx(), m, null);
        cv.passo(DT, j, { posicao: 0, noite: false }, m);
        // (o sapo e a libélula são da água: vão com ela)
        const terra = [...mf.bichos.values(), ...cv.seres.values()].filter((b) => b.esp !== 'sapo' && b.esp !== 'libelula');
        const agora = vistos(terra);
        if (antes) erros.push(...estalos(antes, agora, em.x, em.z, 14));
        antes = agora;
      }
      for (const s2 of selos) poca = Math.max(poca, m.prof(s2.x, s2.z));
    };
    rodar(8, 0);
    erros.length = 0; // (o anel ainda se enchia, algumas células por quadro)
    for (const [dx, dz] of [[4, 0], [-4, 3], [0, -5]]) {
      const selo: EdicaoRelevo = { x: em.x + dx, z: em.z + dz, ...SELO_RELEVO.cratera };
      selos.push(selo);
      aplicarEdicoes(mapa.relevo!, selos);
      aguaSobreSelo(agua, mapa, selo);
    }
    const deTerra = (): string[] => [...mf.bichos.values()].filter((b) => !['sapo', 'peixe', 'passaro', 'rato'].includes(b.esp)).map((b) => b.id).sort();
    const nuvens = deTerra();
    rodar(80, 0.55);
    rodar(30, 0);
    expect(poca).toBeGreaterThan(0.02);
    expect(erros).toEqual([]);
    expect(deTerra()).toEqual(nuvens);
  });
});

describe('r2_fauna-7 — o pássaro não pousa na água', () => {
  it.each(SEMENTES)('semente %i: assustado de qualquer lado na beira, pousa no seco ou numa copa', (semente) => {
    // Um rio de 8 m ao longo de z; sem copa por perto.
    const m: MundoMicro = { ...mata, copa: undefined, bioma: () => 'planicie', prof: (x) => (Math.abs(x) < 4 ? 0.4 : 0) };
    let voos = 0;
    for (let k = 0; k < 8; k++) {
      const mf = new Microfauna(semente);
      mf.refazer(6, k * 20, m, ctx());
      for (const b of [...mf.bichos.values()]) {
        if (b.esp !== 'passaro' || Math.abs(b.x) > 11) continue;
        const a = (k / 8) * Math.PI * 2;
        const j = parada({ x: b.x + Math.cos(a) * 1.5, z: b.z + Math.sin(a) * 1.5, movendo: true, escondida: false });
        mf.passo(DT, j, ctx(), m, null);
        if (b.estado !== 'fugindo') continue;
        voos++;
        for (let t = 0; t < 12 && mf.bichos.has(b.id); t += DT) {
          mf.passo(DT, parada({ x: j.x, z: j.z }), ctx(), m, null);
          if (!b.trajeto && b.poleiroY === null) expect(m.prof(b.x, b.z)).toBe(0);
        }
      }
    }
    expect(voos).toBeGreaterThan(2);
  });
});

describe('r2_fauna-6 — o pássaro no alto da copa', () => {
  it.each(SEMENTES)('semente %i: o bote do chão só pega o que está ao alcance do pulo', (semente) => {
    let noAlto = 0, noChao = 0, noGalho = 0;
    for (const poleiro of ['casa', 'galho', 'chao'] as const) {
      const mf = new Microfauna(semente);
      mf.refazer(0, 0, mata, ctx());
      mf.passo(DT, parada({ alcanceAlto: 1.3 }), ctx(), mata, null);
      for (const b of [...mf.bichos.values()]) {
        if (b.esp !== 'passaro' || b.poleiroY === null || b.trajeto || b.estado !== 'livre') continue;
        if (poleiro === 'chao') b.poleiroY = null;
        if (poleiro === 'galho') b.poleiroY = 0.6;
        const j = parada({ x: b.x, z: b.z, noAr: true, escondida: false, alcanceAlto: 1.3 });
        const mira = mf.alvoDoBote({ x: b.x - 1, z: b.z }, { x: 1, z: 0 }, 1.05, 0, ctx());
        const pegou = mf.passo(0.001, j, ctx(), mata, { x: b.x, z: b.z }).some((c) => c.id === b.id);
        expect(pegou).toBe(poleiro !== 'casa');
        if (poleiro === 'casa') {
          noAlto++;
          expect(mira?.x === b.x && mira.z === b.z).toBe(false);
        } else if (poleiro === 'chao') noChao++;
        else noGalho++;
      }
    }
    expect(Math.min(noAlto, noChao, noGalho)).toBeGreaterThan(0);
  });

  it.each(SEMENTES)('semente %i: em voo, pega-se quem está baixo; no alto do arco, não', (semente) => {
    let alto = 0, baixo = 0;
    for (const quando of [0.02, 0.5]) {
      const mf = new Microfauna(semente), m = { ...mata, copa: undefined };
      mf.refazer(0, 0, m, ctx());
      for (const b of [...mf.bichos.values()].filter((q) => q.esp === 'passaro')) {
        const j = parada({ x: b.x + 1.5, z: b.z, movendo: true, escondida: false, alcanceAlto: 1.3 });
        mf.passo(0.001, j, ctx(), m, null);
        if (!b.trajeto) continue;
        mf.passo(b.trajeto.dur * quando, parada({ ...j, noAr: true }), ctx(), m, null);
        const pegou = mf.passo(0.0001, parada({ x: b.x, z: b.z, noAr: true, alcanceAlto: 1.3 }), ctx(), m, { x: b.x, z: b.z }).some((c) => c.id === b.id);
        expect(pegou).toBe(b.voo <= 1.3);
        if (pegou) baixo++;
        else alto++;
      }
    }
    expect(Math.min(alto, baixo)).toBeGreaterThan(0);
  });
});

/** O ângulo em volta de y das instâncias desenhadas. */
const giros = (malha: THREE.InstancedMesh): number[] => Array.from({ length: malha.count }, (_, i) => {
  const a = malha.instanceMatrix.array;
  return Math.atan2(-a[i * 16 + 2], a[i * 16]);
});

describe('r2_fauna-8 — o rato que volta para casa', () => {
  it.each(SEMENTES)('semente %i: vira aos poucos a cada passinho', (semente) => {
    const cena = new THREE.Scene(), v = criarMicrofaunaView(cena, semente);
    // Um lugar sem bicho nenhum, com um rato só, para saber de quem é a instância.
    const m: MundoMicroView = { ...mata, copa: undefined, prof: () => 5, altura: () => 0 };
    const outro = new Microfauna(semente);
    outro.refazer(0, 0, mata, ctx());
    const rato: Bicho = { ...[...outro.bichos.values()].find((b) => b.esp === 'rato')!, teste: true };
    v.sim.bichos.set(rato.id, rato);
    const malha = cena.getObjectByName('microfauna-formas') as THREE.InstancedMesh;
    Object.assign(rato, { casaX: 2, casaZ: 3, x: 5, z: 3.4, fora: true, confiaS: 99, pausaS: 0, passo: null, rumo: 0, alfa: 1, saindo: false, abrigo: false });
    let ant: number | null = null, pior = 0, andou = 0;
    for (let t = 0; t < 40; t += 1 / 60) {
      const x = rato.x, z = rato.z;
      v.quadro(1 / 60, parada({ x: -8 }), ctx(), m, null);
      andou += Math.hypot(rato.x - x, rato.z - z);
      expect(malha.count).toBe(1);
      const g = giros(malha)[0];
      if (ant !== null) pior = Math.max(pior, Math.abs(Math.atan2(Math.sin(g - ant), Math.cos(g - ant))));
      ant = g;
    }
    expect(andou).toBeGreaterThan(2);
    // (menos de 25° num quadro: o maior giro possível, meia-volta, leva vários)
    expect((pior * 180) / Math.PI).toBeLessThan(25);
  });
});

describe('r3_enchente-2 — o sapo na cheia', () => {
  it('fora de cratera, o que se vê na cheia é a lâmina; sem cheia, o nível do mapa', () => {
    let cheia = 0;
    const m = consultasComSelos({
      prof: () => 0.3, borda: () => 1, junco: () => null, lama: () => 0, altura: (x) => x * 0.01, leito: () => -1,
      lamina: (x) => (x > 50 ? null : 0.2 + cheia), cheia: () => cheia,
    }, () => [], () => []);
    expect(m.altura(5, 0)).toBeCloseTo(0.05, 9);
    cheia = 0.15;
    expect(m.altura(5, 0)).toBeCloseTo(0.35, 9);
    // (o seco segue no chão)
    expect(m.altura(60, 0)).toBeCloseTo(0.6, 9);
  });

  it.each(SEMENTES)('semente %i: parado, ele sobe com a água, e o que se vê fica sobre ela', (semente) => {
    let cheia = 0;
    const m: MundoMicroView = {
      ...consultasComSelos({
        prof: (x) => (x > 1 ? 0.1 + cheia : 0), borda: (x) => x - 1, junco: () => null, lama: (x) => (x > -3 && x < 1 ? 0.6 : 0),
        altura: () => 0, leito: () => -0.1, lamina: () => cheia, cheia: () => cheia,
      }, () => [], () => []), bioma: () => 'planicie', cheia: () => cheia,
    };
    const cena = new THREE.Scene(), v = criarMicrofaunaView(cena, semente);

    const formas = (): number[] => {
      const malha = cena.getObjectByName('microfauna-formas') as THREE.InstancedMesh;
      return Array.from({ length: malha.count }, (_, i) => malha.instanceMatrix.array[i * 16 + 13]);
    };
    // Numa margem comprida, o trecho desta semente que tem sapo.
    let z = 0, sapos: Bicho[] = [];
    for (; !sapos.length && z < 400; z += 20) {
      v.sim.refazer(-6, z, m, ctx({ noite: true }));
      sapos = [...v.sim.bichos.values()].filter((b) => b.esp === 'sapo' && b.estado === 'livre' && Math.hypot(b.x + 6, b.z - z) < 15);
    }
    z -= 20;
    expect(sapos.length).toBeGreaterThan(0);
    for (const id of [...v.sim.bichos.keys()]) if (!sapos.some((b) => b.id === id)) v.sim.bichos.delete(id);
    // (o anel não se relê nestes dois quadros: só os sapos)
    (v.sim as unknown as { refazS: number }).refazS = 9;
    v.quadro(0.001, parada({ x: -6, z }), ctx({ noite: true }), m, null);
    const antes = Math.min(...formas());
    cheia = 0.15;
    v.quadro(0.001, parada({ x: -6, z }), ctx({ noite: true }), m, null);
    expect(Math.min(...formas()) - antes).toBeCloseTo(0.15, 3);
  });
});
