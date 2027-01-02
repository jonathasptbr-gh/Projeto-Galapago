import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../../dados/terrenos.json';
import superficieJson from '../../dados/superficie.json';
import {
  GerenciadorJanela,
  deslizarJanela,
  direcaoMaisProxima,
  preverAproximacao,
} from '../src/sim/mapa/gerenciador';
import { LIMITE_COORDENADA, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import {
  DENSIDADE_ARVORES_JOGO,
  buffersDePreparo,
  prepararJanela,
} from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { alturaEm, lerGrama } from '../src/sim/vegetacao';
import { criarGrama } from './ferramentas/grama_janela';
import { criarChao } from '../src/chao_view';
import {
  campoAguaDaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
  superficieDaJanela,
} from '../src/mundo_chunks';
import type { Terrenos } from '../src/sim/mundo';
import { buffersDoLote } from '../src/sim/mapa/grama_chunk';
import { estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import { estilizarLote, instanciarGrama, prepararCamposGrama, semearCartoes } from './apoio/de_uma_vez';
import { margemDoCampo, relevoDoChunkNaJanela } from '../src/sim/mapa/margem_chunk';
import {
  geometriaAguaInterior,
  geometriaDaLamina,
  geometriaTerrenoRelevo,
  semearMargemDoChunk,
} from '../src/terreno_relevo_view';
import { geometriaAguaInteriorAntiga } from './referencia/agua_interior_antiga';

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);

/**
 * A janela do selo, preparada (caminho do Worker, ~7 s) e gerada (caminho
 * síncrono, ~1 s), uma vez por arquivo: os casos só LEEM estes dados (quem
 * transfere buffers clona antes). B9: antes, cada caso refazia os dois.
 */
let preparada: ReturnType<typeof prepararJanela> | null = null;
let gerada: ReturnType<typeof gerarJanela> | null = null;
const janelaPreparada = (): ReturnType<typeof prepararJanela> =>
  (preparada ??= prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE));
const janelaGerada = (): ReturnType<typeof gerarJanela> =>
  (gerada ??= gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE));

/**
 * PRÉ-CONSTRUÇÃO (2026-12-01) — o que dá para provar sem WebGL.
 *
 * O shift deixou de gerar tudo no quadro: a regra do streaming virou uma
 * função pura (`deslizarJanela`), o gerenciador sabe PREVER a janela seguinte
 * (`prever`, `aproximacao`) e aceitar um mapa já pronto (`aplicarPrevisto`).
 * O preparo puro (`prepararJanela`) e o lote de matrizes da grama
 * (`instanciarGrama`) são os mesmos que o Worker usa.
 */

describe('streaming — regra pura e previsão', () => {
  it('deslizarJanela é a mesma regra de atualizar, sem mutar nada', () => {
    const gerente = new GerenciadorJanela(0, 0);
    expect(deslizarJanela(0, 0, 5, 40)).toEqual({
      origemX: -TAMANHO_CHUNK,
      origemZ: 0,
      dx: -TAMANHO_CHUNK,
      dz: 0,
      mudou: true,
    });
    // A margem é exclusiva: 16 ainda está na borda, 15 desloca.
    expect(deslizarJanela(0, 0, 16, 40).mudou).toBe(false);
    expect(deslizarJanela(0, 0, 15, 40).mudou).toBe(true);
    // DO1: um salto longe vai direto à janela que tem o jogador (antes, de 8 em 8 chunks: uma espera por pulo),
    // e com ele no meio dela, venha de onde vier.
    expect(deslizarJanela(0, 0, -1000, -1000)).toMatchObject({
      dx: -65 * TAMANHO_CHUNK,
      dz: -65 * TAMANHO_CHUNK,
    });
    for (const [ox, oz] of [[0, 0], [-4000, 320], [1600, -2400], [-1040, 4800]]) {
      expect(deslizarJanela(ox, oz, -1000 - ox, 500 - oz, 24)).toMatchObject({ origemX: -1040, origemZ: 464 });
    }
    // Perto, a janela anda só até caber: os chunks que ficam se reaproveitam.
    expect(deslizarJanela(0, 0, 100, 40, 24)).toMatchObject({ origemX: 48, dz: 0 });
    expect(deslizarJanela(0, 0, Number.NaN, Number.NaN).mudou).toBe(false);
    expect(gerente.origem).toEqual([0, 0]);

    const antes = gerente.mapa;
    const prevista = gerente.prever(5, 40);
    expect(prevista.origemX).toBe(-TAMANHO_CHUNK);
    expect(gerente.origem).toEqual([0, 0]);
    expect(gerente.mapa).toBe(antes);

    expect(gerente.atualizar(5, 40)).toBe(true);
    expect(gerente.origem).toEqual([prevista.origemX, prevista.origemZ]);
    expect(gerente.deslocamento).toEqual([prevista.dx, prevista.dz]);
  });

  it('aplicarPrevisto aceita só a janela que a regra pede agora', () => {
    const gerente = new GerenciadorJanela(0, 0);
    // A regra pediria (16, 0) para este corpo; o mapa preparado é outro.
    expect(gerente.aplicarPrevisto(gerarJanela(-16, 0, gerente.semente), 75, 40)).toBe(false);
    expect(gerente.origem).toEqual([0, 0]);

    // Mapa certo: troca sem gerar de novo e reporta o deslocamento.
    const preparado = gerarJanela(16, 0, gerente.semente);
    expect(gerente.aplicarPrevisto(preparado, 75, 40)).toBe(true);
    expect(gerente.origem).toEqual([16, 0]);
    expect(gerente.deslocamento).toEqual([16, 0]);
    expect(gerente.mapa).toBe(preparado);

    // Sem cruzamento de borda, nem mapa certo é aceito.
    expect(gerente.aplicarPrevisto(preparado, 40, 40)).toBe(false);
  });

  it('rebasear com o deslocamento mantém o ponto de MUNDO (sem teleporte)', () => {
    const gerente = new GerenciadorJanela(0, 0);
    const corpo = { x: 2500, y: 1300 };
    const mundoAntes = { x: 2500 / 32, y: 1300 / 32 };
    gerente.aplicarPrevisto(gerarJanela(16, 0, gerente.semente), 75, 40);
    const depois = gerente.rebasear(corpo);
    const mundoDepois = {
      x: gerente.origem[0] + depois.x / 32,
      y: gerente.origem[1] + depois.y / 32,
    };
    expect(mundoDepois.x).toBeCloseTo(mundoAntes.x, 9);
    expect(mundoDepois.y).toBeCloseTo(mundoAntes.y, 9);
  });

  it('a aproximação prepara UM eixo, na direção em que o corpo anda', () => {
    // Andando para leste perto da borda leste.
    expect(preverAproximacao(0, 0, 46, 40, 24, 16, { x: 1, z: 0 })).toMatchObject({
      dx: TAMANHO_CHUNK,
      dz: 0,
    });
    // Andando para oeste perto da borda oeste.
    expect(preverAproximacao(0, 0, 34, 40, 24, 16, { x: -1, z: 0 })).toMatchObject({
      dx: -TAMANHO_CHUNK,
      dz: 0,
    });
    // Parado (sem direção) não aposta em borda nenhuma.
    expect(preverAproximacao(0, 0, 46, 70, 24, 16, { x: 0, z: 0 })).toEqual({
      origem: [0, 0],
      dx: 0,
      dz: 0,
    });
    // Andando para o sul perto da borda sul: só z.
    expect(preverAproximacao(0, 0, 40, 52, 24, 16, { x: 0, z: 1 })).toMatchObject({
      dx: 0,
      dz: TAMANHO_CHUNK,
    });
    // Andando na diagonal longe do canto: escolhe o eixo mais perto do
    // disparo (aqui, o leste), nunca os dois.
    const diagonal = preverAproximacao(0, 0, 50, 66, 24, 16, { x: 1, z: 1 });
    expect(diagonal.dx === 0 || diagonal.dz === 0).toBe(true);
    expect(diagonal.dx).toBe(TAMANHO_CHUNK);
  });

  it('a aproximação respeita a borda do mundo', () => {
    // Já na origem máxima: não há janela para leste.
    const max = 1024 - 80;
    expect(preverAproximacao(max, 0, 78, 40, 24, 16, { x: 1, z: 0 })).toMatchObject({
      dx: 0,
    });
  });
});

/**
 * DIREÇÃO PARA PARADO (2026-11-30): parado, a direção do último quadro é zero e
 * a pré-construção não começava. `direcaoMaisProxima` aponta o eixo cujo disparo
 * de borda está mais perto, com a mesma conta de `preverAproximacao` (células do
 * corpo até o disparo: 16 da borda).
 */
describe('streaming — direção para corpo parado', () => {
  it('parado a 20 células da borda leste aponta para leste', () => {
    // localX = 60 → o disparo leste fica a 80−16−60 = 4 células; o oeste, a 44.
    expect(direcaoMaisProxima(0, 0, 60, 40)).toEqual({ x: 1, z: 0 });
  });

  it('parado no miolo não aponta para lado nenhum', () => {
    // (40, 40) é o centro exato de 80×80: os quatro disparos ficam a 24 células,
    // então não há "mais perto" — o empate devolve o vetor zero.
    expect(direcaoMaisProxima(0, 0, 40, 40)).toEqual({ x: 0, z: 0 });
    // E nenhum eixo entra no alcance quando a antecedência é menor que 24.
    expect(direcaoMaisProxima(0, 0, 40, 40, 16, 20)).toEqual({ x: 0, z: 0 });
  });

  it('parado a 20 células da borda sul aponta para o sul', () => {
    // localZ = 60 → o disparo sul fica a 80−16−60 = 4 células.
    expect(direcaoMaisProxima(0, 0, 40, 60)).toEqual({ x: 0, z: 1 });
  });

  it('no limite de sanidade não aponta para fora (o mundo não tem borda)', () => {
    // ORIGEM_MINIMA = -LIMITE_COORDENADA e ORIGEM_MAXIMA = LIMITE - 80 (campo.ts).
    const min = -LIMITE_COORDENADA;
    const max = LIMITE_COORDENADA - 80;
    // A antiga borda de 1024 não bloqueia mais: o leste continua aberto.
    expect(direcaoMaisProxima(1024 - 80, 0, 64, 20)).toEqual({ x: 1, z: 0 });
    // O corpo está EXATAMENTE no disparo leste (distância 0), mas a origem já
    // está no teto: não existe janela para leste, então o vetor não vai para lá.
    expect(direcaoMaisProxima(max, 0, 64, 20)).toEqual({ x: 0, z: -1 });
    // O mesmo no oeste, com o corpo no disparo oeste e a origem no piso.
    expect(direcaoMaisProxima(min, 0, 16, 20)).toEqual({ x: 0, z: -1 });
    // Nenhum dos dois aponta para o eixo bloqueado.
    expect(direcaoMaisProxima(max, 0, 64, 20).x).toBe(0);
    expect(direcaoMaisProxima(min, 0, 16, 20).x).toBe(0);
  });
});

describe('preparo puro da janela — o que o Worker entrega', () => {
  // L16: "mapa e vegetação" passava de 10 s sozinho; preparar a janela, gerá-la
  // e refazer a vegetação ficam em casos separados sobre a mesma memória.
  it('o Worker prepara a janela da origem', () => {
    const dados = janelaPreparada();
    expect(dados.mapa.celulas.length).toBeGreaterThan(0);
  });

  it('o mapa do Worker bate com o caminho síncrono', () => {
    const dados = janelaPreparada();
    const mapa = janelaGerada();
    expect(dados.mapa.celulas).toEqual(mapa.celulas);
    expect(dados.mapa.alturas).toEqual(mapa.alturas);
    expect(dados.mapa.inicio).toEqual(mapa.inicio);
  });

  it('a vegetação do Worker bate com o caminho síncrono', () => {
    const dados = janelaPreparada();
    const mapa = janelaGerada();
    expect(dados.vegetacao).toEqual(
      gerarVegetacao(mapa, mapa.semente, { densidade: DENSIDADE_ARVORES_JOGO })
    );
  });

  // L9: o caso "mapa, vegetação e grama" passava de 10 s sozinho; as partes
  // leem a mesma janela memorizada.
  it('a grama vem por chunk: os 25 da janela, ou só os pedidos', () => {
    const dados = janelaPreparada();
    // A grama vem por CHUNK (etapa 2): os 25 da janela, quando nada foi pedido.
    expect(dados.gramaChunks).toHaveLength(25);
    expect(dados.ms.chunks).toBe(25);
    const tufos = dados.gramaChunks.reduce((t, g) => t + g.lote.tufos, 0);
    const cartoes = dados.gramaChunks.reduce((t, g) => t + g.lote.cartoes, 0);
    expect(cartoes).toBeGreaterThan(0);
    expect(tufos).toBeGreaterThan(0);
    for (const g of dados.gramaChunks) {
      expect(g.lote.matrizesCartoes.length).toBe(g.lote.cartoes * 16);
      expect(g.lote.matrizesTufos.length).toBe(g.lote.tufos * 16);
    }
    // Pedindo só alguns chunks, só eles vêm.
    const parcial = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, [[ORIGEM[0] / 16 + 4, ORIGEM[1] / 16]]);
    expect(parcial.gramaChunks.map((g) => [g.cx, g.cz])).toEqual([[ORIGEM[0] / 16 + 4, ORIGEM[1] / 16]]);
  });

  it('colisão, alvos, superfície e água do Worker batem com o caminho síncrono', () => {
    const dados = janelaPreparada();
    const mapa = janelaGerada();
    // Colisão, alvos, superfície e água nascem do MESMO mapa/vegetação: o
    // jogador não cai no vazio nem vê um chão diferente do que pisa.
    const vegetacao = gerarVegetacaoDaJanela(mapa);
    const mundoWorker = mundoDaJanela(dados.mapa, TERRENOS, dados.vegetacao);
    const mundoSync = mundoDaJanela(mapa, TERRENOS, vegetacao);
    expect(mundoWorker.celulas).toEqual(mundoSync.celulas);
    expect(mundoWorker.alturas).toEqual(mundoSync.alturas);
    expect(mundoWorker.objetos).toEqual(mundoSync.objetos);
    // Do Worker a água e a superfície chegam pelo estático (`estaticoDaJanela`).
    const estatico = estaticoDaJanela(dados.mapa, {}, dados.vegetacao);
    const aguaWorker = campoAguaDaJanela(dados.mapa, {}, estatico);
    const aguaSync = campoAguaDaJanela(mapa);
    expect(aguaSync.rios.size).toBeGreaterThan(0);
    expect([...aguaWorker.rios]).toEqual([...aguaSync.rios]);
    mesmosDados(aguaWorker.chao, aguaSync.chao, 'chão da água');
    mesmosDados(aguaWorker.agua, aguaSync.agua, 'água');
    // Os arrays estáticos são privados da `Superficie`.
    type Estaticos = Record<'exposicao' | 'lama' | 'piso', Float32Array> & { textura: Uint8Array };
    const supWorker = superficieDaJanela(dados.mapa, dados.vegetacao, estatico) as unknown as Estaticos;
    const supSync = superficieDaJanela(mapa, vegetacao) as unknown as Estaticos;
    // A janela tem copa e água: a exposição depende do mapa e da vegetação.
    expect(new Set(supSync.exposicao).size).toBeGreaterThan(2);
    for (const nome of ['exposicao', 'lama', 'piso', 'textura'] as const) mesmosDados(supWorker[nome], supSync[nome], nome);
  });

  it('os buffers que atravessam o Worker são reais e únicos', () => {
    const dados = janelaPreparada();
    // Os buffers que atravessam o Worker são todos buffers reais.
    const buffers = buffersDePreparo(dados);
    // O mapa fica guardado no Worker (L4): os pesos e o relevo NÃO são
    // transferidos. Antes da grama vêm os do estático, quando há; depois, 14 por chunk
    // de grama (3 camadas, 3 cortes, yMin, yMax, desde a N3b a camada da
    // beira: matrizes, tons e cortes, desde a L2.1 a extensão real e o
    // retângulo dos trechos, e desde a R5b o nível da água do junco, e desde
    // o B40 a faixa do junco na água, só no chunk que a tem; e os 4 das
    // folhas no chão (R32), onde há árvore que as perde, e os 2 do que está
    // solto na terra nua (LC5b)); depois as
    // margens d'água e os chunks do mapa. Cada buffer uma vez só (a
    // transferência recusa repetidos).
    expect(buffers).not.toContain(dados.mapa.pesos.buffer);
    expect(buffers).not.toContain(dados.mapa.relevo!.base.buffer);
    const daGrama = dados.gramaChunks.flatMap((g) => buffersDoLote(g.lote));
    expect(daGrama.length).toBeGreaterThanOrEqual(25 * 14);
    const comFolhas = dados.gramaChunks.filter((g) => g.lote.folhas);
    expect(comFolhas.length).toBeGreaterThan(0);
    for (const g of comFolhas) {
      const { matrizes, dados: porCartao, cortes, alturas } = g.lote.folhas!;
      expect(buffersDoLote(g.lote)).toEqual(expect.arrayContaining([matrizes, porCartao, cortes, alturas].map((a) => a.buffer)));
      for (const a of [matrizes, porCartao, cortes, alturas]) expect(daGrama).toContain(a.buffer);
    }
    const comTerra = dados.gramaChunks.filter((g) => g.lote.terra);
    for (const g of comTerra) expect(buffersDoLote(g.lote)).toEqual(expect.arrayContaining([g.lote.terra!.matrizes.buffer, g.lote.terra!.dados.buffer]));
    expect(daGrama.length).toBeLessThanOrEqual(25 * 15 + 4 * comFolhas.length + 2 * comTerra.length);
    const inicioGrama = buffers.indexOf(daGrama[0]);
    expect(inicioGrama).toBeGreaterThanOrEqual(0);
    expect(buffers.slice(inicioGrama, inicioGrama + daGrama.length)).toEqual(daGrama);
    expect(new Set(buffers).size).toBe(buffers.length);
    expect(dados.margens).toHaveLength(25);
    expect(dados.chunksMapa!.length).toBeGreaterThanOrEqual(25);
    // Vazio só o da beira, no chunk sem planta de beira, e o das pedras soltas, no chunk que só tem laje.
    const vazios = new Set([
      ...dados.gramaChunks.filter((g) => g.lote.beira === 0).flatMap((g) => [g.lote.matrizesBeira.buffer, g.lote.tonsBeira.buffer, g.lote.aguaBeira!.buffer]),
      ...dados.gramaChunks.flatMap((g) => (g.lote.pedras?.lajes ? [g.lote.pedras.matrizesPedras.buffer, g.lote.pedras.tonsPedras.buffer] : [])),
    ]);
    for (const b of buffers) if (!vazios.has(b)) expect(b.byteLength).toBeGreaterThan(0);
  });

  /** O que chega do Worker: clone estruturado com os buffers transferidos. */
  function recebidoDoWorker(): ReturnType<typeof prepararJanela> {
    // O objeto do Worker é uma cópia do preparo guardado: transferir destaca
    // os buffers dele, não os da memória que os outros casos leem.
    const enviado = structuredClone(janelaPreparada());
    return structuredClone(enviado, { transfer: buffersDePreparo(enviado) });
  }
  /** Mesmo tipo e mesmos bytes; só o par que difere vai ao `toEqual`, que mostra onde. */
  const mesmosDados = (a: THREE.TypedArray | undefined, b: THREE.TypedArray | undefined, nome: string): void => {
    const bytes = (v: THREE.TypedArray): Buffer => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    if (a && b && a.constructor === b.constructor && bytes(a).equals(bytes(b))) return;
    expect(a, nome).toEqual(b);
  };
  const lugar = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): unknown[] =>
    [a.count, a.itemSize, a.normalized, ...(a instanceof THREE.InterleavedBufferAttribute ? [a.offset, a.data.stride] : [])];
  const iguais = (a: THREE.BufferGeometry, b: THREE.BufferGeometry): void => {
    expect(Object.keys(a.attributes).sort()).toEqual(Object.keys(b.attributes).sort());
    for (const nome of Object.keys(a.attributes)) mesmosDados(a.getAttribute(nome).array, b.getAttribute(nome).array, nome);
    mesmosDados(a.index?.array, b.index?.array, 'index');
  };
  /** O relevo de cada chunk feito só pela thread principal: os casos só leem. */
  const relevosPrincipais = new Map<string, ReturnType<typeof relevoDoChunkNaJanela>>();
  function relevoPrincipal(cx: number, cz: number): ReturnType<typeof relevoDoChunkNaJanela> {
    const k = `${cx},${cz}`;
    if (!relevosPrincipais.has(k)) relevosPrincipais.set(k, relevoDoChunkNaJanela(cx, cz, janelaGerada(), new Map(), []));
    return relevosPrincipais.get(k)!;
  }

  it('relevo e margem do Worker dão a MESMA malha da thread principal, nos 25 chunks', () => {
    const recebido = recebidoDoWorker();
    const memoWorker = new Map(recebido.chunksMapa!.map((c) => [`${c.cx},${c.cz}`, c]));
    let comAgua = 0;
    expect(recebido.margens).toHaveLength(25);
    for (const m of recebido.margens!) {
      // Thread principal sem nada do Worker × com a memória e a margem dele.
      const principal = relevoPrincipal(m.cx, m.cz);
      const doWorker = relevoDoChunkNaJanela(m.cx, m.cz, recebido.mapa, memoWorker, []);
      expect(doWorker.regiao).toEqual(principal.regiao);
      expect(m.margem).toEqual(margemDoCampo(principal.relevo));
      if (m.margem) comAgua++;
      semearMargemDoChunk(doWorker.relevo, m.margem);
      iguais(geometriaTerrenoRelevo(doWorker.relevo), geometriaTerrenoRelevo(principal.relevo));
    }
    // A janela do teste tem água: a comparação cobre a margem.
    expect(comAgua).toBeGreaterThan(0);
  });

  it('a lâmina d\'água do Worker dá a MESMA malha da thread principal, nos 25 chunks', () => {
    const recebido = recebidoDoWorker();
    let comLamina = 0;
    expect(recebido.margens).toHaveLength(25);
    for (const m of recebido.margens!) {
      const principal = relevoPrincipal(m.cx, m.cz);
      // A lâmina que o Worker mandou × a função antiga (antes de virar
      // buffers puros), na thread principal.
      const laminaW = m.lamina ? geometriaDaLamina(m.lamina, m.margem, m.viva, m.teto) : null;
      const laminaP = geometriaAguaInteriorAntiga(principal.relevo);
      expect(laminaW === null).toBe(laminaP === null);
      if (laminaW && laminaP) {
        // A6: a turbidez do pântano nasceu depois da função antiga; confere
        // contra a lâmina atual da thread principal e sai da comparação antiga.
        // R7: a beira viva (receita, anel seco e teto do recuo) também nasceu
        // depois (R7c: a onda), e confere do mesmo jeito.
        const atual = geometriaAguaInterior(principal.relevo)!;
        for (const nome of ['turvoAgua', 'tintaAgua', 'beiraViva', 'beiraOnda', 'beiraAnel', 'beiraRecuo']) {
          const a = laminaW.getAttribute(nome), b = atual.getAttribute(nome);
          // A beira vem intercalada num buffer só: o lugar de cada atributo nele também conta.
          expect(lugar(a), nome).toEqual(lugar(b));
          mesmosDados(a.array, b.array, nome);
          laminaW.deleteAttribute(nome);
        }
        // R48: o lugar do rio na corredeira também nasceu depois; só o chunk com corredeira o traz.
        const bravaW = laminaW.getAttribute('corredeiraAgua'), bravaP = atual.getAttribute('corredeiraAgua');
        mesmosDados(bravaW?.array, bravaP?.array, 'corredeiraAgua');
        if (bravaW) laminaW.deleteAttribute('corredeiraAgua');
        iguais(laminaW, laminaP);
        comLamina++;
        // Com rio interativo por perto (faixa que esmaece): nova = antiga.
        const solto = (x: number, z: number): number => Math.max(0, Math.sin(x * 0.7) * Math.cos(z * 0.4));
        const novaSolta = geometriaAguaInterior(principal.relevo, solto);
        const antigaSolta = geometriaAguaInteriorAntiga(principal.relevo, solto);
        expect(novaSolta === null).toBe(antigaSolta === null);
        if (novaSolta && antigaSolta) iguais(novaSolta.deleteAttribute('corredeiraAgua').deleteAttribute('turvoAgua').deleteAttribute('tintaAgua').deleteAttribute('beiraViva').deleteAttribute('beiraOnda').deleteAttribute('beiraAnel').deleteAttribute('beiraRecuo'), antigaSolta);
      }
    }
    expect(comLamina).toBeGreaterThan(0);
  });

  it('a matriz composta casa com o cartão semeado (translação e escala)', () => {
    const celulas = Array.from({ length: 8 }, () => ','.repeat(12));
    const campos = prepararCamposGrama(celulas);
    const lote = instanciarGrama(campos, superficieJson);
    const g = lerGrama(superficieJson);
    g.origem = campos.origem;
    const cartoes = semearCartoes(campos.mascara, campos.largura, campos.altura, g, {
      densidade: campos.densidade,
      interior: campos.interior,
      agua: campos.agua,
      bloqueio: campos.bloqueio,
    });
    expect(cartoes.length).toBe(lote.cartoes);
    expect(cartoes.length).toBeGreaterThan(0);

    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (const i of [0, Math.floor(cartoes.length / 2), cartoes.length - 1]) {
      m.fromArray(lote.matrizesCartoes, i * 16);
      m.decompose(p, q, s);
      const c = cartoes[i];
      expect(p.x).toBeCloseTo(c.x, 5);
      expect(p.z).toBeCloseTo(c.z, 5);
      expect(p.y).toBeCloseTo(alturaEm(campos.alturaCampo, c.x, c.z) - 0.02, 5);
      const larguraCartao = g.cartao_largura * g.escala_cartao;
      const alturaCartao = g.cartao_altura * g.escala_cartao;
      const espelho = i % 2 === 0 ? 1 : -1;
      const w = Math.max(0.05, larguraCartao * c.escala * c.orla) * espelho;
      const h = Math.max(0.02, alturaCartao * c.altura * c.orla);
      expect(s.x).toBeCloseTo(w, 5);
      expect(s.y).toBeCloseTo(h, 5);
      expect(s.z).toBeCloseTo(Math.abs(w), 5);
      // A rotação em Y: o cosseno do giro é a[0]/escalaX.
      expect(m.elements[0] / s.x).toBeCloseTo(Math.cos(c.giro), 5);
      expect(m.elements[2] / s.x).toBeCloseTo(-Math.sin(c.giro), 5);
    }
  });

  it('as matrizes do lote são as mesmas que o criarGrama usa', () => {
    const celulas = Array.from({ length: 8 }, () => ','.repeat(12));
    const chaoMat = new THREE.MeshLambertMaterial();
    const chao = criarChao(chaoMat, superficieJson);
    const grama = criarGrama(celulas, chao.uniforms, superficieJson);
    const malhaCartoes = grama.camadas.cartoes[0];
    const malhaTufos = grama.camadas.tufos[0];

    // O mesmo canto do chão: é ele que ancora máscara e matrizes no mundo.
    const origem = chao.uniforms.uChaoOrigem.value as THREE.Vector2;
    const campos = prepararCamposGrama(celulas, { origem: [origem.x, origem.y] });
    // L2.3: a vista estiliza o lote da janela com os números do chão (e tira
    // as instâncias que a clareira apaga).
    const u = chao.uniforms;
    const lote = estilizarLote(instanciarGrama(campos, superficieJson), {
      manchaEscala: u.uChaoManchaEscala.value as number,
      terraEscala: u.uChaoTerraEscala.value as number,
      terraLimiar: u.uChaoTerraLimiar.value as number,
    });
    expect(lote.cartoes).toBe(malhaCartoes.count);
    expect(Array.from(malhaTufos.geometry.getAttribute('aEstilo').array)).toEqual(Array.from(lote.estiloTufos!));
    expect(lote.tufos).toBe(malhaTufos.count);
    expect(Array.from(malhaCartoes.instanceMatrix.array)).toEqual(
      Array.from(lote.matrizesCartoes)
    );
    expect(Array.from(malhaTufos.instanceMatrix.array)).toEqual(
      Array.from(lote.matrizesTufos)
    );
  });
});

