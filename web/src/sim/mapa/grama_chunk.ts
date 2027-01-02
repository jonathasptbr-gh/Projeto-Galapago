/**
 * GRAMA DE UM CHUNK (2026-12-03, etapa 2 da revisão do carregamento).
 *
 * A grama era semeada para a janela 80×80 inteira a cada troca — 25 chunks
 * refeitos para andar 16 células. Agora cada chunk tem o seu lote, calculado
 * uma vez e guardado pela cena enquanto ele estiver por perto.
 *
 * Os campos da grama (borda, orla, água, altura) leem a vizinhança: a orla de
 * um gramado depende de onde a areia está até ~3 células adiante. Então o
 * chunk é calculado com `MARGEM_GRAMA_CHUNK` células de cada lado, vindas dos
 * chunks vizinhos (puros), e só as instâncias que caem DENTRO do chunk ficam.
 * Com o sorteio por célula de mundo (etapa 1), as posições são as mesmas que a
 * janela daria nessas células, venha o chunk de que janela vier; só o espelho
 * dos cartões (par ou ímpar no lote) depende de quais chunks saem juntos.
 *
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */

import superficieJson from '../../../../dados/superficie.json';
import { pesNoQuadrado } from '../grama_borda';
import { instanciarGramaAosPoucos, prepararCamposGramaAosPoucos, type LoteGrama } from '../grama_lote';
import type { ParamsEstiloGrama } from '../grama_estilo';
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { ALTURA_NIVEL } from '../natureza';
import type { CampoNiveis } from '../niveis';
import { FAIXA_JUNCO, faixaDoJuncoNoChunk, pesDeJuncoNaArea, plantasDosPes } from './abrigo_junco';
import { alturaChaoGrampeada, campoDoJogo } from './altura_jogo';
import { cartoesDaBeira, MOLHO_RAIO, type CartaoBeira } from './beira_plantas';
import { TAMANHO_CHUNK } from './campo';
import { buffersDasPedras, lajesDoChunk, pedrasDoChunkAosPoucos } from './chao_pedras';
import { removerArvoresDasCrateras, seloTocaArea, type CampoEditavel } from './edicao_relevo';
import { estilizarNoLugarAosPoucos } from './estilo_no_lugar';
import { ALCANCE_FOLHAS, buffersDasFolhas, folhasDoChunkAosPoucos } from './folhas_chao';
import type { MapaGerado } from './janela';
import { margemDaGramaAosPoucos } from './margem_grama';
import { moitasDaMataDoRelevo } from './moitas_mata';
import { adiantarChunk, MARGEM_GRAMA_CHUNK, regiaoDaGrama, type MemoChunks } from './regiao';
import { beiraForaDaTrilha, celulasDaGramaAosPoucos, regraDaRegiao, type ChaoDaGrama } from './regra_grama';
import { chaoDoChunk } from './relevo_chunk';
import { repartirAosPoucos, type GramaChunk } from './repartir_grama';
import { terraNua } from './terra_nua';
import { buffersDaTerra, terraDoChunkAosPoucos } from './terra_solta';
import { covasDaRegiao, naCova, tiraDaFolha, touceirasDoChunk, type Covas, type FloraDaGrama } from './tiradas_grama';
import { arvoresNaAreaAosPoucos } from './vegetacao';

export { crescerDaGramaNaArea, gramaDaCena, gramaDesenhada, type CrescerDaGrama } from './regra_grama';

/**
 * O lote de uma região inteira, na densidade de projeto (sem teto por janela):
 * a água rasa do gramado recebe grama (R1, os fios que entram nela), o plantio
 * nasce no `chao` e a margem da água encolhe, deita e cresce os fios.
 * `beira`: os cartões de junco e ciperácea, se houver. `recentes`: a cova e a
 * touceira das árvores caídas (R36). `vizinhanca`: as células da volta que só dão contexto.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* gramaDaRegiaoAosPoucos(
  regiao: MapaGerado, semente: number, chao: ChaoDaGrama, beira?: readonly CartaoBeira[], recentes?: Covas, vizinhanca = 0,
): AosPoucos<LoteGrama> {
  const celulas = yield* celulasDaGramaAosPoucos(regiao.celulas, regiao.origem, semente);
  yield;
  const campos = yield* prepararCamposGramaAosPoucos(celulas, {
    origem: regiao.origem,
    yNivel1: ALTURA_NIVEL,
    niveis: regiao.alturas,
  });
  yield;
  const margem = yield* margemDaGramaAosPoucos(regiao.origem[0], regiao.origem[1], regiao.largura, regiao.altura, semente);
  yield;
  const regra = regraDaRegiao(regiao, semente, margem, chao.exato, recentes);
  yield;
  return yield* instanciarGramaAosPoucos(campos, superficieJson, { ...regra, beira: beiraForaDaTrilha(beira, semente), recentes, alturaChao: chao.planta, chaoExato: chao.exato, vizinhanca });
}

/**
 * Os lotes de vários chunks de uma vez: UMA região cobre todos (o retângulo
 * envolvente mais a margem dos campos) e cada chunk fica com as instâncias que
 * caem nele. As mesmas posições e contagens que `gramaDoChunk` um a um (a
 * margem é a mesma; o espelho dos cartões segue o índice no lote e pode mudar),
 * mas a vizinhança comum é calculada uma vez só (a faixa de 5 chunks de uma troca
 * custa ~27% menos; a janela inteira do boot, ~46%).
 */
export function gramaDosChunks(
  chunks: ReadonlyArray<readonly [number, number]>,
  semente: number,
  memo?: MemoChunks,
  relevo?: CampoNiveis,
  /**
   * L2.3: os números do estilo do chão (`dados/estilo.json`). Dados, cada
   * chunk sai com o estilo por instância e sem as instâncias que a clareira
   * apaga (`sim/grama_estilo`), DEPOIS dos cortes, y e extensão (C7).
   */
  estilo?: ParamsEstiloGrama,
  /** R36: com ela, a grama conhece as árvores caídas; R32: e, com a densidade das árvores, o chunk ganha as folhas no chão. */
  flora?: FloraDaGrama
): GramaChunk[] {
  return deUmaVez(gramaDosChunksAosPoucos(chunks, semente, memo, relevo, estilo, flora));
}

/** B115: `gramaDosChunks` em pedaços: a página planta ao longo de vários quadros o chunk que o Worker não entregou. O lote é o mesmo, parando ou não. */
export function* gramaDosChunksAosPoucos(
  chunks: ReadonlyArray<readonly [number, number]>, semente: number, memo: MemoChunks = new Map(), relevo?: CampoNiveis, estilo?: ParamsEstiloGrama, flora?: FloraDaGrama,
): AosPoucos<GramaChunk[]> {
  if (!chunks.length) return [];
  let cx0 = Infinity;
  let cz0 = Infinity;
  let cx1 = -Infinity;
  let cz1 = -Infinity;
  for (const [cx, cz] of chunks) {
    cx0 = Math.min(cx0, cx);
    cz0 = Math.min(cz0, cz);
    cx1 = Math.max(cx1, cx);
    cz1 = Math.max(cz1, cz);
  }
  // Os chunks do mapa que a região lê, um por vez.
  for (let cz = cz0 - 1; cz <= cz1 + 1; cz++) for (let cx = cx0 - 1; cx <= cx1 + 1; cx++) {
    yield* adiantarChunk(cx, cz, semente, memo);
    yield;
  }
  const regiao = regiaoDaGrama(cx0, cz0, cx1, cz1, semente, memo);
  // Altura do plantio (T2): a do relevo contínuo. O campo da janela cobre todos
  // os chunks pedidos; o que cai na MARGEM fora dele é descartado por
  // `repartirAosPoucos`, então grampear ali não muda nada que fica (o segundo tufo
  // da moita, que pode cair além da borda, lê o chão exato: R62). Sem campo dado
  // (testes, ferramenta), um campo do retângulo dos chunks.
  const campoRelevo =
    relevo ??
    campoDoJogo(
      cx0 * TAMANHO_CHUNK,
      cz0 * TAMANHO_CHUNK,
      (cx1 - cx0 + 1) * TAMANHO_CHUNK,
      (cz1 - cz0 + 1) * TAMANHO_CHUNK,
      semente
    );
  // N3b: os molhos de junco e ciperácea dos chunks pedidos, com a faixa do
  // raio do molho em volta (o molho do vizinho que entra no chunk); cada
  // cartão fica no chunk onde cai (`repartirAosPoucos`).
  const folga = MOLHO_RAIO * 1.5;
  const area = [cx0 * TAMANHO_CHUNK, cz0 * TAMANHO_CHUNK, (cx1 + 1) * TAMANHO_CHUNK, (cz1 + 1) * TAMANHO_CHUNK] as const;
  const areaBeira = [area[0] - folga, area[1] - folga, area[2] + folga, area[3] + folga] as const;
  // As plantas de uma consulta só: a dos pés de junco (B40), que vai mais longe.
  const longe = plantasDosPes(...area, semente, FAIXA_JUNCO.alcance);
  const plantas = longe.filter((p) => p.x >= areaBeira[0] && p.x < areaBeira[2] && p.z >= areaBeira[1] && p.z < areaBeira[3]);
  yield;
  const covas = flora ? covasDaRegiao(regiao, semente, campoRelevo, flora) : undefined;
  yield;
  // Um ladrilho de moitas por vez: cada um fica guardado.
  for (let z = cz0 - 1; z <= cz1 + 1; z++) for (let x = cx0 - 1; x <= cx1 + 1; x++) {
    moitasDaMataDoRelevo(x * TAMANHO_CHUNK, z * TAMANHO_CHUNK, (x + 1) * TAMANHO_CHUNK, (z + 1) * TAMANHO_CHUNK, semente);
    yield;
  }
  // FL1c: e as moitas de esconder longe da água (os mesmos cartões da moita da beira).
  // R36: a moita que estava na cova saiu com a terra (`arbustosForaDasCovas` tira o abrigo e a sombra).
  const cartoesBeira = cartoesDaBeira([...plantas, ...moitasDaMataDoRelevo(...areaBeira, semente)]
    .filter((p) => p.tipo !== 'arbusto' || !naCova(covas, p)));
  // Fundo de cratera não tem grama: o campo editado carrega as crateras.
  // Só as que tocam os chunks pedidos (o teste roda por instância).
  const crs = ((relevo as CampoEditavel | undefined)?.crateras ?? []).filter((e) =>
    seloTocaArea(
      e,
      cx0 * TAMANHO_CHUNK,
      cz0 * TAMANHO_CHUNK,
      (cx1 - cx0 + 1) * TAMANHO_CHUNK,
      (cz1 - cz0 + 1) * TAMANHO_CHUNK,
    ),
  );
  const chao = (x: number, z: number): number => alturaChaoGrampeada(campoRelevo, x, z);
  const lote = yield* gramaDaRegiaoAosPoucos(regiao, semente, { planta: chao, exato: chaoDoChunk({ campo: campoRelevo, semente }) }, cartoesBeira, covas, MARGEM_GRAMA_CHUNK);
  yield;
  // MA4d: a grama não atravessa as lajes da montanha. Uma cratera no chunk vizinho também tira a laje que alcança este.
  const lajes = chunks.map(([cx, cz]) => lajesDoChunk(cx, cz, semente, (relevo as CampoEditavel | undefined)?.crateras));
  yield;
  const porChunk = yield* repartirAosPoucos(lote, chunks, crs, lajes);
  yield;
  // As touceiras e a semente antes do estilo, que as lê.
  if (covas) for (const g of porChunk) {
    const t = touceirasDoChunk(covas, g.cx, g.cz);
    if (t) g.lote.touceiras = t;
  }
  if (lote.peNaLama?.size) for (const g of porChunk) {
    const pes = pesNoQuadrado(lote.peNaLama, g.cx * TAMANHO_CHUNK, g.cz * TAMANHO_CHUNK, TAMANHO_CHUNK);
    if (pes) g.lote.peNaLama = pes;
    yield;
  }
  for (const g of porChunk) {
    g.lote.semente = semente;
    if (estilo) yield* estilizarNoLugarAosPoucos(g.lote, estilo);
    yield;
  }
  // B40: a faixa do junco na água, com os pés até o alcance fora dos chunks
  // (a faixa do vizinho entra sem corte na divisa).
  const pes = pesDeJuncoNaArea(...area, semente, FAIXA_JUNCO.alcance, longe);
  if (pes.length) {
    for (const g of porChunk) {
      const f = faixaDoJuncoNoChunk(g.cx, g.cz, semente, pes);
      if (f) g.lote.faixaJunco = f;
    }
  }
  yield;
  const arvores = flora?.densidadeArvores ? yield* arvoresNaAreaAosPoucos(regiao, semente, flora.densidadeArvores, { x0: area[0], z0: area[1], largura: area[2] - area[0], altura: area[3] - area[1] }, ALCANCE_FOLHAS) : [];
  yield;
  // MA3b: o chão de pedra e de terra da montanha ganha pedra solta.
  for (const [i, g] of porChunk.entries()) {
    const p = yield* pedrasDoChunkAosPoucos(g.cx, g.cz, semente, campoRelevo, crs, undefined, lajes[i]);
    if (p) g.lote.pedras = p;
    yield;
    // LC5b: o cascalho, a pedra e o graveto da trilha e da clareira de terra, onde a grama nasceria. O graveto da árvore que uma cratera levou fica.
    const t = yield* terraDoChunkAosPoucos(g.cx, g.cz, semente, campoRelevo, (x, z) => regiao.celulas[z - regiao.origem[1]]?.[x - regiao.origem[0]] === ',', crs, tiraDaFolha(covas, lajes[i]), arvores);
    if (t) g.lote.terra = t;
    yield;
  }
  if (flora?.densidadeArvores) {
    // A árvore que uma cratera levou não solta mais folha, nem no chunk vizinho (todas as crateras, não só as daqui).
    // O vizinho já montado que o selo não toca só muda quando for refeito.
    removerArvoresDasCrateras({ arvores }, (relevo as CampoEditavel | undefined)?.crateras ?? []);
    // 1 u em volta: o monte da moita vizinha entra sem corte na divisa.
    const moitas = [...longe, ...moitasDaMataDoRelevo(area[0] - 1, area[1] - 1, area[2] + 1, area[3] + 1, semente)].filter((p) => p.tipo === 'arbusto' && !p.naAgua && !naCova(covas, p));
    for (const [i, g] of porChunk.entries()) {
      const f = yield* folhasDoChunkAosPoucos(g.cx, g.cz, semente, campoRelevo, arvores, crs, tiraDaFolha(covas, lajes[i]), moitas, (x, z) => terraNua(x, z, semente));
      if (f) g.lote.folhas = f;
      yield;
    }
  }
  return porChunk;
}

/**
 * O lote de grama de um chunk só (`gramaDosChunks` com um elemento).
 * @soTeste um chunk só, para comparar com o lote que o jogo gera.
 */
export function gramaDoChunk(
  cx: number,
  cz: number,
  semente: number,
  memo?: MemoChunks,
  relevo?: CampoNiveis,
  estilo?: ParamsEstiloGrama
): LoteGrama {
  return gramaDosChunks([[cx, cz]], semente, memo, relevo, estilo)[0].lote;
}

/** Os buffers de um lote que atravessam o Worker sem cópia. */
export function buffersDoLote(lote: LoteGrama): ArrayBuffer[] {
  return [
    lote.matrizesCartoes.buffer as ArrayBuffer,
    lote.matrizesTufos.buffer as ArrayBuffer,
    lote.matrizesFlores.buffer as ArrayBuffer,
    lote.baldes.cortesCartoes.buffer as ArrayBuffer,
    lote.baldes.cortesTufos.buffer as ArrayBuffer,
    lote.baldes.cortesFlores.buffer as ArrayBuffer,
    lote.matrizesBeira.buffer as ArrayBuffer,
    lote.tonsBeira.buffer as ArrayBuffer,
    ...(lote.aguaBeira ? [lote.aguaBeira.buffer as ArrayBuffer] : []),
    ...(lote.faixaJunco ? [lote.faixaJunco.buffer as ArrayBuffer] : []),
    lote.baldes.cortesBeira.buffer as ArrayBuffer,
    lote.baldes.yMin.buffer as ArrayBuffer,
    lote.baldes.yMax.buffer as ArrayBuffer,
    ...(lote.baldes.extensao ? [lote.baldes.extensao.buffer as ArrayBuffer] : []),
    ...(lote.baldes.trechos ? [lote.baldes.trechos.buffer as ArrayBuffer] : []),
    ...(lote.estiloCartoes ? [lote.estiloCartoes.buffer as ArrayBuffer] : []),
    ...(lote.estiloTufos ? [lote.estiloTufos.buffer as ArrayBuffer] : []),
    ...(lote.pedras ? buffersDasPedras(lote.pedras) : []),
    ...(lote.folhas ? buffersDasFolhas(lote.folhas) : []),
    ...(lote.terra ? buffersDaTerra(lote.terra) : []),
  ];
}
