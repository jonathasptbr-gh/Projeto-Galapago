/**
 * AG1b — CONTORNO NA LINHA D'ÁGUA, como escolha isolada (`OTIM.aguaContornoLinha`,
 * desligada por padrão; operador, 2026-12-18: "trabalharemos nessa mudança da
 * água de forma isolada como opção").
 *
 * Ligada, o laço dos obstáculos do RASTRO NA ÁGUA ANTIGO (o fixo) troca o
 * círculo (x, z, raio) pela seção do objeto na linha d'água — a cápsula a→b
 * de raio r onde a superfície corta a pedra ou o tronco (`sim/agua_esteira`:
 * `secaoPedra`, `secaoTronco`) — e a espuma, o anel e o V levam a força pela
 * parte de fora (|fl.xy|, 0..1). É o desenho do AG1 (b025d2f), revertido no
 * acf498b. Desligada, o texto do programa é byte a byte o de hoje: a troca
 * é feita no JS, no `onBeforeCompile`, e não por `#ifdef` (o teste
 * `ag1b_contorno_linha` confere o hash do fragmento). Espelho sem ruído:
 * `sim/agua_esteira`, `contornoAntigoEm`.
 */
import { OTIM } from './otim';

/** O laço do ANTIGO de hoje (o círculo), exatamente como está no fragmento da lâmina. */
export const LACO_ANTIGO_HOJE = `        // ANTIGO: o círculo (x, z, raio) vem em uAguaObstSeg.xy e uAguaObstFlu.w.
        vec3 o = vec3(uAguaObstSeg[k].xy, uAguaObstFlu[k].w);
        vec2 rel0 = vAguaXZ - o.xy;
        // A8c: no rio o obstáculo deixa rastro levado pela corrente. aoLongo
        // > 0 é rio abaixo; o rastro cresce com a velocidade.
        float corre = rio * clamp(vel, 0.0, 1.2);
        float aoLongo = dot(rel0, dirF);
        float atravessa = dot(rel0, vec2(-dirF.y, dirF.x));
        float compRastro = o.z * (1.5 + 4.0 * corre);
        float d0 = length(rel0) - o.z;
        // Rejeição antes das exponenciais: fora do anel (0,9 u) e fora da
        // faixa do rastro não há nada a desenhar.
        bool noRastro = corre > 0.05 && aoLongo > 0.0 && aoLongo < compRastro + 0.4 && abs(atravessa) < o.z * 2.2 + 0.3;
        if (d0 > 0.9 && !noRastro) continue;
        // Anéis (lago e remanso), achatados corrente abaixo no rio.
        vec2 rel = rel0 - dirF * max(aoLongo, 0.0) * 0.65 * corre;
        float d = length(rel) - o.z;
        float contato = exp(-(d0 / 0.05) * (d0 / 0.05));
        float aneis = aguaAneisContato(d, uAguaTempo, 1.6, 0.9) * 0.45 * (1.0 - 0.6 * clamp(corre, 0.0, 1.0));
        // Almofada rio acima: a água sobe contra a pedra (mais larga com a correnteza).
        float larg = 0.05 + 0.12 * corre;
        float almofada = exp(-(d0 / larg) * (d0 / larg)) * smoothstep(0.0, -o.z, aoLongo) * corre;
        float esp = max(contato * 0.75, max(aneis, almofada * 0.7));
        if (noRastro) {
          float q = aoLongo / compRastro;
          // Abre rio abaixo e as duas linhas de cisalhamento (bordas) espumam mais.
          float meia = o.z * (0.75 + 0.6 * q);
          float lateral = abs(atravessa) / meia;
          float corpoRastro = exp(-lateral * lateral * 1.6);
          float cisalha = exp(-(lateral - 1.0) * (lateral - 1.0) * 9.0);
          // Espuma levada: o ruído corre com a água (material = ponto − v·t).
          vec2 material = vAguaXZ - dirF * vel * uAguaTempo * 0.9;
          float r = aguaRuidoF(material * vec2(3.5) + o.xy) * 0.6 + aguaRuidoF(material * 9.0 + o.xy * 1.7) * 0.4;
          float quebra = smoothstep(0.38 + 0.3 * q, 0.7 + 0.2 * q, r);
          float some = (1.0 - smoothstep(0.55, 1.0, q)) * smoothstep(-0.1, 0.25, aoLongo);
          float rastro = max(corpoRastro * 0.45, cisalha * 0.7) * quebra * some * clamp(corre * 1.6, 0.0, 1.0);
          esp = max(esp, rastro);
          // Ondulação na superfície: cristas em V que descem com a água.
          float crista = sin((aoLongo - vel * uAguaTempo * 0.9) * 9.0 + lateral * 2.0);
          aguaRastroInclinacao += dirF * crista * cisalha * some * corre * 0.03;
        }
        espumaFluxo = max(espumaFluxo, esp);
      }
`;

/** O mesmo laço com a seção na linha d'água (o AG1). */
export const LACO_ANTIGO_LINHA = `        // ANTIGO com o CONTORNO NA LINHA D'ÁGUA (AG1b): a seção na linha d'água — a cápsula a→b de raio r
        // onde a superfície corta o objeto (sim/agua_esteira: secaoPedra,
        // secaoTronco) — e a força pela parte de fora dela (|fl.xy|, 0..1). A
        // pedra é um círculo (a ≈ b), como antes; o desenho é o do B45c, só o
        // lugar e o tamanho seguem o objeto. Espelho: sim/agua_esteira, contornoAntigoEm.
        vec4 sgO = uAguaObstSeg[k];
        float rO = uAguaObstFlu[k].w;
        float forcaO = min(length(uAguaObstFlu[k].xy), 1.0);
        vec2 cO = 0.5 * (sgO.xy + sgO.zw);
        vec2 eixoO = sgO.zw - sgO.xy;
        float l2O = dot(eixoO, eixoO);
        vec2 pq = vAguaXZ - sgO.xy - eixoO * (l2O > 1e-9 ? clamp(dot(vAguaXZ - sgO.xy, eixoO) / l2O, 0.0, 1.0) : 0.0);
        vec2 nF = vec2(-dirF.y, dirF.x);
        // A meia largura atravessada na correnteza e o meio comprimento ao longo dela (no círculo, r e 0).
        float meiaO = abs(dot(sgO.zw - cO, nF)) + rO;
        float longoO = abs(dot(sgO.zw - cO, dirF));
        vec2 rel0 = vAguaXZ - cO;
        // A8c: no rio o obstáculo deixa rastro levado pela corrente. aoLongo
        // > 0 é rio abaixo da ponta de trás; o rastro cresce com a velocidade.
        float corre = rio * clamp(vel, 0.0, 1.2);
        float aoLongo = dot(rel0, dirF) - longoO;
        float atravessa = dot(rel0, nF);
        float compRastro = meiaO * (1.5 + 4.0 * corre);
        float d0 = length(pq) - rO;
        float frente = dot(pq, dirF);
        // Rejeição antes das exponenciais: fora do anel (0,9 u) e fora da
        // faixa do rastro não há nada a desenhar.
        bool noRastro = corre > 0.05 && aoLongo > 0.0 && aoLongo < compRastro + 0.4 && abs(atravessa) < meiaO * 2.2 + 0.3;
        if (d0 > 0.9 && !noRastro) continue;
        // Anéis (lago e remanso), achatados corrente abaixo no rio.
        vec2 rel = pq - dirF * max(frente, 0.0) * 0.65 * corre;
        float d = length(rel) - rO;
        float contato = exp(-(d0 / 0.05) * (d0 / 0.05));
        float aneis = aguaAneisContato(d, uAguaTempo, 1.6, 0.9) * 0.45 * (1.0 - 0.6 * clamp(corre, 0.0, 1.0)) * forcaO;
        // Almofada rio acima: a água sobe contra a pedra (mais larga com a correnteza).
        float larg = 0.05 + 0.12 * corre;
        float almofada = exp(-(d0 / larg) * (d0 / larg)) * smoothstep(0.0, -rO, frente) * corre * forcaO;
        float esp = max(contato * 0.75, max(aneis, almofada * 0.7));
        if (noRastro) {
          float q = aoLongo / compRastro;
          // Abre rio abaixo e as duas linhas de cisalhamento (bordas) espumam mais.
          float meia = meiaO * (0.75 + 0.6 * q);
          float lateral = abs(atravessa) / meia;
          float corpoRastro = exp(-lateral * lateral * 1.6);
          float cisalha = exp(-(lateral - 1.0) * (lateral - 1.0) * 9.0);
          // Espuma levada: o ruído corre com a água (material = ponto − v·t).
          vec2 material = vAguaXZ - dirF * vel * uAguaTempo * 0.9;
          float r = aguaRuidoF(material * vec2(3.5) + cO) * 0.6 + aguaRuidoF(material * 9.0 + cO * 1.7) * 0.4;
          float quebra = smoothstep(0.38 + 0.3 * q, 0.7 + 0.2 * q, r);
          float some = (1.0 - smoothstep(0.55, 1.0, q)) * smoothstep(-0.1, 0.25, aoLongo);
          float rastro = max(corpoRastro * 0.45, cisalha * 0.7) * quebra * some * clamp(corre * 1.6, 0.0, 1.0) * forcaO;
          esp = max(esp, rastro);
          // Ondulação na superfície: cristas em V que descem com a água.
          float crista = sin((aoLongo - vel * uAguaTempo * 0.9) * 9.0 + lateral * 2.0);
          aguaRastroInclinacao += dirF * crista * cisalha * some * corre * 0.03 * forcaO;
        }
        espumaFluxo = max(espumaFluxo, esp);
      }
`;

/**
 * O fragmento com o contorno na linha d'água quando a chave está ligada; sem
 * ela, o mesmo texto. O laço de hoje tem de aparecer uma vez só: se o
 * fragmento mudar e o trecho sumir, falha alto (o teste pega antes do CI).
 */
export function comContornoNaLinha(frag: string): string {
  if (!OTIM.aguaContornoLinha) return frag;
  const i = frag.indexOf(LACO_ANTIGO_HOJE);
  if (i < 0 || frag.indexOf(LACO_ANTIGO_HOJE, i + 1) >= 0) throw new Error('AG1b: o laço do ANTIGO mudou no fragmento da água');
  return frag.slice(0, i) + LACO_ANTIGO_LINHA + frag.slice(i + LACO_ANTIGO_HOJE.length);
}
