/**
 * CHÃO DE PEDRAS (MA3b): onde a cobertura (`cobertura_montanha.ts`) é de pedra, o chão da montanha (e o solo nu da serra viva, LC2) é coberto por
 * pedra solta, do modo como a grama cobre o campo — cartões de pedra miúda e,
 * entre eles, pedras maiores de malha. Puro: cada célula de mundo sorteia as
 * suas pedras, então a mesma célula dá as mesmas pedras em qualquer chunk ou
 * janela. Só desenho: nenhuma barra a criatura nem muda o chão.
 *
 * O lote de um chunk viaja dentro do lote da grama (`LoteGrama.pedras`): nasce
 * no Worker com ela e é refeito com ela quando o chão muda.
 */
import type { CampoNiveis } from '../niveis';
import { alturaChao } from './altura_jogo';
import { TAMANHO_CHUNK } from './campo';
import { matrizDeitada } from './cartao_deitado';
import { fundoDeCratera, seloTocaArea, type EdicaoRelevo } from './edicao_relevo';
import { coberturaDaMontanha, coberturaDoChao, coberturaVazia, type CoberturaMontanha } from './cobertura_montanha';
import { comBlocos, malhaDasLajes, type LoteLajes } from './laje_malha';
import { lajesNaArea, sobreALaje, type Laje } from './lajes_montanha';
import { MONTANHA, RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from './montanha';
import { pedraDoChunk } from './malha_pedra';
import { INGREME, pedraEm, quedaDoMiolo } from './montanha_pedra';
import { PAREDOES_NOVOS } from './relevo_opcao';
import { PAREDE } from './pedras_montanha';
import { castelosNaArea } from './pedras_serra';
import { LONGE_DO_RELEVO, aguaComBordaEm, aguaPodeTocarArea, rampaDoRelevo } from './relevo';
import { hash2, ruidoValor, smoothstep } from './ruido';
import { SERRA_VIVA, coberturaDaSerra, coberturaDaSerraEm, serraEm, serraVazia, type CoberturaSerra } from './serra_viva';


/** As linhas do atlas de cartões (`sim/pedra_cartao`), na ordem. */
export const CARTAO_PEDRA = { miudo: 0, cascalho: 1, lasca: 2, avulsa: 3, seixo: 4 } as const;
export type TipoCartaoPedra = keyof typeof CARTAO_PEDRA;
/** Desenhos por linha do atlas. */
export const VARIANTES_CARTAO_PEDRA = 8;
/** Trechos do chunk na camada de cartões (faixas de 8 u em x): a câmera descarta os que estão fora da tela. */
export const TRECHOS_PEDRAS = 2;
export const LADO_TRECHO = TAMANHO_CHUNK / TRECHOS_PEDRAS;

/** As pedras de um chunk. */
export interface LotePedras {
  /** Matriz 4×4 por cartão, deitada na encosta: a vista vira o cartão para a câmera e usa o plano do chão na profundidade. */
  matrizesCartoes: Float32Array;
  /** Por cartão: o desenho (linha × variantes + coluna; + 0,5 espelha), o tom 0..1 e quanto puxa para a terra 0..1 (negativo: quanto está molhada pela água ao lado). */
  tonsCartoes: Float32Array;
  /** Onde começa cada trecho (`TRECHOS_PEDRAS` + 1). */
  cortesCartoes: Uint32Array;
  /** Matriz 4×4 por pedra de malha: a mesma malha em 24 posições, com a altura dela na normal da encosta. */
  matrizesPedras: Float32Array;
  tonsPedras: Float32Array;
  /** Menor e maior altura do chão onde há pedra, por trecho. */
  alturas: Float32Array;
  /** MA4d: as lajes cujo meio cai no chunk. */
  lajes?: LoteLajes;
}

/** Candidatos a cartão por célula de 1 u: uma grade de `VAGAS`×`VAGAS`. */
const VAGAS = 5;
const CARTOES_POR_CELULA = VAGAS * VAGAS;
/** Quanto do meio (fração da meia largura) de uma pedra de malha fica livre de cartão e de outra pedra. */
const LIVRE = 0.75;
/** Largura (u) do cartão, do menor ao maior. */
const LARGURA_CARTAO: readonly [number, number] = [0.32, 0.6];
/** Tangente da encosta em que a pedra solta começa a rarear (45°) e em que só sobra a que ficou presa (54°). */
const ESCORRE: readonly [number, number] = [1, 1.38];
/** Fração dos cartões que fica presa na rocha viva. */
const PRESA = 0.12;
/** Tangente da encosta em que o cascalho dá lugar à lasca (~15° a ~27°). */
const LASCA: readonly [number, number] = [0.27, 0.5];
/** Até onde (u) o pé da parede junta pedra. */
const PE = 4;
/** Quanto (u) do chão é lido em volta do chunk: o alcance do pé. */
const EM_VOLTA = PE + 1;
/** Quanto cada parte da cobertura que não é pedra solta conta como chão de pedra: a terra tem pedra esparsa, e a rocha a que ficou presa. */
const NA_TERRA = 0.45;
const NA_ROCHA = 1;
/** Quanto da pedra solta a água leva da rocha em volta da cachoeira. */
const LAVA_NA_QUEDA = 0.85;
/** Pedras de malha por célula, no patamar, na encosta e a mais no pé do paredão: uma ou outra na tela, não um tapete. */
const PEDRAS = { patamar: 0.022, encosta: 0.035, pe: 0.045 } as const;
/** Meia largura (u) da pedra de malha. */
const RAIO_PEDRA: readonly [number, number] = [0.065, 0.14];

/** Quanto (0..1) do cartão é seixo na margem cheia: na suave, que é pavimento, e na de pedra, entre as pedras. */
const SEIXO = { suave: 0.95, pedra: 0.55 } as const;
/** Até onde (u) o seixo desce por baixo da lâmina. */
const MARGEM_FUNDO = 1.3;
/** O fundo (u) em que o seixo acaba, e a queda da água por unidade em que não há nenhum. */
const RASO = 0.45;
const QUEDA = 0.6;
/** Até onde (u) da lâmina a pedra fica molhada. */
const MOLHADO = 0.7;
/** Largura do seixo, em vezes a do cartão. */
const LARGURA_SEIXO = 0.82;

const S_CARTAO = 61057;
const S_MEDIA = 61129;
const S_BORDA = 61211;

/** Valor num ponto de uma grade de cantos inteiros. */
type Grade = (g: Float32Array, x: number, z: number) => number;

/** Quanto (0..1) do ponto é chão de pedra, quanto é margem de seixo e quanto já tem as pedras da margem (`pedras_montanha.ts`), que dispensam as de malha daqui. */
export interface CobrePedra { solo: number; seixo: number; feitas: number }

/** Quanto (u) o cartão entra por baixo da beira da laje: a fresta não fica vazia. */
const SOB_A_LAJE = 0.1;

const naLaje = (lajes: readonly Laje[], x: number, z: number): boolean => lajes.some((l) => sobreALaje(l, x, z, -SOB_A_LAJE));

/** As lajes que tocam o chunk, sem as que uma cratera alcança. */
export function lajesDoChunk(cx: number, cz: number, semente: number, crateras: readonly EdicaoRelevo[] = []): Laje[] {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, l = lajesNaArea(x0, z0, x0 + TAMANHO_CHUNK, z0 + TAMANHO_CHUNK, semente);
  return crateras.length ? l.filter((q) => !crateras.some((c) => seloTocaArea(c, q.x - q.raio, q.z - q.raio, 2 * q.raio, 2 * q.raio))) : l;
}

/** Os chunks tocados pelas lajes que a cratera `e` tira: além dos que ela mesma alcança, também se refazem. */
export function chunksDasLajes(e: EdicaoRelevo, semente: number): Array<[number, number]> {
  const out = new Map<string, [number, number]>(), chunk = (v: number): number => Math.floor(v / TAMANHO_CHUNK), r = e.raio + 1;
  for (const l of lajesNaArea(e.x - r, e.z - r, e.x + r, e.z + r, semente)) {
    if (!seloTocaArea(e, l.x - l.raio, l.z - l.raio, 2 * l.raio, 2 * l.raio)) continue;
    // O círculo que barra do bloco alto mora no chunk do meio do castelo.
    if (l.barra) for (const c of castelosNaArea(l.x, l.z, l.x, l.z, semente)) out.set(`${chunk(c.x)},${chunk(c.z)}`, [chunk(c.x), chunk(c.z)]);
    for (let cz = chunk(l.z - l.raio); cz <= chunk(l.z + l.raio); cz++) for (let cx = chunk(l.x - l.raio); cx <= chunk(l.x + l.raio); cx++) out.set(`${cx},${cz}`, [cx, cz]);
  }
  return [...out.values()];
}

/** O que a cobertura da montanha (`coberturaDoChao`) dá para as pedras. Escreve em `saida`. */
export function pedraDaCobertura(c: CoberturaMontanha, saida: CobrePedra): CobrePedra {
  const m = c.margem;
  saida.solo = c.peso * (c.pedra + NA_TERRA * c.terra + NA_ROCHA * c.rocha) * (1 - LAVA_NA_QUEDA * c.queda);
  saida.feitas = m ? c.peso * m.zona * m.pedra : 0;
  saida.seixo = m ? c.peso * (1 - c.rocha) * smoothstep(-MARGEM_FUNDO, -0.5, m.dist) * (SEIXO.suave * m.suave * smoothstep(0.35, 0.75, m.zona) + SEIXO.pedra * m.pedra * smoothstep(0.1, 0.6, m.zona)) : 0;
  return saida;
}

const daRegra: CoberturaMontanha = coberturaVazia(), daSerra: CoberturaSerra = serraVazia();

/** LC2: quanto (0..1) do chão nu da serra viva tem pedra solta: mais no solo raso das fiadas, quase nada na terra. */
const NA_SERRA = { rocha: 0.34, terra: 0.12 } as const;
const soloDaSerra = (c: CoberturaSerra): number => smoothstep(0.5, 0.8, c.peso) * (NA_SERRA.rocha * c.rocha + NA_SERRA.terra * c.terra);

/**
 * As pedras do chunk `(cx, cz)`; `null` onde não há nenhuma. `cobre` troca a
 * cobertura da montanha por outra (o teste).
 */
export function pedrasDoChunk(
  cx: number, cz: number, semente: number, campo: CampoNiveis | null | undefined,
  crateras: readonly EdicaoRelevo[] = [], cobre?: (x: number, z: number) => CobrePedra, lajes: readonly Laje[] = [],
): LotePedras | null {
  if (!MONTANHA.ligada && !SERRA_VIVA.ligada) return null;
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, x1 = x0 + TAMANHO_CHUNK, z1 = z0 + TAMANHO_CHUNK;
  const m = primeiraMontanha(semente), monte = MONTANHA.ligada && Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) < RAIO_MACICO;
  const meio = TAMANHO_CHUNK / 2, serra = SERRA_VIVA.ligada && [0, 1, 2].some((b) => [0, 1, 2].some((a) => serraEm(x0 + a * meio, z0 + b * meio, semente) > 0.4));
  if (!monte && !serra && !cobre && !lajes.length) return null;

  const n = TAMANHO_CHUNK + 1;
  // O chão nos cantos, com margem para achar a parede; dentro do chunk, a encosta em cada canto.
  const lado = TAMANHO_CHUNK + 2 * EM_VOLTA + 1;
  const chao = new Float32Array(lado * lado);
  for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) chao[j * lado + i] = alturaChao(campo, x0 - EM_VOLTA + i, z0 - EM_VOLTA + j, semente);
  const em = (i: number, j: number): number => chao[(j + EM_VOLTA) * lado + i + EM_VOLTA];
  const encosta = new Float32Array(n * n), pe = new Float32Array(n * n), rampa = new Float32Array(n * n), seco = new Float32Array(n * n).fill(9);
  const solo = new Float32Array(n * n), seixo = new Float32Array(n * n), feitas = new Float32Array(n * n), aqui: CobrePedra = { solo: 0, seixo: 0, feitas: 0 };
  const temAgua = aguaPodeTocarArea(x0, z0, TAMANHO_CHUNK + 1, TAMANHO_CHUNK + 1, semente);
  let algum = false;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    encosta[k] = Math.hypot(em(i + 1, j) - em(i - 1, j), em(i, j + 1) - em(i, j - 1)) / 2;
    // A mesma conta de `coberturaDaMontanha`, com o chão já lido.
    const q = cobre ? cobre(x0 + i, z0 + j) : pedraDaCobertura(coberturaDoChao(x0 + i, z0 + j, semente, em(i, j), (Math.atan(encosta[k]) * 180) / Math.PI, daRegra), aqui);
    solo[k] = q.solo;
    if (serra && !cobre) {
      const fora = 1 - pesoDaMontanha(x0 + i, z0 + j, semente);
      if (fora > 0) solo[k] = Math.max(solo[k], fora * soloDaSerra(coberturaDaSerra(x0 + i, z0 + j, semente, (Math.atan(encosta[k]) * 180) / Math.PI, daSerra)));
    }
    seixo[k] = q.seixo;
    feitas[k] = q.feitas;
    if (temAgua) seco[k] = Math.min(9, -aguaComBordaEm(x0 + i, z0 + j, semente).borda);
    if (solo[k] <= 0 && q.seixo <= 0) continue;
    algum = true;
    pe[k] = pertoDaParede(em, i, j);
    // Fora do maciço não há rampa, e a primeira pergunta traça as da montanha inteira.
    if (monte || cobre) rampa[k] = rampaDoRelevo(x0 + i, z0 + j, semente);
  }
  if (!algum && !lajes.length) return null;
  const ler: Grade = (g, x, z) => {
    const u = x - x0, v = z - z0, i = Math.max(0, Math.min(n - 2, Math.floor(u))), j = Math.max(0, Math.min(n - 2, Math.floor(v))), fx = u - i, fz = v - j, k = j * n + i;
    return (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fz) + (g[k + n] * (1 - fx) + g[k + n + 1] * fx) * fz;
  };

  const e = 0.25;
  const gradiente = (x: number, z: number): [number, number] => [
    (alturaChao(campo, x + e, z, semente) - alturaChao(campo, x - e, z, semente)) / (2 * e),
    (alturaChao(campo, x, z + e, semente) - alturaChao(campo, x, z - e, semente)) / (2 * e),
  ];

  const cartoes: number[] = [], tons: number[] = [], cortes = new Uint32Array(TRECHOS_PEDRAS + 1);
  const pedras: number[] = [], tonsPedras: number[] = [];
  const alturas = new Float32Array(TRECHOS_PEDRAS * 2);
  // As pedras de malha já postas (x, z, raio): nenhuma atravessa outra, e nenhum cartão brota do meio delas.
  const maiores: Array<number[] | undefined> = [];
  const celula = (x: number, z: number): number => (Math.floor(z) - z0 + 1) * (TAMANHO_CHUNK + 2) + Math.floor(x) - x0 + 1;
  const ocupado = (x: number, z: number, raio: number): boolean => {
    // O alcance é menor que uma célula: bastam as vizinhas.
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const la = maiores[celula(x + a, z + b)];
      if (la) for (let i = 0; i < la.length; i += 3) if (Math.hypot(la[i] - x, la[i + 1] - z) < LIVRE * (la[i + 2] + raio)) return true;
    }
    return false;
  };
  const maioresDaCelula = (x: number, z: number, anotar: (y: number) => void): void => {
    porPedras(x, z, (px, pz) => {
      const c = cobertura(px, pz, ler(solo, px, pz), ler(encosta, px, pz), ler(seco, px, pz));
      return { ...c, chance: c.chance * (1 - ler(feitas, px, pz)), g: ler(encosta, px, pz), pe: ler(pe, px, pz), rampa: ler(rampa, px, pz) };
    }, (lasca, raio, px, pz, h) => {
      if ((crateras.length && fundoDeCratera(crateras, px, pz)) || ocupado(px, pz, raio) || (lajes.length && naLaje(lajes, px, pz))) return;
      (maiores[celula(px, pz)] ??= []).push(px, pz, raio);
      const y = alturaChao(campo, px, pz, semente), [gx, gz] = gradiente(px, pz);
      const alto = lasca ? 0.25 + 0.2 * h(5) : 0.6 + 0.4 * h(5);
      matrizDeitada(pedras, px, y + raio * alto * 0.35, pz, h(10) * Math.PI * 2, raio * (lasca ? 1.3 : 1), raio * alto, raio * (0.65 + 0.35 * h(6)), gx, gz);
      trocarEixos(pedras, Math.floor(h(11) * 24));
      tonsPedras.push(h(7), h(8), 0.25 * h(9));
      anotar(y);
    });
  };
  for (let t = 0; t < TRECHOS_PEDRAS; t++) { alturas[t * 2] = Infinity; alturas[t * 2 + 1] = -Infinity; }
  const anotarEm = (t: number) => (y: number): void => { alturas[t * 2] = Math.min(alturas[t * 2], y); alturas[t * 2 + 1] = Math.max(alturas[t * 2 + 1], y); };
  const temSolo = (x: number, z: number): boolean => { const k = (z - z0) * n + x - x0; return solo[k] + solo[k + 1] + solo[k + n] + solo[k + n + 1] > 0; };
  // As maiores do chunk primeiro: o pedrisco se arruma em volta delas.
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (temSolo(x, z)) maioresDaCelula(x, z, anotarEm(Math.floor((x - x0) / LADO_TRECHO)));
  const temMargem = (x: number, z: number): boolean => { const k = (z - z0) * n + x - x0; return seixo[k] + seixo[k + 1] + seixo[k + n] + seixo[k + n + 1] > 0; };
  for (let t = 0; t < TRECHOS_PEDRAS; t++) {
    const tx = x0 + t * LADO_TRECHO, anotar = anotarEm(t);
    for (let z = z0; z < z1; z++) for (let x = tx; x < tx + LADO_TRECHO; x++) {
      const beira = temAgua && temMargem(x, z);
      if (!beira && !temSolo(x, z)) continue;
      for (let q = 0; q < CARTOES_POR_CELULA; q++) {
        const h = (s: number): number => hash2(x, z, S_CARTAO + q * 17 + s);
        // A grade tremida: as pedras não se amontoam nem deixam buraco grande.
        const px = x + ((q % VAGAS) - 0.25 + 1.5 * h(1)) / VAGAS, pz = z + (Math.floor(q / VAGAS) - 0.25 + 1.5 * h(2)) / VAGAS;
        // Sob os blocos do paredão ninguém os vê.
        if ((lajes.length && naLaje(lajes, px, pz)) || (PAREDOES_NOVOS.ligada && monte && (pedraEm(px, pz, semente, LONGE_DO_RELEVO).bloco || quedaDoMiolo(px, pz, semente, LONGE_DO_RELEVO) > INGREME))) continue;
        const c = cobertura(px, pz, ler(solo, px, pz), ler(encosta, px, pz), ler(seco, px, pz));
        // Perto da lâmina a grade de 1 u não basta: vale a água no ponto.
        const naGrade = ler(seco, px, pz), agua = beira && naGrade > -MARGEM_FUNDO - 0.6 && naGrade < 1.2 ? aguaComBordaEm(px, pz, semente) : null;
        const longe = agua ? -agua.borda : naGrade;
        const redondo = beira && longe > -MARGEM_FUNDO && h(3) < ler(seixo, px, pz) + 0.3 * (ruidoValor(px / 1.6, pz / 1.6, S_BORDA + 4) - 0.5) * smoothstep(0, 0.2, ler(seixo, px, pz));
        if (!redondo && (longe <= 0.1 || h(10) >= c.chance)) continue;
        if ((crateras.length && fundoDeCratera(crateras, px, pz)) || ocupado(px, pz, 0)) continue;
        if (redondo) {
          const y = alturaChao(campo, px, pz, semente), [gx, gz] = gradiente(px, pz), a = agua?.agua;
          // Só no raso, fora da queda, e nunca numa parede que a grade de 1 u não viu.
          if (Math.hypot(gx, gz) > ESCORRE[0] || (a && (a.nivel - y > RASO || a.declive > QUEDA || (a.queda ?? 0) > 0.1))) continue;
          // Seixo: miúdo e regular junto da água, um pouco maior para fora.
          const largura = LARGURA_SEIXO * (LARGURA_CARTAO[0] + (LARGURA_CARTAO[1] - LARGURA_CARTAO[0]) * h(4) ** 2) * (0.85 + 0.3 * smoothstep(0, 3, longe));
          const molhada = 1 - smoothstep(0.15, MOLHADO, longe + 0.4 * (h(9) - 0.5));
          matrizDeitada(cartoes, px, y, pz, 0, largura, largura, largura, gx, gz);
          tons.push(CARTAO_PEDRA.seixo * VARIANTES_CARTAO_PEDRA + Math.floor(h(6) * VARIANTES_CARTAO_PEDRA) + (h(7) < 0.5 ? 0.5 : 0), h(8), molhada > 0 ? -molhada : 0.3 * h(9));
          anotar(y);
          continue;
        }
        const aoPe = ler(pe, px, pz), trilho = ler(rampa, px, pz);
        const largura = (LARGURA_CARTAO[0] + (LARGURA_CARTAO[1] - LARGURA_CARTAO[0]) * h(4) ** 1.6)
          * (0.6 + 0.4 * c.borda) * (0.82 + 0.4 * c.mancha) * (1 + 0.3 * aoPe) * (1 - 0.25 * trilho);
        const tipo = tipoDoCartao(h(5), smoothstep(LASCA[0], LASCA[1], ler(encosta, px, pz)) * (1 - 0.7 * trilho), aoPe);
        const y = alturaChao(campo, px, pz, semente);
        const [gx, gz] = gradiente(px, pz);
        matrizDeitada(cartoes, px, y, pz, 0, largura, largura, largura, gx, gz);
        // Na mancha farta quase só desenhos cheios; na rala, os ralos.
        const desenho = Math.floor(h(6) * (VARIANTES_CARTAO_PEDRA / 2)) + (h(11) < 0.15 + 0.85 * c.mancha ? 0 : VARIANTES_CARTAO_PEDRA / 2);
        tons.push(CARTAO_PEDRA[tipo] * VARIANTES_CARTAO_PEDRA + desenho + (h(7) < 0.5 ? 0.5 : 0), h(8), 1 - c.borda * (0.55 + 0.45 * h(9)));
        anotar(y);
      }
    }
    cortes[t + 1] = tons.length / 3;
  }
  const minhas = lajes.filter((l) => l.x >= x0 && l.x < x1 && l.z >= z0 && l.z < z1);
  const kit = PAREDOES_NOVOS.ligada && monte
    ? pedraDoChunk(cx, cz, semente, LONGE_DO_RELEVO, crateras.length ? (x, z) => crateras.some((c) => seloTocaArea(c, x - 2, z - 2, 4, 4)) : undefined) : null;
  if (!cartoes.length && !pedras.length && !minhas.length && !kit) return null;
  return {
    ...(kit ? { lajes: comBlocos(malhaDasLajes(minhas, x0, z0), kit) } : minhas.length ? { lajes: malhaDasLajes(minhas, x0, z0) } : {}),
    matrizesCartoes: Float32Array.from(cartoes), tonsCartoes: Float32Array.from(tons), cortesCartoes: cortes,
    matrizesPedras: Float32Array.from(pedras), tonsPedras: Float32Array.from(tonsPedras), alturas,
  };
}

/** Quanto (0..1) o canto está ao pé de uma parede: 1 encostado nela, 0 a `PE` u ou sem parede acima. */
function pertoDaParede(em: (i: number, j: number) => number, i: number, j: number): number {
  let perto = 0;
  for (const [a, b] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) {
    const passo = Math.hypot(a, b);
    for (let d = 1; d * passo <= PE; d++) {
      if ((em(i + a * d, j + b * d) - em(i + a * (d - 1), j + b * (d - 1))) / passo > PAREDE) {
        perto = Math.max(perto, 1 - ((d - 1) * passo) / PE);
        break;
      }
    }
  }
  return perto;
}

/** O que cobre o ponto: a chance de cada cartão, quanto dele é pedra e não gramado (0..1) e a mancha (0..1: rala a farta). */
function cobertura(x: number, z: number, solo: number, encosta: number, seco: number): { chance: number; borda: number; mancha: number } {
  if (solo <= 0) return { chance: 0, borda: 0, mancha: 0 };
  const treme = ruidoValor(x / 1.3, z / 1.3, S_BORDA) - 0.5;
  const borda = smoothstep(0.25, 0.8, solo + treme * 0.7);
  const mancha = smoothstep(0.25, 0.75, 0.65 * ruidoValor(x / 5.5, z / 5.5, S_BORDA + 1) + 0.35 * ruidoValor(x / 1.7, z / 1.7, S_BORDA + 2));
  const solta = Math.max(PRESA, 1 - smoothstep(ESCORRE[0], ESCORRE[1], encosta + treme * 0.4));
  return { chance: borda * solta * (0.8 + 0.2 * mancha) * smoothstep(0.1, 0.7, seco + treme * 0.5), borda, mancha };
}

/** Quanto (0..1) do ponto é pedra solta que o corpo empurra: o chão de pedra e a margem de seixo. `chao`: a altura do chão. */
export function pedraSoltaEm(x: number, z: number, semente: number, chao: (x: number, z: number) => number): number {
  if (!MONTANHA.ligada && !SERRA_VIVA.ligada) return 0;
  const c = coberturaDaMontanha(x, z, semente, chao, daRegra);
  if (c.peso <= 0) return SERRA_VIVA.ligada && serraEm(x, z, semente) > 0.5 ? soloDaSerra(coberturaDaSerraEm(x, z, semente, chao, daSerra)) : 0;
  const q = pedraDaCobertura(c, { solo: 0, seixo: 0, feitas: 0 });
  return Math.min(1, q.solo + q.seixo);
}

function tipoDoCartao(sorte: number, inclinado: number, pe: number): TipoCartaoPedra {
  if (sorte < 0.05 + 0.05 * pe) return 'avulsa';
  const resto = (sorte - 0.05) / 0.95;
  if (resto < 0.7 * inclinado) return 'lasca';
  return resto < 0.7 * inclinado + (1 - 0.7 * inclinado) * (0.8 - 0.6 * pe) ? 'miudo' : 'cascalho';
}

/** As pedras de malha da célula: poucas no patamar, mais na encosta, muitas e maiores ao pé do paredão, quase nenhuma na trilha. */
function porPedras(
  x: number, z: number,
  zona: (px: number, pz: number) => { borda: number; chance: number; mancha: number; g: number; pe: number; rampa: number },
  por: (lasca: boolean, raio: number, px: number, pz: number, h: (s: number) => number) => void,
): void {
  for (let q = 0; q < 2; q++) {
    const h = (s: number): number => hash2(x, z, S_MEDIA + q * 17 + s);
    const px = x + h(0), pz = z + h(1), c = zona(px, pz);
    if (c.chance <= 0) continue;
    const inclinado = smoothstep(LASCA[0], LASCA[1], c.g);
    const conta = (PEDRAS.patamar + (PEDRAS.encosta - PEDRAS.patamar) * inclinado + PEDRAS.pe * c.pe) * (0.5 + c.mancha) * (1 - 0.8 * c.rampa);
    if (h(2) >= (conta / 2) * Math.min(1, c.chance * 1.4)) continue;
    const raio = (RAIO_PEDRA[0] + (RAIO_PEDRA[1] - RAIO_PEDRA[0]) * h(3) ** 2.2) * (1 + 0.35 * c.pe) * (0.7 + 0.3 * c.borda);
    por(h(4) < 0.2 + 0.6 * inclinado * (1 - c.pe), raio, px, pz, h);
  }
}

/**
 * Na última matriz de `m`, qual eixo da malha aponta para cada lado: uma das 24
 * rotações do cubo (`qual`). A mesma malha mostra outra face e outro contorno.
 */
function trocarEixos(m: number[], qual: number): void {
  const o = m.length - 16, volta = qual % 3, sinais = Math.floor(qual / 3), sx = sinais & 1 ? -1 : 1, sy = sinais & 2 ? -1 : 1, troca = qual >= 12;
  const col = [0, 1, 2].map((i) => m.slice(o + i * 4, o + i * 4 + 3));
  const novo = [0, 1, 2].map((i) => col[(i + volta) % 3]);
  if (troca) novo.reverse();
  // O terceiro sinal mantém a mão da base (nenhuma face vira do avesso).
  const s = [sx, sy, sx * sy * (troca ? -1 : 1)];
  novo.forEach((c, i) => { for (let k = 0; k < 3; k++) m[o + i * 4 + k] = c[k] * s[i]; });
}

/** Os buffers que atravessam o Worker sem cópia. */
export function buffersDasPedras(p: LotePedras): ArrayBuffer[] {
  const l = p.lajes;
  return [p.matrizesCartoes, p.tonsCartoes, p.cortesCartoes, p.matrizesPedras, p.tonsPedras, p.alturas, ...(l ? [l.posicoes, l.normais, l.cores, l.indices] : [])].map((a) => a.buffer as ArrayBuffer);
}
