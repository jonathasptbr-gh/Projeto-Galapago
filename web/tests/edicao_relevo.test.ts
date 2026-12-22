import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../../dados/terrenos.json';
import aguaJson from '../../dados/agua.json';
import { alturaEm, chaoDaCelula, indiceNivel } from '../src/sim/niveis';
import { gerarJanela } from '../src/sim/mapa/janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import {
  MAX_DELTA_RELEVO,
  SELO_RELEVO,
  aplicarEdicoes,
  celulasDoSelo,
  chunksDoSelo,
  contribuicao,
  crateras,
  criarCraterasMemo,
  deltaEm,
  edicoesTocamChunk,
  fundoDeCratera,
  recusaEdicao,
  type CampoEditavel,
  type EdicaoRelevo,
} from '../src/sim/mapa/edicao_relevo';
import { VERSAO_GERADOR, criarSave, parseSave, serializarSave, validarSave } from '../src/sim/mapa/save';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import {
  aguaSobreSelo,
  alturaDoPonto,
  campoAguaDaJanela,
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
  type CenaJanela,
} from '../src/mundo_chunks';

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;

afterEach(() => vi.restoreAllMocks());

/**
 * Um ponto de terra seca no miolo da janela, longe de água fixa. A busca é
 * pela regra (célula seca e `recusaEdicao`); o resultado fica em memória por
 * janela e tipo, porque gerar a janela só para achar o ponto custa ~1 s e
 * vários casos pedem o mesmo (B9).
 */
const selosAchados = new Map<string, EdicaoRelevo>();
function seloEmTerra(origem: [number, number], tipo: 'cratera' | 'aterro', semente = SEMENTE): EdicaoRelevo {
  const chave = `${origem[0]},${origem[1]},${tipo},${semente}`;
  const achado = selosAchados.get(chave);
  if (achado) return { ...achado };
  const selo = buscarSeloEmTerra(origem, tipo, semente);
  selosAchados.set(chave, selo);
  return { ...selo };
}
function buscarSeloEmTerra(origem: [number, number], tipo: 'cratera' | 'aterro', semente: number): EdicaoRelevo {
  const mapa = gerarJanela(origem[0], origem[1], semente);
  for (let z = 30; z < 50; z++) {
    for (let x = 30; x < 50; x++) {
      const selo = { x: origem[0] + x + 0.5, z: origem[1] + z + 0.5, ...SELO_RELEVO[tipo] };
      const seco = (wx: number, wz: number): boolean =>
        mapa.celulas[wz - origem[1]]?.[wx - origem[0]] === '~';
      if (!recusaEdicao([], selo, seco)) return selo;
    }
  }
  throw new Error('sem terra seca no miolo');
}

describe('T6 — selos do relevo (puro)', () => {
  it('cratera desce e aterro sobe no centro; nada muda fora do raio', () => {
    const c: EdicaoRelevo = { x: 10, z: 20, raio: 3, altura: -0.8 };
    expect(contribuicao(c, 10, 20)).toBeCloseTo(-0.8, 10);
    expect(contribuicao(c, 13, 20)).toBe(0);
    expect(contribuicao(c, 10, 23.5)).toBe(0);
    expect(contribuicao({ ...c, altura: 0.8 }, 10, 20)).toBeCloseTo(0.8, 10);
    // Sino: cai monotonicamente do centro para a borda.
    expect(Math.abs(contribuicao(c, 11, 20))).toBeLessThan(0.8);
    expect(Math.abs(contribuicao(c, 12, 20))).toBeLessThan(Math.abs(contribuicao(c, 11, 20)));
  });

  it('aplicar é incremental e idempotente: selo a selo = todos de uma vez, byte a byte', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const a = gerarJanela(ox, oz, SEMENTE).relevo as CampoEditavel;
    const b = gerarJanela(ox, oz, SEMENTE).relevo as CampoEditavel;
    const selos: EdicaoRelevo[] = [
      { x: ox + 40.3, z: oz + 40.7, raio: 3, altura: -0.8 },
      { x: ox + 41.1, z: oz + 39.2, raio: 3, altura: 0.8 },
      { x: ox + 38, z: oz + 42, raio: 2, altura: -0.5 },
    ];
    expect(aplicarEdicoes(a, selos)).toBe(3);
    const lista: EdicaoRelevo[] = [];
    for (const s of selos) {
      lista.push(s);
      aplicarEdicoes(b, lista);
    }
    expect(aplicarEdicoes(b, lista)).toBe(0);
    expect(a.edicoes).toBe(3);
    expect(Array.from(b.base)).toEqual(Array.from(a.base));
  });

  it('janela editada, chunk avulso e chunk copiado da janela dão os MESMOS vértices; a emenda continua exata', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    // Selo em cima da divisa de dois chunks.
    const cx = ox / 16 + 2, cz = oz / 16 + 2;
    const selo: EdicaoRelevo = { x: (cx + 1) * 16 - 0.3, z: cz * 16 + 7.6, raio: 3, altura: -0.8 };
    const mapa = gerarJanela(ox, oz, SEMENTE);
    aplicarEdicoes(mapa.relevo!, [selo]);
    expect(chunksDoSelo(selo)).toEqual(expect.arrayContaining([[cx, cz], [cx + 1, cz]]));
    for (const [qx, qz] of [[cx, cz], [cx + 1, cz]] as const) {
      const avulso = gerarChunkRelevo(qx, qz, SEMENTE, { edicoes: [selo] });
      const copiado = gerarChunkRelevo(qx, qz, SEMENTE, { fonte: mapa.relevo });
      expect(Array.from(avulso.campo.base)).toEqual(Array.from(copiado.campo.base));
      expect(Array.from(avulso.normais)).toEqual(Array.from(copiado.normais));
      expect((copiado.campo as CampoEditavel).edicoes).toBe(1);
    }
    const a = gerarChunkRelevo(cx, cz, SEMENTE, { edicoes: [selo] });
    const b = gerarChunkRelevo(cx + 1, cz, SEMENTE, { edicoes: [selo] });
    for (let j = -1; j <= 33; j++) {
      expect(a.campo.base[indiceNivel(a.campo, 32, j)]).toBe(b.campo.base[indiceNivel(b.campo, 0, j)]);
    }
    // A cratera de fato está lá: o chão desceu ~0,8 no centro.
    const sem = gerarJanela(ox, oz, SEMENTE).relevo!;
    expect(alturaEm(mapa.relevo!, selo.x, selo.z) - alturaEm(sem, selo.x, selo.z)).toBeCloseTo(-0.8, 1);
  });

  it('a Mundo lê o campo editado: o chão sob a cratera desce sem refazer nada', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const mapa = gerarJanela(ox, oz, SEMENTE);
    const vegetacao = gerarVegetacaoDaJanela(mapa);
    const mundo = mundoDaJanela(mapa, TERRENOS, vegetacao);
    const selo = seloEmTerra([ox, oz], 'cratera');
    const pos = { x: (selo.x - ox) * 32, y: (selo.z - oz) * 32 };
    const antes = mundo.alturaEm(pos);
    aplicarEdicoes(mapa.relevo!, [selo]);
    expect(mundo.alturaEm(pos)).toBeCloseTo(antes - 0.8, 1);
  });

  it('cratera abaixo do nível do mar em terra não vira mar: a altura visível é o fundo', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const mapa = gerarJanela(ox, oz, SEMENTE);
    let selo: EdicaoRelevo | null = null;
    // Terra baixa (chão < 0,28 + 1,6): crateras empilhadas descem abaixo do mar.
    for (let z = 20; z < 60 && !selo; z++) for (let x = 20; x < 60 && !selo; x++) {
      const s = { x: ox + x + 0.5, z: oz + z + 0.5, raio: 3, altura: -0.8 };
      const agua = (wx: number, wz: number): boolean => mapa.celulas[wz - oz]?.[wx - ox] === '~';
      if (alturaEm(mapa.relevo!, s.x, s.z) < 1.7 && !recusaEdicao([], s, agua)) selo = s;
    }
    expect(selo).not.toBeNull();
    aplicarEdicoes(mapa.relevo!, [selo!, selo!]);
    const chao = alturaEm(mapa.relevo!, selo!.x, selo!.z);
    expect(chao).toBeLessThan(0.28);
    expect(alturaDoPonto(mapa, selo!.x, selo!.z)).toBe(chao);
  });

  it('recusa selo inválido, perto da água fixa, empilhado demais e além do teto', () => {
    const nada = (): boolean => false;
    const s: EdicaoRelevo = { x: 0.5, z: 0.5, raio: 3, altura: -0.8 };
    expect(recusaEdicao([], s, nada)).toBeNull();
    expect(recusaEdicao([], { ...s, raio: 0 }, nada)).toBe('selo inválido');
    expect(recusaEdicao([], { ...s, altura: Number.NaN }, nada)).toBe('selo inválido');
    expect(recusaEdicao([], s, (x, z) => x === 2 && z === 0)).toBe('perto da água fixa');
    expect(recusaEdicao([s], s, nada)).toBeNull();
    expect(recusaEdicao([s, s], s, nada)).toBe('o chão já foi mexido demais aqui');
    expect(Math.abs(deltaEm([s, s], 0.5, 0.5))).toBeLessThanOrEqual(MAX_DELTA_RELEVO);
    // Cratera e aterro se anulam: o teto é do delta somado, não da contagem.
    expect(recusaEdicao([s, { ...s, altura: 0.8 }, s], s, nada)).toBeNull();
    const muitos = Array.from({ length: 256 }, (_, i) => ({ ...s, x: i * 10 }));
    expect(recusaEdicao(muitos, { ...s, x: -50 }, nada)).toBe('limite de edições');
  });

  it('a memória das crateras não refaz a lista sem selo novo e nunca perde um', () => {
    const atuais = criarCraterasMemo();
    const lista: EdicaoRelevo[] = [];
    for (const tipo of ['cratera', 'aterro', 'cratera'] as const) {
      lista.push({ x: lista.length * 9, z: 1, ...SELO_RELEVO[tipo] });
      expect(atuais(lista)).toEqual(crateras(lista));
      expect(atuais(lista)).toBe(atuais(lista));
    }
    // Outra lista do mesmo tamanho (outra sessão).
    const outra = lista.map((e) => ({ ...e, z: 30 }));
    expect(atuais(outra)).toEqual(crateras(outra));
  });

  it('células e chunks do selo: o disco inteiro, nada além dele', () => {
    const s: EdicaoRelevo = { x: 16.5, z: 8.5, raio: 3, altura: -0.8 };
    const celulas = celulasDoSelo(s);
    expect(celulas).toContainEqual([16, 8]);
    expect(celulas).toContainEqual([13, 8]);
    expect(celulas).not.toContainEqual([12, 8]);
    expect(celulas).not.toContainEqual([13, 5]);
    expect(chunksDoSelo(s).sort()).toEqual([[0, 0], [1, 0]]);
    expect(edicoesTocamChunk([s], 0, 1, 0)).toBe(true);
    expect(edicoesTocamChunk([s], 1, 1, 0)).toBe(false);
    expect(edicoesTocamChunk([s], 0, 3, 3)).toBe(false);
  });
});

describe('T6 — água, troca de janela e save', () => {
  it('a água de grade escorre para dentro da cratera e fica lá', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const mapa = gerarJanela(ox, oz, SEMENTE);
    const agua = campoAguaDaJanela(mapa, aguaJson);
    const selo = seloEmTerra([ox, oz], 'cratera');
    aplicarEdicoes(mapa.relevo!, [selo]);
    expect(aguaSobreSelo(agua, mapa, selo)).toBeGreaterThan(20);
    const centro = { x: Math.floor(selo.x) - ox, y: Math.floor(selo.z) - oz };
    expect(agua.chao[agua.indice(centro)]).toBeCloseTo(
      chaoDaCelula(mapa.relevo!, Math.floor(selo.x), Math.floor(selo.z), 'media'),
      5,
    );
    // Um balde na borda da cratera: a água desce para o fundo.
    const borda = { x: centro.x + 2, y: centro.y };
    agua.adicionarAgua(borda, 3, 1);
    for (let i = 0; i < 300; i++) agua.passo(1 / 30);
    expect(agua.campo(centro).agua).toBeGreaterThan(agua.campo(borda).agua);
    expect(agua.campo(centro).agua).toBeGreaterThan(0.05);
  });

  it('o aterro empurra para fora a água que já estava parada ali', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const mapa = gerarJanela(ox, oz, SEMENTE);
    const agua = campoAguaDaJanela(mapa, aguaJson);
    const selo = seloEmTerra([ox, oz], 'aterro');
    const centro = { x: Math.floor(selo.x) - ox, y: Math.floor(selo.z) - oz };
    agua.definirAgua(centro, 0.2);
    for (let i = 0; i < 5; i++) agua.passo(1 / 30);
    const antes = agua.campo(centro).agua;
    aplicarEdicoes(mapa.relevo!, [selo]);
    aguaSobreSelo(agua, mapa, selo);
    for (let i = 0; i < 120; i++) agua.passo(1 / 30);
    expect(agua.campo(centro).agua).toBeLessThan(antes * 0.5);
  });

  it('a janela seguinte (preparo do Worker) traz a cratera no mesmo lugar, com o mesmo chão', () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const atual = gerarJanela(ox, oz, SEMENTE);
    const selo = seloEmTerra([ox, oz], 'cratera');
    aplicarEdicoes(atual.relevo!, [selo]);
    // A janela 16 células a leste ainda contém o selo (x + 16 dentro dela).
    // A grama só é preparada nos chunks que o selo alcança (o caso olha só
    // eles); a janela inteira de grama custava ~6 s a mais (B9).
    const prox = prepararJanela(ox + 16, oz, SEMENTE, chunksDoSelo(selo), [selo]);
    expect((prox.mapa.relevo as CampoEditavel).edicoes).toBe(1);
    expect(prox.mapa.edicoesGrama).toBe(1);
    for (const [dx, dz] of [[0, 0], [1, 0.5], [-1.5, 1], [2.5, -0.5]]) {
      const x = selo.x + dx, z = selo.z + dz;
      expect(alturaEm(prox.mapa.relevo!, x, z)).toBe(alturaEm(atual.relevo!, x, z));
    }
    // A grama do preparo: o fundo da cratera fica sem ela (vira terra) e a da
    // encosta é plantada no chão editado (nada flutua sobre a cratera).
    // Sem selo, só o relevo da mesma janela importa: nenhum chunk de grama.
    const sem = prepararJanela(ox + 16, oz, SEMENTE, []);
    const [scx, scz] = [Math.floor(selo.x / 16), Math.floor(selo.z / 16)];
    const g = prox.gramaChunks.find((c) => c.cx === scx && c.cz === scz)!;
    let encosta = 0;
    for (const [m, n] of [[g.lote.matrizesCartoes, g.lote.cartoes], [g.lote.matrizesTufos, g.lote.tufos]] as const) {
      for (let i = 0; i < n; i++) {
        const x = m[i * 16 + 12], y = m[i * 16 + 13], z = m[i * 16 + 14];
        expect(fundoDeCratera([selo], x, z)).toBe(false);
        if (Math.hypot(x - selo.x, z - selo.z) >= selo.raio * 0.85) continue;
        encosta++;
        expect(y).toBeLessThan(alturaEm(sem.mapa.relevo!, x, z));
      }
    }
    expect(encosta).toBeGreaterThan(0);
  });

  it('o save guarda os selos na ordem e devolve o mesmo chão; save antigo (v1) segue válido', () => {
    const selos: EdicaoRelevo[] = [
      { x: 120.25, z: -40.5, raio: 3, altura: -0.8 },
      { x: 121, z: -39, raio: 3, altura: 0.8 },
    ];
    const lido = parseSave(serializarSave(criarSave(SEMENTE, [1, 2], {}, VERSAO_GERADOR, selos)));
    expect(lido.relevo).toEqual(selos);
    const a = gerarChunkRelevo(7, -3, SEMENTE, { edicoes: selos });
    const b = gerarChunkRelevo(7, -3, SEMENTE, { edicoes: lido.relevo });
    expect(Array.from(b.campo.base)).toEqual(Array.from(a.campo.base));
    expect(validarSave({ versao: 1, gerador: 1, semente: 3, posicao: [0, 0], edits: {} })).toEqual([]);
    expect(validarSave({ ...lido, relevo: [{ x: 0, z: 0, raio: -1, altura: 1 }] })).not.toEqual([]);
    expect(validarSave({ ...lido, relevo: [{ x: 0, z: 0, raio: 3, altura: 9 }] })).not.toEqual([]);
    expect(validarSave({ ...lido, relevo: {} })).not.toEqual([]);
  });
});

describe('T6 — cena: só o chunk sujo é refeito, e a cratera sobrevive à troca', () => {
  async function cenaEm(
    origem: [number, number],
    edicoes: () => readonly EdicaoRelevo[],
  ): Promise<{ cena: CenaJanela; scene: THREE.Scene }> {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline no teste'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const root = new THREE.Group();
    vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
      wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
      foot: 0,
    });
    const mapa = gerarJanela(origem[0], origem[1], SEMENTE);
    aplicarEdicoes(mapa.relevo!, edicoes());
    const vegetacao = gerarVegetacaoDaJanela(mapa);
    const mundo = mundoDaJanela(mapa, TERRENOS, vegetacao);
    const scene = new THREE.Scene();
    const cena = await construirCenaJanela(scene, mapa, mundo, {
      inicio: mundo.centro(celulaInicial(mapa, mundo, SEMENTE)),
      edicoes,
    });
    return { cena, scene };
  }

  const terreno = (cena: CenaJanela, cx: number, cz: number): number[] => {
    const grupo = cena.grupoConteudo.getObjectByName(`chunk:${cx},${cz}`);
    const malha = grupo?.getObjectByName('terreno_gerado') as THREE.Mesh | undefined;
    if (!malha) throw new Error(`sem terreno no chunk ${cx},${cz}`);
    return Array.from(malha.geometry.getAttribute('position').array as Float32Array);
  };

  /**
   * A cena editada ao vivo: monta a janela sem selo, põe a cratera e refaz só
   * os chunks sujos. Montar uma cena custa ~7 s; os dois casos abaixo (troca de
   * janela e boot com o save) comparam com o MESMO chão editado, então ela é
   * montada uma vez e guardada (B9: antes, um caso só com as duas cenas, 18 s
   * dos 20 s). Qualquer caso pode rodar sozinho: quem chegar primeiro monta.
   */
  interface Editada {
    cena: CenaJanela; scene: THREE.Scene; selo: EdicaoRelevo; edicoes: EdicaoRelevo[];
    sujos: Array<[number, number]>; antesObjs: unknown[]; antes: number[][]; refeitos: number; depois: number[][];
    noTiro: number[][]; pendentesNoTiro: number; objsNoTiro: unknown[]; trocadosNoPrimeiro: number;
  }
  let editada: Promise<Editada> | null = null;
  function cenaEditada(): Promise<Editada> {
    editada ??= (async () => {
      const [ox, oz] = origemDoSelo(SEMENTE);
      const selo = seloEmTerra([ox, oz], 'cratera');
      const edicoes: EdicaoRelevo[] = [];
      const { cena, scene } = await cenaEm([ox, oz], () => edicoes);
      const sujos = chunksDoSelo(selo);
      const antesObjs = [...cena.conteudoAtual!.chunks];
      const antes = sujos.map(([cx, cz]) => terreno(cena, cx, cz));
      edicoes.push(selo);
      aplicarEdicoes(cena.conteudoAtual!.mapa.relevo!, edicoes);
      const refeitos = cena.refazerChunks(sujos);
      // M-L9: o quadro do tiro só enfileira — a cena ainda mostra o chão velho.
      const noTiro = sujos.map(([cx, cz]) => terreno(cena, cx, cz));
      const pendentesNoTiro = sujos.filter(([cx, cz]) => cena.refeitoPendente(cx, cz)).length;
      const objsNoTiro = [...cena.conteudoAtual!.chunks];
      // Um quadro com orçamento 0 anda um job só: ainda nada trocado.
      const trocadosNoPrimeiro = cena.processarRefeitos(0);
      while (cena.refeitosPendentes > 0) cena.processarRefeitos(Infinity);
      const depois = sujos.map(([cx, cz]) => terreno(cena, cx, cz));
      return {
        cena, scene, selo, edicoes, sujos, antesObjs, antes, refeitos, depois,
        noTiro, pendentesNoTiro, objsNoTiro, trocadosNoPrimeiro,
      };
    })();
    return editada;
  }
  afterAll(async () => {
    if (!editada) return;
    const { cena, scene } = await editada;
    cena.conteudoAtual?.dispose();
    scene.clear();
  });

  // L16: montar e editar a cena (~9 s) e trocar de janela num caso só
  // passava de 10 s; a troca é o caso seguinte, sobre a mesma cena.
  it('editar refaz só os chunks alcançados', async () => {
    const { cena, sujos, antesObjs, antes, refeitos, depois } = await cenaEditada();
    expect(refeitos).toBe(sujos.length);
    const agora = cena.conteudoAtual!.chunks;
    // Só os sujos são objetos novos; os outros 25 − n continuam os mesmos.
    const trocados = agora.filter((c) => !antesObjs.includes(c));
    expect(trocados.map((c) => [c.cx, c.cz]).sort()).toEqual([...sujos].sort());
    expect(cena.grupoConteudo.getObjectByName('chunks')!.children).toHaveLength(25);
    expect(depois).not.toEqual(antes);
  });

  it('M-L9: o quadro do tiro não monta chunk; a troca vem nos quadros seguintes', async () => {
    const { cena, sujos, antesObjs, antes, noTiro, pendentesNoTiro, objsNoTiro, trocadosNoPrimeiro } =
      await cenaEditada();
    // No tiro: todos os sujos na fila, a cena com os mesmos objetos e o chão de antes.
    expect(pendentesNoTiro).toBe(sujos.length);
    expect(objsNoTiro).toEqual(antesObjs);
    expect(noTiro).toEqual(antes);
    // Orçamento 0 = um job: um chunk tem 8, então nenhum troca no primeiro quadro.
    expect(trocadosNoPrimeiro).toBe(0);
    expect(cena.refeitosPendentes).toBe(0);
  });

  it('a janela seguinte mostra a mesma cratera da edição', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena, edicoes, sujos, depois } = await cenaEditada();
    // A janela 16 células a leste (campo novo, editado como o `main` faz):
    // os chunks sujos que continuam vêm do cache, já com a cratera.
    const prox = gerarJanela(ox + 16, oz, SEMENTE);
    aplicarEdicoes(prox.relevo!, edicoes);
    const veg = gerarVegetacaoDaJanela(prox);
    cena.atualizar(prox, mundoDaJanela(prox, TERRENOS, veg), veg);
    sujos.forEach(([cx, cz], i) => expect(terreno(cena, cx, cz)).toEqual(depois[i]));
    cena.processarDescarte(Infinity);
  });

  it('B13: o chunk fora da janela atual que a janela em preparo usa é refeito com o campo dela', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena, edicoes } = await cenaEditada();
    // A janela em preparo 16 células a leste da atual: a coluna nova de chunks
    // fica fora do campo da atual e passa a ser usada (usos > 0).
    const atual = cena.conteudoAtual!.mapa.origem;
    const prox = gerarJanela(atual[0] + 16, atual[1], SEMENTE);
    aplicarEdicoes(prox.relevo!, edicoes);
    const veg = gerarVegetacaoDaJanela(prox);
    const prep = cena.preparar(prox, mundoDaJanela(prox, TERRENOS, veg), { vegetacao: veg, gramaChunks: [] });
    while (!prep.passo(Infinity)) { /* monta até o fim */ }
    const fora: [number, number] = [(atual[0] + 80) / 16, Math.floor(oz / 16) + 2];
    expect(ox).toBeLessThan(atual[0] + 80);
    // Sem a janela em preparo, o chunk em uso é pulado (o comportamento de antes).
    expect(cena.refazerChunks([fora])).toBe(0);
    expect(cena.chunksFaltando(prox.origem[0], prox.origem[1])).toEqual([]);
    expect(cena.refazerChunks([fora], [{ mapa: prox, vegetacao: veg }])).toBe(1);
    // M-L9: refeito de novo antes de ficar pronto, o primeiro sai da fila (um só pendente).
    expect(cena.refazerChunks([fora], [{ mapa: prox, vegetacao: veg }])).toBe(1);
    expect(cena.refeitosPendentes).toBe(1);
    const velho = prep.chunks.find((c) => c.cx === fora[0] && c.cz === fora[1])!;
    expect(cena.processarRefeitos(Infinity)).toBe(1);
    // A janela em preparo passou a usar o novo.
    expect(prep.chunks.find((c) => c.cx === fora[0] && c.cz === fora[1])).not.toBe(velho);
    // Continua guardado (a janela em preparo ainda o usa).
    expect(cena.chunksFaltando(prox.origem[0], prox.origem[1])).toEqual([]);
    cena.descartarConteudo(prep);
    cena.processarDescarte(Infinity);
  });

  it('um boot com o save mostra a mesma cratera da edição ao vivo', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { selo, sujos, depois } = await cenaEditada();
    vi.restoreAllMocks();
    // "Recarregar o jogo" com o save: a cena nasce com o selo e dá o mesmo chão.
    const b = await cenaEm([ox, oz], () => [selo]);
    try {
      sujos.forEach(([cx, cz], i) => expect(terreno(b.cena, cx, cz)).toEqual(depois[i]));
    } finally {
      b.cena.conteudoAtual?.dispose();
      b.scene.clear();
    }
  });
});
