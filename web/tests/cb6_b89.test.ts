import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import aguaJson from '../../dados/agua.json';
import fogoJson from '../../dados/fogo.json';
import perigoJson from '../../dados/perigo.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarFogoView } from '../src/fogo_view';
import { UNIFORMES_QUEIMA_CHAO } from '../src/queima_chao';
import { aguaSobreSelo, alturaDoLeito, campoAguaDaJanela, gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { consultasComSelos } from '../src/sim/agua_editada';
import { Cacadores, type Cacador, type ConsultasCacador, type DefsCacadores, type JogadorCacador } from '../src/sim/cacadores';
import { colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula, type AmbienteFogo } from '../src/sim/fogo';
import { aplicarSeloAoFogo, fogoDaJanela } from '../src/sim/fogo_janela';
import { escolherFuga, mapaDeFuga, mapearFuga } from '../src/sim/fuga_peixe';
import { Gestos } from '../src/sim/gestos';
import { juncoMaisPerto, pesDeJunco } from '../src/sim/mapa/abrigo_junco';
import { cartoesDaBeira } from '../src/sim/mapa/beira_plantas';
import { SELO_RELEVO, aplicarEdicoes, crateras, fundoDeCratera, recusaEdicao, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { juncosDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { DEFS_MICRO, Microfauna, defsPeixeRio, type ContextoMicro, type MundoMicro } from '../src/sim/microfauna';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import type { DefsPerigo } from '../src/sim/perigo';
import { Rng } from '../src/sim/rng';
import { lerVida, serializarVida, type VidaSalva } from '../src/sim/salvar_vida';
import { Tempo } from '../src/sim/tempo';
import calendarioJson from '../../dados/calendario.json';
import { JANELAS_4_SEMENTES } from './apoio/janelas_flora';

/** CB6 — os achados da revisão do dia (B89). */

const PX = 32, DT = 1 / 60;
const campo = (): Mundo => Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 50 }, () => ','.repeat(50)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
const novoCorpo = (s: number): Corpo => { const c = new Corpo(acoesJson as unknown as Defs); c.rng = new Rng(s); c.pos = { x: 10 * PX, y: 10 * PX }; c._autoEspera = 1e9; return c; };

describe('a vida com o relógio antes do ano 0', () => {
  const vida = (relogioS: number): VidaSalva => ({
    versao: 1, posicao: null, relogioS,
    sobrevivencia: { necessidades: { fome: 1, sede: 1, sono: 1, vida: 1 }, ciclo: { idadeDias: 60 }, afinidade: 0.5, recusas: {}, dormindo: false, molhado: 0 },
  } as unknown as VidaSalva);

  it.each([-1, -86400 * 3.5, -86400 * 500])('%d s: a versão antiga guardada no aparelho a aceita, na mesma hora do ano, e a de hoje lê o valor certo', (s) => {
    const texto = serializarVida(vida(s));
    const bruto = JSON.parse(texto) as { relogioS: number };
    // A 0.1.397 e as anteriores apagam a vida com relógio que não seja um número de zero para cima.
    expect(bruto.relogioS).toBeGreaterThanOrEqual(0);
    const em = (segundos: number) => { const e = new Tempo(calendarioJson as never, { segundos }).estado(); return [e.estacao, e.diaDaEstacao, Math.round(e.hora * 60)]; };
    expect(em(bruto.relogioS)).toEqual(em(s));
    expect(lerVida(texto).vida!.relogioS).toBe(s);
  });

  it('o relógio de zero para cima, e o negativo gravado sem o campo novo, ficam como estão', () => {
    expect(JSON.parse(serializarVida(vida(5)))).toEqual(vida(5));
    expect(lerVida(JSON.stringify(vida(-77))).vida!.relogioS).toBe(-77);
    for (const lixo of ['x', null, 0, 9]) expect(lerVida(JSON.stringify({ ...vida(5), relogioAntesS: lixo })).vida!.relogioS).toBe(5);
  });
});

describe('o junco que a cratera arrancou', () => {
  const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };
  it.each([42, 7, 5, 9001])('semente %i: nenhum peixe foge para ele, e o de pé ao lado segue valendo', (s) => {
    const [ox, oz] = origemDoSelo(s);
    const pes = pesDeJunco(cartoesDaBeira(juncosDaBeiraDoRelevo(ox + 20, oz + 20, ox + 60, oz + 60, s)));
    let fugas = 0, noJunco = 0, vizinhos = 0;
    for (const pe of pes.filter((_, i) => i % Math.max(1, Math.floor(pes.length / 3)) === 0)) {
      const mapa = gerarJanela(ox, oz, s), agua = campoAguaDaJanela(mapa, aguaJson), selos: EdicaoRelevo[] = [];
      const idx = (x: number, z: number): number => { const q = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(q) ? agua.indice(q) : -1; };
      const prof = (x: number, z: number): number => { const i = idx(x, z); return i < 0 ? 0 : agua.agua[i]; };
      const m: MundoMicro = {
        ...consultasComSelos({
          prof, borda: (x, z) => aguaComBordaEm(x, z, s).borda, junco: (x, z, r, vale) => juncoMaisPerto(x, z, r, s, vale), lama: () => 0,
          altura: (x, z) => alturaVisivel(mapa, x, z), leito: (x, z) => alturaDoLeito(mapa, x, z),
          lamina: (x, z) => { const i = idx(x, z); return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null; },
        }, () => selos, () => crateras(selos)), bioma: () => 'planicie',
      };
      const selo: EdicaoRelevo = { x: pe.x, z: pe.z, ...SELO_RELEVO.cratera };
      if (recusaEdicao([], selo, () => false)) continue;
      selos.push(selo);
      aplicarEdicoes(mapa.relevo!, selos);
      aguaSobreSelo(agua, mapa, selo);
      for (let t = 0; t < 30; t += 1 / 30) agua.passo(1 / 30);
      const crs = crateras(selos), arrancado = (p: { x: number; z: number }): boolean => fundoDeCratera(crs, p.x, p.z);
      // Do fundo, o pé mais perto é o primeiro que ficou de pé e que tem água por perto.
      const j = m.junco(pe.x, pe.z, 6);
      if (j) { vizinhos++; expect(arrancado(j)).toBe(false); }
      const mf = new Microfauna(s), cel = DEFS_MICRO.populacao.celula_m, D = defsPeixeRio();
      for (let i = Math.floor((pe.x - 10) / cel); i * cel < pe.x + 10; i++) for (let k = Math.floor((pe.z - 10) / cel); k * cel < pe.z + 10; k++) {
        const p = mf.daCelula(i, k, m, ctx).find((b) => b.esp === 'peixe');
        if (!p) continue;
        const mp = mapaDeFuga(p.casaX, p.casaZ, D);
        for (const _ of mapearFuga(mp, m, D)) { /* lê tudo */ }
        for (const a of [0, 1.57, 3.14, 4.71]) {
          const f = escolherFuga(mp, m, p, { x: p.casaX + 2.8 * Math.cos(a), z: p.casaZ + 2.8 * Math.sin(a) }, p.fase, D, D.esconde_m);
          fugas++;
          if (f.onde === 'junco' && arrancado(f.rota[f.rota.length - 1])) noJunco++;
        }
      }
    }
    expect(fugas).toBeGreaterThan(8);
    expect(noJunco).toBe(0);
    expect(vizinhos).toBeGreaterThan(0);
  });
});

describe('dois caçadores juntos', () => {
  const D = perigoJson.cacadores as unknown as DefsCacadores, P = (perigoJson as unknown as DefsPerigo).predador;
  const Q: ConsultasCacador = { livre: () => true, queimando: () => false, mata: () => 1, agua: () => true };
  const jog = (o: Partial<JogadorCacador> = {}): JogadorCacador => ({ x: 0, z: 0, noAr: false, escondido: false, dieta: 'onivora', comida: null, ...o });
  /** Os dois com a zona em cima dela; o segundo golpe cai `depois` s do primeiro. */
  function danos(semente: number, depois: number): number[] {
    const cs = new Cacadores(D, P, semente), c = novoCorpo(semente), m = campo(), out: number[] = [];
    cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
    for (const [k, esp] of (['carnivoro', 'herbivoro'] as const).entries()) {
      cs.trazer(esp, jog(), Q, 7);
      const ataque = { tipo: 'mordida', linha: false, x0: 0, z0: 0, x1: 0, z1: 0, raio: 1.5, t: 0, prep: 0.1 + k * depois, emboscada: false, dano: 0.2, empurra: 1 };
      Object.assign(cs.bichos[esp]!, { x: 1 - 2 * k, z: 0, ataque } as unknown as Partial<Cacador>);
    }
    for (let t = 0; t < 0.2 + depois; t += DT) {
      const r = cs.passo(DT, 1, jog({ invencivel: c.invencivel() }), Q);
      if (r.dano) out.push(r.dano);
      if (r.golpe) c.levarGolpe({ x: 1, y: 0 }, 10, 0.1);
      c.passo(DT, m, []);
    }
    return out;
  }
  it.each([1, 2, 3, 4])('semente %i: o segundo golpe só tira vida depois do instante em que ela não pode ser atingida', (s) => {
    const espera = acoesJson.reacao.invencivel_s;
    expect(danos(s, 0)).toEqual([0.2]);
    expect(danos(s, espera * 0.4)).toEqual([0.2]);
    expect(danos(s, espera + 0.1)).toEqual([0.2, 0.2]);
  });
});

describe('a copa queimada no aterro', () => {
  const SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 };
  it.each(JANELAS_4_SEMENTES)('fica queimada, passa a troca de janela e volta aos poucos com a rebrota (%i, %i, %i)', (s, x, z) => {
    const mapa = gerarJanela(x, z, s), veg = gerarVegetacaoDaJanela(mapa), novo = (e: EdicaoRelevo[] = []): Fogo => fogoDaJanela(mapa, veg, e, fogoJson as never);
    const f = novo();
    const cel = (a: { x: number; z: number }) => ({ x: Math.floor(a.x) - x, y: Math.floor(a.z) - z });
    const sos = veg.arvores.filter((a) => a.x > x + 12 && a.x < x + 68 && a.z > z + 12 && a.z < z + 68 && f.carga.arvore[f.indice(cel(a))] > 0
      && !veg.arvores.some((b) => b !== a && cel(b).x === cel(a).x && cel(b).y === cel(a).y));
    const malha = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2).translate(0, 4, 0), new THREE.MeshBasicMaterial(), sos.length);
    malha.name = 'flora:copa';
    malha.userData = { tipo: 'copa' };
    sos.forEach((a, i) => { malha.setMatrixAt(i, new THREE.Matrix4().setPosition(a.x, 0, a.z)); malha.setColorAt(i, new THREE.Color(1, 1, 1)); });
    const view = criarFogoView(new THREE.Group().add(malha)), ver = (g: Fogo): void => view.atualizar(g, 1, 1, { x, z }, () => 0);
    const copa = (i: number): number => malha.instanceMatrix.array[i * 16 + 5];
    let provadas = 0, selo: EdicaoRelevo | null = null, alvo = -1;
    for (let i = 0; i < sos.length && provadas < 5; i += 7) {
      const a = sos[i];
      if (!f.acender(cel(a), SECO)) continue;
      for (let t = 0; t < 60; t += 0.1) f.passo(0.1, SECO);
      ver(f);
      if (copa(i) > 0.05) continue;
      const e: EdicaoRelevo = { x: a.x + 1, z: a.z, raio: 3, altura: 0.8 };
      aplicarSeloAoFogo(f, e, [e]);
      ver(f);
      expect(copa(i)).toBeLessThan(0.05);
      // O chão novo é terra limpa: sem a marca da queimada e sem pegar fogo.
      expect(f.estado(cel(a))).toBe('viva');
      expect(f.acender(cel(a), SECO)).toBe(false);
      if (!selo) { selo = e; alvo = i; }
      provadas++;
    }
    expect(provadas).toBeGreaterThan(2);
    const g = novo([selo!]);
    g.copiarSobreposicaoDe(f, 0, 0);
    ver(g);
    expect(copa(alvo)).toBeLessThan(0.05);
    const alturas = [copa(alvo)];
    for (let k = 0; k < 400 && alturas[alturas.length - 1] < 1; k++) {
      g.passo(0.1, { ...SECO, crescimento: 1, dias: 0.1 });
      ver(g);
      alturas.push(copa(alvo));
    }
    expect(alturas[alturas.length - 1]).toBe(1);
    for (let k = 1; k < alturas.length; k++) expect(alturas[k] - alturas[k - 1]).toBeLessThan(0.2);
  });
});

it.each([42, 7, 5, 9001])('aterro em cima da queimada: a moita segue queimada e volta com a rebrota, e a mancha some (semente %i)', (s) => {
  const f = new Fogo(13, 13, [s % 50, 3], s, fogoJson as never), SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 };
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) f.definirCelula({ x, y }, fichaDaCelula('floresta', null, true, fogoJson as never));
  f.acender({ x: 6, y: 6 }, SECO);
  for (let t = 0; t < 60; t += 0.1) f.passo(0.1, SECO);
  const view = criarFogoView(new THREE.Group()), ver = (): void => view.atualizar(f, 0, 1, { x: 0, z: 0 }, () => 0);
  const i = 6 * 13 + 6, marca = (): number => (UNIFORMES_QUEIMA_CHAO.tQueimaChao.value.image.data as Uint8Array)[i * 4 + 3];
  ver();
  expect([f.arbustoQueimado(i), f.capimQueimado(i), marca()]).toEqual([1, 1, 255]);
  const e: EdicaoRelevo = { x: f.origem[0] + 6.5, z: f.origem[1] + 6.5, raio: 2, altura: 0.8 };
  aplicarSeloAoFogo(f, e, [e]);
  ver();
  expect([f.arbustoQueimado(i), f.capimQueimado(i), marca()]).toEqual([1, 1, 0]);
  for (let t = 0; t < 60; t += 0.1) f.passo(0.1, { ...SECO, crescimento: 1, dias: 0.2 });
  expect([f.arbustoQueimado(i), f.capimQueimado(i), f.nAtivos]).toEqual([0, 0, 0]);
  // Na cratera a planta sai de vez.
  const c: EdicaoRelevo = { ...e, altura: -0.8 };
  aplicarSeloAoFogo(f, c, [c]);
  expect(f.carga.arbusto[i]).toBe(0);
});

it('a árvore na beira da cratera fica de pé e guarda a copa queimada', () => {
  const f = new Fogo(13, 13, [0, 0], 42, fogoJson as never), SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 };
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) f.definirCelula({ x, y }, fichaDaCelula('floresta', 'arvore', true, fogoJson as never));
  f.acender({ x: 6, y: 6 }, SECO);
  for (let t = 0; t < 90; t += 0.1) f.passo(0.1, SECO);
  const e: EdicaoRelevo = { x: 6.5, z: 6.5, ...SELO_RELEVO.cratera }, crs = crateras([e]);
  aplicarSeloAoFogo(f, e, [e]);
  let beira = 0;
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
    const fundo = [[0, 0], [1, 0], [0, 1], [1, 1]].filter(([i, k]) => fundoDeCratera(crs, x + i, y + k)).length;
    if (!fundoDeCratera(crs, x + 0.5, y + 0.5) || fundo === 4) continue;
    expect(f.carga.arvore[y * 13 + x]).toBeGreaterThan(0);
    beira++;
  }
  expect(beira).toBeGreaterThan(0);
});

it('o jogo diz aos caçadores quando ela está invencível, e soltar o dedo parado não corta a ida sozinha', () => {
  const fonte = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  expect(fonte('main.ts')).toContain('invencivel: corpo.invencivel()');
  expect(fonte('perigo_view.ts')).toMatch(/const jc = \{[^}]*invencivel: j\.invencivel/);
  expect(fonte('main.ts')).toMatch(/=== TRACO_JA_ANDADO;[^}]*if \(feito\) continue;\s*corpo\.finalizarRota/);
});

describe('o corpo', () => {
  it('quem apaga no meio da carga do tiro não atira ao acordar', () => {
    const m = campo(), c = novoCorpo(1);
    const alvo = [{ id: 'bicho:x', tipo: 'inimigo', pos: { x: 14 * PX, y: 10 * PX }, raio: 10, travavel: true }] as never;
    c.marcaId = 'bicho:x';
    c.comandar({ acao: 'tiro', alvo: c.pos, pontos: [] } as never, m, alvo);
    for (let t = 0; t < 0.2; t += DT) c.passo(DT, m, alvo);
    expect(c.carregando()).toBe(true);
    c.bloqueio.quieta = true;
    for (let t = 0; t < 1; t += DT) c.passo(DT, m, alvo);
    expect(c.carregando()).toBe(false);
    c.bloqueio.quieta = false;
    for (let t = 0; t < 1; t += DT) c.passo(DT, m, alvo);
    expect(c.efeitos).toEqual([]);
  });

  it.each([0.3, 0.6])('o traço que acaba em cima de um tronco caído de %d m para junto do fim dele', (altura) => {
    let longe = 0, n = 0;
    for (const lado of [-0.25, -0.1, 0, 0.1]) for (const ang of [-1.2, -0.8, -0.4, -0.1, 0.1, 0.4, 0.8, 1.2]) for (const u of [0.25, 0.5, 0.75]) {
      const m = campo(), c = novoCorpo(++n), y0 = 20 - 5 * u, fim = { x: (20 + lado) * PX, y: 20 * PX };
      colisoresDe(m).definir('arvores', []);
      colisoresDe(m).definir('flora', [{ tipo: 'tronco', a: { x: 20 * PX, y: y0 * PX }, b: { x: 20 * PX, y: (y0 + 5) * PX }, raio: altura / 2 * PX, altura }]);
      const de = { x: fim.x - Math.cos(ang) * 5 * PX, y: fim.y - Math.sin(ang) * 5 * PX };
      c.pos = { ...de };
      c.tracar(Array.from({ length: 40 }, (_, i) => ({ x: de.x + (fim.x - de.x) * i / 39, y: de.y + (fim.y - de.y) * i / 39 })), m, true, []);
      for (let t = 0; t < 10 && (c.emRota() || c.emInercia()); t += DT) c.passo(DT, m, []);
      expect(c.emRota()).toBe(false);
      if (Math.hypot(c.pos.x - fim.x, c.pos.y - fim.y) > PX) longe++;
    }
    expect(longe).toBe(0);
  });

  it.each([1, 2, 3, 4, 5, 6])('com o dedo parado no fim do traço, a ida sozinha chega; mexendo o dedo, o traço volta a valer (semente %i)', (s) => {
    const m = campo(), c = novoCorpo(s), solta = novoCorpo(s), r = new Rng(s);
    const fim = { x: (16 + r.range(0, 4)) * PX, y: (10 + r.range(-3, 3)) * PX };
    const pts = Array.from({ length: 41 }, (_, i) => ({ x: 10 * PX + (fim.x - 10 * PX) * i / 40, y: 10 * PX + (fim.y - 10 * PX) * i / 40 }));
    let ini = true;
    const andar = (seg: number): void => { for (let t = 0; t < seg; t += DT) { for (const q of ini ? [c, solta] : [c]) q.tracar(pts, m, ini, []); ini = false; for (const q of [c, solta]) q.passo(DT, m, []); } };
    andar(12);
    expect(c.emRota()).toBe(false);
    const a = r.range(0, Math.PI * 2), comida = { x: fim.x + Math.cos(a) * 3 * PX, y: fim.y + Math.sin(a) * 3 * PX };
    for (const q of [c, solta]) q.comandar({ acao: 'mover', alvo: comida, pontos: [comida] } as never, m, []);
    andar(8);
    // Acaba onde acabaria com o dedo fora da tela.
    expect(c.pos).toEqual(solta.pos);
    expect(c.emRota()).toBe(false);
    // O dedo anda mais 4 m: só o pedaço novo vale.
    const passo = r.next() < 0.5 ? -1 : 1;
    for (let k = 1; k <= 20; k++) pts.push({ x: fim.x, y: fim.y + passo * k * 0.2 * PX });
    andar(8);
    expect(Math.hypot(c.pos.x - fim.x, c.pos.y - (fim.y + passo * 4 * PX))).toBeLessThan(1.5 * PX);
  });
});

describe('a câmera lenta do traço', () => {
  it.each([1, 2, 3, 4])('o dedo parado que treme até 1 px não a segura; desenhar devagar, sim (semente %i)', (s) => {
    const g = new Gestos(), r = new Rng(s);
    let t = 1000, y = 500;
    const mover = (x: number, z: number): boolean => { t += 16; g.mover(1, { x, y: z }, t); g.tick(t); return g.planejando(); };
    g.iniciar(1, { x: 100, y }, t);
    for (let k = 0; k < 40; k++) mover(100, y -= 3);
    // 50 e 18 px/s: devagar, mas desenhando.
    for (const passo of [0.8, 0.29]) for (let k = 0; k < 60; k++) expect(mover(100, y -= passo)).toBe(true);
    let presos = 0;
    for (let k = 0; k < 120; k++) if (mover(100 + r.range(-1, 1), y + r.range(-1, 1)) && k > 30) presos++;
    expect(presos).toBe(0);
    expect(g.desenhando()).toBe(true);
  });

  it('o tremor conta de onde o dedo parou, em todo toque: a câmera lenta que soltou não volta sozinha', () => {
    const g = new Gestos();
    let t = 1000;
    for (let toque = 0; toque < 3; toque++) {
      let y = 500;
      const mover = (z: number): boolean => { t += 16; g.mover(1, { x: 100, y: z }, t); g.tick(t); return g.planejando(); };
      g.iniciar(1, { x: 100, y }, t);
      for (let k = 0; k < 40; k++) mover(y -= 4);
      // O fim do traço quase completa mais um passo do limite do tremor.
      y -= 2.8;
      let soltou = false;
      for (let k = 0; k < 60; k++) {
        const lenta = mover(y + (k % 2 ? 0.5 : -0.5) * (soltou ? 1 : 0));
        if (soltou) expect({ toque, k, lenta }).toEqual({ toque, k, lenta: false });
        soltou ||= !lenta;
      }
      expect(soltou).toBe(true);
      g.soltar(1, { x: 100, y }, t);
      t += 2000;
    }
  });
});
