import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { velocidadeCorrenteza } from '../src/sim/agua_fluidez';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { bordaDaGrade, consultasComSelos } from '../src/sim/agua_editada';
import { Microfauna, beiraDoSapo, habitatEm, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, trechoSolto, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { crescerDaGramaNaArea } from '../src/sim/mapa/grama_chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { CenarioVivo, REVER_MANCHAS_S, type MundoCena } from '../src/sim/cenario_vivo';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';

const ctx: ContextoMicro = { estacao: 0, noite: true, dias: 0, come: () => false, comFome: false };
const PASSO = 1 / 15;

/** A janela em volta do selo da semente, com as consultas que o jogo dá aos bichos. */
function cena(semente: number) {
  const [ox, oz] = origemDoSelo(semente);
  const mapa = gerarJanela(ox, oz, semente);
  const agua = campoAguaDaJanela(mapa, aguaJson);
  const selos: EdicaoRelevo[] = [];
  const prof = (x: number, z: number): number => {
    const c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0;
  };
  const lamina = (x: number, z: number): number | null => {
    const c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    const i = agua.dentro(c) ? agua.indice(c) : -1;
    return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null;
  };
  const areas = new Map<string, ReturnType<typeof crescerDaGramaNaArea>>();
  const grama = (x: number, z: number): number => {
    const x0 = Math.floor(x / 32) * 32, z0 = Math.floor(z / 32) * 32, chave = `${x0}:${z0}`;
    if (!areas.has(chave)) areas.set(chave, crescerDaGramaNaArea(x0, z0, 32, 32, semente));
    return areas.get(chave)!.crescer(x, z);
  };
  const m: MundoMicroView = {
    ...consultasComSelos({
      prof,
      borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
      junco: (x, z, raio, vale) => juncoMaisPerto(x, z, raio, semente, vale),
      lama: (x, z) => (grama(x, z) < 0.44 ? 0.5 : 0),
      altura: (x, z) => alturaVisivel(mapa, x, z),
      leito: (x, z) => alturaDoLeito(mapa, x, z),
      lamina,
    }, () => selos, () => crateras(selos)),
    bioma: () => 'planicie',
    corrente: (x: number, z: number) => {
      const a = aguaComBordaEm(x, z, semente).agua;
      if (!a || a.tipo !== 'rio') return null;
      const l = Math.hypot(a.direcao.x, a.direcao.y);
      return l < 1e-6 ? null : { x: a.direcao.x / l, z: a.direcao.y / l, v: velocidadeCorrenteza(a.declive, 'rio') * (a.corrente ?? 1) };
    },
  };
  return { mapa, agua, prof, m, selos, lamina };
}

/** Um mapa sem água, junco nem margem aberta. */
const SEM_MAPA = { borda: () => -Infinity, junco: () => null, lama: () => 0, altura: () => 0, leito: () => 0, lamina: () => null };
/** Um selo que solta tudo em volta da origem, sem cavar. */
const SOLTO: EdicaoRelevo = { x: 0, z: 0, raio: 40, altura: 0 };

type Cena = ReturnType<typeof cena>;
const bichosDaAgua = (mf: Microfauna): Bicho[] => [...mf.bichos.values()].filter((b) => b.esp === 'sapo' || b.esp === 'peixe');

/** O sapo tem água à vista a até 3 m (e não está no fundo dela); o peixe está na água. */
function noLugar(c: Cena, b: Bicho): boolean {
  if (b.esp === 'peixe') return c.prof(b.casaX, b.casaZ) > 0.03;
  if (c.prof(b.casaX, b.casaZ) > 0.45) return false;
  for (let r = 0; r <= 3; r += 0.5) for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    if (c.prof(b.casaX + Math.cos(a) * r, b.casaZ + Math.sin(a) * r) > 0.03) return true;
  }
  return false;
}

/** Os lugares da janela com sapo ou peixe, longe da borda dela. */
function lugares(c: Cena, semente: number): Bicho[] {
  const mf = new Microfauna(semente), out: Bicho[] = [];
  const [ox, oz] = c.mapa.origem;
  for (let i = Math.ceil((ox + 16) / 5); i < (ox + c.mapa.largura - 16) / 5; i++) {
    for (let k = Math.ceil((oz + 16) / 5); k < (oz + c.mapa.altura - 16) / 5; k++) {
      out.push(...mf.daCelula(i, k, c.m, ctx).filter((b) => (b.esp === 'sapo' || b.esp === 'peixe') && b.id.endsWith(':0')));
    }
  }
  return out;
}

/** O jogo parado a 9 m do lugar por `s` segundos, com a água escorrendo. */
function jogar(c: Cena, mf: Microfauna, em: { x: number; z: number }, s: number): void {
  const j: JogadorMicro = { x: em.x + 9, z: em.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
  for (let t = 0; t < s; t += PASSO) {
    c.agua.passo(PASSO);
    mf.passo(PASSO, j, ctx, c.m, null);
  }
}

describe('B63 — a cratera ou o aterro muda a água, e os bichos dela vão junto', () => {
  const soma = { fora: 0, novos: 0 };
  it.each([42, 7, 1234, 5, 9001])('semente %i: nenhum sapo ou peixe fica no lugar que secou ou afundou', (semente) => {
    const alvos = lugares(cena(semente), semente);
    expect(alvos.length).toBeGreaterThan(0);
    for (const b of alvos.filter((_, n) => n % Math.ceil(alvos.length / 4) === 0)) {
      for (const tipo of ['cratera', 'aterro'] as const) {
        const c = cena(semente);
        const mf = new Microfauna(semente);
        jogar(c, mf, { x: b.casaX, z: b.casaZ }, 2);
        const secoAntes = (x: number, z: number): boolean => aguaComBordaEm(x, z, semente).borda < 0;
        // Dois selos: a cratera na margem enche com o rio; o aterro a seca.
        for (let n = 0; n < 2; n++) {
          // (o segundo, 2 m para o lado mais seco: a cratera abre água onde não havia)
          const lado = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => ({ x: b.casaX + 2 * n * Math.cos(q * Math.PI / 4), z: b.casaZ + 2 * n * Math.sin(q * Math.PI / 4) }))
            .sort((p, q) => Math.max(-9, aguaComBordaEm(p.x, p.z, semente).borda) - Math.max(-9, aguaComBordaEm(q.x, q.z, semente).borda))[0];
          const selo: EdicaoRelevo = { ...lado, ...SELO_RELEVO[tipo] };
          c.selos.push(selo);
          aplicarEdicoes(c.mapa.relevo!, c.selos);
          aguaSobreSelo(c.agua, c.mapa, selo);
        }
        soma.fora += bichosDaAgua(mf).length;
        jogar(c, mf, { x: b.casaX, z: b.casaZ }, 45);
        const errados = bichosDaAgua(mf).filter((q) => !noLugar(c, q)).map((q) => `${tipo} ${q.id} em ${q.casaX.toFixed(1)}, ${q.casaZ.toFixed(1)}`);
        expect(errados).toEqual([]);
        // Nenhum peixe dentro do chão: na encosta do aterro a célula é molhada, mas o ponto não.
        for (const q of bichosDaAgua(mf)) {
          if (q.esp !== 'peixe' || !trechoSolto(c.selos, q.casaX, q.casaZ)) continue;
          expect(c.lamina(q.casaX, q.casaZ)! - alturaDoLeito(c.mapa, q.casaX, q.casaZ)).toBeGreaterThan(0.04);
        }
        const novos = bichosDaAgua(mf).filter((q) => q.esp === 'peixe' && secoAntes(q.casaX, q.casaZ));
        soma.novos += novos.length;
        // Desenhado na lâmina que se vê, não no fundo da cratera.
        for (const q of novos) expect(c.m.altura(q.casaX, q.casaZ)).toBeCloseTo(c.lamina(q.casaX, q.casaZ)!, 6);
      }
    }
  });

  it('a cratera cheia é água de peixe e de sapo; a água da grade que seca deixa de ser', () => {
    // Um lago de grade de 5 m de raio aberto no meio do campo.
    let cheia = true;
    const selo = { x: 0, z: 0, raio: 5, altura: -1.2 };
    const mapa = { ...SEM_MAPA, prof: (x: number, z: number) => (cheia && Math.hypot(x, z) < 2.4 ? 0.3 : 0) };
    const m: MundoMicro = { ...consultasComSelos(mapa, () => [selo], () => [selo]), bioma: () => 'planicie' };
    expect(habitatEm(m, 0, 0)).toBe('raso');
    expect(habitatEm({ ...m, borda: mapa.borda }, 0, 0)).toBe('beira');
    expect(bordaDaGrade(mapa.prof, 0, 0)).toBeGreaterThan(1);
    const vistos = { sapo: 0, peixe: 0 };
    for (let semente = 1; semente <= 60; semente++) {
      cheia = true;
      const mf = new Microfauna(semente);
      mf.refazer(0, 0, m, ctx);
      for (const b of bichosDaAgua(mf)) vistos[b.esp as 'sapo' | 'peixe']++;
      cheia = false;
      // (à vista: o sapo procura a água, não acha e se apaga)
      const j: JogadorMicro = { x: 0, z: 9, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
      for (let t = 0; t < 12; t += PASSO) mf.passo(PASSO, j, ctx, m, null);
      expect(bichosDaAgua(mf)).toEqual([]);
    }
    expect(vistos.sapo).toBeGreaterThan(0);
    expect(vistos.peixe).toBeGreaterThan(0);
  });

  it('o peixe do rio que muda de leito aparece no leito novo', () => {
    let meio = 1.2;
    const prof = (_x: number, z: number): number => (Math.abs(z - meio) < 0.8 ? 0.25 : 0);
    const m: MundoMicro = {
      ...consultasComSelos({ ...SEM_MAPA, prof }, () => [SOLTO], () => []), bioma: () => 'planicie', corrente: () => ({ x: 1, z: 0, v: 1 }),
    };
    let mudaram = 0;
    for (let semente = 1; semente <= 20; semente++) {
      meio = 1.2;
      const mf = new Microfauna(semente);
      mf.refazer(0, 0, m, ctx);
      const antes = new Set([...mf.bichos.values()].filter((b) => b.esp === 'peixe').map((b) => b.id));
      meio = 3.8;
      mf.refazer(0, 0, m, ctx);
      for (const b of mf.bichos.values()) {
        if (b.esp !== 'peixe') continue;
        expect(prof(b.casaX, b.casaZ)).toBeGreaterThan(0.03);
        if (antes.has(b.id)) mudaram++;
      }
    }
    expect(mudaram).toBeGreaterThan(3);
  });

  it('o junco do lado que secou deixa de ser esconderijo do peixe', () => {
    let seco = false;
    const J = { x: 1.6, z: 0 };
    const prof = (x: number): number => (seco && x > 0 ? 0 : 0.3);
    const m: MundoMicro = {
      ...consultasComSelos({
        ...SEM_MAPA, prof, junco: (x, z, raio, vale) => (Math.hypot(J.x - x, J.z - z) <= raio && vale!(J) ? J : null),
      }, () => [SOLTO], () => []), bioma: () => 'planicie',
    };
    const j: JogadorMicro = { x: -6, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
    let usavam = 0;
    for (let semente = 1; semente <= 40; semente++) {
      seco = false;
      const mf = new Microfauna(semente);
      const rodar = (): void => { for (let t = 0; t < 4; t += PASSO) mf.passo(PASSO, j, ctx, m, null); };
      /** Quantos peixes assustados agora fogem para o junco. */
      const noJunco = (): number => {
        for (const b of mf.bichos.values()) if (b.esp === 'peixe') mf.abalo({ tipo: 'pouso', x: b.x - 0.5, z: b.z }, j, ctx, m, []);
        return [...mf.bichos.values()].filter((b) => b.esp === 'peixe' && b.casaX < 0 && b.refX === J.x && b.refZ === J.z).length;
      };
      rodar();
      usavam += noJunco();
      seco = true;
      rodar();
      expect(noJunco()).toBe(0);
      // Quem estava a caminho parou antes do seco (fora do trecho solto a água de verdade não seca).
      for (const b of mf.bichos.values()) if (b.esp === 'peixe' && m.aguaMudou!(b.x, b.z, 0)) expect(b.x).toBeLessThanOrEqual(0);
    }
    expect(usavam).toBeGreaterThan(0);
  });

  it('na beira íngreme da cratera, o sapo fica no raso, não no fundo', () => {
    // Margem em x = 1; do lado da célula (z > 0) a água é funda, do outro é rasa.
    const m: MundoMicro = {
      ...consultasComSelos({ ...SEM_MAPA, prof: (x, z) => (x > 1 ? 0 : z > 0 ? 0.6 : 0.2) }, () => [SOLTO], () => []), bioma: () => 'planicie',
    };
    const s = beiraDoSapo(m, 0.5, 3, { x: 0.5, z: 0 });
    expect(m.prof(s.x, s.z)).toBeCloseTo(0.2, 6);
  });

  it('o cenário vivo relê os lugares dele: a libélula deixa a água que secou', () => {
    let cheia = true;
    const m: MundoCena = {
      ...consultasComSelos({ ...SEM_MAPA, prof: () => (cheia ? 0.3 : 0) }, () => [SOLTO], () => []), bioma: () => 'planicie', tronco: () => null,
    };
    let havia = 0;
    for (let semente = 1; semente <= 10; semente++) {
      cheia = true;
      const cv = new CenarioVivo(semente);
      const libelulas = (): number => {
        cv.refazer(0, 0, m, { posicao: 1, noite: false });
        return [...cv.seres.values()].filter((s) => s.esp === 'libelula').length;
      };
      havia += libelulas();
      cheia = false;
      libelulas();
      for (let t = 0; t < 5; t += PASSO) cv.passo(PASSO, { x: 0, z: 9, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true }, { posicao: 1, noite: false }, m);
      expect(libelulas()).toBe(0);
    }
    expect(havia).toBeGreaterThan(0);
  });

  it('o peixe parado sobe com a água da cratera', () => {
    let nivel = 0.2;
    const m: MundoMicroView = {
      ...consultasComSelos({ ...SEM_MAPA, prof: () => 0.3, lamina: () => nivel }, () => [SOLTO], () => []), bioma: () => 'planicie',
    };
    const cenaView = new THREE.Scene();
    const v = criarMicrofaunaView(cenaView, 42);
    const malha = cenaView.getObjectByName('microfauna-agua') as THREE.InstancedMesh;
    const j: JogadorMicro = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
    const maisAlto = (): number => {
      for (let t = 0; t < 4; t += PASSO) v.quadro(PASSO, j, ctx, m, null);
      expect(malha.count).toBeGreaterThan(0);
      return Math.max(...Array.from({ length: malha.count }, (_, i) => malha.instanceMatrix.array[i * 16 + 13]));
    };
    const antes = maisAlto();
    nivel = 0.7;
    expect(maisAlto() - antes).toBeCloseTo(0.5, 1);
  });

  it('longe de cratera e aterro nada é relido, só a água na casa do rato e do pássaro do chão (a cheia)', () => {
    let lidos = 0;
    const m: MundoMicro = { prof: () => { lidos++; return 0; }, bioma: () => 'planicie', junco: () => null, aguaMudou: () => false };
    const mf = new Microfauna(42);
    mf.refazer(0, 0, m, ctx);
    const antes = lidos, daTerra = [...mf.bichos.values()].filter((b) => b.esp === 'rato' || b.esp === 'passaro').length;
    expect(daTerra).toBeGreaterThan(0);
    mf.refazer(0, 0, m, ctx);
    expect(lidos - antes).toBe(daTerra);
  });

  it.each([42, 7, 1234, 5, 9001])('semente %i: com a água assentada, os bichos são os de quem lê o lugar agora', (semente) => {
    const alvos = lugares(cena(semente), semente);
    for (const b of alvos.filter((_, n) => n % Math.ceil(alvos.length / 6) === 0)) {
      for (const tipo of ['cratera', 'aterro'] as const) {
        const c = cena(semente), mf = new Microfauna(semente), em = { x: b.casaX, z: b.casaZ };
        jogar(c, mf, em, 1);
        c.selos.push({ ...em, ...SELO_RELEVO[tipo] });
        aplicarEdicoes(c.mapa.relevo!, c.selos);
        aguaSobreSelo(c.agua, c.mapa, c.selos[0]);
        jogar(c, mf, em, 45);
        const nova = new Microfauna(semente);
        const ids = (q: Microfauna): string[] => {
          q.refazer(em.x, em.z, c.m, ctx);
          // Quem já está indo embora (o lugar secou agora) não é mais do lugar.
          return bichosDaAgua(q).filter((o) => !o.saindo).map((o) => o.id).sort();
        };
        expect(ids(mf)).toEqual(ids(nova));
      }
    }
  });

  it('houve bichos na água mexida, e a água nova ganhou peixe', () => {
    expect(soma.fora).toBeGreaterThan(20);
    expect(soma.novos).toBeGreaterThan(0);
  });
});

describe('DS18 — a mancha de flor acompanha a água da cratera com ela parada', () => {
  const j: JogadorMicro = { x: 0.5, z: 0.5, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false };
  const c18 = { posicao: 1.5, noite: false } as never;
  const nadaMolhado = (cv: CenarioVivo, prof: (x: number, z: number) => number): number => cv.plantas.filter((p) => prof(p.x, p.z) > 0.03).length;
  it('a cena leva o relevo editado às manchas', () => {
    let agua = false;
    const m = { ...SEM_MAPA, prof: () => (agua ? 0.4 : 0), bioma: () => 'planicie', aguaMudou: () => agua, tronco: () => null, grama: () => 1 } as unknown as MundoCenaView;
    const raiz = new THREE.Scene();
    const v = criarCenarioVivoView(raiz, 42);
    const rasteira = raiz.getObjectByName('cenario-rasteira') as THREE.InstancedMesh;
    const rodar = (): number => { for (let q = 0; q < 120; q++) v.quadro(1 / 30, j, c18, m, []); return rasteira.count; };
    expect(rodar()).toBeGreaterThan(0);
    agua = true;
    v.chaoMudou({ x: 0, z: 0, raio: 4 });
    expect(rodar()).toBe(0);
  });

  it.each([42, 7, 1234, 5, 9001])('semente %i: a água sobe aos poucos, e nenhuma planta fica dentro dela', (semente) => {
    let raio = 0, solto = false;
    const prof = (x: number, z: number): number => (Math.hypot(x, z) < raio ? 0.4 : 0);
    const m = { ...SEM_MAPA, prof, bioma: () => 'planicie', aguaMudou: () => solto, tronco: () => null } as unknown as MundoCena;
    const cv = new CenarioVivo(semente);
    const jogar18 = (s: number): void => { for (let t = 0; t < s; t += 0.25) cv.passo(0.25, j, c18, m); };
    jogar18(3);
    const antes = cv.versaoPlantas;
    expect(cv.plantas.length).toBeGreaterThan(20);
    jogar18(5);
    expect(cv.versaoPlantas).toBe(antes);
    solto = true;
    cv.relevoMudou();
    for (raio = 2; raio <= 14; raio += 3) jogar18(3);
    raio = 14;
    jogar18(3);
    expect(cv.versaoPlantas).toBeGreaterThan(antes);
    expect(nadaMolhado(cv, prof)).toBe(0);
    // Água parada: a lista não muda e o desenho não refaz.
    const depois = cv.versaoPlantas;
    jogar18(REVER_MANCHAS_S);
    expect(cv.versaoPlantas).toBe(depois);
  });
});
