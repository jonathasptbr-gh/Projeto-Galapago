/**
 * O QUE TIRA A GRAMA depois da regra do lugar: a cova da árvore caída, a cratera e a laje, camada por camada.
 *
 * | tira | fio, cartão e flor | cartão da beira | pedra solta | folha caída | moita (abrigo e sombra) |
 * |---|---|---|---|---|---|
 * | cova | no semeio (`recentes`) | só a moita, antes de virar cartão (`naCova`); junco e ciperácea ficam | — | `tiraDaFolha` | `naCova` |
 * | cratera | `tiraDoLote` | `tiraDoLote` | `chao_pedras` | `folhas_chao` | `mancha_contato` |
 * | laje | `tiraDoLote` | `tiraDoLote` | `chao_pedras` | `tiraDaFolha` | — |
 *
 * Camada nova ou tirador novo se decide aqui. As funções não guardam lista: quem chama lê as crateras do campo na hora de cada passo.
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */
import { gramaDasRecentes } from '../arvore_deitada';
import { recentesDaRegiao } from '../flora_plano';
import type { CampoNiveis } from '../niveis';
import type { PlantaBeira } from './beira_plantas';
import { TAMANHO_CHUNK } from './campo';
import { fundoDeCratera, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';
import type { MapaGerado } from './janela';
import { RECANTOS, gramaDaToca, tocaTira } from './recanto';
import { alturaProcedural } from './relevo';
import { sobreALaje, type Laje } from './lajes_montanha';
import { arbustosDoChunk } from './mancha_contato';
import { regiaoDaGrama, type MemoChunks } from './regiao';
import { chaoDoChunk } from './relevo_chunk';
import type { VegetacaoMapa } from './vegetacao';

/**
 * R36: a vegetação e a densidade do sub-bosque, de onde a grama tira as árvores caídas recentes. R32: e a
 * densidade das árvores, para as folhas no chão (elas vêm do mundo: o chunk da borda tem as de fora da janela).
 */
export interface FloraDaGrama { vegetacao: VegetacaoMapa; densidadeSub: number; densidadeArvores?: number }

/** R36: as covas das árvores caídas de uma região, com os tufos e os cartões das touceiras delas. */
export type Covas = ReturnType<typeof gramaDasRecentes>;

/**
 * R36: as covas e touceiras de uma região. O chão leva todos os selos da
 * janela, dentro e fora do campo: a mesma conta da flora (`planejarFlora`,
 * `selosEmVolta`).
 */
export function covasDaRegiao(regiao: MapaGerado, semente: number, campo: CampoNiveis, flora: FloraDaGrama): Covas | undefined {
  const caidas = recentesDaRegiao(regiao, flora.vegetacao, flora.densidadeSub, chaoDoChunk({ campo, semente }), (campo as CampoEditavel).selos ?? []);
  // E6h, ensaio: a toca do recanto tira a grama do vão e leva a relva para cima dela.
  const [x0, z0] = regiao.origem, x1 = x0 + regiao.largura, z1 = z0 + regiao.altura;
  const toca = RECANTOS.find((r) => r.semente === semente && r.toca.x > x0 - 5 && r.toca.x < x1 + 5 && r.toca.z > z0 - 5 && r.toca.z < z1 + 5)?.toca;
  if (!toca) return caidas.length ? gramaDasRecentes(caidas) : undefined;
  alturaProcedural(toca.x, toca.z, semente);
  const c = gramaDasRecentes(caidas), g = gramaDaToca(toca), dentro = (t: { x: number; z: number }): boolean => t.x >= x0 && t.x < x1 && t.z >= z0 && t.z < z1;
  return { tira: (x, z, folga) => c.tira(x, z, folga) || tocaTira(x, z, folga), tufos: [...c.tufos, ...g.tufos.filter(dentro)], cartoes: [...c.cartoes, ...g.cartoes.filter(dentro)] };
}

/** A moita estava numa cova: saiu com a terra, e com ela os cartões, o abrigo, a sombra e o monte de folhas. */
export const naCova = (covas: Covas | undefined, p: PlantaBeira): boolean => !!covas?.tira(p.x, p.z, 0);

/** R36: as moitas do chunk (abrigo e sombra) sem as que estavam numa cova, de árvore dele ou do vizinho. */
export function arbustosForaDasCovas(
  cx: number, cz: number, semente: number, crateras: readonly EdicaoRelevo[], campo: CampoNiveis | undefined, flora: FloraDaGrama, memo?: MemoChunks,
): PlantaBeira[] {
  const todos = arbustosDoChunk(cx, cz, semente, crateras);
  if (!todos.length || !campo) return todos;
  const covas = covasDaRegiao(regiaoDaGrama(cx, cz, cx, cz, semente, memo), semente, campo, flora);
  return covas ? todos.filter((p) => !naCova(covas, p)) : todos;
}

/** A instância do semeio (fio, cartão, flor ou cartão da beira) cai no fundo de uma das crateras ou numa das lajes? */
export const tiraDoLote = (crateras: readonly EdicaoRelevo[], lajes: readonly Laje[] | undefined, x: number, z: number): boolean =>
  (crateras.length > 0 && fundoDeCratera(crateras, x, z)) || (!!lajes?.length && lajes.some((l) => sobreALaje(l, x, z)));

/** O que tira a folha caída do chunk: a cova e, MA4d, a laje (a folha não nasce por dentro dela). */
export function tiraDaFolha(covas: Covas | undefined, lajes: readonly Laje[]): Covas['tira'] | undefined {
  return lajes.length ? (x, z, folga) => !!covas?.tira(x, z, folga) || lajes.some((l) => sobreALaje(l, x, z)) : covas?.tira;
}

/** As chaves dos tufos e cartões de touceira que caem no chunk; `undefined` sem nenhum (a chave de cada tufo custa mais que o estilo dele). */
export function touceirasDoChunk(covas: Covas, cx: number, cz: number): Set<string> | undefined {
  const daqui = [...covas.tufos, ...covas.cartoes].filter((t) => Math.floor(t.x / TAMANHO_CHUNK) === cx && Math.floor(t.z / TAMANHO_CHUNK) === cz);
  return daqui.length ? new Set(daqui.map((t) => `${Math.fround(t.x)},${Math.fround(t.z)}`)) : undefined;
}
