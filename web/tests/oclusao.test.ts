import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ALTURA_ZOOM_FAR,
  CLAREIRA_MIOLO,
  OCLUSAO_PADRAO,
  aplicarOclusao,
  atualizarOclusao,
  configOclusao,
  coneTan,
  criarOclusao,
  distanciaAoSegmento,
  forcasOclusao,
  lerOclusao,
  mascaraCorredor,
  raioConeOclusao,
  raioCorredor,
  smoothstep,
  tZoom,
} from '../src/oclusao_view';
import {
  FOLHAS_COBERTURA_MAX,
  FOLHAS_COBERTURA_MIN,
  FOLHAS_ELIPSES,
  FOLHAS_LADO,
  FOLHAS_LIMIAR_COBERTURA,
  FOLHAS_RAIO_MAX,
  FOLHAS_RAIO_MIN,
  FOLHAS_VALOR_MIN,
  texturaFolhasOclusao,
} from '../src/oclusao_folhas';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * Oclusão da vegetação (revisão de 2026-12-01): como no resto das fatias de
 * desenho, a prova é a INJEÇÃO no fonte real do three (`ShaderLib.lambert`),
 * sem executar GLSL. A compilação de verdade roda na página temporária do
 * Chromium/SwiftShader; aqui se verifica que o código certo entra na âncora
 * certa, que o patch anterior (vento) é encadeado, que a copa ganha o véu de
 * folhas e a casca não, e que o sub-bosque fica FORA da fiação.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** Roda o `onBeforeCompile` do material sobre o fonte real do Lambert. */
function compilar(mat: THREE.Material): ShaderFalso {
  const shader: ShaderFalso = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  mat.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return shader;
}

/** Material com um patch de vento falso, como o `makeLeafMaterial` do world. */
function comVentoFalso(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVentoTime = { value: 0 };
    shader.vertexShader =
      'uniform float uVentoTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.x += sin(uVentoTime) * 0.01;`
    );
  };
  mat.customProgramCacheKey = () => 'vento-falso';
  return mat;
}

describe('oclusão da vegetação (revisão de 2026-12-01)', () => {
  it('lê a seção `oclusao` do camera3d.json', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_angulo_graus).toBe(50);
    expect(c.cone_raio_min).toBe(0.35);
    expect(c.cone_folga).toBe(0.8);
    expect(c.clareira_raio_far).toBe(2.4);
    expect(c.clareira_raio_perto).toBe(4.0);
    expect(c.clareira_forca_far).toBe(1.0);
    expect(c.clareira_irregular).toBe(0.45);
    expect(c.folhas_escala).toBe(0.35);
    expect(c.folhas_densidade).toBe(0.55);
    expect(c.tronco_min_y).toBe(1.0);
  });

  it('cfg ausente/lixo/fora da faixa cai na reserva; raios invertidos voltam ao padrão', () => {
    expect(lerOclusao(undefined)).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({})).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ clareira_raio_far: -2, folhas_densidade: 1.5 })).toEqual(OCLUSAO_PADRAO);
    // Irregularidade 0 é válida (círculo); 1,5 não é.
    expect(lerOclusao({ clareira_irregular: 0 }).clareira_irregular).toBe(0);
    expect(lerOclusao({ clareira_irregular: 1.5 }).clareira_irregular).toBe(0.45);
    // Ângulo de 0° ou 90° não descreve cone: volta à reserva.
    expect(lerOclusao({ cone_angulo_graus: 0 }).cone_angulo_graus).toBe(50);
    expect(lerOclusao({ cone_angulo_graus: 120 }).cone_angulo_graus).toBe(50);
    // Folga zero não existe: o cone não pode abrir colado no corpo.
    expect(lerOclusao({ cone_folga: 0 }).cone_folga).toBe(0.8);
    // Corredor que ENCOLHE ao aproximar não descreve rampa: o par inteiro volta.
    const c = lerOclusao({ clareira_raio_far: 5, clareira_raio_perto: 3, clareira_forca_far: 0.5 });
    expect(c.clareira_raio_far).toBe(OCLUSAO_PADRAO.clareira_raio_far);
    expect(c.clareira_raio_perto).toBe(OCLUSAO_PADRAO.clareira_raio_perto);
    expect(c.clareira_forca_far).toBe(0.5);
  });

  it('cone de 50° com folga: raio abre por ângulo DEPOIS de 0,8 unidade', () => {
    // tan(25°) ≈ 0,46631: o meio-ângulo da abertura CHEIA de 50°.
    expect(coneTan(50)).toBeCloseTo(0.46631, 4);
    // Perto do animal a parte angular é ~0: a 1 unidade o raio fica no PISO da
    // zona morta (0,35), que protege o corpo; o cone só abre depois da folga.
    expect(coneTan(50) * (1 - 0.8)).toBeCloseTo(0.0933, 3);
    expect(raioConeOclusao(1, cameraJson)).toBe(0.35);
    expect(raioConeOclusao(1, cameraJson)).toBeLessThan(0.4);
    expect(raioConeOclusao(0.8, cameraJson)).toBe(0.35);
    expect(raioConeOclusao(0, cameraJson)).toBe(0.35);
    // Depois da folga o raio cresce com a distância (números novos):
    // tan(25°) · (dist − 0,8).
    expect(raioConeOclusao(2, cameraJson)).toBeCloseTo(0.5596, 3);
    expect(raioConeOclusao(3, cameraJson)).toBeCloseTo(1.0259, 3);
    expect(raioConeOclusao(10, cameraJson)).toBeCloseTo(4.29, 3);
    expect(raioConeOclusao(30, cameraJson)).toBeCloseTo(13.6162, 2);
    // Distância negativa/lixo não vira raio negativo.
    expect(raioConeOclusao(-5, cameraJson)).toBe(0.35);
    expect(raioConeOclusao(Number.NaN, cameraJson)).toBe(0.35);
  });

  it('smoothstep com as bordas na ordem certa (edge0 < edge1), grampeado nas pontas', () => {
    // Rampa ascendente é a única forma usada (edge0 < edge1): nada de
    // `smoothstep(13, 9, h)`, que é indefinido no GLSL.
    expect(smoothstep(9, 13, 8)).toBe(0);
    expect(smoothstep(9, 13, 9)).toBe(0);
    expect(smoothstep(9, 13, 11)).toBeCloseTo(0.5, 6);
    expect(smoothstep(9, 13, 13)).toBe(1);
    expect(smoothstep(9, 13, 40)).toBe(1);
    expect(smoothstep(9, 13, 10)).toBeGreaterThan(smoothstep(9, 13, 9.5));
  });

  it('forças crescem com o zoom: corredor 1 (100% no afastado) e cone 0→1', () => {
    // t = (25 − altura) / 17: 0 no afastado, 1 no íntimo.
    expect(tZoom(ALTURA_ZOOM_FAR)).toBe(0);
    expect(tZoom(8)).toBe(1);
    expect(tZoom(16.5)).toBeCloseTo(0.5, 6);
    expect(tZoom(0)).toBe(1);
    expect(tZoom(40)).toBe(0);
    // Extremos pedidos: no afastado o corredor já vale 1 (100%) e o cone é
    // zero; no íntimo os dois estão cheios.
    const longe = forcasOclusao(25);
    expect(longe.cone).toBe(0);
    expect(longe.corredor).toBe(1);
    const perto = forcasOclusao(8);
    expect(perto.cone).toBe(1);
    expect(perto.corredor).toBe(1);
    // No MEIO da faixa o corredor continua cheio (nada de vazio em 13..20).
    const meio = forcasOclusao(16.5);
    expect(meio.corredor).toBe(1);
    expect(meio.cone).toBe(0);
    // O cone nasce em t = 0,55 (altura 15,65) e está cheio em t = 0,95 (8,85).
    expect(forcasOclusao(15.7).cone).toBe(0);
    expect(forcasOclusao(15.6).cone).toBeGreaterThan(0);
    expect(forcasOclusao(8.85).cone).toBe(1);
    expect(forcasOclusao(12).cone).toBeCloseTo(0.555048, 6);
    expect(forcasOclusao(12).corredor).toBe(1);
    // As duas forças são monótonas com o zoom.
    expect(forcasOclusao(10).cone).toBeGreaterThan(forcasOclusao(12).cone);
    expect(forcasOclusao(20).corredor).toBe(1);
    // Fora da faixa, grampeia; altura inválida cai no afastado (seguro).
    expect(forcasOclusao(0).cone).toBe(1);
    expect(forcasOclusao(40).corredor).toBe(1);
    expect(forcasOclusao(Number.NaN)).toEqual(forcasOclusao(25));
  });

  it('corredor: raio 2,4→4,0 com o zoom; núcleo 100% até 60% do raio e 0 no raio', () => {
    // O raio interpola junto com o zoom (não é mais fixo em 2,2).
    expect(raioCorredor(25, cameraJson)).toBeCloseTo(2.4, 6);
    expect(raioCorredor(8, cameraJson)).toBeCloseTo(4.0, 6);
    expect(raioCorredor(16.5, cameraJson)).toBeCloseTo(3.2, 6);
    expect(raioCorredor(40, cameraJson)).toBeCloseTo(2.4, 6);
    expect(raioCorredor(0, cameraJson)).toBeCloseTo(4.0, 6);
    expect(CLAREIRA_MIOLO).toBe(0.6);

    const cam = new THREE.Vector3(0, 30, 30);
    const alvo = new THREE.Vector3(0, 0.5, 0);
    const meio = cam.clone().lerp(alvo, 0.5);
    // O raio AFASTADO (2,4): 1 na linha e no núcleo (60%), 0 no raio e além.
    const r = raioCorredor(25, cameraJson);
    expect(mascaraCorredor(meio, cam, alvo, r)).toBe(1);
    expect(mascaraCorredor(cam, cam, alvo, r)).toBe(1);
    expect(mascaraCorredor(alvo, cam, alvo, r)).toBe(1);
    const dir = alvo.clone().sub(cam).normalize();
    const lado = new THREE.Vector3(1, 0, 0);
    const noMiolo = meio.clone().addScaledVector(lado, r * 0.6);
    expect(mascaraCorredor(noMiolo, cam, alvo, r)).toBe(1);
    // A orla desce: em 70% do raio a máscara já é parcial, em 80% é 0,5.
    const a70 = meio.clone().addScaledVector(lado, r * 0.7);
    expect(mascaraCorredor(a70, cam, alvo, r)).toBeCloseTo(0.84375, 6);
    const a80 = meio.clone().addScaledVector(lado, r * 0.8);
    expect(mascaraCorredor(a80, cam, alvo, r)).toBeCloseTo(0.5, 6);
    const noRaio = meio.clone().addScaledVector(lado, r);
    expect(mascaraCorredor(noRaio, cam, alvo, r)).toBeLessThan(0.01);
    const fora = meio.clone().addScaledVector(lado, r + 2);
    expect(mascaraCorredor(fora, cam, alvo, r)).toBe(0);
    // No raio PRÓXIMO (4,0) o mesmo ponto a 2,4 (= 60%) ainda está no miolo.
    const rPerto = raioCorredor(8, cameraJson);
    const doisEQuatro = meio.clone().addScaledVector(lado, 2.4);
    expect(mascaraCorredor(doisEQuatro, cam, alvo, rPerto)).toBe(1);
    const noRaioPerto = meio.clone().addScaledVector(lado, rPerto);
    expect(mascaraCorredor(noRaioPerto, cam, alvo, rPerto)).toBeLessThan(0.01);
    // Atrás do animal (além da ponta do segmento): a distância cai na ponta
    // (o animal), e a clareira não abre o que está do outro lado dele.
    const atras = alvo.clone().addScaledVector(dir, 5);
    expect(distanciaAoSegmento(atras, cam, alvo)).toBeCloseTo(5, 6);
    expect(mascaraCorredor(atras, cam, alvo, r)).toBe(0);
    // E a distância é 3D: um deslocamento perpendicular ao segmento (aqui,
    // subindo no plano dele) também conta, mesmo com a câmera inclinada.
    const cima = dir.clone().cross(lado).normalize();
    const acima = meio.clone().addScaledVector(cima, r);
    expect(distanciaAoSegmento(acima, cam, alvo)).toBeCloseTo(r, 6);
    expect(mascaraCorredor(acima, cam, alvo, r)).toBeLessThan(0.01);
  });

  it('injeta a posição de mundo no vértice (instanciada e não instanciada)', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);

    expect(sh.vertexShader).toContain('varying vec3 vOclusaoMundo;');
    expect(sh.vertexShader).toContain(
      'vOclusaoMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'
    );
    expect(sh.vertexShader).toContain(
      'vOclusaoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    // O código cai depois do `begin_vertex` e ANTES do deslocamento do vento:
    // a máscara fica presa à copa, não escorrega a cada rajada.
    const posInjecao = sh.vertexShader.indexOf('vOclusaoMundo = (modelMatrix * instanceMatrix');
    expect(posInjecao).toBeGreaterThan(sh.vertexShader.indexOf('#include <begin_vertex>'));
    expect(sh.vertexShader.indexOf('transformed.x += sin(uVentoTime) * 0.01;')).toBeGreaterThan(
      posInjecao
    );
  });

  it('injeta o cone de 50° com folga e o corredor no fragmento, com uniforms vivos', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);

    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoCam;');
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoAlvo;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeTan;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeRaioMin;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeFolga;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCone;');
    // Raio ANGULAR com a folga junto ao animal e a proteção do corpo.
    expect(sh.fragmentShader).toContain(
      'max(uOclusaoConeRaioMin,\n        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga))'
    );
    expect(sh.fragmentShader).toContain('step(uOclusaoConeRaioMin, oclusaoDist)');
    expect(sh.fragmentShader).toContain(
      '1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp)'
    );
    expect(sh.fragmentShader).toContain('* uOclusaoForcaCone');
    // Corredor: segmento câmera→animal, s grampeado nas pontas, força gradual.
    expect(sh.fragmentShader).toContain('uniform float uOclusaoRaioCorredor;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCorredor;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoIrregular;');
    expect(sh.fragmentShader).toContain(
      'clamp(dot(vOclusaoMundo - uOclusaoCam, oclusaoSegDir), 0.0, oclusaoSegL)'
    );
    // O raio NÃO é o do uniform direto: lóbulos + ruído o tornam um polígono
    // irregular, e o mesmo número 0.6 do CLAREIRA_MIOLO separa núcleo de orla.
    expect(sh.fragmentShader).toContain('float ruidoOclusao(vec2 p)');
    expect(sh.fragmentShader).toContain('sin(oclusaoAng * 3.0 + 0.7)');
    expect(sh.fragmentShader).toContain('sin(oclusaoAng * 5.0 + 2.1)');
    expect(sh.fragmentShader).toContain('sin(oclusaoAng * 8.0 + 4.0)');
    expect(sh.fragmentShader).toContain(
      'float oclusaoRaio = uOclusaoRaioCorredor\n        * max(0.7, 1.0 + uOclusaoIrregular * oclusaoVariacao);'
    );
    expect(sh.fragmentShader).toContain(
      '1.0 - smoothstep(oclusaoRaio * 0.6, oclusaoRaio, oclusaoPerpSeg)'
    );
    expect(sh.fragmentShader).toContain('* uOclusaoForcaCorredor');
    // As duas máscaras se COMBINAM (nada de vazio entre os zoom).
    expect(sh.fragmentShader).toContain(
      'float oclusaoMascara = max(oclusaoCone, oclusaoCorredor);'
    );
    // Os uniforms do shader são os MESMOS objetos vivos do conjunto.
    expect(sh.uniforms.uOclusaoCam).toBe(u.uOclusaoCam);
    expect(sh.uniforms.uOclusaoForcaCone).toBe(u.uOclusaoForcaCone);
    expect(sh.uniforms.uOclusaoIrregular).toBe(u.uOclusaoIrregular);
    expect(sh.uniforms.uOclusaoFolhas).toBe(u.uOclusaoFolhas);
    expect(u.uOclusaoConeTan.value).toBeCloseTo(0.46631, 4);
    expect(u.uOclusaoConeFolga.value).toBe(0.8);
    expect(u.uOclusaoRaioCorredor.value).toBe(2.4);
    expect(u.uOclusaoIrregular.value).toBe(0.45);
  });

  it('a folha ganha o recorte de FOLHAS e o núcleo 100%; a casca NÃO', () => {
    const u = criarOclusao(cameraJson);
    const folha = new THREE.MeshLambertMaterial();
    aplicarOclusao(folha, u, 'folha');
    const sh = compilar(folha);
    expect(sh.fragmentShader).toContain('uniform sampler2D uOclusaoFolhas;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoFolhasEscala;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoFolhasDensidade;');
    // Amostra em xz de MUNDO: o padrão fica preso à copa.
    expect(sh.fragmentShader).toContain(
      'texture2D(uOclusaoFolhas, vOclusaoMundo.xz * uOclusaoFolhasEscala).r'
    );
    // O NÚCLEO cai sem dither e sem textura: é o 100% do zoom afastado.
    expect(sh.fragmentShader).toContain('if (oclusaoMascara > 0.995) discard;');
    // Na ORLA o limiar sobe com a intensidade e apaga folhas inteiras. O
    // fator 1,9 com densidade 0,55 chega a 1,045 (acima do máximo da textura).
    expect(sh.fragmentShader).toContain(
      'float oclusaoLimiar = oclusaoMascara * uOclusaoFolhasDensidade * 1.9;'
    );
    expect(sh.fragmentShader).toContain(
      '(hashOclusao(gl_FragCoord.xy + vec2(7.31, 19.13)) - 0.5) * 0.05'
    );
    expect(sh.fragmentShader).toContain(
      'if (oclusaoFolha < oclusaoLimiar + oclusaoBorda) discard;'
    );
    // O cone não é mais dither separado: a mesma clareira o cobre.
    expect(sh.fragmentShader).not.toContain(
      'hashOclusao(gl_FragCoord.xy) < oclusaoCone'
    );

    const casca = new THREE.MeshLambertMaterial();
    aplicarOclusao(casca, u, 'casca');
    const shCasca = compilar(casca);
    expect(shCasca.fragmentShader).not.toContain('uOclusaoFolhas');
    expect(shCasca.fragmentShader).not.toContain('texture2D(');
    // A casca obedece ao cone em toda a altura e ao corredor só acima de
    // tronco_min_y (pedra e tronco caído ficam); o núcleo também cai inteiro.
    expect(shCasca.fragmentShader).toContain('uniform float uOclusaoTroncoMinY;');
    expect(shCasca.fragmentShader).toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    expect(shCasca.fragmentShader).toContain(
      'max(oclusaoCone, oclusaoCorredor * oclusaoAlto)'
    );
    expect(shCasca.fragmentShader).toContain(
      'oclusaoMascara > 0.995 || hashOclusao(gl_FragCoord.xy) < oclusaoMascara'
    );
    expect(shCasca.fragmentShader).toContain('discard;');
  });

  it('textura de folhas: 128×128, 90 elipses GRANDES, cobertura na faixa e ladrilhável', () => {
    const a = texturaFolhasOclusao();
    const b = texturaFolhasOclusao();
    expect(a.lado).toBe(FOLHAS_LADO);
    expect(a.dados.length).toBe(FOLHAS_LADO * FOLHAS_LADO);
    expect(a.elipses).toBe(FOLHAS_ELIPSES);
    expect(a.elipses).toBeGreaterThanOrEqual(60);
    expect(a.elipses).toBeLessThanOrEqual(90);
    expect(FOLHAS_RAIO_MIN).toBe(6);
    expect(FOLHAS_RAIO_MAX).toBe(18);
    // O piso da máscara fica ACIMA do dither de 5% (±0,025): com m = 0 a
    // clareira não pode apagar nem o vazio da textura.
    expect(FOLHAS_VALOR_MIN / 255).toBeGreaterThan(0.025);
    // Cobertura de FOLHA CHEIA (≥ 0,5) na faixa pedida.
    expect(a.cobertura).toBeGreaterThanOrEqual(FOLHAS_COBERTURA_MIN);
    expect(a.cobertura).toBeLessThanOrEqual(FOLHAS_COBERTURA_MAX);
    // "Densa mas com falhas": existe muito pixel de folha e muito de vazio.
    let cheios = 0;
    let falhas = 0;
    let suaves = 0;
    let minimo = 255;
    for (const v of a.dados) {
      if (v >= FOLHAS_LIMIAR_COBERTURA) cheios++;
      else falhas++;
      if (v > 0 && v < 255) suaves++;
      if (v < minimo) minimo = v;
    }
    // Nenhum texel abaixo do piso: é ele que segura o dither com m = 0.
    expect(minimo).toBe(FOLHAS_VALOR_MIN);
    expect(cheios).toBeGreaterThan(0);
    expect(falhas).toBeGreaterThan(a.dados.length * 0.2);
    // Bordas SUAVES: valores intermediários de verdade, não um binário.
    expect(suaves).toBeGreaterThan(a.dados.length * 0.1);
    // Furos GRANDES: as falhas formam poucas manchas grandes (uma peneira de
    // dither teria centenas de buracos de 1 px). 4-conectado, no ladrilho.
    const n = FOLHAS_LADO;
    const visto = new Uint8Array(n * n);
    const vazios = new Uint8Array(n * n);
    for (let i = 0; i < a.dados.length; i++) vazios[i] = a.dados[i] < FOLHAS_LIMIAR_COBERTURA ? 1 : 0;
    let componentes = 0;
    let maior = 0;
    for (let i = 0; i < n * n; i++) {
      if (!vazios[i] || visto[i]) continue;
      componentes++;
      let tamanho = 0;
      const pilha = [i];
      visto[i] = 1;
      while (pilha.length) {
        const j = pilha.pop() as number;
        tamanho++;
        const x = j % n;
        const y = (j / n) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || xx >= n || yy < 0 || yy >= n) continue;
          const k = yy * n + xx;
          if (vazios[k] && !visto[k]) {
            visto[k] = 1;
            pilha.push(k);
          }
        }
      }
      if (tamanho > maior) maior = tamanho;
    }
    expect(componentes).toBeLessThan(40);
    expect(maior).toBeGreaterThan(1000);
    // Determinística: mesma semente, mesmos bytes.
    expect(Array.from(a.dados)).toEqual(Array.from(b.dados));
    expect(a.cobertura).toBeCloseTo(b.cobertura, 12);
    // LADRILHÁVEL: a emenda (coluna 127 → 0) tem diferença média na mesma
    // ordem da diferença entre colunas vizinhas do miolo.
    const mediaColunas = (x0: number, x1: number): number => {
      let soma = 0;
      for (let y = 0; y < n; y++) soma += Math.abs(a.dados[y * n + x0] - a.dados[y * n + x1]);
      return soma / n;
    };
    let interior = 0;
    for (let x = 0; x < n - 1; x++) interior += mediaColunas(x, x + 1);
    interior /= n - 1;
    expect(mediaColunas(n - 1, 0)).toBeLessThan(interior * 1.8);
    let mediaLinhas = (y0: number, y1: number): number => {
      let soma = 0;
      for (let x = 0; x < n; x++) soma += Math.abs(a.dados[y0 * n + x] - a.dados[y1 * n + x]);
      return soma / n;
    };
    let interiorV = 0;
    for (let y = 0; y < n - 1; y++) interiorV += mediaLinhas(y, y + 1);
    interiorV /= n - 1;
    expect(mediaLinhas(n - 1, 0)).toBeLessThan(interiorV * 1.8);
  });

  it('a textura de folhas entra no material como textura viva', () => {
    const u = criarOclusao(cameraJson);
    const tex = u.uOclusaoFolhas.value as THREE.DataTexture;
    expect(tex.isTexture).toBe(true);
    expect(tex.image.width).toBe(FOLHAS_LADO);
    expect(tex.image.height).toBe(FOLHAS_LADO);
    expect(tex.wrapS).toBe(THREE.RepeatWrapping);
    expect(tex.generateMipmaps).toBe(true);
  });

  it('só copa e casca recebem oclusão; sub-bosque, capim e chão ficam fora', () => {
    // A fiação do `buildWorld` itera ESTA tabela, então ela é a prova do que
    // recebe o patch — samambaias/arbustos (`leafUnder`) não estão nela.
    expect(MATERIAIS_OCLUSAO.bark).toBe('casca');
    expect(MATERIAIS_OCLUSAO.leafTree).toBe('folha');
    expect(MATERIAIS_OCLUSAO.leafUnder).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.leafGrass).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.ground).toBeUndefined();
    expect(Object.keys(MATERIAIS_OCLUSAO).sort()).toEqual(['bark', 'leafTree']);
  });

  it('a assinatura de programa sufixa a do patch anterior', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    expect(mat.customProgramCacheKey?.()).toBe('vento-falso|oclusao-folha');

    // Sem patch anterior, a chave nasce vazia e ganha só o sufixo.
    const cru = new THREE.MeshLambertMaterial();
    cru.customProgramCacheKey = () => '';
    aplicarOclusao(cru, u, 'casca');
    expect(cru.customProgramCacheKey?.()).toBe('|oclusao-casca');
  });

  it('atualizar escreve câmera, alvo, forças e o raio do corredor do quadro', () => {
    const u = criarOclusao(cameraJson);
    const cam = new THREE.Vector3(1, 30, 2);
    const alvo = new THREE.Vector3(3, 0.5, 4);
    atualizarOclusao(u, 8, cam, alvo);
    expect(u.uOclusaoCam.value.equals(cam)).toBe(true);
    expect(u.uOclusaoAlvo.value.equals(alvo)).toBe(true);
    expect(u.uOclusaoForcaCone.value).toBe(1);
    expect(u.uOclusaoForcaCorredor.value).toBe(1);
    expect(u.uOclusaoRaioCorredor.value).toBeCloseTo(4.0, 6);
    expect(u.uOclusaoConeFolga.value).toBe(0.8);
    expect(u.uOclusaoFolhasEscala.value).toBe(0.35);
    expect(u.uOclusaoFolhasDensidade.value).toBe(0.55);
    expect(u.uOclusaoTroncoMinY.value).toBe(1);
    expect(u.uOclusaoIrregular.value).toBe(0.45);

    // No afastado o corredor já é 100%: a copa na linha de visão sai inteira.
    atualizarOclusao(u, 25, cam, alvo);
    expect(u.uOclusaoForcaCone.value).toBe(0);
    expect(u.uOclusaoForcaCorredor.value).toBe(1);
    expect(u.uOclusaoRaioCorredor.value).toBeCloseTo(2.4, 6);
    expect(configOclusao(u).clareira_raio_far).toBe(2.4);

    // Altura intermediária: o corredor continua cheio (não há vazio) e o
    // cone ainda não nasceu; o raio também interpola.
    atualizarOclusao(u, 16, cam, alvo);
    expect(u.uOclusaoForcaCone.value).toBe(0);
    expect(u.uOclusaoForcaCorredor.value).toBe(1);
    expect(u.uOclusaoRaioCorredor.value).toBeCloseTo(3.247059, 6);
  });
});
