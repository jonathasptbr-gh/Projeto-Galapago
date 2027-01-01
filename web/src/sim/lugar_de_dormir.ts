/**
 * ONDE O ANIMAL DORME NO MENU: o lugar mais bonito perto do início do mundo e o lado de que se olha. Seco, quase plano e de
 * grama baixa, sem nada entre ele e a câmera; no fundo, água ou mata. Puro: lê a janela pronta e não muda nada.
 */
import { ANIMAIS, medidasDe } from './animal';
import { semFios } from './fogo_janela';
import { clamp01 } from './rng';
import { cabeDePe, type ChaoDaJanela, type PontoXZ } from './saida_a_pe';

export interface ChaoDoSono extends Omit<ChaoDaJanela, 'animal'> {
  altura(x: number, z: number): number;
  /** A altura (m) do capim desenhado ali, sem contar as clareiras de terra. */
  capim(x: number, z: number): number;
  /** As árvores: o raio da copa e a altura (m) de cena em que ela começa. */
  arvores: readonly { readonly x: number; readonly z: number; readonly raio: number; readonly topo: number }[];
}
export interface LugarDeDormir extends PontoXZ {
  /** O giro da câmera (rad): ela fica em `(sen, cos)` dele a partir do animal. */
  readonly giro: number;
  /** Para onde o animal olha, no mesmo giro: de três quartos para a câmera, do lado em que o capim não tapa a cara. */
  readonly rumo: number;
  /** Quanto (0 a 1) o capim tapa o corpo e a cara. */
  readonly tapado: number;
  /** Quanto o lugar agrada. */
  readonly nota: number;
}

/** Até onde (u, em x e em z) se busca; o passo é 1, e a metade nas clareiras, que são pequenas. */
const RAIO = 20;
/** Quantos lados se olham de cada ponto. */
const LADOS = 16;
/** A folga (u) de cada lado da vista: a boa e a que ainda serve. */
const ABERTA = 1.5, APERTADA = 0.7;
/** Quanto (rad) o focinho sai do rumo da câmera, e a que distância (u) do meio do corpo fica a cara do maior deles. */
const TRES_QUARTOS = 0.65, CARA = 0.55;
/** Quanto desagrada: o capim que tapa a cara ou o corpo todo, a copa por cima, a vista apertada e o ponto mais longe. */
const PESA = { capim: 4, sombra: 0.8, apertada: 0.8, longe: 0.4 } as const;
/** Em volta dele, até aqui (u), o chão é quase plano (subida por metro) e sem árvore; e as plantas e a água, com as flores altas da beira dela, não chegam mais perto do que isto. */
const CLAREIRA = 1.5, PLANO = 0.22, SEM_PLANTA = 1, SEM_BEIRA = 3;
/** O capim (m) alto demais para se deitar nele, e o que já tapa uma cara no chão. */
const CAPIM = 0.3, TAPA = 0.15;
/** Onde (u) o capim à frente dele pode tapá-lo: mais longe a vista, que sobe isto por metro, já passa por cima. */
const NA_FRENTE = [0, 0.15, 0.3, 0.45, 0.6] as const, VISTA_DESCE = 0.42;
/** O que a câmera próxima vê dele a ela: até onde (u) e a altura que a vista ganha por metro. */
const ATE_A_CAMERA = 8, VISTA_SOBE = 0.38;
/** Uma planta tapa a vista até esta distância (u) dele; dali em diante a linha da vista passa por cima. */
const PLANTA_TAPA = 4.5;
/** A árvore tapa com o tronco (raio, u) e com a copa que pende (m abaixo do alto do tronco) até a vista, que sobe isto por metro a partir do alto dele. */
const TRONCO = 0.4, COPA_PENDE = 0.6, VISTA_ALTA = 0.45, DORSO = 0.8;
/** O fundo (u): de onde até onde, e a meia-abertura (rad). */
const FUNDO = [3, 6, 9, 13, 18] as const, ABRE = 0.3;

const capimEm = (c: ChaoDoSono, x: number, z: number): number => c.capim(x, z) * (1 - semFios(x, z));
/** O lugar serve ao maior deles: quem se escolhe depois dorme no mesmo. */
const MAIOR = ANIMAIS.reduce((a, b) => (medidasDe(b).porte > medidasDe(a).porte ? b : a));
/** A copa da árvore desce até a vista de quem olha para o animal deitado em (x, z), chão `y`? */
const copaBaixa = (p: ChaoDoSono['arvores'][number], x: number, z: number, y: number): boolean =>
  p.topo - COPA_PENDE - y < DORSO + VISTA_ALTA * Math.min(ATE_A_CAMERA, Math.hypot(p.x - x, p.z - z) + p.raio);

/** Só o lugar, sem o lado: serve para deitar ao sol, só à sombra de uma copa alta, ou nem isso (`null`)? */
export function ondeDeitar(c: ChaoDoSono, x: number, z: number): 'sol' | 'sombra' | null {
  if (capimEm(c, x, z) > CAPIM || !cabeDePe({ ...c, animal: MAIOR }, x, z)) return null;
  const y = c.altura(x, z);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, px = x + CLAREIRA * Math.cos(a), pz = z + CLAREIRA * Math.sin(a);
    if (c.agua(x + SEM_BEIRA * Math.cos(a), z + SEM_BEIRA * Math.sin(a)) > 0 || Math.abs(c.altura(px, pz) - y) > PLANO * CLAREIRA || capimEm(c, (x + px) / 2, (z + pz) / 2) > CAPIM) return null;
  }
  const junto = (p: PontoXZ, ate: number): boolean => Math.hypot(p.x - x, p.z - z) < ate;
  if (c.plantas.some((p) => junto(p, p.raio + SEM_PLANTA))) return null;
  const copas = c.arvores.filter((p) => junto(p, p.raio + CLAREIRA));
  return !copas.length ? 'sol' : copas.some((p) => junto(p, TRONCO + CLAREIRA) || copaBaixa(p, x, z, y)) ? null : 'sombra';
}

/** Nada entre o animal e a câmera posta no `giro`, com `lado` u de folga: nem copa, nem planta, nem morro. */
export function vistaLivre(c: ChaoDoSono, x: number, z: number, giro: number, lado: number): boolean {
  const dx = Math.sin(giro), dz = Math.cos(giro), y = c.altura(x, z);
  const tapa = (p: PontoXZ, raio: number, ate: number): boolean => {
    const u = (p.x - x) * dx + (p.z - z) * dz, v = Math.abs((p.x - x) * dz - (p.z - z) * dx);
    return u > -raio && u < ate + raio && v < raio + lado;
  };
  if (c.arvores.some((p) => tapa(p, TRONCO, ATE_A_CAMERA) || (copaBaixa(p, x, z, y) && tapa(p, p.raio, ATE_A_CAMERA)))) return false;
  if (c.plantas.some((p) => tapa(p, p.raio, PLANTA_TAPA))) return false;
  for (let u = 1; u <= ATE_A_CAMERA; u++) for (const v of [-0.7, 0, 0.7]) {
    if (c.agua(x + dx * u + dz * v, z + dz * u - dx * v) > 0 || c.altura(x + dx * u + dz * v, z + dz * u - dx * v) - y > u * VISTA_SOBE - 0.15) return false;
  }
  return true;
}

/** O que se vê atrás dele: água é o melhor, depois a mata; um paredão logo atrás fecha a vista. */
function fundo(c: ChaoDoSono, x: number, z: number, giro: number): number {
  const y = c.altura(x, z);
  let agua = 0, fecha = 0, mata = 0;
  for (const d of FUNDO) for (const a of [-ABRE, 0, ABRE]) {
    const px = x - Math.sin(giro + a) * d, pz = z - Math.cos(giro + a) * d;
    if (c.agua(px, pz) > 0.05) agua++;
    if (c.altura(px, pz) - y > d * 0.5) fecha++;
  }
  for (const p of c.arvores) {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), u = -(dx * Math.sin(giro) + dz * Math.cos(giro));
    if (d > 5 && d < 24 && u > d * Math.cos(2 * ABRE)) mata++;
  }
  return 1.5 * clamp01(agua / 4) + clamp01(mata / 5) - 1.5 * clamp01(fecha / 5);
}
/** O mais que `fundo` dá. */
const FUNDO_MAX = 2.5;
/** Até que altura (m) o capim tapa, para quem olha do `giro`, o que está em (x, z). */
export function capimTapa(c: ChaoDoSono, x: number, z: number, giro: number): number {
  return NA_FRENTE.reduce<number>((m, u) => Math.max(m, capimEm(c, x + Math.sin(giro) * u, z + Math.cos(giro) * u) - VISTA_DESCE * u), 0);
}
/** Onde fica a cara do maior deles, olhando para `rumo`. */
export const caraEm = (x: number, z: number, rumo: number): PontoXZ => ({ x: x + CARA * Math.sin(rumo), z: z + CARA * Math.cos(rumo) });

/** O lugar que mais agrada em volta de `perto`; `null` se nenhum serve. */
export function lugarDeDormir(c: ChaoDoSono, perto: PontoXZ): LugarDeDormir | null {
  let melhor: LugarDeDormir | null = null;
  for (let i = -RAIO; i <= RAIO; i += 0.5) for (let j = -RAIO; j <= RAIO; j += 0.5) {
    const x = perto.x + i, z = perto.z + j;
    const onde = (i % 1 || j % 1) && semFios(x, z) < 0.9 ? null : ondeDeitar(c, x, z);
    if (!onde) continue;
    const daqui = -PESA.longe * (Math.hypot(i, j) / RAIO) - (onde === 'sol' ? 0 : PESA.sombra);
    for (let k = 0; k < LADOS; k++) {
      const giro = (k * 2 * Math.PI) / LADOS - Math.PI, corpo = capimTapa(c, x, z, giro);
      const tapa = [1, -1].map((s) => caraEm(x, z, giro + s * TRES_QUARTOS)).map((p) => (clamp01(corpo / TAPA) + clamp01(capimTapa(c, p.x, p.z, giro) / TAPA)) / 2);
      const s = tapa[1] < tapa[0] ? 1 : 0, aqui = daqui - PESA.capim * tapa[s];
      // A vista e o fundo custam caro: só se ainda dá para ganhar do melhor.
      if (melhor && aqui + FUNDO_MAX <= melhor.nota) continue;
      const aberta = vistaLivre(c, x, z, giro, ABERTA);
      if (!aberta && !vistaLivre(c, x, z, giro, APERTADA)) continue;
      const nota = aqui + fundo(c, x, z, giro) - (aberta ? 0 : PESA.apertada);
      if (!melhor || nota > melhor.nota) melhor = { x, z, giro, rumo: giro + (s ? -TRES_QUARTOS : TRES_QUARTOS), tapado: tapa[s], nota };
    }
  }
  return melhor;
}
