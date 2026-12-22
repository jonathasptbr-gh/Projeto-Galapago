/**
 * AC4 — NITIDEZ NO REESCALONAMENTO (2026-12-16).
 *
 * Com a resolução travada em 720p (`qualidade.ts`), a tela do S24 amplia o
 * desenho ~2× (720 × 1470 → 1441 × 2936) e a imagem amolece. O RCAS do FSR 1
 * (AMD, licença MIT; "robust contrast-adaptive sharpening") devolve a
 * nitidez: cada pixel puxa para longe da média da cruz em volta, com o peso
 * limitado para não passar do mínimo e do máximo dos vizinhos (sem halo nem
 * estouro) e reduzido onde a vizinhança parece ruído.
 *
 * Vai DENTRO do passe final, logo depois da leitura da cena (e do FXAA): 4
 * leituras a mais por pixel, nenhum passe novo. Só no modo Normal: a opção
 * IMAGEM Pixel 1/3 e o `?estilo2=` montam o passe deles
 * sem esta linha (`Pipeline.fragmentoFinal`) e o `Pipeline` zera a força
 * quando o material do passe não é o dele.
 *
 * FXAA: abaixo de 2 pixels por pixel CSS ele liga (D-L9), e a ALTA em 720p
 * desenha 1,75 no S24: tem FXAA e RCAS juntos (escolha do operador). Só com o
 * botão FXAA NA ALTA desligado (`Pipeline.fxaaForcado`) o corte desce a
 * `CORTE_FXAA_NITIDEZ` e o RCAS (4 leituras) fica no lugar do FXAA (9).
 *
 * Força: `?nitidez=` de 0 a 1 (1 = o RCAS cheio, 0 stop do FSR). `?nitidez=0`
 * e `OTIM.nitidezFinal` desligada dão o quadro de antes (com o FXAA).
 */

import { clamp01 } from './sim/rng';

/** Força padrão (0–1): 1, o RCAS cheio (operador, 2026-12-17, na 0.1.73; era 0,6 dos prints do AC4). */
export const NITIDEZ_PADRAO = 1;

/**
 * Densidade (pixels de desenho por pixel CSS) a partir da qual o FXAA sai com a
 * nitidez ligada e o botão FXAA NA ALTA desligado: a ALTA em 720p (1,75 no S24)
 * fica sem ele e a MÉDIA (1,5) não muda. Com o botão ligado (o padrão), o corte é 2.
 */
export const CORTE_FXAA_NITIDEZ = 1.7;

/** `?nitidez=` (0–1) vence; fora disso, o padrão. */
export function nitidezDaUrl(busca: string): number {
  const v = new URLSearchParams(busca).get('nitidez');
  if (v === null || v.trim() === '') return NITIDEZ_PADRAO;
  const n = Number(v);
  if (!Number.isFinite(n)) return NITIDEZ_PADRAO;
  return clamp01(n);
}

/** A linha que o passe final ganha logo depois da leitura da cena. */
export const LINHA_NITIDEZ = 'if (uNitidez > 0.0) col = nitidez(col, vUv);';

/**
 * GLSL do RCAS (FSR 1, `FsrRcasF`), na cor LINEAR da cena: o limitador do RCAS
 * conta com cor em [0, 1], então a conta é feita na cor comprimida
 * (c / (1 + c)) e o resultado volta ao linear. Usa `tScene`, `uResolution`
 * e `LUMA` do passe final.
 */
export const GLSL_NITIDEZ = `
        uniform float uNitidez;
        vec3 comprimir(vec3 c) {
          return c / (1.0 + c);
        }
        vec3 nitidez(vec3 cor, vec2 uv) {
          vec2 px = 1.0 / uResolution;
          vec3 b = comprimir(texture2D(tScene, uv + vec2(0.0, px.y)).rgb);
          vec3 d = comprimir(texture2D(tScene, uv - vec2(px.x, 0.0)).rgb);
          vec3 f = comprimir(texture2D(tScene, uv + vec2(px.x, 0.0)).rgb);
          vec3 h = comprimir(texture2D(tScene, uv - vec2(0.0, px.y)).rgb);
          vec3 e = comprimir(max(cor, vec3(0.0)));
          vec3 mn4 = min(min(b, d), min(f, h));
          vec3 mx4 = max(max(b, d), max(f, h));
          // O maior peso negativo que não leva o pixel abaixo de 0 nem acima de 1.
          vec3 hitMin = min(mn4, e) / (4.0 * mx4 + 1e-5);
          vec3 hitMax = (1.0 - max(mx4, e)) / (4.0 * mn4 - 4.0 - 1e-5);
          vec3 lobos = max(-hitMin, hitMax);
          float lobo = max(-0.1875, min(max(lobos.r, max(lobos.g, lobos.b)), 0.0)) * uNitidez;
          // Ruído (um pixel isolado contra a cruz): menos nitidez, como no FSR.
          float lb = dot(b, LUMA);
          float ld = dot(d, LUMA);
          float lf = dot(f, LUMA);
          float lh = dot(h, LUMA);
          float le = dot(e, LUMA);
          float faixa = max(max(max(lb, ld), max(lf, lh)), le) - min(min(min(lb, ld), min(lf, lh)), le);
          float ruido = clamp(abs(0.25 * (lb + ld + lf + lh) - le) / max(faixa, 1e-4), 0.0, 1.0);
          lobo *= 1.0 - 0.5 * ruido;
          vec3 s = clamp((lobo * (b + d + f + h) + e) / (4.0 * lobo + 1.0), 0.0, 0.9999);
          return s / (1.0 - s);
        }
`;
