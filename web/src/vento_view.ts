/** O VENTO NO DESENHO: o que a grama, a flora, as copas, a chuva e a neve leem dele a cada quadro. */
import { DOBRA_RAJADA_ENTRADA, UNIFORME_RAJADAS_ARVORE } from './sim/dobra_arvore';
import type { Vec2 } from './sim/vec';
import type { Vento, VentoUniforme } from './sim/vento';
import { BRISAS_MAX, RAJADAS_MAX } from './sim/vento_porte';
import type { UniformesVentoPorte } from './pendulo_view';
import type { World } from './world';

/** Em quantos segundos o rumo desenhado alcança o do campo: chuva, neve, folhas e tronco não trocam de lado num quadro. */
const INERCIA_DO_RUMO = 2.5;

/** O que o vento enche na grama; a flora lê os mesmos objetos. */
export const uniformesDoVento = (grama: World['grama']): Required<UniformesVentoPorte> => grama.uniforms as unknown as Required<UniformesVentoPorte>;

/**
 * As rajadas e as brisas em volta de `aqui`, e a força de fundo sem a rajada, que já entra pelas bandas, em cada ponto.
 * As árvores leem as mesmas bandas com a entrada esticada: a delas não nasce empurrando.
 */
export function mandarCampo(para: Required<UniformesVentoPorte>, campo: Vento, u: VentoUniforme, aqui: Vec2, escalaRajada: number): void {
  campo.bandasDeRajada(para.uRajadas.value, RAJADAS_MAX, aqui, escalaRajada);
  campo.bandasDeRajada(UNIFORME_RAJADAS_ARVORE.value, RAJADAS_MAX, aqui, escalaRajada, DOBRA_RAJADA_ENTRADA);
  campo.brisasPerto(para.uBrisas.value, BRISAS_MAX, aqui);
  para.uVentoBase.value = u.forca;
}

/** O rumo, com inércia, a força com a rajada e o relógio do vento. */
export function mandarRumo(wind: World['wind'], u: VentoUniforme, rajada: number, dt: number): void {
  const dir = wind.dir.value, k = 1 - Math.exp(-Math.max(0, dt) / INERCIA_DO_RUMO);
  dir.x += (u.direcao.x - dir.x) * k;
  dir.y += (u.direcao.y - dir.y) * k;
  if (dir.lengthSq() > 1e-6) dir.normalize();
  wind.force.value = u.forca + rajada;
  wind.time.value = u.tempo;
}
