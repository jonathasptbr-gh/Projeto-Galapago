/** ENSAIO: A ANTIGA APERFEIÇOADA. Os grumos de antes (9ae31bfd), maiores e mais torcidos, com a base e as línguas das plantas de hoje. */
import { glslHashSemSeno } from './glsl_comum';
import { LADRILHOS } from './sim/chama';
const PORTE = { vezes: 1.06, exp: 0.7, teto: 1.75, corpo: [0.4, 1.5], rara: [1, 4.5], lingua: { baixa: 0.4, varia: 0.75, encorpa: 0.7, somaArbusto: 0.3, somaArvore: 1.5 } } as const;
const NUVEM = -8, ALTO_DO_LEITO = 0.08, FOLGA_DO_LEITO = 0.35, VOLTA_RUIDO = 16;
export const NIVEIS_DOS_GRUMOS = [[9, 1, 1.4], [7, 0, 1.55], [6, 0, 1.7], [12, 0, 1.9]] as const;
const g = (v: number): string => v.toFixed(3);
/** O que o leito e os grumos leem do fogo. */
const DO_FOGO = `
in vec4 iA, iB, iC;
uniform sampler2D tR, tC;
uniform vec4 uGrade;   // da base local ao texel do calor
uniform vec2 uFase;    // da base local ao ruído do mundo
uniform vec2 uVento;
uniform vec3 uOlhar;   // do chão ao olho
uniform vec3 uNivel;   // língua, soltos, corpo
uniform float uLinguas; // por pedaço
uniform float uT;
${glslHashSemSeno('h1')}float sv(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float baseEm(vec2 p) { return textureLod(tC, p * uGrade.xy + uGrade.zw, 0.0).g; }
float calorCru(vec2 p) { return textureLod(tC, p * uGrade.xy + uGrade.zw, 0.0).r; }
// O calor num ponto: a frente entra torta pelo ruído, e há falhas por dentro que abrem e fecham devagar, até sobrar o resto.
float calorEm(vec2 p, float resto) {
  vec2 q = p / ${VOLTA_RUIDO.toFixed(1)} + uFase;
  vec4 n = textureLod(tR, q, 0.0);
  float falha = textureLod(tR, q * 2.0 + vec2(uT * 0.006, -uT * 0.004), 0.0).g;
  return calorCru(p + (n.rg - 0.5) * 2.1) * mix(resto, 1.0, sv(0.2, 0.34, falha));
}
// O claro se junta em trechos de um a dois metros, que passeiam: grumo branco sozinho lê como bola solta.
float miolo(vec2 p) { return 0.78 + 0.5 * sv(0.42, 0.72, textureLod(tR, (p / 16.0 + uFase) * 1.0 + vec2(-uT * 0.008, uT * 0.005), 0.0).a); }
`;

export const VERTICE_GRUMOS = `${DO_FOGO}
out vec4 vP;           // posição na bola, girada e reta
out vec4 vD;           // calor (negativo: fumaça), sorteio, força, fundo
out float vI;          // idade da fumaça; na chama, -1
out float vH;          // altura do ponto acima do chão (m)
void some() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec4(0.0); vD = vec4(0.0); vI = 0.0; vH = 1.0; }

void main() {
  float k = position.z, forca = 1.0, calor, sorte, r;
  vec2 lado = vec2(1.0), eixo = vec2(1.0, 0.0);
  vec3 c;
  vI = -1.0;
  vH = 1.0;
  vec2 pisa = vec2(0.0); // quanto o ponto da bola sobe do chão por metro para o lado e para cima na tela
  float alto = 0.0;
  if (iB.w < ${NUVEM.toFixed(1)}) {
    // Uma nuvem: bolas em volta do centro, que se esticam no rumo em que ela anda. iA: centro e raio; iB: idade, sorteio, força, bolas.
    if (k >= ${NUVEM.toFixed(1)} - iB.w) { some(); return; }
    float u = iB.x, s = iB.y, a = 6.2832 * (s + k * 0.27) + u * (s - 0.5) * 3.0, e = 0.3 + 0.4 * h1(vec2(s * 91.0, k));
    c = iA.xyz + iA.w * vec3(cos(a) * e, (h1(vec2(s * 57.0, k)) - 0.4) * 0.8, sin(a) * e);
    r = iA.w * (0.62 + 0.34 * h1(vec2(s * 33.0, k)));
    sorte = h1(vec2(s * 71.0, k));
    vec2 rumo = (viewMatrix * vec4(iC.yzw, 0.0)).xy;
    eixo = normalize(rumo + vec2(1e-4, 0.0));
    lado = vec2(1.2 + 0.45 * u, 1.0);
    // Nascida entre as línguas, ela esconde parte do fogo; a que já subiu rareia onde o taparia visto daqui, e o incêndio não some inteiro.
    float subiu = c.y - iC.x, acima = uOlhar.y > 0.3 ? max(0.0, subiu) / uOlhar.y : 0.0;
    forca = iB.z * (1.0 - 0.8 * sv(1.5, 4.5, subiu) * sv(0.1, 0.55, calorCru(c.xz - uOlhar.xz * acima)));
    if (forca < 0.1) { some(); return; }
    calor = -(0.01 + 0.99 * (1.0 - sv(0.0, 0.3, u)) * min(1.0, iB.z));
    vI = u;
  } else {
    // iA: centro e altura da planta que arde; iB: lados e inclinação do chão; iC: ânimo, sorteio.
    float semente = iC.y * 977.0, porte = min(${g(PORTE.teto)}, ${g(PORTE.vezes)} * pow(max(iA.w, 1e-3), ${g(PORTE.exp)})), rara = sv(${g(PORTE.rara[0])}, ${g(PORTE.rara[1])}, iA.w), corpulenta = sv(${g(PORTE.corpo[0])}, ${g(PORTE.corpo[1])}, iA.w), animo = mix(1.0, iC.x, 0.5 + 0.5 * corpulenta);
    #define S(i, n) h1(vec2(semente + (i) * 1.37, (n) + 0.5))
    float nK = uNivel.x;
    // A língua de uma planta: nasce no corpo dela, com a altura e o calor que a lista traz.
    bool daPlanta = iB.w < -5.0;
    vec4 chaoI = daPlanta ? vec4(0.0) : iB;
    if (k < nK) {
      // A língua: uma coluna redonda, de pé largo. O lugar na fila é a altura (o grumo de baixo é sempre o primeiro); o grumo sobe trocando de lugar.
      nK /= uLinguas;
      float j = floor(k / nK);
      k -= j * nK;
      semente += j * 53.0;
      vec2 p = vec2(S(41.0, 0.0), S(42.0, 0.0));
      if (uLinguas > 1.5) {
        // Duas no mesmo pedaço: primeiro a da metade mais longe do olho.
        vec2 metade = abs(1.0 - j - step(0.0, uOlhar.xz));
        p = abs(uOlhar.x) > abs(uOlhar.z) ? vec2(0.5 * (p.x + metade.x), p.y) : vec2(p.x, 0.5 * (p.y + metade.y));
      }
      p = iA.xz + (p - 0.5) * chaoI.xy;
      float qs = daPlanta ? iB.y : sv(0.15, 0.64, calorEm(p, 0.1)), hs = daPlanta ? 0.0 : S(46.0, 0.0);
      // Sem leito embaixo não há língua: sozinha, na borda que se apaga, ela seria uma pétala solta.
      float leito = daPlanta ? 1.0 : sv(0.1, 0.3, baseEm(p));
      if (hs > qs * 1.4 + 0.1 || leito < 0.02) { some(); return; }
      // Alturas bem diferentes: quase todas baixas, algumas o dobro e, na árvore, umas bem acima; cada uma respira no seu tempo.
      float sa = S(48.0, 0.0), pulso = 0.5 + 0.5 * sin(uT * (0.9 + 1.1 * S(49.0, 0.0)) + 6.28 * S(50.0, 0.0));
      float sobe = porte * animo * ((${g(PORTE.lingua.baixa)} + ${g(PORTE.lingua.varia)} * sa) * (1.0 + ${g(PORTE.lingua.encorpa)} * corpulenta) + (${g(PORTE.lingua.somaArbusto)} * corpulenta + ${g(PORTE.lingua.somaArvore)} * rara) * pow(max(sa, 0.0), 6.0 - 3.0 * rara)) * (0.45 + 0.8 * pulso * pulso) * (0.35 + 0.7 * qs);
      // Mais alta e com mais diferença de uma para outra que a de antes: cheia, mas em labaredas.
      sobe *= 1.15 + 0.9 * sa * sa;
      if (daPlanta) sobe = iA.w * (0.8 + 0.3 * pulso);
      float v = 0.55 + 0.5 * sa, R0 = (0.19 + 0.1 * S(43.0, 0.0) + 0.08 * pow(max(sa, 0.0), 7.0)) * (0.6 + 0.4 * qs) * (0.62 + 0.38 * corpulenta + 0.5 * rara);
      float fila = uT * nK / v + S(44.0, 1.0), t = (k + fract(fila)) / nK, i = mod(floor(fila) - k, 1024.0);
      // O pé se abre até o da língua ao lado, o corpo segue cheio até passar do meio e só então fecha até a ponta.
      float corpo = pow(max(1.0 - t, 0.0), 0.85) * (1.0 + 0.45 * sin(3.14 * min(t * 1.5, 1.0))), pe = 1.0 - sv(0.0, 0.3, t);
      float an = 6.283 * S(i, 3.0), ra = sqrt(max(S(i, 5.0), 0.0)), R = R0 * (0.06 + 0.95 * corpo + 0.35 * pe), tn = uT - t * v;
      vec2 d = vec2(cos(an), sin(an)) * ra * R, bal = 0.34 * t * vec2(sin(tn * 3.3 + S(44.0, 0.0) * 6.28), cos(tn * 2.7 + S(45.0, 0.0) * 6.28));
      // Frio na volta da coluna vista daqui, e não na frente dela: o miolo aparece claro de qualquer lado.
      float pr = dot(d, uOlhar.xz), vol = length(vec3(d.x, 0.0, d.y) - pr * uOlhar) / R0;
      alto = 0.05 + sobe * t * (0.92 + 0.16 * S(i, 4.0));
      c = vec3(p.x + d.x + bal.x, alto, p.y + d.y + bal.y);
      r = (0.03 + (0.15 + 0.06 * S(i, 6.0)) * corpo + 0.02 * pe) * sv(-0.12, 0.06, t) * (1.0 - sv(0.85, 1.0, t)) * (0.7 + 0.3 * qs) * (0.75 + 0.25 * corpulenta);
      calor = (0.3 + 0.66 * qs) * miolo(p) * (0.86 + 0.24 * sa) * (1.0 - 0.72 * pow(max(t, 1e-4), 0.95)) * (1.0 - 0.6 * vol) + 0.14 * (S(i, 7.0) - 0.5);
      sorte = S(i, 9.0);
      // De cima, a ponta escura cairia no meio da base clara, como um olho: ali ela rareia.
      forca = leito * (0.85 - 0.1 * t) * (1.0 - 0.75 * sv(0.75, 1.0, uOlhar.y) * sv(0.45, 0.95, t));
      // Cada grumo se estica até o de cima, no rumo em que a língua anda na tela, deitada ou não pelo vento: a ponta é uma linha só, e não
      // gotas em fila.
      vec2 sobeTela = (viewMatrix * vec4(uVento.x * (0.25 + 0.24 * alto), 1.0, uVento.y * (0.25 + 0.24 * alto), 0.0)).xy;
      float anda = length(sobeTela);
      eixo = vec2(sobeTela.y, -sobeTela.x) / max(anda, 1e-3);
      lado = vec2(1.0 + 0.6 * pe + 0.15 * corpo, clamp(sobe / nK * 1.6 * anda / max(r * uNivel.z, 0.02), 1.2 - 0.3 * pe, 10.0));
    } else if (k < nK + uNivel.y && !daPlanta) {
      // O solto: um fiapo que se desprende da ponta, sobe e some.
      float id = 300.0 + k, v = 0.7 + 0.6 * S(id, 1.0), u = uT / v + S(id, 2.0), g = mod(floor(u), 512.0), t = fract(u);
      vec2 p = iA.xz + (vec2(S(id, g + 5.0), S(id, g + 6.0)) - 0.5) * iB.xy;
      float qs = sv(0.1, 0.62, calorEm(p, 0.1));
      if (S(id, g + 3.0) > 0.4 * qs) { some(); return; }
      alto = porte * (0.25 + animo * (0.35 + 0.35 * S(id, g + 4.0)) * (0.9 + 1.4 * t));
      c = vec3(p.x + 0.1 * sin(uT * 5.0 + id), alto, p.y);
      r = (0.04 + 0.03 * S(id, g + 14.0)) * (1.0 - t);
      calor = 0.58 - 0.24 * t;
      sorte = S(id, g + 9.0);
      forca = 0.95 * sv(0.05, 0.35, t);
      lado.y = 2.2;
    } else { some(); return; }
    if (r < 0.02) { some(); return; }
    r *= uNivel.z;
    calor = min(calor, 0.84);
    vec2 longe = c.xz - iA.xz;
    c.xz += uVento * (c.y * 0.25 + c.y * c.y * 0.12);
    c.y += iA.y + dot(longe, chaoI.zw);
    vec3 dir = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), cima = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    pisa = vec2(dir.y - dot(dir.xz, chaoI.zw), cima.y - dot(cima.xz, chaoI.zw)) * r;
  }
  vec4 m = viewMatrix * vec4(c, 1.0);
  // Colado à câmera o grumo sozinho taparia a tela: ele some antes de chegar lá.
  forca *= sv(1.4, 4.0, -m.z);
  if (forca < 0.02) { some(); return; }
  vec2 q = position.xy * lado;
  vP = vec4(position.xy, eixo * q.x + vec2(-eixo.y, eixo.x) * q.y);
  vD = vec4(calor, sorte, forca, -m.z);
  if (vI < 0.0) vH = alto + dot(vP.zw, pisa);
  m.xy += vP.zw * r;
  gl_Position = projectionMatrix * m;
}`;

/** O leito: o ladrilho inteiro deitado no chão. O calor é o dos quatro cantos, que o ladrilho do lado também lê. */
export const LEITO_V = `${DO_FOGO}
out vec4 vL;           // o ponto no ruído do mundo, calor e borda
out vec2 vM;           // miolo e fundo
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vL = vec4(0.0);
  vM = vec2(0.0);
  if (iB.w < -5.0) return;
  float cz = mod(iC.z, ${LADRILHOS.toFixed(1)}), lado = uLinguas > 1.5 ? 1.0 : 0.5;
  vec2 p = (vec2((iC.z - cz) / ${LADRILHOS.toFixed(1)}, cz) - ${(LADRILHOS / 2).toFixed(1)}) * 0.5 + position.xy * lado, d = p - iA.xz;
  vec4 m = viewMatrix * vec4(p.x, iA.y + ${ALTO_DO_LEITO} + dot(d, iB.zw) + iC.w * d.x * d.y, p.y, 1.0);
  // Fora do que a lista traz não há ladrilho: a borda acaba antes, pelo calor cru.
  vL = vec4(p / ${VOLTA_RUIDO.toFixed(1)} + uFase, sv(0.12, 0.6, calorEm(p, 0.45)), sv(0.1, 0.34, baseEm(p)) * sv(1.4, 4.0, -m.z));
  vM = vec2(miolo(p), -m.z);
  gl_Position = projectionMatrix * m;
}`;
export const LEITO_F = `
uniform sampler2D tR, tB;
uniform float uT;
in vec4 vL;
in vec2 vM;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
void main() {
  oCor = oFundo = vec4(0.0);
  if (vL.w < 0.004) return;
  // Ferve no lugar, com veios que correm; na borda só sobram as manchas mais quentes. Mais escuro que a língua, que aparece contra ele.
  vec2 w = texture(tR, vL.xy * 3.0 + vec2(uT * 0.011, uT * 0.007)).rg - 0.5;
  float n = texture(tR, vL.xy * 5.0 + w * 0.16 - vec2(uT * 0.013, uT * 0.021)).b - 0.5;
  float a = smoothstep(0.1, 0.5, vL.z * vL.w * 1.5 + (n + w.x) * 0.45) * smoothstep(0.0, 0.25, vL.w) * 0.94;
  vec3 c = texture(tB, vec2(0.08 + 0.3 * vL.z * vM.x + n * 0.24 + w.y * 0.12, 0.5)).rgb;
  oCor = vec4(c * c * a, a);
  oFundo = vec4((vM.y - ${FOLGA_DO_LEITO}) * a, 0.0, 0.0, a);
}`;

export const FRAGMENTO_GRUMOS = `
uniform sampler2D tR, tB;
uniform float uT, uNoite;
uniform vec3 uSol, uLuz;
in vec4 vP;
in vec4 vD;
in float vI;
in float vH;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
void main() {
  oCor = oFundo = vec4(0.0);
  float longe = dot(vP.xy, vP.xy);
  if (longe >= 1.0) return; // O canto do quadrado: nada a somar.
  if (vI >= 0.0) {
    // Fumaça: a bola entra torcida e comida pelo ruído, cada vez mais, até sobrar fiapo; clara do lado da luz.
    vec2 w = texture(tR, vP.xy * 0.12 + vD.y * 5.0).rg - 0.5;
    vec2 p = vP.xy + w * (0.5 + 1.3 * vI);
    float d = 1.0 - dot(p, p), fio = (texture(tR, p * vec2(0.14, 0.34) + vD.y * 3.0 - vec2(uT * 0.02, 0.0)).b - 0.5) * (0.35 + 0.65 * smoothstep(0.1, 0.5, vI)), m = texture(tR, vP.xy * 0.3 + w * 0.4 + vD.y - vec2(0.0, uT * 0.03)).a - 0.5;
    float borda = (1.0 - smoothstep(0.3, 0.9, longe + fio * 1.1 + m * 0.5)) * min(1.0, 5.0 - 5.0 * longe);
    float f = smoothstep(0.02, 0.85, d * 0.9 + (m * 0.9 + fio * 1.1) * (1.25 - 0.8 * d) - 0.35 * vI) * borda * vD.z;
    vec3 N = normalize(vec3(vP.zw + w * 0.9, sqrt(max(d, 0.0)) + 0.05));
    float l = clamp(dot(N, uSol) * 0.55 + 0.45 + m * 0.35, 0.0, 1.0), aceso = -vD.x - 0.01;
    vec3 k = mix(vec3(0.011, 0.0092, 0.008), vec3(0.112, 0.101, 0.084), l * l) * mix(vec3(dot(uLuz, vec3(0.3, 0.59, 0.11))), uLuz, 0.15);
    k += vec3(0.012, 0.017, 0.034) * l * uNoite + vec3(1.0, 0.24, 0.03) * aceso * (0.24 + 0.16 * uNoite) * (0.6 - 0.4 * vP.w) * (0.5 + 0.8 * (1.0 - l));
    oCor = vec4(k * f, f);
    oFundo = vec4(vD.w * f, f, 0.0, f);
    return;
  }
  // Cada grumo é uma bola macia de beira irregular: quente no meio e embaixo, mais fria na volta, o que deixa ver um por um.
  vec2 w2 = texture(tR, vP.zw * 0.11 + vD.y * 3.0 - vec2(0.0, uT * 0.1)).rg - 0.5, pt = vP.xy + w2 * 1.1 * (1.0 - longe);
  float d = 1.0 - dot(pt, pt), n = texture(tR, vP.xy * 0.2 + vD.y * 7.0 + vec2(0.0, uT * 0.12)).g - 0.5;
  // Do chão para baixo não há chama: sem isto o pé de cada grumo seria redondo, como o de uma gota no ar.
  float a = smoothstep(0.0, 0.95, d + n * 1.1 * (1.15 - d)) * vD.z * smoothstep(-0.04, 0.1, vH + n * 0.1);
  vec3 c = texture(tB, vec2(vD.x * (0.5 + 0.62 * d) + n * 0.22 - 0.09 * vP.y, 0.5)).rgb;
  oCor = vec4(c * c * a, a * 0.86);
  oFundo = vec4(vD.w * a * 0.86, 0.0, 0.0, a * 0.86);
}`;

