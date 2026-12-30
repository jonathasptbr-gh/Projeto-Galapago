/**
 * A TELA LARGA do computador mostra mais mundo dos lados que a do celular, para a qual foram medidas as distâncias em que bicho, flor e
 * pegada nascem, somem ou viram ponto. Quem usa uma delas soma `aMais`, e a troca segue fora da tela.
 */
export const VISTA_LARGA = {
  /** Quanto (unidades) o canto da tela alcança além do da tela em pé; no celular, 0 (`vistaAMais`, em `controls.ts`). */
  aMais: 0,
  /** O mesmo, só para o que tem forma de perto e vira ponto de longe: a CÂMERA PRÓXIMA alcança mais (`formaAMais`). */
  forma: 0,
};
/** Nem a tela mais larga soma mais que isto: a janela do mapa acaba, e o foco recua (`manterNaJanela`). */
export const A_MAIS_MAX = 14;

/** Até onde (m) o que tem forma de perto (`base`, no celular) a mantém na tela de agora; além, vira ponto. */
export const pertoNaVista = (base: number): number => base + VISTA_LARGA.aMais + VISTA_LARGA.forma;

/** O teto de bichos que cabia no raio `raio`, no mesmo tanto por área, com o raio alongado de `aMais`. */
export function tetoNaVista(max: number, raio: number, aMais = VISTA_LARGA.aMais): number {
  return Math.round(max * ((raio + aMais) / raio) ** 2);
}
