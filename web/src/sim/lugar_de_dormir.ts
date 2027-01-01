/**
 * ONDE O ANIMAL DORME NO MENU: o lugar mais bonito perto do início do mundo e o lado de que se olha. Seco, quase plano e de
 * grama baixa, sem nada entre ele e a câmera; no fundo, água ou mata. Puro: lê a janela pronta e não muda nada.
 */
import { ANIMAIS, medidasDe } from './animal';
import { naClareira } from './fogo_janela';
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
  /** Quanto o lugar agrada. */
  readonly nota: number;
}

/** As buscas, da melhor à última: até onde (u, em x e em z), o passo entre dois pontos, a folga (u) de cada lado da vista, e se serve à sombra de uma copa alta. */
const BUSCAS = [
  { raio: 11.5, passo: 1, lado: 1.5, sombra: false }, { raio: 20, passo: 1, lado: 1.5, sombra: false },
  { raio: 20, passo: 1, lado: 1.5, sombra: true }, { raio: 20, passo: 1, lado: 0.7, sombra: true },
] as const;
/** Quantos lados se olham de cada ponto. */
const LADOS = 16;
/** Em volta dele, até aqui (u), o chão é seco, sem planta e quase plano (subida por metro). */
const CLAREIRA = 1.5, PLANO = 0.22;
/** O capim (m) que já cobre um animal deitado. */
const CAPIM = 0.3;
/** Até onde (u) à frente dele o capim ralo conta a favor do lugar, e quanto. */
const RALO = [0, 0.7, 1.4, 2.1] as const, RALO_VALE = 2.5;
/** O que a câmera próxima vê dele a ela: até onde (u) e a altura que a vista ganha por metro. */
const ATE_A_CAMERA = 8, VISTA_SOBE = 0.38;
/** Uma planta tapa a vista até esta distância (u) dele; dali em diante a linha da vista passa por cima. */
const PLANTA_TAPA = 4.5;
/** A árvore tapa com o tronco (raio, u) e com a copa que pende (m abaixo do alto do tronco) até a vista, que sobe isto por metro a partir do alto dele. */
const TRONCO = 0.4, COPA_PENDE = 0.6, VISTA_ALTA = 0.45, DORSO = 0.8;
/** O fundo (u): de onde até onde, e a meia-abertura (rad). */
const FUNDO = [3, 6, 9, 13, 18] as const, ABRE = 0.3;

const capimEm = (c: ChaoDoSono, x: number, z: number): number => c.capim(x, z) * (1 - naClareira(x, z));
/** O lugar serve ao maior deles: quem se escolhe depois dorme no mesmo. */
const MAIOR = ANIMAIS.reduce((a, b) => (medidasDe(b).porte > medidasDe(a).porte ? b : a));
/** A copa da árvore desce até a vista de quem olha para o animal deitado em (x, z), chão `y`? */
const copaBaixa = (p: ChaoDoSono['arvores'][number], x: number, z: number, y: number): boolean =>
  p.topo - COPA_PENDE - y < DORSO + VISTA_ALTA * Math.min(ATE_A_CAMERA, Math.hypot(p.x - x, p.z - z) + p.raio);

/** Só o lugar, sem o lado: serve para deitar? `sombra`: também debaixo de uma copa alta. */
export function daParaDormir(c: ChaoDoSono, x: number, z: number, sombra = false): boolean {
  if (!cabeDePe({ ...c, animal: MAIOR }, x, z)) return false;
  const y = c.altura(x, z);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, px = x + CLAREIRA * Math.cos(a), pz = z + CLAREIRA * Math.sin(a);
    if (c.agua(px, pz) > 0 || Math.abs(c.altura(px, pz) - y) > PLANO * CLAREIRA || capimEm(c, (x + px) / 2, (z + pz) / 2) > CAPIM) return false;
  }
  const junto = (p: PontoXZ, raio: number): boolean => Math.hypot(p.x - x, p.z - z) < raio + CLAREIRA;
  return capimEm(c, x, z) <= CAPIM && !c.plantas.some((p) => junto(p, p.raio)) && !c.arvores.some((p) => junto(p, sombra && !copaBaixa(p, x, z, y) ? TRONCO : p.raio));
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
    if (c.altura(x + dx * u + dz * v, z + dz * u - dx * v) - y > u * VISTA_SOBE - 0.15) return false;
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
/** Quanto (0 a 1) o capim o deixa à vista de quem olha do `giro`. */
const aVista = (c: ChaoDoSono, x: number, z: number, giro: number): number =>
  1 - RALO.reduce<number>((s, u) => s + clamp01(capimEm(c, x + Math.sin(giro) * u, z + Math.cos(giro) * u) / CAPIM), 0) / RALO.length;

/** O melhor lugar da primeira busca que acha algum em volta de `perto`; `null` se nenhuma acha. */
export function lugarDeDormir(c: ChaoDoSono, perto: PontoXZ): LugarDeDormir | null {
  for (const b of BUSCAS) {
    const l = melhorLugar(c, perto, b);
    if (l) return l;
  }
  return null;
}

/** A distância pesa pouco: só desempata. */
function melhorLugar(c: ChaoDoSono, perto: PontoXZ, { raio, passo, lado, sombra }: (typeof BUSCAS)[number]): LugarDeDormir | null {
  let melhor: LugarDeDormir | null = null;
  const n = Math.floor(raio / passo);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const x = perto.x + i * passo, z = perto.z + j * passo;
    if (!daParaDormir(c, x, z, sombra)) continue;
    const longe = Math.hypot(x - perto.x, z - perto.z) / raio;
    for (let k = 0; k < LADOS; k++) {
      const giro = (k * 2 * Math.PI) / LADOS - Math.PI;
      if (!vistaLivre(c, x, z, giro, lado)) continue;
      const nota = fundo(c, x, z, giro) + RALO_VALE * aVista(c, x, z, giro) - 0.25 * longe;
      if (!melhor || nota > melhor.nota) melhor = { x, z, giro, nota };
    }
  }
  return melhor;
}
