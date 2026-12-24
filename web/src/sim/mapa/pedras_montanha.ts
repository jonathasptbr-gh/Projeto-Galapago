/**
 * MA1: onde ficam as pedras da montanha, por zona do chão — pé do paredão,
 * parede, borda, patamar e sopé. Puro: hash da célula de mundo e o chão em
 * volta dela; a mesma célula dá a mesma pedra em qualquer janela.
 */
import { TOPO_DA_QUEDA, cachoeirasNaArea, naCachoeira, pedrasDaCachoeira } from './cachoeiras';
import { coberturaDaMontanha, coberturaVazia, temAguaPerto } from './cobertura_montanha';
import { FECHA, VAO_DA_FORMACAO, fechaCanto, fechaPassagem, formacoesDaMontanha, noPeDaFormacao } from './formacoes_montanha';
import { PAREDOES_NOVOS } from './relevo_opcao';
import { pedrasNaMargem, type MargemMontanha } from './margem_montanha';
import { MONTANHA, RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { pedraEm } from './montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm, beiraDoAltoDoRelevo, granitoDoRelevo, rampaDoRelevo } from './relevo';
import { desenhoNaDisputa, grupoDePedras, type Disputa } from './grupo_pedras';
import { LONGE_DO_PASSO, travessiasNaArea, type Travessia } from './travessias_montanha';
import { AFLORAMENTO, FUNDO_DO_ROCHEDO, ALTO_DO_DESENHO, LAJE, TOPO_DAGUA, TOPO_PASSO, type FormaPedra } from '../pedra_malha';
import { distAoSegmento } from '../rng';
import { hash2, ruidoValor, smoothstep } from './ruido';

export type ZonaPedra = 'parede' | 'pe' | 'borda' | 'patamar' | 'sope' | 'margem' | 'agua' | 'miuda' | 'formacao' | 'queda';

export interface PedraDaMontanha {
  forma: FormaPedra;
  zona: ZonaPedra;
  x: number;
  z: number;
  /** Meia escala no chão e na altura (1 = a malha). */
  escala: number;
  alto: number;
  giro: number;
  /** MA4c: a meia escala ao longo da parede, quando não é `escala`. */
  largo?: number;
  /** Quanto (u) ela entra no chão. */
  afunda: number;
  /** Inclinação da pedra: [ângulo, dx, dz] (`ItemFlora.inclina`). */
  inclina?: [number, number, number];
  /** Barra a criatura (matacão e bloco); o cascalho e a pedra da parede, não. */
  barra: boolean;
  /** MA4: de granito (0) ou de rocha em camadas (1): a malha das formas que têm uma por rocha, e a cor de todas. */
  rocha: 0 | 1;
  /** PT1b: qual dos desenhos da forma (0 a 3), quando o lugar o escolhe. */
  desenho?: number;
  /** MA4: os círculos que barram, quando não são o da própria pedra (o arco tem dois). */
  pes?: ReadonlyArray<{ x: number; z: number; raio: number }>;
}

/** Tangente da inclinação que já é parede (48°) e a do chão de patamar (~37°). */
export const PAREDE = 1.1;
const PLANO = 0.75;
/** Até onde (u) vai o pé do paredão e a borda dele. */
const PE = 3.4;
const BORDA = 1.8;

/** Quanto (u) em volta das células pedidas o chão é lido: o pé e a passagem da maior pedra. */
const MARGEM = 9;
/** Soma (u) do maciço em que o sopé começa a ter pedras e em que acaba. */
const SOPE: readonly [number, number] = [1.5, 12];
/** Altura (u) do maciço a partir da qual o patamar vira campo de blocos. */
const ALTO: readonly [number, number] = [60, 95];

/** Chance por célula de 1 u de cada pedra em cada zona. */
const CHANCE = {
  afloramento: 0.13,
  /** A pedra miúda presa numa fenda da parede. */
  parede: 0.06,
  blocoDoPe: 0.12,
  borda: 0.16,
  matacao: 0.012,
  matacaoNoAlto: 0.045,
  matacaoNoSope: 0.01,
  /** O punhado de cascalho tem seis pedras; o miúdo do chão é do `chao_pedras`. */
  cascalho: 0.02,
  cascalhoNoSope: 0.05,
  /** Laje por célula no miolo da mancha. */
  laje: 0.2,
} as const;

/** MA4. Quanto (u) o chão pode fugir do plano da laje, na beira dela, e a grama acima da qual ela não nasce. */
const LAJE_PLANA = 0.14;
const GRAMA_DA_LAJE = 0.5;
/** A saliência: o lado (u) da célula que dá no máximo uma, a chance dela, e quanto (u) de parede tem de haver embaixo e em cima. */
const CELULA_SALIENCIA = 5;
const CHANCE_SALIENCIA = 0.55;
const PAREDE_EMBAIXO = 5;
const PAREDE_EM_CIMA = 1.6;
const SAL_LAJE = 57301;
const SAL_SALIENCIA = 57331;
/** Quanto a chance de sair bloco (não matacão) muda com a rocha: o granito arredonda, a de camadas quebra em caixa. */
const BLOCO_DA_ROCHA = [-0.32, 0.18] as const;

/** MA4c: a escala a partir da qual a pedra exposta é um rochedo. */
export const GRANDE = 0.55;
/** O afloramento: quanto (× a escala) o chão pode ficar para dentro da face dele, e a maior correção (rad) da inclinação. */
const FACE_LISA = 0.3;
const DEITA = 0.35;
/** Quanto (× a escala) ele sai da face, e a altura (u) de rocha que pode ficar sobre o chão em que ela anda: ele não barra. */
const SAI_DA_FACE = 0.45;
const SOBRE_O_CHAO = 0.45;
/** O rochedo: o raio da pegada (× a escala) e o quanto (× a escala) ele afunda, no máximo, para assentar. */
const PEGADA = 1;
const AFUNDA_ATE = 0.45;

const S_PEDRA = 57041;

/** O chão lido uma vez em cada canto de célula do retângulo e interpolado: a volta de cada pedra o lê dezenas de vezes. */
function chaoGuardado(x0: number, z0: number, x1: number, z1: number, chao: (x: number, z: number) => number): (x: number, z: number) => number {
  const n = x1 - x0 + 1, h = new Float32Array(n * (z1 - z0 + 1));
  for (let j = 0, k = 0; j <= z1 - z0; j++) for (let i = 0; i < n; i++) h[k++] = chao(x0 + i, z0 + j);
  return (x, z) => {
    const u = x - x0, v = z - z0, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * n + i;
    return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + n] * (1 - fx) + h[k + n + 1] * fx) * fz;
  };
}

type SemRocha = Omit<PedraDaMontanha, 'rocha'>;

/**
 * MA4c: o afloramento, a própria parede que sobressai: quase todo enterrado,
 * virado para onde ela desce. No granito é comprido morro abaixo (as fendas
 * são a prumo); na rocha em camadas, deitado e largo. Onde a parede vira ou
 * acaba ele diminui e, se nem assim assenta, não nasce: exposto, seria uma
 * pedra pendurada.
 */
function afloramento(x: number, z: number, y: number, g: number, dx: number, dz: number, granito: boolean, h: (q: number) => number, relevo: (x: number, z: number) => number): SemRocha | null {
  const cheia = 0.9 + 1.5 * h(4) ** 1.4, estica = granito ? 0.75 + 0.3 * h(5) : 1.15 + 0.7 * h(5), alto = granito ? 1.15 + 0.6 * h(7) : 0.7 + 0.3 * h(7);
  for (const escala of [cheia, 0.7 * cheia, 0.5 * cheia]) {
    // A face dele contra o chão, nas beiras: positivo, o chão ficou para dentro.
    const a = AFLORAMENTO.largo * escala * estica, b = (AFLORAMENTO.alto * escala * alto) / g;
    let fora = 0;
    for (const u of [-1, -0.5, 0.5, 1]) for (const v of [-1, 0, 1]) {
      const px = x + dz * a * u + dx * b * v, pz = z - dx * a * u + dz * b * v;
      fora = Math.max(fora, (y - g * b * v - relevo(px, pz)) / Math.hypot(1, g));
    }
    // As costas ficam dentro da rocha (numa crista fina sairiam do outro lado) e a frente não cobre chão em que ela anda.
    const h1 = Math.hypot(1, g), fundo = (1.15 * AFLORAMENTO.entra * escala) / h1, frente = (SAI_DA_FACE * escala) / h1;
    for (const u of [-1.15, 0, 1.15]) for (const v of [-1, 0, 1, 1.4]) {
      const cx = x + dz * a * u, cz = z - dx * a * u, d = b * v, tras = d - g * fundo, lado = d + g * frente;
      if (v <= 1 && relevo(cx + dx * tras, cz + dz * tras) < y - g * d - fundo + 0.1) fora = Infinity;
      const px = cx + dx * lado, pz = cz + dz * lado, e = relevo(px, pz);
      if (y - g * d + frente - e > SOBRE_O_CHAO && relevo(px - 0.5 * dx, pz - 0.5 * dz) - relevo(px + 0.5 * dx, pz + 0.5 * dz) < PLANO) fora = Infinity;
    }
    if (fora > FACE_LISA * escala) continue;
    const deita = Math.max(-DEITA, Math.min(DEITA, Math.atan(AFLORAMENTO.tangente * alto) - Math.atan(g)));
    // Afunda pela normal o que a parede fugiu: a beira solta não fica à mostra.
    return { forma: 'afloramento', zona: 'parede', x, z, escala, largo: escala * estica, alto, giro: Math.atan2(dx, dz), afunda: 0.5 * fora * Math.hypot(1, g), inclina: [-deita, dx, dz], barra: false };
  }
  return null;
}

/** A pedra exposta: a grande vira rochedo e afunda até assentar em volta toda; sem chão que a apoie, encolhe até ser uma pequena. */
function exposta(p: SemRocha, relevo: (x: number, z: number) => number): SemRocha {
  if (p.escala < GRANDE) return p;
  const y = relevo(p.x, p.z), r = PEGADA * p.escala, tomba = Math.sin(p.inclina?.[0] ?? 0);
  let falta = 0;
  for (let i = 0; i < 8; i++) {
    const c = Math.cos((i * Math.PI) / 4), s = Math.sin((i * Math.PI) / 4);
    // Para o lado oposto ao do tombo a base sobe.
    falta = Math.max(falta, y - relevo(p.x + r * c, p.z + r * s) - tomba * r * (p.inclina ? c * p.inclina[1] + s * p.inclina[2] : 0));
  }
  const afunda = Math.max(p.afunda, falta + 0.08 - FUNDO_DO_ROCHEDO * p.escala * p.alto);
  return afunda > AFUNDA_ATE * p.escala ? exposta({ ...p, escala: 0.8 * p.escala, afunda: 0.8 * p.afunda }, relevo) : { ...p, forma: p.desenho === undefined ? 'rochedo' : p.forma, afunda };
}

/** A saliência da célula de 5 u: na parede alta, longe do pé e da borda; não barra, e passa-se por baixo. */
function saliencia(cx: number, cz: number, relevo: (x: number, z: number) => number): Omit<PedraDaMontanha, 'rocha'> | null {
  const h = (q: number): number => hash2(cx, cz, SAL_SALIENCIA + q);
  const x = (cx + 0.1 + 0.8 * h(0)) * CELULA_SALIENCIA, z = (cz + 0.1 + 0.8 * h(1)) * CELULA_SALIENCIA;
  const gx = relevo(x + 0.8, z) - relevo(x - 0.8, z), gz = relevo(x, z + 0.8) - relevo(x, z - 0.8), g = Math.hypot(gx, gz);
  if (g < 1.6 * PAREDE || h(2) > CHANCE_SALIENCIA) return null;
  const dx = -gx / g, dz = -gz / g, y = relevo(x, z);
  if (relevo(x - 1.2 * dx, z - 1.2 * dz) - y < PAREDE_EM_CIMA) return null;
  let pe = y;
  for (let d = 0.8; d <= 6.5; d += 0.8) {
    const agora = relevo(x + d * dx, z + d * dz);
    if (pe - agora < 0.8 * PLANO) break;
    pe = agora;
  }
  if (y - pe < PAREDE_EMBAIXO) return null;
  const escala = 0.65 + 0.6 * h(3);
  return { forma: 'saliencia', zona: 'parede', x, z, escala, alto: 0.8 + 0.4 * h(4), giro: Math.atan2(dx, dz), afunda: 0, barra: false };
}

/** Escala acima da qual a pedra da margem barra: a menor ela pisa e salta por cima. */
const BARRA_DE = 0.34;
/** Folga (u) de chão livre entre duas pedras que barram na margem: por ali se chega à água. */
const VAO_LIVRE = 1.25;
/** A maior escala da pedra da margem e quantas células em volta uma pode encostar na outra. */
const MAIOR = 1.75;
const VIZINHAS = Math.ceil(2 * FECHA * MAIOR + VAO_LIVRE);
/** Lâmina (u) além da linha d'água em que nasce a rocha do meio da água, e a chance dela por célula, na água parada e na forte. */
const NO_MEIO = 0.8;
const CHANCE_NA_AGUA: readonly [number, number] = [0.03, 0.1];

/** Quanto (u) o topo da rocha do meio da água passa dela; a rocha esticada além de `ESTICA` não nasce. */
const FORA_DAGUA = 0.3;
const ESTICA = 1.5;
/** No lago a rocha fica perto da margem (u além da linha d'água), e só esta fração delas, mais longe. */
const PERTO_NO_LAGO = 3;
const LONGE_NO_LAGO = 0.04;
/** Força da corrente que come a quina da rocha. */
const LAVA = 0.45;
/** Distância (u) em que duas que barram, e duas médias, não podem ter o mesmo desenho. */
const PERTO_PARA_REPETIR = 3;
const PERTO_MEDIA = 1;
/** Quantas células em volta as pedras da água podem perguntar por candidatas. */
const VOLTA = Math.max(VIZINHAS, 2 * PERTO_PARA_REPETIR);
/** Escala da pedra da travessia, a menor e a maior, e quanto (u) ela entra no leito. */
const ESCALA_PASSO: readonly [number, number] = [0.66, 0.76];
const AFUNDA_PASSO = 0.15;

/** A meia largura (u) do caminho das travessias em que nem pedra miúda nasce, e quanto (u) ela fica abaixo do topo do passo. */
const CAMINHO = 0.8;
const ABAIXO_DO_PASSO = 0.03;
const foraDoCaminho = (passos: readonly Travessia[]) => (x: number, z: number, escala: number): boolean =>
  passos.every((t) => distAoSegmento(x, z, ...t.margens[0], ...t.margens[1]) > CAMINHO + escala);

/** A pedra deixa livres as travessias e o chegar às margens delas? */
const longeDosPassos = (passos: readonly Travessia[], x: number, z: number, escala: number): boolean =>
  passos.every((t) => distAoSegmento(x, z, ...t.margens[0], ...t.margens[1]) > LONGE_DO_PASSO + FECHA * escala);

interface CandidataMargem extends Disputa { escala: number; forca: number; naAgua: boolean; h: (q: number) => number }

/**
 * MA3: as pedras da margem e as rochas do meio da água. Cada célula dá no
 * máximo uma que barra e duas menores. A que barra só fica se nenhuma vizinha
 * de sorteio maior a apertar: entre duas há sempre passagem até a água.
 */
function pedrasDaAgua(x0: number, z0: number, x1: number, z1: number, semente: number, relevo: (x: number, z: number) => number, chao: (x: number, z: number) => number, passos: readonly Travessia[], out: Array<Omit<PedraDaMontanha, 'rocha'>>): void {
  const c = coberturaVazia(), lidas = new Map<number, CandidataMargem | null>(), n = x1 - x0 + 2 * VOLTA;
  const margemEm = (x: number, z: number): MargemMontanha | null => (temAguaPerto(x, z, semente) && coberturaDaMontanha(x, z, semente, relevo, c).peso > 0 ? c.margem : null);
  const candidata = (cx: number, cz: number): CandidataMargem | null => {
    const chave = (cz - z0 + VOLTA) * n + cx - x0 + VOLTA;
    let p = lidas.get(chave);
    if (p !== undefined) return p;
    p = null;
    const h = (q: number): number => hash2(cx, cz, S_PEDRA + 100 + q);
    const x = cx + 0.1 + 0.8 * h(0), z = cz + 0.1 + 0.8 * h(1), m = margemEm(x, z);
    if (m) {
      if (m.dist < -NO_MEIO) {
        if (h(3) < CHANCE_NA_AGUA[0] + (CHANCE_NA_AGUA[1] - CHANCE_NA_AGUA[0]) * m.forca) {
          const parada = beiraDoAltoDoRelevo(x, z, 1, semente).parada > 0.5;
          if (!parada || m.dist > -PERTO_NO_LAGO || h(11) < LONGE_NO_LAGO) p = { x, z, vez: h(3) + h(9), escala: 0.7 + 0.75 * h(4), forca: m.forca, naAgua: true, h };
        }
      } else {
        const ha = pedrasNaMargem(m);
        if (h(3) < ha.grande) p = { x, z, vez: h(3) + h(9), escala: Math.min(MAIOR, 0.5 + (0.5 + 0.75 * m.forca) * h(4) ** 1.5 * 1.1), forca: m.forca, naAgua: false, h };
      }
    }
    lidas.set(chave, p);
    return p;
  };
  /** Os sorteios da média `q` da célula. */
  const daMedia = (cx: number, cz: number, q: number) => (w: number): number => hash2(cx, cz, S_PEDRA + 120 + 10 * q + w);
  /** As duas médias que cada célula pode dar. */
  const duasMedias = new Map<number, Disputa[]>();
  const mediasEm = (cx: number, cz: number): Disputa[] => {
    const chave = (cz - z0 + VOLTA) * n + cx - x0 + VOLTA;
    let l = duasMedias.get(chave);
    if (!l) {
      l = [];
      for (let q = 0; q < 2; q++) {
        const h = daMedia(cx, cz, q), x = cx + h(0), z = cz + h(1), m = margemEm(x, z);
        if (m && h(3) < pedrasNaMargem(m).media) l.push({ x, z, vez: q + h(6) });
      }
      duasMedias.set(chave, l);
    }
    return l;
  };
  /** Quem está nas células a até `R` da pedra. */
  const emVolta = <T extends Disputa>(R: number, em: (cx: number, cz: number) => readonly T[]) => (p: T): T[] => {
    const l: T[] = [], cx = Math.floor(p.x), cz = Math.floor(p.z);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) for (const v of em(cx + dx, cz + dz)) if (v !== p) l.push(v);
    return l;
  };
  const grandesPerto = emVolta<CandidataMargem>(Math.ceil(PERTO_PARA_REPETIR), (cx, cz) => { const v = candidata(cx, cz); return v ? [v] : []; });
  const mediasPerto = emVolta(PERTO_MEDIA, mediasEm);
  const livreDoCaminho = foraDoCaminho(passos);
  const miudas = (x: number, z: number, r: number, h: (q: number) => number, topo?: number): void => {
    for (const m of grupoDePedras(x, z, r, semente, chao, h, topo, livreDoCaminho)) out.push({ ...m, forma: 'calhau', zona: 'miuda', barra: false });
  };
  for (const t of passos) {
    const [um] = t.pedras, h = (q: number): number => hash2(Math.floor(um.x * 4), Math.floor(um.z * 4), S_PEDRA + 300 + q);
    for (const [k, p] of t.pedras.entries()) {
      if (p.x < x0 || p.x >= x1 || p.z < z0 || p.z >= z1) continue;
      const escala = ESCALA_PASSO[0] + (ESCALA_PASSO[1] - ESCALA_PASSO[0]) * h(4 * k);
      out.push({ forma: 'passo', zona: 'agua', x: p.x, z: p.z, escala, alto: (p.topo - chao(p.x, p.z) + AFUNDA_PASSO) / (TOPO_PASSO * escala), giro: h(4 * k + 1) * Math.PI * 2, afunda: AFUNDA_PASSO, barra: true, desenho: (k + Math.floor(4 * h(99))) % 4 });
    }
    // A primeira pedra responde pela travessia toda: uns ao lado de uma delas, uns na margem de onde se parte.
    if (um.x < x0 || um.x >= x1 || um.z < z0 || um.z >= z1) continue;
    const meio = t.pedras[Math.floor(h(98) * t.pedras.length)], topo = Math.min(...t.pedras.map((p) => p.topo)) - ABAIXO_DO_PASSO;
    miudas(meio.x, meio.z, CAMINHO, (q) => h(100 + q), topo);
    miudas(...t.margens[0], CAMINHO, (q) => h(400 + q));
  }
  for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
    const p = candidata(cx, cz);
    if (p) {
      let livre = rampaDoRelevo(p.x, p.z, semente) <= 0 && longeDosPassos(passos, p.x, p.z, p.escala);
      for (let dz = -VIZINHAS; dz <= VIZINHAS && livre; dz++) for (let dx = -VIZINHAS; dx <= VIZINHAS && livre; dx++) {
        const v = dx || dz ? candidata(cx + dx, cz + dz) : null;
        if (v && v.vez > p.vez && Math.hypot(v.x - p.x, v.z - p.z) < FECHA * (v.escala + p.escala) + VAO_LIVRE) livre = false;
      }
      const desenho = desenhoNaDisputa(p, grandesPerto, PERTO_PARA_REPETIR, 1);
      let alto = ALTO_DO_DESENHO[desenho] * (0.85 + 0.35 * p.h(5));
      if (livre && p.naAgua) {
        const agua = aguaFixaEm(p.x, p.z, semente);
        alto = agua ? Math.max(alto, (agua.nivel - chao(p.x, p.z) + FORA_DAGUA + 0.2 * p.escala) / (TOPO_DAGUA * p.escala)) : Infinity;
        livre = alto <= ESTICA;
      }
      if (livre && !fechaPassagem(p.x, p.z, p.escala, relevo) && !noPeDaFormacao(p.x, p.z, semente, FECHA * p.escala + VAO_DA_FORMACAO)) {
        const rumo = p.h(7) * Math.PI * 2;
        const pedra: SemRocha = { forma: p.forca > LAVA ? 'lavada' : 'quebrada', desenho, zona: p.naAgua ? 'agua' : 'margem', x: p.x, z: p.z, escala: p.escala, alto, giro: p.h(2) * Math.PI * 2, afunda: 0.2 * p.escala, ...(p.naAgua ? { inclina: [0.04 + 0.12 * p.h(8), Math.cos(rumo), Math.sin(rumo)] as [number, number, number] } : {}), barra: true };
        out.push(p.naAgua ? pedra : exposta(pedra, relevo));
        // A do meio da água tem sempre as dela; a da margem, só se está sozinha.
        if (p.naAgua || grandesPerto(p).every((v) => Math.hypot(v.x - p.x, v.z - p.z) > PERTO_PARA_REPETIR)) miudas(p.x, p.z, 0.7 * p.escala, (q) => p.h(200 + q));
      }
    }
    for (const p of mediasEm(cx, cz)) {
      const { x, z } = p, h = daMedia(cx, cz, Math.floor(p.vez));
      const escala = 0.2 + (BARRA_DE - 0.2) * h(4);
      out.push({ forma: 'calhau', desenho: desenhoNaDisputa(p, mediasPerto, PERTO_MEDIA, 2), zona: 'margem', x, z, escala, alto: 0.65 + 0.35 * h(5), giro: h(2) * Math.PI * 2, afunda: 0.25 * escala, barra: false });
    }
  }
}

/** O ponto está dentro de uma pedra que barra? */
export function dentroDeRochedo(x: number, z: number, semente: number, chao: (x: number, z: number) => number): boolean {
  if (!MONTANHA.ligada) return false;
  const R = 8, i = Math.floor(x), j = Math.floor(z);
  return pedrasDaMontanha(i - R, j - R, i + R, j + R, semente, chao).some((p) => p.barra && !p.pes && Math.hypot(p.x - x, p.z - z) < Math.max(p.largo ?? 0, p.escala));
}

/** As pedras com a célula em `[x0, x1) × [z0, z1)`; `chao` é a altura do chão desenhado. */
export function pedrasDaMontanha(
  x0: number, z0: number, x1: number, z1: number, semente: number, chao: (x: number, z: number) => number,
): PedraDaMontanha[] {
  if (!MONTANHA.ligada) return [];
  const m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) >= RAIO_MACICO) return [];
  const out: Array<Omit<PedraDaMontanha, 'rocha'>> = [], cob = coberturaVazia();
  /** 0..1: quanto a pedra puxa para bloco, com a rocha do lugar. */
  const bloco = (p: number, x: number, z: number): number => p + BLOCO_DA_ROCHA[granitoDoRelevo(x, z, semente) > 0.5 ? 0 : 1];
  const passos = travessiasNaArea(x0, z0, x1, z1, semente);
  const relevo = chaoGuardado(x0 - MARGEM, z0 - MARGEM, x1 + MARGEM, z1 + MARGEM, chao);
  const por = (p: SemRocha): void => { out.push(exposta(p, relevo)); };
  for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
    const h = (q: number): number => hash2(cx, cz, S_PEDRA + q);
    const x = cx + 0.1 + 0.8 * h(0), z = cz + 0.1 + 0.8 * h(1);
    const lisa = somaDaMontanha(x, z, semente);
    if (lisa < SOPE[0]) continue;
    const y = relevo(x, z);
    const gx = (relevo(x + 0.6, z) - relevo(x - 0.6, z)) / 1.2, gz = (relevo(x, z + 0.6) - relevo(x, z - 0.6)) / 1.2;
    const g = Math.hypot(gx, gz);
    const giro = h(2) * Math.PI * 2, sorte = h(3), tam = h(4), alto = 0.85 + 0.4 * h(5);
    // Rumo da descida.
    const dx = g > 0.02 ? -gx / g : Math.cos(giro), dz = g > 0.02 ? -gz / g : Math.sin(giro);
    // Os paredões novos são feitos dos próprios blocos.
    if (PAREDOES_NOVOS.ligada && (g > PAREDE || pedraEm(x, z, semente, LONGE_DO_RELEVO).bloco)) continue;
    if (g > PAREDE) {
      if (sorte < CHANCE.afloramento) {
        const p = afloramento(x, z, y, g, dx, dz, granitoDoRelevo(x, z, semente) > 0.5, h, relevo);
        if (p) out.push(p);
      } else if (sorte < CHANCE.afloramento + CHANCE.parede) {
        const escala = 0.22 + 0.3 * tam;
        out.push({ forma: h(6) < bloco(0.75, x, z) ? 'bloco' : 'matacao', zona: 'parede', x, z, escala, alto, giro, afunda: escala * (0.55 + 0.25 * h(7)), inclina: [0.25 + 0.5 * h(8), dx, dz], barra: false });
      }
      continue;
    }
    if (g > PLANO) {
      if (sorte < CHANCE.cascalho) out.push(punhado('parede', x, z, 0.8 + 0.5 * tam, giro, g, dx, dz));
      continue;
    }
    const rampa = rampaDoRelevo(x, z, semente);
    // O pé e a borda: há parede a até `PE` u morro acima, ou a até `BORDA` u morro abaixo?
    let pe = Infinity, borda = false;
    for (let i = 0; i < 8; i++) {
      const c = Math.cos((i * Math.PI) / 4), s = Math.sin((i * Math.PI) / 4);
      let antes = y;
      for (let d = 0.8; d <= PE && d < pe; d += 0.8) {
        const agora = relevo(x + c * d, z + s * d), sobe = (agora - antes) / 0.8;
        if (sobe > PAREDE) { pe = d; break; }
        if (sobe < -PAREDE && d <= BORDA) { borda = true; break; }
        antes = agora;
      }
    }
    // De perto, no chão exato: a prateleira de meia unidade não aparece no guardado.
    const cabe = (escala: number): boolean => rampa <= 0 && longeDosPassos(passos, x, z, escala) && !noPeDaFormacao(x, z, semente, FECHA * escala + VAO_DA_FORMACAO) && !fechaPassagem(x, z, escala, relevo) && !fechaCanto(x, z, escala, chao);
    if (pe < Infinity) {
      if (sorte < CHANCE.blocoDoPe) {
        const escala = 0.45 + 1.35 * tam ** 1.6;
        if (!cabe(escala)) continue;
        por({ forma: h(6) < bloco(0.7, x, z) ? 'bloco' : 'matacao', zona: 'pe', x, z, escala, alto, giro, afunda: 0.22 * escala, inclina: [0.35 * h(8), dx, dz], barra: true });
      } else if (h(9) < (0.2 - 0.04 * pe) * (1 - 0.7 * rampa)) {
        out.push(punhado('pe', x, z, 0.55 + 0.35 * h(10), giro, g, dx, dz));
      }
      continue;
    }
    if (borda) {
      if (sorte < CHANCE.borda && cabe(0.4 + 0.75 * tam)) por({ forma: h(6) < bloco(0.6, x, z) ? 'bloco' : 'matacao', zona: 'borda', x, z, escala: 0.4 + 0.75 * tam, alto, giro, afunda: 0.2, barra: true });
      continue;
    }
    const noSope = lisa < SOPE[1];
    const chance = noSope ? CHANCE.matacaoNoSope : CHANCE.matacao + (CHANCE.matacaoNoAlto - CHANCE.matacao) * smoothstep(ALTO[0], ALTO[1], lisa);
    if (sorte < chance) {
      const escala = 0.6 + 1.6 * tam ** 1.8;
      if (!cabe(escala)) continue;
      por({ forma: h(6) < bloco(0.4, x, z) ? 'bloco' : 'matacao', zona: noSope ? 'sope' : 'patamar', x, z, escala, alto, giro, afunda: 0.2 * escala, barra: true });
      continue;
    }
    // MA4: a laje rente ao chão, em manchas, onde a rocha aflora entre o capim.
    if (!noSope && g < 0.5 && h(12) < CHANCE.laje * smoothstep(0.42, 0.66, ruidoValor(x / 9, z / 9, SAL_LAJE + semente))) {
      const escala = 0.8 + 1.1 * h(13) ** 1.5, r = LAJE.largo * escala;
      let plana = rampa <= 0;
      for (let i = 0; i < 6 && plana; i++) {
        const c = r * Math.cos((i * Math.PI) / 3), s = r * Math.sin((i * Math.PI) / 3);
        plana = Math.abs(chao(x + c, z + s) - y - gx * c - gz * s) < LAJE_PLANA;
      }
      if (plana && coberturaDaMontanha(x, z, semente, relevo, cob).grama < GRAMA_DA_LAJE) {
        out.push({ forma: 'laje', zona: 'patamar', x, z, escala, alto: 1, giro, afunda: 0, inclina: [Math.atan(g), dx, dz], barra: false });
        continue;
      }
    }
    // Cascalho em manchas.
    const mancha = smoothstep(0.35, 0.65, ruidoValor(x / 7, z / 7, S_PEDRA + 20)) * 2;
    if (h(9) < (noSope ? CHANCE.cascalhoNoSope : CHANCE.cascalho) * mancha) {
      out.push(punhado(noSope ? 'sope' : 'patamar', x, z, 0.5 + 0.35 * h(10), giro, g, dx, dz));
    }
  }
  pedrasDaAgua(x0, z0, x1, z1, semente, relevo, chao, passos, out);
  const L = CELULA_SALIENCIA;
  if (!PAREDOES_NOVOS.ligada) for (let cz = Math.floor(z0 / L); cz * L < z1; cz++) for (let cx = Math.floor(x0 / L); cx * L < x1; cx++) {
    // A célula dela pode passar da janela: só lê o chão de quem nasce aqui dentro.
    const x = (cx + 0.1 + 0.8 * hash2(cx, cz, SAL_SALIENCIA)) * L, z = (cz + 0.1 + 0.8 * hash2(cx, cz, SAL_SALIENCIA + 1)) * L;
    if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
    const p = saliencia(cx, cz, relevo);
    if (p && (!p.barra || longeDosPassos(passos, p.x, p.z, p.escala))) out.push(p);
  }
  for (const f of formacoesDaMontanha(semente)) {
    if (f.x < x0 || f.x >= x1 || f.z < z0 || f.z >= z1) continue;
    out.push({ forma: f.tipo, zona: 'formacao', x: f.x, z: f.z, escala: f.escala, alto: f.alto, giro: f.giro, afunda: f.afunda, barra: true, pes: f.pes });
  }
  return comCachoeiras(out, x0, z0, x1, z1, semente, chao).map((p) => ({ ...p, rocha: granitoDoRelevo(p.x, p.z, semente) > 0.5 ? 0 : 1 }));
}


/** MA4b: soma as pedras das cachoeiras e tira as que nasceriam em cima delas ou as apertariam; a travessia e as formações ficam. */
function comCachoeiras(lista: Array<Omit<PedraDaMontanha, 'rocha'>>, x0: number, z0: number, x1: number, z1: number, semente: number, chao: (x: number, z: number) => number): Array<Omit<PedraDaMontanha, 'rocha'>> {
  const quedas = cachoeirasNaArea(x0, z0, x1, z1, semente);
  if (!quedas.length) return lista;
  const out = lista.filter((p) => p.forma === 'passo' || p.zona === 'formacao' || !naCachoeira(p.x, p.z, p.escala, p.barra, quedas, semente));
  for (const q of quedas) for (const p of pedrasDaCachoeira(q, semente)) {
    if (p.x < x0 || p.x >= x1 || p.z < z0 || p.z >= z1) continue;
    const { topo, ...pedra } = p;
    out.push({ ...pedra, zona: 'queda', afunda: chao(p.x, p.z) - topo + (TOPO_DA_QUEDA[p.forma] ?? 0) * p.escala * p.alto });
  }
  return out;
}

/** Um punhado de cascalho deitado na encosta. */
function punhado(zona: ZonaPedra, x: number, z: number, escala: number, giro: number, g: number, dx: number, dz: number): Omit<PedraDaMontanha, 'rocha'> {
  return { forma: 'cascalho', zona, x, z, escala, alto: 1, giro, afunda: 0.02, inclina: [Math.atan(g), dx, dz], barra: false };
}
