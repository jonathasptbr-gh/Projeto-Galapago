// A arte plana do Artístico, como camada por cima do jogo rodando (injetada na página por sessao.mjs).
// Cada material ganha um remendo a mais, por nome, ligável por grupo: PLANO.usar({ grama: true, ... }).
(() => {
  const TODOS = ['grama', 'chao', 'copa', 'casca', 'planta', 'rocha', 'agua', 'queda', 'beira', 'flor', 'fruto', 'lobo', 'relevo', 'pedra', 'folha', 'sombra', 'chuva', 'neve', 'fogo', 'bicho', 'ceu'];
  const grupoDe = (o, m) => {
    const n = m.name || o.name || '';
    if (/^grama(-cartao)?$/.test(n)) return 'grama';
    if (n === 'grama-beira') return 'beira';
    if (n === 'chao') return 'chao';
    if (/^copa/.test(n)) return 'copa';
    if (n === 'casca') return 'casca';
    if (/^planta/.test(n)) return 'planta';
    if (/^(rocha|laje)-montanha/.test(n)) return 'rocha';
    if (n === 'agua_contorno') return 'agua';
    if (n === 'quedas-agua') return 'queda';
    if (n === 'flor') return 'flor';
    if (n === 'fruto') return 'fruto';
    if (n === 'relevo') return 'relevo';
    if (/^chao-pedra/.test(n)) return 'pedra';
    if (n === 'folhas-chao') return 'folha';
    if (/^(Main|Main_Light|Nose)$/.test(n)) return 'lobo';
    if (o.name === 'particulas_chuva') return 'chuva';
    if (o.name === 'particulas_neve') return 'neve';
    if (o.name === 'fogo:chamas') return 'fogo';
    if (/^(cenario|microfauna)-(formas|asas|rasteira)$/.test(o.name)) return 'bicho';
    return null;
  };
  const F = (x) => { const s = String(x); return /[.e]/.test(s) ? s : `${s}.0`; };
  const V = (hex, k = 1) => { const c = parseInt(hex.slice(1), 16); const l = (v) => { v /= 255; return F(+(k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).toFixed(4)); }; return `vec3(${l(c >> 16)}, ${l((c >> 8) & 255)}, ${l(c & 255)})`; };

  // Os números do estilo; mudar um refaz os programas dele.
  const P = {
    sombraFaixa: 0.12, // meia largura da borda da sombra (0,5 = a macia de hoje)
    luz: { casca: [0.12, 0.10, 0.18, 0.95], planta: [0.30, 0.10, 0.28, 0.60], rocha: [0.34, 0.05, 0.30, 1.0], lobo: [0.05, 0.08, 0.45, 1.0], copa: [0.46, 0.17, 0.20, 0.92], bicho: [0.15, 0.08, 0.35, 1.0], fruto: [0.2, 0.06, 0.45, 1.0], queda: [0.2, 0.3, 0.7, 1.0], pedra: [0.35, 0.05, 0.4, 1.0] },
    ceuParaCima: 0.7,
    plantaAlta: 1.2,
    gramaClara: 0.80, // hash a partir do qual o tufo é claro (e, do outro lado, escuro)
    gramaTom: 0.30,
    gramaTinta: [0.90, 0.86, 1.0],
    gramaAcento: [1.13, 0.90],
    mancha: 0.07,
    agua: { raso: '#7fd0d2', meio: '#4ea9c6', fundo: '#3585b0', espuma: '#f4fbf2', l1: 0.13, l2: 0.24 },
  };
  // Entra na chave dos programas: sem ela, um plano.js editado reusaria o programa do anterior.
  const CARGA = Date.now();
  let ligado = {};
  const usados = new Map(); // material -> { compila, chave, grupo }
  const faltou = new Set();

  const troca = (s, etapa, de, para, nome) => {
    if (de instanceof RegExp ? !de.test(s[etapa]) : !s[etapa].includes(de)) { faltou.add(`${nome}: ${String(de).slice(0, 60)}`); return; }
    s[etapa] = s[etapa].replace(de, typeof para === 'string' ? () => para : para);
  };

  // Luz em dois tons e sombra de borda nítida: entra antes do main, depois dos pedaços do three.
  // A borda já é cortada no meio: uma leitura (2×2 com filtro) basta no lugar das 5 do disco. O ruído escolhe entre os dois mapas, como na grama.
  const SOMBRA_UMA = `#ifdef USE_SHADOWMAP
float planoUma(sampler2DShadow m, float forca, float bias, vec4 c) {
  c.xyz /= c.w; c.z += bias;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float s = interleavedGradientNoise(gl_FragCoord.yx + 17.0) < uPesoAntes[0] ? texture(tSombraAntes[0], (uSombraAntes[0] * vec4(c.xyz, 1.0)).xyz) : texture(m, c.xyz);
  return mix(1.0, s, forca);
}
#define getShadow(a, b, c, d, e, f) planoUma(a, c, d, f)
#endif`;
  const luzPlana = (g, fisica) => {
    const L = P.luz[g];
    const material = fisica ? 'PhysicalMaterial' : 'LambertMaterial';
    return `
${g === 'copa' ? '#define getShadow(a, b, c, d, e, f) 1.0' : g === 'planta' ? `${SOMBRA_UMA.replace('return mix(1.0, s, forca);', 'return mix(1.0, s, 0.45 * forca);')}` : ligado.sombra && g !== 'lobo' ? `float planoSombra(float s) {
  // s vai de (1 - força) a 1: a borda se aperta em volta do meio, sem mudar a força.
  float k = 1.0 - ${F(P.sombraForca ?? 0.72)};
  float t = clamp((s - k) / max(1.0 - k, 1e-3), 0.0, 1.0);
  return mix(k, 1.0, smoothstep(${F(0.5 - P.sombraFaixa)}, ${F(0.5 + P.sombraFaixa)}, t));
}
${SOMBRA_UMA.replace('return mix(1.0, s, forca);', 'return planoSombra(mix(1.0, s, forca));')}` : ''}
${L ? `
vec3 planoNormalCeu(vec3 n) { return normalize(mix(n, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, ${F(P.ceuParaCima)})); }
#define getHemisphereLightIrradiance(a, b) getHemisphereLightIrradiance(a, planoNormalCeu(b))
void RE_Direct_Plano(const in IncidentLight luz, const in vec3 gp, const in vec3 n, const in vec3 v, const in vec3 cc, const in ${material} mt, inout ReflectedLight r) {
  float f = smoothstep(${F(L[0] - L[1])}, ${F(L[0] + L[1])}, dot(n, luz.direction));
  r.directDiffuse += mix(${F(L[2])}, ${F(L[3])}, f) * luz.color * BRDF_Lambert(mt.diffuseColor);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Plano` : ''}
`;
  };

  const uGrama = {};
  const GRAMA_COR = `
vec3 planoGrama(float quente) {
  float ponta = ${F(P.gramaTom)};
  vec3 c = mix(uGramaA, uGramaB, 0.5);
  float q = smoothstep(0.5 - ${F(P.mancha)}, 0.5 + ${F(P.mancha)}, max(quente, 0.0));
  c *= mix(vec3(1.0), estiloTinta(q), uGramaMatiz) * mix(vec3(1.0), vec3(0.42, 0.52, 0.4), clamp(-quente, 0.0, 1.0));
  return c * vec3(${P.gramaTinta.map(F).join(', ')}) * mix(uGramaBaseTom * mix(vec3(1.0), uGramaBaseCor, uGramaMatiz), vec3(uGramaPontaTom), ponta);
}
`;
  const FACETA = `#include <normal_fragment_maps>
  normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));`;

  const REMENDOS = {
    grama(s, n) {
      // Só para a imagem de metade da grama: tira um tufo em cada dois, por sorteio fixo do lugar dele.
      if (window.__metade) s.vertexShader = s.vertexShader.replace(/\}\s*$/, 'if (fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}');
      troca(s, 'fragmentShader', '#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = vec3(0.92);`, n);
      s.antes += GRAMA_COR;
      const h = s.fragmentShader.includes('cartaoHash') ? 'cartao' : 'grama', H = h === 'cartao' ? 'corCartao' : 'corGrama';
      troca(s, 'fragmentShader', new RegExp(`mediump vec3 ${H} = corPintada;`), `float planoAcento = ${h}Hash > ${F(P.gramaClara)} ? ${F(P.gramaAcento[0])} : (${h}Hash < ${F(1 - P.gramaClara)} ? ${F(P.gramaAcento[1])} : 1.0);
      mediump vec3 ${H} = planoGrama(vQuente) * planoAcento;`, n);
      // A neve cobre a lâmina inteira, sem dégradé da base à ponta.
      troca(s, 'fragmentShader', /smoothstep\(0\.[34]5, 0\.9\d*, vUvY\) \* smoothstep\(0\.15, 0\.5, vNeve\) \* 0\.9/, 'smoothstep(0.28, 0.34, vNeve) * 0.95', n);
    },
    chao(s, n) {
      Object.assign(s.uniforms, uGrama);
      s.antes += `uniform vec3 uGramaA;\nuniform vec3 uGramaB;\nuniform float uGramaBaseTom;\nuniform float uGramaPontaTom;\nuniform vec3 uGramaBaseCor;\nuniform float uGramaMatiz;\n${GRAMA_COR}`;
      troca(s, 'fragmentShader', /float grao = texture2D\([^;]*;/, 'float grao = 0.5;', n);
      troca(s, 'fragmentShader', 'cor *= estiloTinta(quenteChao);', `cor *= estiloTinta(smoothstep(0.5 - ${F(P.mancha)}, 0.5 + ${F(P.mancha)}, quenteChao));
      cor = mix(cor, planoGrama(quenteChao) * 0.92, grama * faceUp);`, n);
      troca(s, 'fragmentShader', /vec4 resto = textureGrad\([^;]*;/, 'vec4 resto = vec4(0.0);', n);
      troca(s, 'fragmentShader', /terraRota = terraChao \* max\([^;]*;/, 'terraRota = smoothstep(0.34, 0.40, terraChao);', n);
      troca(s, 'fragmentShader', /luzResto = mix\(1\.0, resto\.r[^;]*;/, 'terraSolta = uChaoTerra * mix(0.82, 1.12, smoothstep(0.60, 0.66, terraChao)) * (1.0 - 0.18 * batida);', n);
      troca(s, 'fragmentShader', 'cor *= mix(vec3(1.0), uTinta, uTintaForca);', 'cor *= mix(vec3(1.0), uTinta, uTintaForca * (1.0 - grama * faceUp * (1.0 - terraRota)));', n);
      troca(s, 'fragmentShader', 'smoothstep(0.0, 0.35, sp.r * (0.85 + 0.30 * grao))', 'smoothstep(0.10, 0.16, sp.r)', n);
      troca(s, 'fragmentShader', 'smoothstep(0.25, 0.75, gramaBruta', 'smoothstep(0.44, 0.56, gramaBruta', n);
      // Sem grão fino: só o contorno da mancha (rb1) e as manchas largas leem textura.
      s.fragmentShader = s.fragmentShader.replace(/texture2D\(\s*tDetalhe,\s*(vChaoXZ|mqG|mtGira) \* (?:vec2\()?([\d.]+|uBordaEscala\.y)[^;]*?\)\.r/g, (x, v, k) => (+k < 0.3 ? x : '0.5'));
      s.antes += '#define PLANO_TEX(a, b) vec4(0.5)\n'; s.primeiro += '#define PLANO_TEX(a, b) vec4(0.5)\n';
      s.fragmentShader = s.fragmentShader.replaceAll('texture2D(tex,', 'PLANO_TEX(tex,');
    },
    copa(s, n) {
      troca(s, 'fragmentShader', /mix\(t3Tex\.r \* 1\.6, 0\.95, uMassaT3\.w\)/, '0.95', n);
      troca(s, 'fragmentShader', /\(0\.55 \+ 0\.45 \* hashFolha\(vFolhaXZ \* 2\.3\)\)/, '1.0', n);
      troca(s, 'fragmentShader', /folhaEsp = pow\([^;]*;/, 'folhaEsp = 0.0;', n);
    },
    casca(s, n) {
      troca(s, 'fragmentShader', '#include <color_fragment>', `#include <color_fragment>
      {
        float L = max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
        float k = floor(log2(L) * 0.75 + 0.5) / 0.75;
        diffuseColor.rgb *= exp2(k) / L;
      }`, n);
      s.fragmentShader = s.fragmentShader.replace(/float neveGrao = texture2D\([^;]*;/, 'float neveGrao = 0.5;').replace(/uNeveLimiar \+ 0\.22 \+ neveRuido/, 'uNeveLimiar + 0.05');
    },
    planta(s, n) {
      if (s.fragmentShader.includes('vec3 nCor'))
        troca(s, 'fragmentShader', 'diffuseColor.rgb = mix(diffuseColor.rgb, nCor, nNaFolha);', 'diffuseColor.rgb *= mix(1.0, vFolhaDesenho.y > 0.5 ? 1.16 : 0.86, nNaFolha);', n);
      s.fragmentShader = s.fragmentShader.replace(/\(0\.55 \+ 0\.45 \* hashFolha\(vFolhaXZ \* 2\.3\)\)/, '1.0').replace(/folhaEsp = pow\([^;]*;/, 'folhaEsp = 0.0;');
      troca(s, 'fragmentShader', '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // Três tons pela face e pela altura: base escura, meio, topo claro.
        float cima = normalize(vFolhaNormal).y, alto = (vFolhaY - vFolhaBaseY) / ${F(P.plantaAlta)};
        float k = 0.55 * cima + 0.6 * alto;
        // Folha com geada quase não tem cor: ali o tom verde não entra.
        float mx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), mn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float viva = smoothstep(0.25, 0.55, (mx - mn) / max(mx, 0.001));
        diffuseColor.rgb *= mix(vec3(0.92), ${/f2/.test(n) ? 'vec3(0.26, 0.38, 0.34)' : 'vec3(0.86, 1.06, 0.90)'}, viva) * mix(mix(0.50, 0.86, smoothstep(0.34, 0.42, k)), 1.30, smoothstep(0.74, 0.82, k));
        normal = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      }`, n);
    },
    rocha(s, n) {
      s.antes += '#define PLANO_TEX(a, b) vec4(0.5)\n';
      s.primeiro += '#define PLANO_TEX(a, b) vec4(0.5)\n';
      s.fragmentShader = s.fragmentShader.replaceAll('texture2D(tex,', 'PLANO_TEX(tex,').replaceAll('texture2D(tRocha,', 'PLANO_TEX(tRocha,')
        .replace(/float mtFenda = [^;]*;/, 'float mtFenda = 0.0;').replace(/float mtRacha = [^;]*;/, 'float mtRacha = 0.0;')
        .replace(/float mtSulco = [^;]*;/, 'float mtSulco = (1.0 - smoothstep(0.14, 0.18, mtF)) * mtForte * (1.0 - topo) * 0.7;')
        .replace(/float mtQuina = [^;]*;/, 'float mtQuina = 0.0;')
        .replace(/float ktVeio = [^;]*;/, 'float ktVeio = 0.0;').replace(/ktRacha = \(1\.0[^;]*;/, 'ktRacha = 0.0;')
        .replace(/float neveGrao = texture2D\([^;]*;/, 'float neveGrao = 0.5;').replace(/uNeveLimiar \+ 0\.22 \+ neveRuido/, 'uNeveLimiar + 0.05');
      troca(s, 'fragmentShader', '#include <normal_fragment_maps>', FACETA, n);
    },
    relevo(s, n) {
      troca(s, 'fragmentShader', /float relevoGrao = texture2D\([^;]*;/, 'float relevoGrao = 0.5;', n);
      s.fragmentShader = s.fragmentShader.replace(/relevoBaixo = texture2D\([^;]*;/, 'relevoBaixo = 0.5;');
    },
    agua(s, n) {
      if (s.fragmentShader.includes('tAguaK') && !s.fragmentShader.includes('#include <opaque_fragment>')) return; // a que compõe
      const a = P.agua;
      troca(s, 'fragmentShader', '#include <opaque_fragment>', `{
        vec3 irr = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(1e-3));
        float pr = max(vProfAgua, 0.0) + 0.05 * sin(vAguaXZ.x * 1.9 + 0.7 * sin(vAguaXZ.y * 1.3)) * smoothstep(0.02, 0.12, vProfAgua);
        float aa = max(fwidth(pr), 1e-4), t = uAguaTempo;
        vec3 cor = mix(mix(${V(a.raso)}, ${V(a.meio)}, smoothstep(-aa, aa, pr - ${F(a.l1)})), ${V(a.fundo)}, smoothstep(${F(a.l2)}, ${F(a.l2)} + 0.22, pr));
        cor = mix(cor, uAguaRasaTurva(vTurvoAgua), clamp(vTurvoAgua, 0.0, 1.0));
        // Água parada: uns poucos riscos claros, em meia-lua, que nascem e somem no lugar.
        const vec2 rumo = vec2(0.83, 0.558);
        vec2 q = vec2(dot(vAguaXZ, rumo) * 0.42, dot(vAguaXZ, vec2(-rumo.y, rumo.x)) * 0.95), id = floor(q), e = fract(q) - 0.5;
        float sorte = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5), vida = sin(t * 0.5 + sorte * 40.0);
        e.x += (sorte - 0.5) * 0.3; e.y += 0.22 * e.x * e.x * 4.0 - 0.05;
        float grosso = 0.055 * (1.0 - 9.0 * e.x * e.x) * smoothstep(0.0, 0.5, vida), larg = max(fwidth(q.y), 1e-4);
        float risco = step(0.45, sorte) * (1.0 - smoothstep(-larg, larg, abs(e.y) - grosso)) * step(0.004, grosso);
        risco *= 1.0 - smoothstep(0.04, 0.10, vFluxoAgua.z);
        // Água que corre: o risco se estica ao longo da corrente do ponto e anda com ela.
        float corre = smoothstep(0.08, 0.2, vFluxoAgua.z), lf = length(vFluxoAgua.xy);
        if (corre > 0.0 && lf > 1e-3) {
          float fio = planoFio(vAguaXZ, vFluxoAgua.xy / lf, vFluxoAgua.z, t), af = max(fwidth(fio), 1e-3);
          float corte = 0.63 - 0.03 * clamp(vFluxoAgua.z, 0.0, 1.2);
          risco = max(risco, corre * smoothstep(corte - af, corte + af, fio));
        }
        cor = mix(cor, cor * 1.3 + 0.10, risco * smoothstep(0.1, 0.2, pr));
        float m = vMargemAgua + 0.03 * sin(vAguaXZ.x * 3.1 + vAguaXZ.y * 2.3 + t * 0.7), am = max(fwidth(m), 1e-4);
        float beira = 1.0 - smoothstep(0.10 - am, 0.10 + am, m);
        float espuma = max(beira, smoothstep(0.20, 0.26, aguaEspumaLinha - aguaRiscosLinha - 0.25 * beira));
        cor = mix(cor, ${V(a.espuma)}, espuma);
        outgoingLight = cor * mix(irr, vec3(dot(irr, vec3(0.2126, 0.7152, 0.0722))), mix(0.45, 0.85, espuma)) * mix(0.42, 1.0, smoothstep(0.05, 0.45, max(uAguaLuz.r, max(uAguaLuz.g, uAguaLuz.b))));
        diffuseColor.a = aguaCobertura * mix(0.82, 1.0, max(espuma, smoothstep(-aa, aa, pr - ${F(a.l1)})));
      }
      #include <opaque_fragment>`, n);
      s.antes += `// Ruído somado ao longo da corrente: fica comprido no rumo dela e fino de lado, sem girar o desenho (girar o estica em manchas
// onde a corrente vira). Duas fases que se revezam levam o risco com a água.
float planoFioFase(vec2 p, vec2 d) {
  float s = 0.0;
  for (int i = -4; i <= 4; i++) s += aguaRuido((p + d * (0.16 * float(i))) * 5.8);
  return s / 9.0;
}
float planoFio(vec2 p, vec2 d, float v, float t) {
  float f0 = fract(t / 2.2), f1 = fract(f0 + 0.5), w = 1.0 - abs(2.0 * f0 - 1.0);
  return max(planoFioFase(p - d * (v * 2.2 * (f0 - 0.5)), d) - 0.25 * (1.0 - w), planoFioFase(p - d * (v * 2.2 * (f1 - 0.5)) + 31.7, d) - 0.25 * w);
}
vec3 uAguaRasaTurva(float t) { return ${V('#6f7a4e')}; }\n`;
    },
    queda(s, n) {
      troca(s, 'fragmentShader', '#include <alphamap_fragment>', `{
        float claro = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = claro > 0.62 ? ${V('#ffffff')} : (claro > 0.34 ? ${V('#bfe6ea')} : ${V('#6fc0d2')});
        diffuseColor.a = smoothstep(0.42, 0.50, diffuseColor.a);
        if (diffuseColor.a < 0.02) discard;
        quedaH = 0.0;
      }
      #include <alphamap_fragment>`, n);
    },
    beira(s, n) {
      // O junco e a moita são cartões do mesmo atlas: a cor vira a média do cartão, e o volume, três tons pela altura.
      troca(s, 'fragmentShader', '#include <map_fragment>', `#include <map_fragment>
      vec4 planoMedia = textureLod(map, vMapUv, 4.0), planoPerto = textureLod(map, vMapUv, 2.0);
      float planoL = max(dot(planoMedia.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
      float planoR = dot(planoPerto.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(planoPerto.a, 0.2) * max(planoMedia.a, 0.2) / planoL;
      diffuseColor.rgb = mix(planoMedia.rgb / max(planoMedia.a, 0.2), mix(planoMedia.rgb / planoL, vec3(0.75, 1.15, 0.35), 0.5) * 0.12, vBeiraJunco);`, n);
      troca(s, 'fragmentShader', /diffuseColor\.rgb \* \(0\.86 \+ 0\.28 \* vBeiraTom\)/, `diffuseColor.rgb;
      float planoK = vBeiraY + 0.40 * (planoR - 1.0) + 0.20 * (vBeiraTom - 0.5);
      beiraCor *= mix(mix(0.42, 0.86, smoothstep(0.24, 0.30, planoK)), 1.45, smoothstep(0.62, 0.68, planoK))`, n);
    },
    flor(s, n) {
      troca(s, 'fragmentShader', '(0.72 + 0.28 * florP)', '1.0', n);
      troca(s, 'fragmentShader', '0.9 + 0.1 * (1.0 - vHaste)', '1.0', n);
      troca(s, 'fragmentShader', 'smoothstep(0.24, 0.3, florR)', 'smoothstep(0.32, 0.36, florR)', n);
    },
    fruto(s, n) {
      troca(s, 'fragmentShader', /diffuseColor\.rgb \* 0\.100 \+ claroD \* 0\.550 \* rimD \* rimD/, 'diffuseColor.rgb * 0.22 + claroD * 0.5 * smoothstep(0.90, 0.93, dot(normalize(normal), normalize(vec3(-0.45, 0.6, 0.65))))', n);
    },
    lobo(s, n) {
      if (s.fragmentShader.includes('float manto')) {
        troca(s, 'fragmentShader', 'massa = manto * (0.92 + 0.08 * massa);', 'massa = smoothstep(0.22, 0.34, manto);', n);
      }
    },
    pedra() {}, folha() {}, bicho() {},
    chuva(s, n) {
      troca(s, 'fragmentShader', '1.0 - smoothstep(0.35, 1.0, abs(vLado))', '1.0 - smoothstep(0.75, 1.0, abs(vLado))', n);
      troca(s, 'fragmentShader', 'mix(1.0, 0.45, vCauda)', '1.0', n);
      troca(s, 'fragmentShader', 'vec4(vCor,', 'vec4(dot(vCor, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.05, 1.22, 1.32),', n);
      troca(s, 'vertexShader', 'aLado * uLargura', 'aLado * (aFase > 0.45 ? 1.5 * uLargura : 0.0)', n);
      troca(s, 'vertexShader', '(0.75 + 0.5 * aFase)', '1.5', n);
    },
    neve(s, n) {
      troca(s, 'fragmentShader', 'smoothstep(0.12, 0.5, length(d))', 'smoothstep(0.42, 0.5, length(d))', n);
      troca(s, 'vertexShader', 'max(1.0, uTamanho)', 'max(1.0, uTamanho * (aSemente > 0.5 ? 1.35 : 0.8))', n);
    },
    fogo() {},
  };

  function instalar(o, m) {
    if (usados.has(m) || /-pre$/.test(m.name)) return;
    const g = grupoDe(o, m);
    if (!g) return;
    const compila = m.onBeforeCompile, chave = m.customProgramCacheKey;
    usados.set(m, { g, v: m.vertexShader, f: m.fragmentShader, compila, chave });
    if (m.type === 'ShaderMaterial') return;
    const chaveFixa = () => chave.call(m);
    m.onBeforeCompile = (s, r) => {
      compila.call(m, s, r);
      if (!ligado[g] && !ligado.sombra) return;
      s.antes = ''; s.primeiro = '';
      const fisica = m.type === 'MeshStandardMaterial';
      if (ligado[g]) REMENDOS[g](s, m.name || o.name);
      const temLuz = s.fragmentShader.includes('lights_fragment_begin') || s.fragmentShader.includes('RE_Direct(');
      if (temLuz) s.antes = (ligado[g] ? luzPlana(g, fisica) : luzPlana('nada')) + s.antes;
      s.fragmentShader = s.primeiro + s.fragmentShader.replace(/void main\(\)\s*\{/, (x) => `${s.antes}\n${x}`);
      delete s.antes; delete s.primeiro;
    };
    m.customProgramCacheKey = () => `${chaveFixa()}|plano:${ligado[g] || ligado.sombra ? JSON.stringify([CARGA, !!ligado[g], !!ligado.sombra, P]) : ''}`;
  }

  // Uma gota de três tons, virada para a câmera, no lugar dos triângulos cruzados que somam luz.
  let geoAntes = null, geoChama = null;
  function chama(liga) {
    const o = window.__cena.getObjectByName('fogo:chamas');
    if (!o) return;
    geoAntes ??= o.geometry;
    if (!geoChama) {
      const B = Object.getPrototypeOf(geoAntes.constructor.prototype).constructor === Object ? geoAntes.constructor : geoAntes.constructor;
      const A = geoAntes.attributes.position.constructor, pos = [], cor = [];
      const gota = (l, h, y0, dx, c) => {
        const perfil = [[0, 0], [0.62, 0.05], [1, 0.26], [0.86, 0.48], [0.45, 0.72], [0.16, 0.88]], borda = [];
        for (const [x, y] of perfil) borda.push([x * l + dx * y * y, y0 + y * h]);
        borda.push([dx * 1.2, y0 + h]);
        for (const [x, y] of perfil.slice().reverse()) borda.push([-x * l + dx * y * y, y0 + y * h]);
        for (let i = 1; i < borda.length - 1; i++) for (const q of [borda[0], borda[i], borda[i + 1]]) { pos.push(q[0], q[1], 0); cor.push(...c); }
      };
      gota(0.36, 1.05, 0, 0.12, [1.0, 0.16, 0.02]); gota(0.24, 0.72, 0.02, 0.06, [1.0, 0.45, 0.03]); gota(0.12, 0.40, 0.04, 0, [1.0, 0.86, 0.32]);
      geoChama = new B();
      geoChama.setAttribute('position', new A(new Float32Array(pos), 3));
      geoChama.setAttribute('color', new A(new Float32Array(cor), 3));
      o.material.__c = [o.material.onBeforeCompile, o.material.customProgramCacheKey];
    }
    const m = o.material;
    o.geometry = liga ? geoChama : geoAntes;
    m.vertexColors = liga;
    if (liga) {
      m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      mvPosition.xy += transformed.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
      gl_Position = projectionMatrix * mvPosition;`).replace('#include <color_vertex>', 'vColor = vec4(color.rgb, 1.0);'); };
      m.customProgramCacheKey = () => `chama${CARGA}`;
    } else [m.onBeforeCompile, m.customProgramCacheKey] = m.__c;
  }

  /*
   * Resolução interna menor com o contorno refeito. A cena desenha num alvo de `lado` px no lado curto; o passe final segue
   * em 720. Numa arte de cores chapadas, a borda ampliada é só a transição entre duas cores: o passe acha as duas (a mais
   * escura e a mais clara em volta), mede de que lado o pixel está por um peso macio (B-spline 3×3) e corta no meio.
   */
  const CONTORNO = `
        uniform float uPlanoEscala;
        uniform float uPlanoTraco;
        uniform vec2 uPlanoResto; // sobra (em texels) da câmera presa à grade: o passe final a devolve
        vec3 planoContorno(vec2 uv) {
          vec2 p = uv * uResolution + uPlanoResto, c = floor(p) + 0.5, f = p - c;
          vec3 wx = vec3(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x));
          vec3 wy = vec3(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
          vec3 cor[9]; float w[9];
          vec3 media = vec3(0.0), a = vec3(0.0), b = vec3(0.0); float la = 1e9, lb = -1e9;
          for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
            int k = j * 3 + i;
            cor[k] = texelFetch(tScene, clamp(ivec2(c) + ivec2(i - 1, j - 1), ivec2(0), ivec2(uResolution) - 1), 0).rgb;
            w[k] = wx[i] * wy[j];
            media += cor[k] * w[k];
            float l = lumaP(cor[k]) + 0.35 * sqrt(cor[k].r) - 0.25 * sqrt(cor[k].b);
            if (l < la) { la = l; a = cor[k]; }
            if (l > lb) { lb = l; b = cor[k]; }
          }
          vec3 d = b - a; float dd = dot(d, d);
          if (dd < 1e-6) return media;
          float t = 0.0;
          for (int k = 0; k < 9; k++) t += w[k] * smoothstep(0.25, 0.75, dot(cor[k] - a, d) / dd);
          float m = 0.55 * uPlanoEscala;
          vec3 nitido = mix(a, b, smoothstep(0.5 - m, 0.5 + m, t));
          // Diferença pequena é mancha, não contorno: fica macia.
          vec3 s = mix(media, nitido, smoothstep(0.06, 0.16, lb - la));
          if (uPlanoTraco > 0.0) {
            vec2 px = 1.0 / uResolution; float z = lin(depthAt(uv)), zz = 0.0;
            for (int k = 0; k < 4; k++) { vec2 o = k == 0 ? vec2(1, 0) : k == 1 ? vec2(-1, 0) : k == 2 ? vec2(0, 1) : vec2(0, -1); zz = max(zz, lin(depthAt(uv + o * px * 0.9)) - z); }
            s *= 1.0 - uPlanoTraco * smoothstep(0.25, 0.6, zz);
          }
          return s;
        }
        void main() {`;
  function resolucao(lado, contorno = false, traco = 0) {
    const pi = __GALAPAGO__.pipeline, mat = pi.material;
    pi.__resize ??= pi.resize.bind(pi);
    mat.__f ??= mat.fragmentShader;
    pi.resize = (w, h) => {
      pi.__resize(w, h);
      const cheio = Math.min(pi.target.width, pi.target.height), k = lado / cheio;
      if (k >= 1) return;
      const W = Math.round(pi.target.width * k), H = Math.round(pi.target.height * k);
      pi.target.depthTexture?.dispose(); pi.target.dispose();
      pi.target = pi.makeTarget(W, H);
      pi.fundoAgua.textura.dispose(); pi.fundoAgua.textura = pi.makeFundo(W, H); pi.recriarFundoProf(W, H);
      pi.uniforms.tScene.value = pi.target.texture; pi.uniforms.tDepth.value = pi.target.depthTexture;
      pi.uniforms.uResolution.value.set(W, H);
    };
    pi.uniforms.uPlanoEscala = { value: lado / 720 }; pi.uniforms.uPlanoTraco = { value: traco }; pi.uniforms.uPlanoResto = { value: { x: 0, y: 0 } };
    mat.fragmentShader = contorno ? mat.__f.replace(/void main\(\) \{/, () => CONTORNO)
      .replace('vec3 col = uFxaa > 0.5 ? fxaa(vUv) : texture2D(tScene, vUv).rgb;', 'vec3 col = vazio ? uVeuCor : planoContorno(vUv);')
      .replace('if (uNitidez > 0.0 && !vazio) col = nitidez(col, vUv);', '') : mat.__f;
    mat.needsUpdate = true;
    pi.resize(pi.cssW, pi.cssH);
  }

  window.PLANO = {
    resolucao,
    P, TODOS, faltou, usados,
    /** Devolve a cada material o que ele tinha: o próximo plano.js começa do zero. */
    sair() {
      for (const [m, u] of usados) {
        if (m.type === 'ShaderMaterial') { m.vertexShader = u.v; m.fragmentShader = u.f; } else { m.onBeforeCompile = u.compila; m.customProgramCacheKey = u.chave; }
        m.needsUpdate = true;
      }
      usados.clear();
    },
    usar(quais) {
      ligado = quais === true ? Object.fromEntries(TODOS.map((k) => [k, true])) : quais || {};
      const mats = new Set();
      window.__cena.traverse((o) => { for (const m of [].concat(o.material || [])) { instalar(o, m); mats.add(m); } });
      const mg = [...mats].find((m) => m.name === 'grama-cartao');
      if (mg && !uGrama.uGramaA) {
        const s = { vertexShader: '', fragmentShader: '', uniforms: {}, defines: {} };
        try { mg.onBeforeCompile(s, __GALAPAGO__.pipeline.renderer); } catch { /* só os uniforms interessam */ }
        for (const k of ['uGramaA', 'uGramaB', 'uGramaBaseTom', 'uGramaPontaTom', 'uGramaBaseCor', 'uGramaMatiz']) uGrama[k] = s.uniforms[k];
      }
      for (const [m, u] of usados) if (m.type === 'ShaderMaterial') {
        const s = { vertexShader: u.v, fragmentShader: u.f, uniforms: m.uniforms, antes: '', primeiro: '' };
        if (ligado[u.g]) REMENDOS[u.g](s, u.g);
        if (m.fragmentShader !== s.fragmentShader || m.vertexShader !== s.vertexShader) { m.fragmentShader = s.fragmentShader; m.vertexShader = s.vertexShader; m.needsUpdate = true; }
      }
      const G = __GALAPAGO__, pi = G.pipeline;
      pi.__atm ??= pi.atmosfera;
      pi.atmosfera = ligado.ceu ? { ...pi.__atm, tiltForca: 0, feixesForca: 0 } : pi.__atm;
      window.__cena.traverse((o) => { if (o.name === 'sombra-junco') o.layers.mask = ligado.agua ? 0 : 1; });
      // A chama: forma cheia e opaca, sem somar luz.
      chama(!!ligado.fogo);
      const ch = window.__cena.getObjectByName('fogo:chamas')?.material;
      if (ch) { ch.blending = ligado.fogo ? 1 : 2; ch.opacity = ligado.fogo ? 1 : 0.85; }
      for (const m of mats) m.needsUpdate = true;
      __GALAPAGO__.aguaMenor.escolha = ligado.agua ? 0 : 3;
      return [...faltou];
    },
  };
})();
