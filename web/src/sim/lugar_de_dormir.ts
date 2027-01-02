/**
 * ONDE O ANIMAL DORME NO MENU: o lugar mais bonito perto do início do mundo e o lado de que se olha. Seco, quase plano e de
 * grama baixa, sem nada entre ele e a câmera; no fundo, água ou mata. Puro: lê a janela pronta e não muda nada.
 */
import camera3d from '../../../dados/camera3d.json';
import { ANIMAIS, medidasDe } from './animal';
import { colisoresDe, distanciaAoEixo } from './contato';
import { semFios } from './grama_estilo';
import { terraNua } from './mapa/terra_nua';
import { clamp01 } from './rng';
import { cabeDePe, type ChaoDaJanela, type PontoXZ } from './saida_a_pe';

export interface ChaoDoSono extends Omit<ChaoDaJanela, 'animal'> {
  altura(x: number, z: number): number;
  readonly semente: number;
  /** A altura (m) do capim mais alto desenhado na casa, também a de quem só avança pela terra. */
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
  /** Em cada um dos `GIROS` da volta, quanto (rad) a câmera olha mais de cima para nada o tapar (`inclinaNoGiro`). */
  readonly volta: readonly number[];
  /** O mesmo, para o corpo comprido, que se estende até `CAUDA` atrás da cabeça. */
  readonly voltaDoLongo: readonly number[];
  /** Quanto o lugar agrada. */
  readonly nota: number;
}

/** Até onde (u, em x e em z) se busca; o passo é 1, e a metade nas clareiras, que são pequenas. */
const RAIO = 20;
/** Quantos lados se olham de cada ponto. */
const LADOS = 16;
/** A folga (u) de cada lado da vista: a boa e a que ainda serve. */
const ABERTA = 1.5, APERTADA = 0.7;
/** Quanto (rad) o focinho sai do rumo da câmera, e a que distância (u) do meio do corpo fica a cara do lobo. */
const TRES_QUARTOS = 0.65, CARA = 0.55;
/** Quanto desagrada: o capim que tapa a cara ou o corpo todo, a copa por cima, a vista apertada, o ponto mais longe, a câmera que sobe na volta, a cauda da cobra sem lugar e a janela que troca. */
const PESA = { capim: 4, sombra: 0.8, apertada: 0.8, longe: 0.4, volta: 1, cauda: 2, troca: 2 } as const;
/** Mais longe do meio do que isto (u, em x ou em z) a janela já troca: só se o lugar for bem melhor. */
const SEM_TROCA = 10;
/** O corpo deitado para trás da cabeça (u): até onde vai o do lobo, que não pode ter nada por cima, e o da cobra; de quanto em quanto se confere, e a meia-largura. */
const CORPO = 1.5, CAUDA = 5, GOMO = 0.25, MEIA_LARGURA = 0.25;
/** A volta: em quantos giros se confere, a inclinação (tangente) da câmera do menu, quanto (rad) ela sobe onde o capim tapa tudo e quanto, no máximo. */
const GIROS = 32, BASE = Math.tan((23 * Math.PI) / 180), SOBE_NO_CAPIM = 0.6;
export const INCLINA_MAX = 0.75;
/** O que pode tapá-lo na volta: até onde (u), a meia-largura do corpo, a altura (m) dele que se quer ver, e a de uma moita pelo raio dela. */
const VOLTA_ATE = 12, MEIO_CORPO = 0.45, A_VISTA = 0.12, MOITA = { de: 0.5, por_raio: 1.5 } as const;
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

/** O capim que tapa: na terra da clareira e da trilha só há tufo ralo, entre o qual ele se vê. */
const capimEm = (c: ChaoDoSono, x: number, z: number): number => c.capim(x, z) * (1 - Math.max(semFios(x, z), terraNua(x, z, c.semente)));
/** Quem se escolhe depois dorme no mesmo lugar: ele serve ao de maior porte, e o corpo comprido é conferido em `caudaLivre`. */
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

/** Quanto (0 a 1) do corpo mais comprido, deitado de (x, z) para trás de quem olha para `rumo`, tem onde ficar; 0 se nem o do lobo cabe. */
export function caudaLivre(c: ChaoDoSono, x: number, z: number, rumo: number): number {
  const { mundo } = c, px = mundo.celulaPx, n = Math.round(CAUDA / GOMO);
  let livres = 0;
  for (let k = 1; k <= n; k++) {
    const qx = x - Math.sin(rumo) * k * GOMO, qz = z - Math.cos(rumo) * k * GOMO, p = { x: (qx - mundo.origem.x) * px, y: (qz - mundo.origem.y) * px };
    if (c.agua(qx, qz) <= 0 && !c.plantas.some((q) => Math.hypot(q.x - qx, q.z - qz) < q.raio)
      && !colisoresDe(mundo).perto(p, p, 3 * px).some((q) => distanciaAoEixo(p, q) < q.raio + MEIA_LARGURA * px)) livres++;
    else if (k * GOMO <= CORPO) return 0;
  }
  return livres / n;
}

/** O que se ergue em volta de (x, z): onde, a partir dele, o raio (u) e o alto (m, cena). Da árvore, só o pé: dali para cima ela some diante do animal. */
function emVolta(c: ChaoDoSono, x: number, z: number): { dx: number; dz: number; raio: number; ate: number }[] {
  const out: { dx: number; dz: number; raio: number; ate: number }[] = [], { mundo } = c, px = mundo.celulaPx;
  const por = (qx: number, qz: number, raio: number, ate: number): void => {
    if (Math.hypot(qx - x, qz - z) - raio < VOLTA_ATE) out.push({ dx: qx - x, dz: qz - z, raio, ate });
  };
  for (const p of c.plantas) por(p.x, p.z, p.raio, c.altura(p.x, p.z) + MOITA.de + MOITA.por_raio * p.raio);
  for (const p of c.arvores) por(p.x, p.z, TRONCO, camera3d.clareira.tronco_min_y);
  const aqui = { x: (x - mundo.origem.x) * px, y: (z - mundo.origem.y) * px };
  for (const q of colisoresDe(mundo).perto(aqui, aqui, VOLTA_ATE * px)) {
    if (q.tipo === 'arvore') continue;
    const n = Math.max(1, Math.ceil(Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) / px / 0.5));
    for (let k = 0; k <= n; k++) {
      const qx = mundo.origem.x + (q.a.x + ((q.b.x - q.a.x) * k) / n) / px, qz = mundo.origem.y + (q.a.y + ((q.b.y - q.a.y) * k) / n) / px;
      por(qx, qz, q.raio / px, c.altura(qx, qz) + (q.topos?.[Math.round((k / n) * (q.topos.length - 1))] ?? q.altura));
    }
  }
  return out;
}

/** A volta inteira em torno de quem dorme em (x, z) olhando para `rumo`: quanto a câmera sobe em cada giro para ver por cima do chão, da pedra, do tronco, da moita e do capim. `longo`: até onde (u) o corpo vai para trás da cabeça. */
export function voltaDaCamera(c: ChaoDoSono, x: number, z: number, rumo: number, longo = 0): number[] {
  const cara = caraEm(x, z, rumo), corpo = Array.from({ length: Math.round(longo) + 1 }, (_, k) => {
    const px = x - Math.sin(rumo) * k, pz = z - Math.cos(rumo) * k;
    return { px, pz, y: c.altura(px, pz) + A_VISTA, coisas: emVolta(c, px, pz) };
  });
  const pede = Array.from({ length: GIROS }, (_, k) => {
    const giro = (k * 2 * Math.PI) / GIROS, dx = Math.sin(giro), dz = Math.cos(giro);
    let sobe = BASE;
    for (const { px, pz, y, coisas } of corpo) {
      for (const q of coisas) {
        const frente = q.dx * dx + q.dz * dz;
        if (frente > 0 && Math.abs(q.dx * dz - q.dz * dx) < q.raio + MEIO_CORPO) sobe = Math.max(sobe, (q.ate - y) / Math.max(0.5, frente - q.raio));
      }
      for (let u = 1; u <= VOLTA_ATE; u++) for (const v of [-MEIO_CORPO, 0, MEIO_CORPO]) sobe = Math.max(sobe, (c.altura(px + dx * u + dz * v, pz + dz * u - dx * v) - y) / u);
    }
    const capim = (clamp01(capimTapa(c, x, z, giro) / TAPA) + clamp01(capimTapa(c, cara.x, cara.z, giro) / TAPA)) / 2;
    return Math.min(INCLINA_MAX, Math.max(Math.atan(sobe) - Math.atan(BASE), SOBE_NO_CAPIM * capim));
  });
  // Macia: sobe antes de chegar ao que tapa, e nunca fica abaixo do que ele pede.
  const perto = (v: readonly number[], k: number): number[] => [-1, 0, 1].map((d) => v[(k + d + GIROS) % GIROS]), alta = pede.map((_, k) => Math.max(...perto(pede, k)));
  return alta.map((_, k) => perto(alta, k).reduce((s, v) => s + v, 0) / 3);
}
/** Quanto a câmera sobe neste giro (rad), entre os dois mais perto da volta. */
export function inclinaNoGiro(volta: readonly number[], giro: number): number {
  const k = (((giro / (2 * Math.PI)) % 1) + 1) % 1 * volta.length, i = Math.floor(k) % volta.length;
  return volta[i] + (volta[(i + 1) % volta.length] - volta[i]) * (k - Math.floor(k));
}

/** O lugar que mais agrada em volta de `perto`; `null` se nenhum serve. */
export function lugarDeDormir(c: ChaoDoSono, perto: PontoXZ): LugarDeDormir | null {
  let melhor: Omit<LugarDeDormir, 'voltaDoLongo'> | null = null;
  for (let i = -RAIO; i <= RAIO; i += 0.5) for (let j = -RAIO; j <= RAIO; j += 0.5) {
    const x = perto.x + i, z = perto.z + j;
    const onde = (i % 1 || j % 1) && semFios(x, z) < 0.9 ? null : ondeDeitar(c, x, z);
    if (!onde) continue;
    const daqui = -PESA.longe * (Math.hypot(i, j) / RAIO) - (onde === 'sol' ? 0 : PESA.sombra) - (Math.max(Math.abs(i), Math.abs(j)) > SEM_TROCA ? PESA.troca : 0);
    for (let k = 0; k < LADOS; k++) {
      const giro = (k * 2 * Math.PI) / LADOS - Math.PI, corpo = capimTapa(c, x, z, giro);
      const tapa = [1, -1].map((s) => caraEm(x, z, giro + s * TRES_QUARTOS)).map((p) => (clamp01(corpo / TAPA) + clamp01(capimTapa(c, p.x, p.z, giro) / TAPA)) / 2);
      const s = tapa[1] < tapa[0] ? 1 : 0, aqui = daqui - PESA.capim * tapa[s];
      // A vista e o fundo custam caro: só se ainda dá para ganhar do melhor.
      if (melhor && aqui + FUNDO_MAX <= melhor.nota) continue;
      const aberta = vistaLivre(c, x, z, giro, ABERTA);
      if (!aberta && !vistaLivre(c, x, z, giro, APERTADA)) continue;
      const rumo = giro + (s ? -TRES_QUARTOS : TRES_QUARTOS), livre = aqui + fundo(c, x, z, giro) - (aberta ? 0 : PESA.apertada);
      if (melhor && livre <= melhor.nota) continue;
      const cabe = caudaLivre(c, x, z, rumo), vista = livre - PESA.cauda * (1 - cabe);
      if (!cabe || (melhor && vista <= melhor.nota)) continue;
      const volta = voltaDaCamera(c, x, z, rumo), nota = vista - (PESA.volta * volta.reduce((a, b) => a + b, 0)) / GIROS / INCLINA_MAX;
      if (!melhor || nota > melhor.nota) melhor = { x, z, giro, rumo, tapado: tapa[s], volta, nota };
    }
  }
  return melhor && { ...melhor, voltaDoLongo: voltaDaCamera(c, melhor.x, melhor.z, melhor.rumo, CAUDA) };
}
