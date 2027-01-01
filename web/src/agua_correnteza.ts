/**
 * O RASTRO NA ÁGUA no shader: a espuma e o V da pedra e do tronco
 * (`LACO_OBSTACULOS`) e o rastro do animal (`LACO_RASTRO`), que o
 * `agua_relevo_view` põe no fragmento da lâmina.
 *
 * Os dois usam a espuma e a inclinação que a lâmina já tem (`espumaFluxo`,
 * `aguaRastroInclinacao`): nada é desenhado em camada à parte.
 */
import { LIMIAR_AFUNDADO } from './sim/agua_corte';
import { BRACO_FOLGA } from './sim/agua_rastro';
import { MAX_EPICENTROS_AGUA, RASTRO_ARRASTO, RASTRO_ONDA_MAX, RASTRO_RAZAO_ONDA, RASTRO_VIDA_CORRENTE, VIDA_EPICENTRO } from './sim/agua_fluidez';

/** Seno e cosseno da meia abertura do V: a mesma razão onda/velocidade do rastro do animal. */
const SEN_V = RASTRO_RAZAO_ONDA.toFixed(4);
const COS_V = Math.sqrt(1 - RASTRO_RAZAO_ONDA ** 2).toFixed(4);

/** Teto do vetor de obstáculos (rocha/tronco) do shader. */
export const MAX_OBSTACULOS_AGUA = 12;
/** O lado mais comprido (u) de um triângulo da lâmina, com folga (a malha é de 1 u ou mais fina). */
export const LADO_MAX_AGUA = 1.5;
/** O ponto mais longe (u) que uma pedra desenha, além do círculo da seção: a ponta do V na correnteza mais forte do laço (1,2). */
export const ALCANCE_MAX_PEDRA = 6.55;

/**
 * As pedras que alcançam algum ponto dos triângulos deste vértice, 4 bits por
 * vaga (índice + 1; 0 encerra). O pixel lê a lista de UM vértice do triângulo
 * (`flat`): o alcance é o maior de todos (`ALCANCE_MAX_PEDRA`) mais o lado do
 * triângulo, e por isso nenhuma pedra que o pixel desenharia fica de fora.
 */
export const PEDRAS_DO_VERTICE = `uniform float uAguaObstN;
uniform vec3 uAguaObstCirculo[${MAX_OBSTACULOS_AGUA}];
flat varying highp ivec2 vPedrasAgua;
ivec2 pedrasDoVertice(vec2 p) {
  ivec2 lista = ivec2(0);
  int n = 0;
  for (int k = 0; k < ${MAX_OBSTACULOS_AGUA}; k++) {
    if (float(k) >= uAguaObstN) break;
    if (distance(p, uAguaObstCirculo[k].xy) > uAguaObstCirculo[k].z + ${(ALCANCE_MAX_PEDRA + LADO_MAX_AGUA).toFixed(2)}) continue;
    if (n < 8) lista.x |= (k + 1) << (4 * n); else lista.y |= (k + 1) << (4 * (n - 8));
    n++;
  }
  return lista;
}
`;

/** Quanto a corrente alonga a espuma da pedra grande. */
const ESTICA = '11.0';

/**
 * As funções dos dois laços. `aguaQuebra`: o ruído que parte a espuma, levado
 * pela corrente em duas fases que se revezam (`aguaRiscos`). Um ruído em
 * `ponto − v·t` estica com o tempo de jogo: onde a velocidade muda de um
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
// Até onde (u, além do círculo da seção) uma pedra ainda desenha na corrente dada: rio abaixo e de lado.
// Cobre o anel, a cauda e o V mais compridos do laço (com folga para o arredondamento).
vec2 aguaAlcanceDaPedra(float corre) {
  if (corre <= 0.05) return vec2(0.92);
  float cauda = 0.32 + 0.27 * ${ESTICA} * corre, compV = (1.2 + 3.0 * corre) * 1.16;
  return vec2(max(0.92, max(cauda, compV + 0.02)), max(0.92, max(cauda, (compV * ${SEN_V} + 5.0 * (0.05 + 0.03 * compV)) / ${COS_V} + 0.02)));
}
// Nada da pedra de círculo o (centro e raio) chega a este ponto?
bool aguaLongeDaPedra(vec3 o, vec2 dirF, vec2 alcance) {
  vec2 rel = vAguaXZ - o.xy;
  float s = dot(rel, dirF);
  return s < -o.z - 0.92 || s > o.z + alcance.x || abs(dot(rel, vec2(-dirF.y, dirF.x))) > o.z + alcance.y;
}
`;

/**
 * O laço de cada obstáculo. A espuma de contato alonga rio abaixo e quase some
 * na face em que a corrente bate; o V são dois braços que nascem nos ombros da
 * seção e abrem rio abaixo. A força do braço é a da ponta de onde ele sai, e
 * quem está quase todo afundado (`LIMIAR_AFUNDADO`) não marca.
 */
export const LACO_OBSTACULOS = `        // A seção na linha d'água: a cápsula a→b onde a superfície corta o objeto
        // (sim/agua_corte), de raio rA a rB, e a força pela parte de fora dela (|fl.xy|, 0..1),
        // vezes a marca de cada ponta (pontaO.yz): onde o tronco afunda, tudo some.
        vec4 sgO = uAguaObstSeg[k];
        vec3 pontaO = uAguaObstPonta[k];
        float rMax = max(uAguaObstFlu[k].w, pontaO.x);
        vec2 cO = 0.5 * (sgO.xy + sgO.zw);
        vec2 eixoO = sgO.zw - sgO.xy;
        float l2O = dot(eixoO, eixoO);
        float tO = l2O > 1e-9 ? clamp(dot(vAguaXZ - sgO.xy, eixoO) / l2O, 0.0, 1.0) : 0.0;
        vec2 pq = vAguaXZ - sgO.xy - eixoO * tO;
        float rO = mix(uAguaObstFlu[k].w, pontaO.x, tO);
        float inteira = min(length(uAguaObstFlu[k].xy), 1.0);
        float forcaO = inteira * mix(pontaO.y, pontaO.z, tO);
        vec2 nF = vec2(-dirF.y, dirF.x);
        // A meia largura atravessada na correnteza e o meio comprimento ao longo dela (no círculo, r e 0).
        float meiaO = abs(dot(sgO.zw - cO, nF)) + rMax;
        float longoO = abs(dot(sgO.zw - cO, dirF));
        vec2 rel0 = vAguaXZ - cO;
        float corre = rio * clamp(vel, 0.0, 1.2);
        float d0 = length(pq) - rO;
        float frente = dot(pq, dirF);
        // Rejeição antes das exponenciais: fora do anel (0,9 u), da cauda e dos braços não há nada a desenhar.
        bool naCauda = corre > 0.05 && frente > 0.0 && d0 < 0.3 + 0.27 * ${ESTICA} * corre;
        float compV = (1.2 + 3.0 * corre) * sqrt(clamp(meiaO, 0.12, 0.6) / 0.45);
        float aoLongoV = dot(rel0, dirF) + longoO;
        bool noV = corre > 0.05 && aoLongoV > -0.2 && aoLongoV < 2.0 * longoO + compV
          && abs(dot(rel0, nF)) < meiaO + (compV * ${SEN_V} + 5.0 * (0.05 + 0.03 * compV)) / ${COS_V};
        if (d0 > 0.9 && !naCauda && !noV) continue;
        // No lago (naCorrente 0), a linha de contato em toda a volta e os anéis.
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
#ifdef AGUA_TRACO
        // Na água parada o traço (agua_traco) é a linha de contato. Quem afunda o leva para dentro de si, até sumir.
        tracoObjeto = min(tracoObjeto, aguaTracoContato(d0, rO, marca));
        contato *= naCorrente;
        aneis *= 0.4;
#endif
        float esp = max(contato * 0.8 * quebraC, aneis) * abrigo * marca;
        // Rio acima fica só a água que se levanta contra a pedra, sem espuma.
        float bate = exp(-(d0 / 0.14) * (d0 / 0.14)) * smoothstep(0.1, 0.8, -face) * corre * marca;
        aguaRastroInclinacao -= dirF * bate * 0.05;
        // O V: cada braço sai do ombro da seção (a ponta mais para aquele lado).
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
          for (int lado = 0; lado < 2; lado++) {
            float sinal = lado == 0 ? 1.0 : -1.0;
            vec2 doOmbro = vAguaXZ - (lado == 0 ? ombroE : ombroD);
            float s = dot(doOmbro, dirF);
            float l = dot(doOmbro, nF) * sinal;
            if (s < -0.15 || s > compV) continue;
            float ponta = inteira * (lado == 0 ? pontaE.y : pontaD.y);
            float n = l * ${COS_V} - s * ${SEN_V};
            float w = 0.05 + 0.03 * max(s, 0.0);
            if (abs(n) > 5.0 * w) continue;
            float q = max(s, 0.0) / compV;
            float forcaV = (1.0 - q * q) * (1.0 - 0.4 * q) * smoothstep(-0.15, 0.1, s) * clamp(corre * 1.6, 0.0, 1.0) * ponta * smoothstep(${LIMIAR_AFUNDADO[0].toFixed(3)}, ${LIMIAR_AFUNDADO[1].toFixed(3)}, ponta);
            vec2 crista = aguaCristaV(n, w);
            aguaRastroInclinacao -= (nF * sinal * ${COS_V} - dirF * ${SEN_V}) * crista.y * w * forcaV * 0.16;
            aguaRastroPresenca = max(aguaRastroPresenca, crista.x * forcaV);
            float quebraV = smoothstep(0.3 + 0.25 * q, 0.6 + 0.25 * q, aguaQuebra(dirF, vel));
            espumaFluxo = max(espumaFluxo, crista.x * forcaV * (0.2 + 0.6 * quebraV));
          }
        }
        espumaFluxo = max(espumaFluxo, esp);
      }
`;

/**
 * O rastro do animal. Lê a lista de `sim/agua_rastro`
 * (`rastroNaTela`): primeiro os anéis das ações; depois
 * os pontos dos braços, ligados em linha. A crista de cada braço é a do trecho
 * mais perto; o ruído da espuma é um só por pixel. No Natural a crista é a dobra (`agua_dobra`), e a espuma de
 * sempre só fica onde ela não cabe: na água branca e na poça.
 */
export const LACO_RASTRO = `      if (uAguaEpicentrosN > 0.5) {
        // x: a distância à linha do braço, com sinal; y: o quadrado do que passa da ponta (< 0: longe de tudo).
        vec2 cristaE = vec2(0.0, -1.0), cristaD = cristaE;
#ifdef AGUA_TRACO
#ifdef BEIRA_VIVA
        dobraCabe = aguaTracoOnde(vFluxoAgua.w, vCorredeira.z, 0.0, 0.0);
#else
        dobraCabe = aguaTracoOnde(vFluxoAgua.w, 0.0, 0.0, vTintaAgua.z);
#endif
        float semDobra = 1.0 - dobraCabe;
#else
        const float semDobra = 1.0;
#endif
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
            // A ação (mergulho, pouso, peixe): um anel.
            float vidaMax = ${VIDA_EPICENTRO.toFixed(1)} / (1.0 + ${RASTRO_VIDA_CORRENTE.toFixed(2)} * vel);
            if (i.y >= vidaMax) continue;
            float vida = 1.0 - i.y / vidaMax;
            vec2 rel = vAguaXZ - dirF * (vel * ${RASTRO_ARRASTO.toFixed(2)}) * i.y - e.xy;
            float d = length(rel);
            float raio = 0.18 + ${RASTRO_ONDA_MAX.toFixed(2)} * i.y;
            float largura = 0.085 + 0.025 * i.y;
            float faixa = (d - raio) / largura;
            float amp = vida * vida * -i.x / (1.0 + raio * 0.6);
#ifdef AGUA_TRACO
            aguaDobraJunta(d - raio, amp * 1.6);
#endif
            if (abs(faixa) > 3.0) continue;
            float g = exp(-faixa * faixa);
            aguaRastroInclinacao += rel / max(d, 1e-3) * (2.0 * faixa * g / largura) * amp * 0.028;
            aguaRastroPresenca = max(aguaRastroPresenca, g * amp);
            if (semDobra > 0.004) espumaFluxo = max(espumaFluxo, semDobra * g * amp * 0.55 * smoothstep(0.65 - 0.35 * vida, 0.89 - 0.25 * vida, aguaQuebra(dirF, vel)));
            continue;
          }
          if (!naCaixa) break;
#ifdef AGUA_TRACO
          tracoAnda = i.x * (1.0 - smoothstep(0.2, 0.6, i.y));
#endif
          if (i.x > 0.0 && k > 0 && dadosAntes.x >= 0.0) {
#ifdef AGUA_TRACO
            // O meio dos dois braços é o caminho dela (na curva, um pouco para fora).
            vec2 meioA = 0.5 * (antes.xy + antes.zw), caminho = 0.5 * (e.xy + e.zw) - meioA, doMeio = vAguaXZ - meioA;
            float noCaminho = clamp(dot(doMeio, caminho) / max(dot(caminho, caminho), 1e-6), 0.0, 1.0);
            aguaCaminhoJunta(length(doMeio - caminho * noCaminho), mix(dadosAntes.y, i.y, noCaminho), uAguaCriatura.w, smoothstep(0.1, 0.6, i.x));
#endif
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
#ifdef AGUA_TRACO
          aguaDobraJunta(c.x, amp * smoothstep(0.1, 0.6, dados.x));
#endif
          if (semDobra <= 0.004) continue;
          float quebraV = smoothstep(0.55 - 0.25 * vida, 0.85 - 0.25 * vida, aguaQuebra(dirF, vel));
          espumaFluxo = max(espumaFluxo, semDobra * crista.x * amp * (0.18 + 0.6 * quebraV));
        }
      }
`;
