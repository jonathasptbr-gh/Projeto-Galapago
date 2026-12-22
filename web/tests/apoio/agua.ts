import aguaJson from '../../../dados/agua.json';
import terrenosJson from '../../../dados/terrenos.json';
import type { Agua } from '../../src/sim/agua';
import { chover } from '../../src/sim/chuva_agua';
import { PASSO_BACIA } from '../../src/sim/mapa/bacia';
import { descreverBacia, distanciaALinha, type Passagem } from '../../src/sim/mapa/hidrografia';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { baseJogo } from '../../src/sim/mapa/relevo';
import type { Terrenos } from '../../src/sim/mundo';
import { campoAguaDaJanela, gerarVegetacaoDaJanela, mundoDaJanela, superficieDaJanela } from '../../src/mundo_chunks';

/** O que os testes da água de grade dividem: chuva, janela real e planície aluvial (semente 42). */

const TERRENOS = terrenosJson as unknown as Terrenos;

/** `segundos` de chuva (ou sem chuva, intensidade 0) a 30 passos por segundo. */
export function chuva(g: Agua, intensidade: number, segundos: number, passo = { n: 0 }): void {
  for (let k = 0; k < Math.round(segundos * 30); k++) {
    chover(g, intensidade, 1 / 30, passo.n++);
    g.passo(1 / 30);
  }
}

/** A janela do jogo de canto `(ox, oz)`: mundo, superfície e água de grade. */
export function janela(ox: number, oz: number) {
  const mapa = gerarJanela(ox, oz, 42);
  const v = gerarVegetacaoDaJanela(mapa);
  return {
    origem: { x: mapa.origem[0], y: mapa.origem[1] },
    mundo: mundoDaJanela(mapa, TERRENOS, v),
    superficie: superficieDaJanela(mapa, v),
    agua: campoAguaDaJanela(mapa, aguaJson),
  };
}

/**
 * N6 (decisão do líder, 2026-12-13): a planície aluvial é a terra que alaga
 * na cheia, por regra. `planicie`: células a menos do alcance + a rampa do
 * aterro de alguma baixada de passagem (a planície aterrada rente ao nível,
 * com o brejo e as lagoas). `alagavel`: a planície e a beira de 3 células da
 * água fixa — a mesma margem que a cheia da A7e empurra.
 * Medido nas janelas do início (semente 42): só a máscara do brejo deixava
 * 15–17% de fundo fora dela; com a planície e a beira, 4–13%.
 */
export function planicieDaJanela(
  origem: { x: number; y: number }, g: Agua,
): { planicie: Uint8Array; alagavel: Uint8Array } {
  const W = g.largura, H = g.altura;
  const passagens: Passagem[] = [];
  const g0 = Math.floor(origem.x / PASSO_BACIA) - 1, h0 = Math.floor(origem.y / PASSO_BACIA) - 1;
  for (let gx = g0; gx <= g0 + 2; gx++) for (let gz = h0; gz <= h0 + 2; gz++) {
    for (const r of descreverBacia(gx, gz, 42, baseJogo).rios) passagens.push(...r.passagens);
  }
  const planicie = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const x = origem.x + (i % W) + 0.5, z = origem.y + Math.floor(i / W) + 0.5;
    for (const pa of passagens) {
      if (x < pa.caixa[0] || x > pa.caixa[2] || z < pa.caixa[1] || z > pa.caixa[3]) continue;
      if (distanciaALinha(pa.linha, x, z) < pa.alcance + pa.banda) { planicie[i] = 1; break; }
    }
  }
  const alagavel = Uint8Array.from(planicie);
  for (const [i] of g.rios) {
    const x0 = i % W, z0 = Math.floor(i / W);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = x0 + dx, z = z0 + dz;
      if (x >= 0 && z >= 0 && x < W && z < H) alagavel[z * W + x] = 1;
    }
  }
  return { planicie, alagavel };
}
