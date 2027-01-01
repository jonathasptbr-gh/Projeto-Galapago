/**
 * TL1: o ponto exato a que o TELEPORTE a leva, no chão pronto da janela: seco,
 * fora de planta, pedra, árvore e parede, e de onde ela ANDA. A prova é o
 * próprio corpo do jogo (`Corpo.passo`, com a `Mundo` e os colisores de verdade)
 * num ensaio à parte: ele sai do ponto e vai a pé até longe. Puro.
 */
import acoesJson from '../../../dados/acoes.json';
import type { Animal } from './animal';
import { criarComandos } from './comandos';
import { colisoresDe, distanciaAoEixo } from './contato';
import { Corpo, type Defs } from './corpo';
import { SUPERFICIE, type Mundo } from './mundo';
import type { Vec2 } from './vec';

export interface PontoXZ {
  x: number;
  z: number;
}

/** Até onde (u) ela tem de chegar andando, e quantos dos `RUMOS_DO_ENSAIO` do primeiro passo têm de estar abertos. */
export const TRECHO_LIVRE = 28;
const RUMOS_DO_ENSAIO = 12;
const ABERTOS = 4;
/** O comprimento (u) de cada perna do ensaio, o tempo (s) dado a ela e o passo do relógio (s). */
const PERNA = 4;
const TEMPO_DA_PERNA = 4;
const DT = 1 / 30;
/** Quanto (u) uma perna tem de render para o rumo contar como aberto. */
const RENDE = 2.5;
/** Pernas do ensaio, no máximo: sem ter chegado longe até aí, o lugar é apertado. Em linha reta já vão umas 90; o dobro deixa contornar. */
const PERNAS = 180;
/** O chão (graus) em que ela fica de pé à vontade, a folga (u) do corpo e o passo (u) entre dois pontos experimentados. */
const DE_PE = 25;
const FOLGA = 0.35;
const PASSO_DO_ANEL = 1.5;
/** Pontos ensaiados por lugar: a janela sem nenhum bom entre eles dá a vez a outra. */
const ENSAIOS = 12;

export interface ChaoDaJanela {
  mundo: Mundo;
  /** De que animal é o corpo dela agora. */
  animal: Animal;
  /** Fundura (u) da água no ponto do mundo, com poça e cheia. */
  agua: (x: number, z: number) => number;
  /** As moitas e os arbustos da janela (mundo). */
  plantas: readonly { x: number; z: number; raio: number }[];
}

/** O ponto do mundo em px da janela. */
const local = (m: Mundo, p: PontoXZ): Vec2 => ({ x: (p.x - m.origem.x) * m.celulaPx, y: (p.z - m.origem.y) * m.celulaPx });

/** Ela cabe de pé ali: seco, manso e sem planta, pedra nem tronco em cima dela? */
export function cabeDePe(c: ChaoDaJanela, x: number, z: number): boolean {
  const { mundo } = c, p = local(mundo, { x, z }), px = mundo.celulaPx, celula = mundo.celulaDe(p);
  if (!mundo.dentro(celula) || mundo.bloqueio(celula, SUPERFICIE) === 'terreno' || c.agua(x, z) > 0.02) return false;
  // Em volta também: um degrau colado nela já seria a quina de uma parede.
  for (const [a, b] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) if (mundo.inclinacaoNo({ x: p.x + a * px, y: p.y + b * px }) > DE_PE) return false;
  const corpo = (corpoDoEnsaio(c.animal).limitesContato().raioCorpo + FOLGA) * px;
  return !colisoresDe(mundo).perto(p, p, 3 * px).some((q) => distanciaAoEixo(p, q) < q.raio + corpo)
    && !c.plantas.some((q) => Math.hypot(q.x - x, q.z - z) < q.raio + FOLGA);
}

function corpoDoEnsaio(animal: Animal): Corpo {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.vestir(animal);
  return c;
}

/** Ela anda de `de` no rumo `(dx, dz)` por uma perna; onde parou, em seco e no chão, ou `null`. */
function perna(c: ChaoDaJanela, de: PontoXZ, dx: number, dz: number): PontoXZ | null {
  const { mundo } = c, corpo = corpoDoEnsaio(c.animal), ate = local(mundo, { x: de.x + dx * PERNA, z: de.z + dz * PERNA });
  corpo.porEm(local(mundo, de));
  corpo.olhar = { x: dx, y: dz };
  if (criarComandos(() => ({ corpo, mundo, alvos: [] })).seguir([ate]).startsWith('recusado')) return null;
  for (let t = 0; t < TEMPO_DA_PERNA && corpo.emRota(); t += DT) corpo.passo(DT, mundo, []);
  const p = { x: mundo.origem.x + corpo.pos.x / mundo.celulaPx, z: mundo.origem.y + corpo.pos.y / mundo.celulaPx };
  return Math.hypot(p.x - de.x, p.z - de.z) >= RENDE && c.agua(p.x, p.z) <= 0.3 ? p : null;
}

/**
 * Do ponto, ela tem rumos abertos e chega a `TRECHO_LIVRE` u dele, a pé? Cede a vez a cada
 * perna: quem chama reparte o ensaio entre quadros.
 */
export function* andaLivre(c: ChaoDaJanela, x: number, z: number): Generator<void, boolean> {
  const de = { x, z }, feitos = new Set<string>(), casa = (p: PontoXZ): string => `${Math.round((p.x - x) / 2.5)},${Math.round((p.z - z) / 2.5)}`;
  const longe = (p: PontoXZ): number => Math.hypot(p.x - x, p.z - z);
  let abertos = 0;
  const fila: PontoXZ[] = [];
  for (let n = 0, atual: PontoXZ | undefined = de; atual && n < PERNAS; atual = fila.pop()) {
    for (let k = 0; k < RUMOS_DO_ENSAIO && n < PERNAS; k++, n++) {
      const a = (k * 2 * Math.PI) / RUMOS_DO_ENSAIO, p = perna(c, atual, Math.cos(a), Math.sin(a));
      yield;
      if (!p) continue;
      if (atual === de) abertos++;
      else if (longe(p) >= TRECHO_LIVRE) return true;
      if (feitos.has(casa(p))) continue;
      feitos.add(casa(p));
      fila.push(p);
    }
    if (atual === de && abertos < ABERTOS) return false;
    // A mais longe por último: é por ela que o ensaio segue.
    fila.sort((p, q) => longe(p) - longe(q));
  }
  return false;
}

/** O ponto mais perto de `alvo`, a até `raio` u, que `serve`, em que ela cabe e de onde anda livre; `null` se nenhum. */
export function* pontoLivre(
  c: ChaoDaJanela, alvo: PontoXZ, raio: number, serve: (x: number, z: number) => boolean,
): Generator<void, PontoXZ | null> {
  let ensaios = 0;
  for (let r = 0; r <= raio; r += PASSO_DO_ANEL) {
    const n = Math.max(1, Math.round((2 * Math.PI * r) / PASSO_DO_ANEL));
    for (let k = 0; k < n; k++) {
      const a = (k * 2 * Math.PI) / n, x = alvo.x + r * Math.cos(a), z = alvo.z + r * Math.sin(a);
      if (!cabeDePe(c, x, z) || !serve(x, z)) continue;
      if (yield* andaLivre(c, x, z)) return { x, z };
      if (++ensaios >= ENSAIOS) return null;
      // Preso ali, o vizinho colado também estaria: salta adiante no anel.
      k += 2;
    }
    yield;
  }
  return null;
}
