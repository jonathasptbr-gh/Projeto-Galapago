/**
 * ESPUMA NA CORRENTEZA e V DO RASTRO: os trechos do shader da água que as duas
 * opções trocam (`OTIM.aguaEspumaPedra`, `OTIM.aguaRastroV`, desligadas). O
 * `agua_relevo_view` põe o texto da opção no lugar do de hoje ao montar o
 * programa; desligadas, o programa é byte a byte o de sempre.
 *
 * As duas usam a espuma e a inclinação que a lâmina já tem (`espumaFluxo`,
 * `aguaRastroInclinacao`): nada é desenhado em camada à parte.
 */
import { LACO_ANTIGO_LINHA } from './agua_contorno_linha';
import { BRACO_FOLGA, LIMIAR_AFUNDADO } from './sim/agua_rastro';
import { MAX_EPICENTROS_AGUA, RASTRO_ARRASTO, RASTRO_ONDA_MAX, RASTRO_RAZAO_ONDA, RASTRO_VIDA_CORRENTE, VIDA_EPICENTRO } from './sim/agua_fluidez';

/** Seno e cosseno da meia abertura do V: a mesma razão onda/velocidade do rastro do animal. */
const SEN_V = RASTRO_RAZAO_ONDA.toFixed(4);
const COS_V = Math.sqrt(1 - RASTRO_RAZAO_ONDA ** 2).toFixed(4);

/**
 * As funções das duas opções. `aguaQuebra`: o ruído que parte a espuma, levado
 * pela corrente em duas fases que se revezam (`aguaRiscos`). O `ponto − v·t`
 * do rastro de hoje estica com o tempo de jogo: onde a velocidade muda de um
 * lado ao outro do rio, minutos depois sobram riscos.
 */
export const GLSL_CORRENTEZA = `
float aguaQuebraGuardada = -1.0;
float aguaQuebra(vec2 dirF, float vel) {
  if (aguaQuebraGuardada < 0.0) aguaQuebraGuardada = clamp(aguaRiscos(vAguaXZ, dirF, vel, uAguaTempo, 7.0, 7.0), 0.0, 1.0);
  return aguaQuebraGuardada;
}
// A crista de um braço do V a n u dela (n > 0 é o lado de fora), de largura w,
// com uma segunda, mais baixa, por dentro. x = altura, y = derivada em n.
vec2 aguaCristaV(float n, float w) {
  float a = n / w, b = (n + 2.6 * w) / (1.2 * w);
  float ga = exp(-a * a), gb = 0.45 * exp(-b * b);
  return vec2(ga + gb, -2.0 * (a * ga + b * gb / 1.2) / w);
}
`;

/** Quanto a corrente alonga a espuma da pedra grande. */
const ESTICA = '11.0';

/** A rejeição do laço da seção, e a de cada opção: até onde a cauda e os braços ainda desenham. */
const REJEICAO = '        if (d0 > 0.9 && !noRastro) continue;\n';
const ALCANCE_CAUDA = `        bool naCauda = corre > 0.05 && frente > 0.0 && d0 < 0.3 + 0.27 * ${ESTICA} * corre;
`;
const ALCANCE_V = `        float compV = (1.2 + 3.0 * corre) * sqrt(clamp(meiaO, 0.12, 0.6) / 0.45);
        float aoLongoV = dot(rel0, dirF) + longoO;
        bool noV = corre > 0.05 && aoLongoV > -0.2 && aoLongoV < 2.0 * longoO + compV
          && abs(atravessa) < meiaO + (compV * ${SEN_V} + 5.0 * (0.05 + 0.03 * compV)) / ${COS_V};
`;

/** O V de um obstáculo: dois braços que nascem nos ombros da seção e abrem rio abaixo. */
const V_DO_OBSTACULO = `        // V DO RASTRO: cada braço sai do ombro da seção (a ponta mais para aquele lado).
        if (corre > 0.05) {
          float ladoO = dot(sgO.zw - cO, nF), avancoO = dot(sgO.zw - cO, dirF);
          // No tronco ao longo da corrente não há ponta de cada lado: os dois saem da de rio acima.
          float pontas = smoothstep(rMax * 0.5, rMax * 2.0, abs(ladoO));
          float avanco = ladoO < 0.0 ? -avancoO : avancoO;
          // O raio e a marca da ponta de cada lado; a de rio acima é a a quando b fica rio abaixo.
          vec2 pontaA = vec2(uAguaObstFlu[k].w, pontaO.y), pontaB = pontaO.xz;
          vec2 deCima = avancoO > 0.0 ? pontaA : pontaB;
          vec2 pontaE = mix(deCima, ladoO < 0.0 ? pontaA : pontaB, pontas);
          vec2 pontaD = mix(deCima, ladoO < 0.0 ? pontaB : pontaA, pontas);
          vec2 ombroE = cO + dirF * mix(-longoO, avanco, pontas) + nF * (abs(ladoO) + pontaE.x * 0.8);
          vec2 ombroD = cO + dirF * mix(-longoO, -avanco, pontas) - nF * (abs(ladoO) + pontaD.x * 0.8);
          float inteira = min(length(uAguaObstFlu[k].xy), 1.0);
          for (int lado = 0; lado < 2; lado++) {
            float sinal = lado == 0 ? 1.0 : -1.0;
            vec2 doOmbro = vAguaXZ - (lado == 0 ? ombroE : ombroD);
            float s = dot(doOmbro, dirF);
            float l = dot(doOmbro, nF) * sinal;
            if (s < -0.15 || s > compV) continue;
            float n = l * ${COS_V} - s * ${SEN_V};
            float w = 0.05 + 0.03 * max(s, 0.0);
            if (abs(n) > 5.0 * w) continue;
            float q = max(s, 0.0) / compV;
            float forcaV = (1.0 - q * q) * (1.0 - 0.4 * q) * smoothstep(-0.15, 0.1, s) * clamp(corre * 1.6, 0.0, 1.0) * FORCA_DO_LADO;
            vec2 crista = aguaCristaV(n, w);
            aguaRastroInclinacao -= (nF * sinal * ${COS_V} - dirF * ${SEN_V}) * crista.y * w * forcaV * 0.16;
            aguaRastroPresenca = max(aguaRastroPresenca, crista.x * forcaV);
            float quebraV = smoothstep(0.3 + 0.25 * q, 0.6 + 0.25 * q, aguaQuebra(dirF, vel));
            espumaFluxo = max(espumaFluxo, crista.x * forcaV * (0.2 + 0.6 * quebraV));
          }
        }
`;

/** A força do braço é a da ponta de onde ele sai; com a ESPUMA NA CORRENTEZA, quem está quase todo afundado não abre V. */
const forcaDoLado = (espuma: boolean): string => {
  const f = 'inteira * (lado == 0 ? pontaE.y : pontaD.y)';
  return espuma ? `${f} * smoothstep(${LIMIAR_AFUNDADO[0].toFixed(3)}, ${LIMIAR_AFUNDADO[1].toFixed(3)}, ${f})` : f;
};

/** A espuma de contato alongada rio abaixo e quase nenhuma na face em que a corrente bate. */
const ESPUMA_ALONGADA = `        // ESPUMA NA CORRENTEZA. No lago (naCorrente 0), a linha de contato e os anéis de sempre.
        float naCorrente = clamp(corre * 2.0, 0.0, 1.0);
        float marca = smoothstep(${LIMIAR_AFUNDADO[0].toFixed(3)}, ${LIMIAR_AFUNDADO[1].toFixed(3)}, forcaO);
        float face = frente / max(length(pq), 1e-3);
        float abrigo = mix(1.0, 0.06 + 0.94 * smoothstep(-0.35, 0.55, face), naCorrente);
        // A distância encolhe rio abaixo: a mesma faixa vira uma cauda.
        float estica = 1.0 + ${ESTICA} * corre * clamp(rO / 0.4, 0.35, 1.0) * smoothstep(0.35, 1.0, face);
        float cauda = max(d0, 0.0) / estica;
        float larguraC = 0.05 + 0.05 * naCorrente * smoothstep(-0.2, 0.6, face);
        float contato = d0 < -0.12 ? 0.0 : exp(-(cauda / larguraC) * (cauda / larguraC));
        float longeC = smoothstep(0.05, 0.6, d0);
        float quebraC = mix(1.0, smoothstep(0.26 + 0.2 * longeC, 0.6 + 0.16 * longeC, aguaQuebra(dirF, vel)), naCorrente * smoothstep(0.02, 0.12, d0));
        float aneis = aguaAneisContato(d0, uAguaTempo, 1.6, 0.9) * 0.45 * (1.0 - naCorrente);
        float esp = max(contato * 0.8 * quebraC, aneis) * abrigo * marca;
        // Rio acima fica só a água que se levanta contra a pedra, sem espuma.
        float bate = exp(-(d0 / 0.14) * (d0 / 0.14)) * smoothstep(0.1, 0.8, -face) * corre * marca;
        aguaRastroInclinacao -= dirF * bate * 0.05;
        // O rastro de quem está quase submerso também some.
        forcaO *= marca;
`;

/** Troca o trecho de `de` (inclusive) a `ate` (exclusive), que tem de existir. */
function trocar(texto: string, de: string, ate: string, por: string): string {
  const i = texto.indexOf(de), f = texto.indexOf(ate, i);
  if (i < 0 || f < 0) throw new Error(`agua_correnteza: falta "${i < 0 ? de : ate}" no laço dos obstáculos`);
  return texto.slice(0, i) + por + texto.slice(f);
}

/** O laço dos obstáculos com uma ou as duas opções, a partir do laço da seção na linha d'água. */
export function lacoDaCorrenteza(espuma: boolean, v: boolean): string {
  let t = trocar(LACO_ANTIGO_LINHA, REJEICAO, '        // Anéis (lago e remanso)',
    `${espuma ? ALCANCE_CAUDA : ''}${v ? ALCANCE_V : ''}        if (d0 > 0.9 && !noRastro${espuma ? ' && !naCauda' : ''}${v ? ' && !noV' : ''}) continue;\n`);
  if (espuma) t = trocar(t, '        // Anéis (lago e remanso)', '        if (noRastro) {', ESPUMA_ALONGADA);
  if (v) t = trocar(t, '        if (noRastro) {', '        espumaFluxo = max(espumaFluxo, esp);', V_DO_OBSTACULO.replace('FORCA_DO_LADO', forcaDoLado(espuma)));
  else t = trocar(t, '          vec2 material = ', '          float quebra = ', '          float r = aguaQuebra(dirF, vel);\n');
  return t;
}

/**
 * O laço do animal com o V DO RASTRO. Lê a lista de `sim/agua_rastro`
 * (`rastroNaTela`): primeiro os anéis das ações, com a conta de hoje; depois
 * os pontos dos braços, ligados em linha. A crista de cada braço é a do trecho
 * mais perto; o ruído da espuma é um só por pixel.
 */
export const LACO_RASTRO_V = `      {
        // x: a distância à linha do braço, com sinal; y: o quadrado do que passa da ponta (< 0: longe de tudo).
        vec2 cristaE = vec2(0.0, -1.0), cristaD = cristaE;
        vec2 foraE = vec2(0.0), foraD = vec2(0.0);
        vec2 dadosE = vec2(0.0), dadosD = vec2(0.0);
        float pertoE = ${BRACO_FOLGA.toFixed(2)}, pertoD = pertoE;
        bool naCaixa = distance(vAguaXZ, uAguaBracosCaixa.xy) < uAguaBracosCaixa.z;
        vec4 antes = vec4(0.0);
        vec2 dadosAntes = vec2(0.0);
        for (int k = 0; k < ${MAX_EPICENTROS_AGUA}; k++) {
          if (float(k) >= uAguaEpicentrosN) break;
          vec4 e = uAguaEpicentros[k];
          vec2 i = uAguaEpicentrosDir[k];
          if (i.x < 0.0) {
            // A ação (mergulho, pouso, peixe): um anel, como hoje.
            float vidaMax = ${VIDA_EPICENTRO.toFixed(1)} / (1.0 + ${RASTRO_VIDA_CORRENTE.toFixed(2)} * vel);
            if (i.y >= vidaMax) continue;
            float vida = 1.0 - i.y / vidaMax;
            vec2 rel = vAguaXZ - dirF * (vel * ${RASTRO_ARRASTO.toFixed(2)}) * i.y - e.xy;
            float d = length(rel);
            float raio = 0.18 + ${RASTRO_ONDA_MAX.toFixed(2)} * i.y;
            float largura = 0.085 + 0.025 * i.y;
            float faixa = (d - raio) / largura;
            if (abs(faixa) > 3.0) continue;
            float g = exp(-faixa * faixa);
            float amp = vida * vida * -i.x / (1.0 + raio * 0.6);
            aguaRastroInclinacao += rel / max(d, 1e-3) * (2.0 * faixa * g / largura) * amp * 0.028;
            aguaRastroPresenca = max(aguaRastroPresenca, g * amp);
            espumaFluxo = max(espumaFluxo, g * amp * 0.55 * smoothstep(0.65 - 0.35 * vida, 0.89 - 0.25 * vida, aguaQuebra(dirF, vel)));
            continue;
          }
          if (!naCaixa) break;
          if (i.x > 0.0 && k > 0 && dadosAntes.x >= 0.0) {
            bool ultimo = float(k + 1) >= uAguaEpicentrosN || uAguaEpicentrosDir[min(k + 1, ${MAX_EPICENTROS_AGUA - 1})].x <= 0.0;
            for (int lado = 0; lado < 2; lado++) {
              vec2 a = lado == 0 ? antes.xy : antes.zw;
              vec2 seg = (lado == 0 ? e.xy : e.zw) - a;
              float ll = dot(seg, seg);
              float t = clamp(dot(vAguaXZ - a, seg) / max(ll, 1e-6), 0.0, 1.0);
              vec2 rel = vAguaXZ - a - seg * t;
              float dist = length(rel);
              // Para fora: à esquerda de quem anda no braço esquerdo, à direita no outro.
              vec2 fora = vec2(-seg.y, seg.x) * (lado == 0 ? 1.0 : -1.0) / sqrt(max(ll, 1e-6));
              float n = dot(rel, fora);
              // Além da ponta do braço ele se apaga; na emenda de dois trechos, a distância é a do canto.
              float passa = 0.0;
              if (ultimo && t >= 1.0) passa = max(dist * dist - n * n, 0.0);
              else n = n < 0.0 ? -dist : dist;
              vec2 dados = mix(dadosAntes, i, t);
              if (lado == 0 && dist < pertoE) { pertoE = dist; cristaE = vec2(n, passa); foraE = fora; dadosE = dados; }
              if (lado == 1 && dist < pertoD) { pertoD = dist; cristaD = vec2(n, passa); foraD = fora; dadosD = dados; }
            }
          }
          antes = e;
          dadosAntes = i;
        }
        for (int lado = 0; lado < 2; lado++) {
          vec2 c = lado == 0 ? cristaE : cristaD;
          if (c.y < 0.0) continue;
          vec2 dados = lado == 0 ? dadosE : dadosD;
          float vidaMax = ${VIDA_EPICENTRO.toFixed(1)} / (1.0 + ${RASTRO_VIDA_CORRENTE.toFixed(2)} * vel);
          float vida = clamp(1.0 - dados.y / vidaMax, 0.0, 1.0);
          float w = 0.045 + 0.02 * dados.y;
          vec2 crista = aguaCristaV(c.x, w);
          float amp = smoothstep(0.0, 0.7, vida) * smoothstep(0.0, 0.3, dados.x) * (0.35 + 0.65 * dados.x) * exp(-c.y / (w * w));
          aguaRastroInclinacao -= (lado == 0 ? foraE : foraD) * crista.y * w * amp * 0.16;
          aguaRastroPresenca = max(aguaRastroPresenca, crista.x * amp);
          float quebraV = smoothstep(0.55 - 0.25 * vida, 0.85 - 0.25 * vida, aguaQuebra(dirF, vel));
          espumaFluxo = max(espumaFluxo, crista.x * amp * (0.18 + 0.6 * quebraV));
        }
      }
`;
