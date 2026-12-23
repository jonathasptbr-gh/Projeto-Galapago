/**
 * RT8b: as peças soltas do barranco — a raiz grossa que sai da parede e volta
 * a entrar, o bloco de terra e a pedra meio enterrados, o capim que pende da borda e os torrões
 * caídos no pé. A parede em si é a casca (`casca_barranco`). Só enfeite:
 * nenhuma barra a criatura. Puro em `(x, z, semente)`: a peça é da célula de
 * mundo, e o mesmo chão dá a mesma peça em qualquer janela.
 */
import { SERRA_DO_CLIMA, elevacao } from './campo';
import { RAIZ_GROSSA, type PecaBarranco } from '../barranco_malha';
import { pesoDaMontanha } from './montanha';
import { RELEVO_NOVO } from './relevo_opcao';
import { hash2, smoothstep } from './ruido';

/** Uma tentativa por célula deste lado (u). */
const PASSO = 0.7;
/** A descida (u por u) da parede, a do chão manso ao lado dela, e quanto (u) ela desce no mínimo em `VAO` u. */
const PAREDE = 1;
const MANSO = 0.6;
const DESCE = 0.9;
const VAO = 0.8;
/** Distância (u) da peça da borda e da do pé ao ponto da parede que as prova. */
const PERTO = 0.7;
/** Chance por célula: `[no aberto, na mata, na serra]`. Na serra a parede é de rocha: só pedra, `caida` no pé dela. */
const CHANCE = {
  raiz: [0.1, 0.22, 0], bloco: [0.38, 0.36, 0], pedra: [0.13, 0.09, 0.3], capim: [0.8, 0.55, 0], torrao: [0.5, 0.5, 0], caida: [0, 0, 0.4],
} as const;
const SAL = 70951;

/** `dx`/`dz`: parede abaixo; `tomba`: quanto (rad) a peça deita para seguir a face; `sobe`: quanto (u) fica acima do chão; `serra`: numa parede de rocha. */
export interface PecaDoBarranco { peca: PecaBarranco | 'pedra'; x: number; z: number; sobe: number; giro: number; escala: number; dx: number; dz: number; tomba: number; serra: boolean }

/** As peças da área `[x0, x1) × [z0, z1)`; `mata` diz se o ponto é de mata. Vazio com o RELEVO NOVO desligado. */
export function pecasDosBarrancos(
  x0: number, z0: number, x1: number, z1: number, semente: number,
  chao: (x: number, z: number) => number, mata: (x: number, z: number) => boolean,
): PecaDoBarranco[] {
  const out: PecaDoBarranco[] = [];
  if (!RELEVO_NOVO.ligada) return out;
  const s = SAL + semente * 13;
  for (let j = Math.floor(z0 / PASSO); j * PASSO < z1; j++) for (let i = Math.floor(x0 / PASSO); i * PASSO < x1; i++) {
    const x = (i + hash2(i, j, s)) * PASSO, z = (j + hash2(i, j, s + 1)) * PASSO;
    if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
    const gx = (chao(x + 0.4, z) - chao(x - 0.4, z)) / 0.8, gz = (chao(x, z + 0.4) - chao(x, z - 0.4)) / 0.8, g = Math.hypot(gx, gz);
    if (g < 0.25) continue;
    // Para baixo: (dx, dz). Rente à parede o chão já pende para o lado dela.
    const dx = -gx / g, dz = -gz / g, y = chao(x, z), abaixo = (d: number): number => chao(x + dx * d, z + dz * d);
    const desce = abaixo(-VAO) - abaixo(VAO), noAbaixo = (abaixo(0.2) - abaixo(0.2 + PERTO)) / PERTO, noAcima = (abaixo(-0.2 - PERTO) - abaixo(-0.2)) / PERTO;
    const onde = g > PAREDE && desce > DESCE * 1.5 ? 'parede' : noAbaixo > PAREDE && noAcima < MANSO ? 'borda' : noAcima > PAREDE && noAbaixo < MANSO ? 'pe' : null;
    if (!onde || pesoDaMontanha(x, z, semente) > 0) continue;
    const zona = elevacao(x, z, semente) > SERRA_DO_CLIMA[0] ? 2 : mata(x, z) ? 1 : 0, sorte = hash2(i, j, s + 2), a = hash2(i, j, s + 3), b = hash2(i, j, s + 4);
    const poe = (peca: PecaDoBarranco['peca'], escala: number, sobe: number, giro: number, tomba: number, chance: number = CHANCE[peca][zona]): void => {
      if (sorte < chance) out.push({ peca, x, z, sobe, giro, escala, dx, dz, tomba, serra: zona === 2 });
    };
    const rumo = Math.atan2(dx, dz), deita = Math.PI / 2 - Math.atan(g);
    if (onde === 'borda') poe('capim', 0.8 + 0.5 * a, 0.02, rumo + (b - 0.5) * 0.7, 0);
    else if (onde === 'pe' && zona === 2) poe('pedra', 0.1 + 0.25 * a * a, 0, b * 6.28, 0, CHANCE.caida[2]);
    else if (onde === 'pe') poe('torrao', 0.12 + 0.22 * a * a * smoothstep(0, 2, desce) + 0.08 * b, 0, a * 6.28, 0);
    else if (sorte < CHANCE.raiz[zona]) {
      // A raiz sai do alto da parede: precisa de parede para baixo até onde volta a entrar.
      const escala = Math.min(1.25, 0.7 + 0.35 * b + 0.2 * (y - abaixo(1) - 0.95)), giro = rumo + (a - 0.5) * 0.5;
      // Deita pela reta de onde sai até onde volta: a parede encurva no pé.
      let pende = Math.atan(g), d = 0;
      for (let k = 0; k < 3; k++) {
        d = RAIZ_GROSSA.desce * escala * Math.cos(pende);
        pende = Math.atan2(y - abaixo(d), d);
      }
      // A ponta tem de entrar na terra, para qualquer dos lados que a raiz vá.
      const fim = y - RAIZ_GROSSA.desce * escala * Math.sin(pende), lado = 0.8 * escala;
      const entra = [-lado, lado].every((l) => chao(x + dx * d + Math.cos(giro) * l, z + dz * d - Math.sin(giro) * l) > fim - 0.1);
      if (y - abaixo(1) > 0.95 && entra) poe('raiz', escala, 0, giro, Math.PI / 2 - pende);
    } else if (sorte < CHANCE.raiz[zona] + CHANCE.bloco[zona]) {
      // Cabe na parede: a baixa tem bloco pequeno. O centro fica rente ao chão, e a casca o abraça.
      const escala = (0.32 + 0.36 * a * a) * (0.6 + 0.4 * smoothstep(1.2, 2.4, desce)), sai = escala * (0.3 + 0.2 * b);
      out.push({ peca: 'bloco', x: x + dx * sai, z: z + dz * sai, sobe: y - abaixo(sai), giro: rumo + (b - 0.5) * 0.9, escala, dx, dz, tomba: 0.35 * deita, serra: false });
    } else if (sorte > 1 - CHANCE.pedra[zona]) {
      const escala = 0.16 + 0.34 * a ** 2 + 0.06 * b, sai = escala * 0.3;
      out.push({ peca: 'pedra', x: x + dx * sai, z: z + dz * sai, sobe: y - abaixo(sai) - escala * 0.12, giro: b * 6.28, escala, dx, dz, tomba: 0.6 * deita, serra: zona === 2 });
    }
  }
  return out;
}
