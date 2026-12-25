/**
 * A CORREDEIRA (R48) no shader da lâmina: ondas que quase não saem do lugar, a
 * água que sobe na pedra e o branco das cristas. O vértice sobe com a mesma
 * onda que o pixel ilumina. Nada é desenhado em camada à parte.
 *
 * O desenho mora no lugar do rio (`corredeiraAgua`: ao longo, de lado, força),
 * não no mundo: as cristas ficam atravessadas na corrente em qualquer curva.
 */
import { MAX_OBSTACULOS_AGUA } from './agua_correnteza';

/** A pedra maior que isto (u de raio) já não a cobre: a água sobe nela como numa deste tamanho. */
const PEDRA_MAX = '0.9';

/** Pede `aguaCantos` (beira_viva_view) e, no pixel, os obstáculos. */
export const GLSL_CORREDEIRA = `
// O aguaRuido com a inclinação dele: x = valor, yz = derivada em p.
vec3 bravaRuido(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  vec4 h = aguaCantos(i);
  float k = h.x - h.y - h.z + h.w;
  return vec3(h.x + (h.y - h.x) * u.x + (h.z - h.x) * u.y + k * u.x * u.y, du * (vec2(h.y - h.x, h.z - h.x) + k * u.yx));
}
// A crista (0..1) do ruído em p, com a derivada. O alto dela é redondo: em bico, a luz faria um vinco na espuma.
vec3 bravaCrista(vec2 p) {
  vec3 n = bravaRuido(p);
  float a = 2.0 * n.x - 1.0, r = length(vec2(a, 0.14));
  return vec3(1.14 - r, -2.0 * a / r * n.yz);
}
// A água brava em q = (ao longo, de lado), u: x = altura (u), yz = inclinação em q, w = branco (0..1).
vec4 bravaOnda(vec2 q, float t) {
  vec3 n = bravaRuido(q * 0.8 + vec2(0.0, 0.15 * t));
  vec3 a = bravaCrista(vec2(q.x * 1.25 - t * 0.10, q.y * 0.62 + 0.2 * sin(t * 0.7)));
  vec3 b = bravaCrista(vec2(q.x * 2.5 - t * 0.35 + 5.0, q.y * 1.3 + 2.0));
  vec2 da = a.yz * vec2(1.25, 0.62), db = b.yz * vec2(2.5, 1.3), dn = n.yz * 0.8;
  float grossa = 0.6 + 0.4 * b.x, c = a.x * a.x * grossa + 0.22 * b.x * b.x, vivo = 0.55 + 0.75 * n.x;
  vec2 dc = 2.0 * a.x * grossa * da + (0.4 * a.x * a.x + 0.44 * b.x) * db;
  return vec4(0.26 * c * vivo, 0.26 * (dc * vivo + 0.75 * c * dn), smoothstep(0.38, 0.95, c * (0.75 + 0.5 * n.x)));
}
// A água em volta da pedra o (centro, raio), em raios dela rio abaixo e de lado: sobe na cara dela, sem a cobrir, e afunda atrás.
// x = altura (u), yz = inclinação no mundo, w = o branco que ela solta rio abaixo e na cara.
vec4 bravaPedra(vec2 p, vec3 o, vec2 dir) {
  float R = min(o.z, ${PEDRA_MAX});
  vec2 r = p - o.xy, nF = vec2(-dir.y, dir.x);
  // Do lado de fora da pedra maior a conta é a mesma, medida da borda dela.
  r -= r / max(length(r), 1e-3) * min(length(r), o.z - R);
  float s = dot(r, dir) / R, l = dot(r, nF) / R;
  if (abs(l) > 3.0 || s < -3.0 || s > 8.0) return vec4(0.0);
  float sobe = 0.34 * exp(-((s + 0.9) * (s + 0.9) * 1.4 + l * l * 0.8)), cava = 0.3 * exp(-((s - 1.7) * (s - 1.7) * 1.4 + l * l * 0.9));
  float ds = -2.8 * (s + 0.9) * sobe + 2.8 * (s - 1.7) * cava, dl = -1.6 * l * sobe + 1.8 * l * cava;
  float rabo = smoothstep(0.7, 1.5, s) * (1.0 - smoothstep(2.0, 7.0, s)) * exp(-l * l / (0.5 + 0.16 * max(s, 0.0)));
  float cara = exp(-((s + 1.1) * (s + 1.1) * 5.0 + l * l * 0.7));
  return vec4(R * (sobe - cava), dir * ds + nF * dl, max(rabo, 0.8 * cara));
}
// A seção k é de pedra (mais larga que comprida)? O tronco segue só com a esteira dele.
bool bravaTemPedra(vec4 seg, vec3 circulo) { return distance(seg.xy, seg.zw) < circulo.z; }
// A força onde a água toca a margem: a onda morre antes da linha d'água.
float bravaForca(float forca, float margem) { return forca * smoothstep(0.05, 0.6, margem); }
`;

/** No vértice, com \`transformed\` e \`vAguaMundo\` já na altura da água: sobe com a onda. */
export const VERTICE_CORREDEIRA = `  {
    float brava = bravaForca(corredeiraAgua.z, margemAgua);
    if (brava > 0.0) {
      float sobe = bravaOnda(corredeiraAgua.xy, uAguaTempo).x;
      for (int k = 0; k < ${MAX_OBSTACULOS_AGUA}; k++) {
        if (float(k) >= uAguaObstN) break;
        if (bravaTemPedra(uAguaObstSeg[k], uAguaObstCirculo[k])) sobe += bravaPedra(vAguaMundo.xz, uAguaObstCirculo[k], fluxoAgua.xy).x;
      }
      transformed.y += brava * sobe;
      vAguaMundo.y += brava * sobe;
    }
  }
`;

/** No laço dos obstáculos do pixel: a mesma água da pedra que o vértice sobe. */
export const PEDRA_NA_CORREDEIRA = `        if (brava > 0.0 && bravaTemPedra(uAguaObstSeg[k], uAguaObstCirculo[k])) {
          vec4 p = bravaPedra(vAguaXZ, uAguaObstCirculo[k], dirF);
          bravaInclina += p.yz;
          bravaBranco = max(bravaBranco, p.w);
        }
`;

/** Depois do laço: a espuma das cristas, rasgada pela corrente. A do animal e a das pedras seguem por cima dela. */
export const ESPUMA_DA_CORREDEIRA = `      if (brava > 0.0) {
        vec4 o = bravaOnda(vCorredeira.xy, uAguaTempo);
        bravaInclina = brava * (bravaInclina + dirF * o.y + vec2(-dirF.y, dirF.x) * o.z);
        float b = brava * max(bravaBranco, o.w);
        espumaFluxo = max(espumaFluxo, brava * smoothstep(0.98 - 0.72 * b, 1.16 - 0.72 * b, aguaRiscos(vAguaXZ, dirF, 1.7, uAguaTempo, 5.5, 3.0) + 0.22));
      }
`;

/** Na luz: a face que olha para cá e para o sol clareia, a outra escurece; é assim que a onda se lê de cima. */
export const LUZ_DA_CORREDEIRA = `  normalAgua.xz -= bravaInclina * 0.55;
  outgoingLight *= clamp(1.0 + dot(bravaInclina, vec2(-0.75, -0.45)) * 0.9, 0.5, 1.6);
`;
