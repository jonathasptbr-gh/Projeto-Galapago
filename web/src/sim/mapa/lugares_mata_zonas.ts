/**
 * LC5: os lugares da mata em zonas a que o TELEPORTE e a REVISÃO levam, na ordem:
 * o bosque, a borda, a clareira, a trilha de bicho e a árvore velha. A procura vai
 * das clareiras mais perto dela para as mais longe; o lugar é o mesmo com a MATA EM
 * ZONAS ligada ou não, para comparar, com as árvores que o mostram e sem tronco em
 * cima dela nos dois casos. Puro em `(semente, de onde)`.
 */
import { marcoPega } from '../flora_plano';
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { MATA_ZONAS, motivosNaArea, zonaEm, type No, type Zona } from './mata_zonas';
import { DENSIDADE_ARVORES_JOGO } from './preparo';
import { gerarRegiao } from './regiao';
import { distanciaDaAguaDoRelevo } from './relevo';
import { arvoresNaArea, gerarVegetacao, type ArvoreMapa } from './vegetacao';

export const PARADAS_DA_MATA = ['bosque', 'borda', 'clareira', 'trilha', 'velha'] as const;
export type ParadaDaMata = (typeof PARADAS_DA_MATA)[number];
export interface LugarDaMata { x: number; z: number; /** Para onde ela e a câmera olham (unitário, no plano). */ olhar: readonly [number, number] }

/** Até onde (u) a procura vai, de uma vez para a outra, o passo dela em volta da clareira (u) e quantos rumos olha. */
const ALCANCE = [130, 260, 520] as const;
const PASSO = 1.5;
const RUMOS_EM_VOLTA = 16;
/** Quantos lugares de cada clareira passam pela conferência das árvores, que é a parte cara. */
const TENTA = 4;
/** Folga (u) da água e a inclinação (graus) em que ela fica de pé à vontade. */
const SECO = 3;
const MANSO = 22;
/** A quantas unidades ela fica do marco da clareira e da árvore velha. */
const DO_MARCO = 3.4;
const DA_VELHA = 6;
/** Até onde (u) as árvores do lugar contam, e a folga (u) entre ela e um tronco. */
const EM_VOLTA = 16;
const SEM_TRONCO = 1.5;

export function lugarDaMata(parada: ParadaDaMata, semente: number, de: { x: number; z: number }): LugarDaMata | null {
  const ligada = MATA_ZONAS.ligada, vistas = new Set<No>();
  MATA_ZONAS.ligada = true;
  try {
    for (const ate of ALCANCE) {
      const perto = motivosNaArea(de.x - ate, de.z - ate, de.x + ate, de.z + ate, semente)
        .map((n) => ({ n, d: Math.hypot(n.x - de.x, n.z - de.z) })).filter((p) => p.d <= ate && !vistas.has(p.n)).sort((a, b) => a.d - b.d);
      for (const { n } of perto) {
        vistas.add(n);
        const bons = ACHA[parada](n, (x, z) => zonaEm(x, z, semente)).sort((a, b) => b.nota - a.nota)
          .filter((l) => inclinacaoJogoEm(l.x, l.z, semente) < MANSO && distanciaDaAguaDoRelevo(l.x, l.z, SECO, semente) >= SECO).slice(0, TENTA);
        for (const { x, z, olhar } of bons) if (mostra(parada, { x, z, olhar }, semente)) return { x, z, olhar };
      }
    }
    return null;
  } finally {
    MATA_ZONAS.ligada = ligada;
  }
}

/** As árvores em volta do lugar, à frente dela (`f`, u) e ao lado (`l`, u). */
function arvoresEmVolta(p: LugarDaMata, semente: number, raio: number): { a: ArvoreMapa; f: number; l: number }[] {
  const x0 = Math.floor(p.x) - raio, z0 = Math.floor(p.z) - raio, [dx, dz] = p.olhar;
  return arvoresNaArea(gerarRegiao(x0, z0, 2 * raio, 2 * raio, semente), semente, DENSIDADE_ARVORES_JOGO, { x0, z0, largura: 2 * raio, altura: 2 * raio }, 0)
    .map((a) => ({ a, f: (a.x - p.x) * dx + (a.z - p.z) * dz, l: Math.abs((a.x - p.x) * dz - (a.z - p.z) * dx) }));
}
/** As árvores que nascem ali mostram a parada, e nenhum tronco cai em cima dela, com a opção ligada ou não? */
function mostra(parada: ParadaDaMata, p: LugarDaMata, semente: number): boolean {
  const arvores = arvoresEmVolta(p, semente, EM_VOLTA), livre = (v: typeof arvores): boolean => v.every((q) => Math.hypot(q.f, q.l) > SEM_TRONCO);
  const conta = (de: number, ate: number, lado: number, serve: (a: ArvoreMapa) => boolean = () => true): number =>
    arvores.filter((q) => q.f >= de && q.f <= ate && q.l <= lado && serve(q.a)).length;
  const baixa = (a: ArvoreMapa): boolean => ['arvoreta', 'macieira', 'cerejeira'].includes(a.especieF1 ?? a.especie);
  // A copa entre ela e a câmera tapa a cena; no bosque é o que se quer ver.
  const serve = parada === 'bosque' ? conta(-10, 10, 8) >= 7
    : conta(-6, 1, 2.5) === 0 && (parada === 'borda' ? conta(2, 13, 7, baixa) >= 2 && conta(5, 16, 9, (a) => !baixa(a)) >= 2
      : parada !== 'velha' || conta(DA_VELHA - 2, DA_VELHA + 2, 2) > 0);
  if (!serve || !livre(arvores)) return false;
  if (parada === 'clareira') {
    const x = p.x + DO_MARCO * p.olhar[0], z = p.z + DO_MARCO * p.olhar[1], L = 24;
    const { pois } = gerarVegetacao(gerarRegiao(Math.floor(x) - L / 2, Math.floor(z) - L / 2, L, L, semente), semente, { densidade: DENSIDADE_ARVORES_JOGO });
    if (!marcoPega(x, z, semente, pois, (a, b) => alturaJogoEm(a, b, semente))) return false;
  }
  MATA_ZONAS.ligada = false;
  try {
    return livre(arvoresEmVolta(p, semente, 4));
  } finally {
    MATA_ZONAS.ligada = true;
  }
}

type Le = (x: number, z: number) => Zona;
type Rumo = readonly [number, number];
type Nota = LugarDaMata & { nota: number };
const RUMO: readonly Rumo[] = Array.from({ length: RUMOS_EM_VOLTA }, (_, k) => [Math.cos((k * 2 * Math.PI) / RUMOS_EM_VOLTA), Math.sin((k * 2 * Math.PI) / RUMOS_EM_VOLTA)] as const);
/** A média de `f` à frente do ponto, de 1,5 a `ate` unidades. */
function aFrenteDe(x: number, z: number, [dx, dz]: Rumo, ate: number, f: (x: number, z: number) => number): number {
  let soma = 0, n = 0;
  for (let t = PASSO; t <= ate; t += PASSO, n++) soma += f(x + dx * t, z + dz * t);
  return soma / n;
}

/** Olhando o marco do meio, da relva, com o lado da câmera o mais aberto que der. */
const doMarco = (motivo: (n: No) => boolean, longe: number) => (n: No, le: Le): Nota[] =>
  !motivo(n) || le(n.x, n.z).clareira < 0.9 ? [] : RUMO.map((r) => {
    const x = n.x - r[0] * longe, z = n.z - r[1] * longe;
    return { x, z, olhar: r, nota: le(x, z).ceu + 0.5 * le(x - 4 * r[0], z - 4 * r[1]).ceu };
  }).filter((l) => l.nota >= 0.6);

/** Um ponto de trilha em volta da clareira, no escuro da mata, com a melhor nota à frente. */
const naTrilha = (nota: (x: number, z: number, r: Rumo, le: Le) => number, minima: number) => (n: No, le: Le): Nota[] => {
  const out: Nota[] = [];
  for (let d = n.raio + 5; d < n.raio + 11; d += PASSO) for (const [dx, dz] of RUMO) {
    const x = n.x + dx * d, z = n.z + dz * d, q = le(x, z);
    if (q.peso < 0.95 || q.trilha < 0.9 || q.luz > 0.26) continue;
    out.push(RUMO.map((r) => ({ x, z, olhar: r, nota: nota(x, z, r, le) })).reduce((a, b) => (b.nota > a.nota ? b : a)));
  }
  return out.filter((l) => l.nota >= minima);
};

const ACHA: Readonly<Record<ParadaDaMata, (n: No, le: Le) => Nota[]>> = {
  // Mata fechada em toda a volta: ela está na trilha, que não tem árvore.
  bosque: naTrilha((x, z, r, le) => RUMO.reduce((s, v) => s - aFrenteDe(x, z, v, 10, (a, b) => le(a, b).ceu) / RUMOS_EM_VOLTA, 1) - 0.2 * aFrenteDe(x, z, r, 10, (a, b) => le(a, b).trilha), 0.86),
  // De dentro da clareira para fora: relva, flor, moita, arvoreta e o bosque atrás.
  borda: (n, le) => RUMO.map((r) => {
    const x = n.x + r[0] * (n.raio - 2.4), z = n.z + r[1] * (n.raio - 2.4);
    return { x, z, olhar: r, nota: le(x, z).clareira - le(x + r[0] * 11, z + r[1] * 11).luz - aFrenteDe(x, z, r, 11, (a, b) => le(a, b).trilha) };
  }).filter((l) => l.nota >= 0.8),
  clareira: doMarco((n) => n.motivo !== 'velha', DO_MARCO),
  trilha: naTrilha((x, z, r, le) => aFrenteDe(x, z, r, 7.5, (a, b) => le(a, b).trilha), 0.55),
  velha: doMarco((n) => n.motivo === 'velha', DA_VELHA),
};
