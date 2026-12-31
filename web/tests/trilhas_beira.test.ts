import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { caminhosDaMontanha, chaoDoMiolo, encostaDePedra } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';

/** R49: o chão em volta das trilhas da montanha, junto de rio e lago. A rede delas está em `trilhas_trama`. */
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = false; });

const NO = 0.5;
const LADOS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** A menos disto (u) da água a trilha não faz parede de rocha; mais longe, a parede ao lado dela é desenho. */
const SEM_PAREDE = 8;
/** Os nós da treliça a até `raio` (u) da trilha e a menos de `agua` (u) da água: a altura com a trilha e sem ela, e se ali cabe parede de rocha. */
function juntoDaAgua(s: number, raio = 11, agua = 16) {
  const nos = new Map<string, { i: number; j: number; com: number; sem: number; rocha: boolean; nivel: number | null }>(), vistos = new Set<number>(), n = raio / NO, em = (i: number, j: number) => nos.get(`${i},${j}`);
  for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let k = 0; k < c.x.length; k++) if (LONGE_DO_RELEVO(c.x[k], c.z[k], 20, s) < 20) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
    const i = Math.round(c.x[k] / NO) + a, j = Math.round(c.z[k] / NO) + b, x = i * NO, z = j * NO;
    if (a * a + b * b > n * n || vistos.has(i * 1e6 + j)) continue;
    vistos.add(i * 1e6 + j);
    if (LONGE_DO_RELEVO(x, z, agua, s) >= agua) continue;
    nos.set(`${i},${j}`, { i, j, com: chaoDoMiolo(x, z, s, LONGE_DO_RELEVO), sem: LONGE_DO_RELEVO.chao(x, z, s), rocha: LONGE_DO_RELEVO(x, z, SEM_PAREDE, s) >= SEM_PAREDE && encostaDePedra(x, z, s, LONGE_DO_RELEVO) > 0.05, nivel: LONGE_DO_RELEVO.nivel(x, z, s) });
  }
  return { nos: [...nos.values()], em };
}

/*
 * O chão junto da água, contra o mesmo terreno sem trilha. Os defeitos que já houve ali, cada um nas sementes dele: o desnível da trilha
 * ligado e desligado numa faixa de poucos u perto da água (33, 120), a altura que trocava no meio de duas trilhas (27, 112)
 * e a escada de pedra que nascia inteira (40, 172).
 */
describe.each([33, 120, 27, 112, 40, 172])('semente %i', (s) => {
  it('a trilha não seca, não cava nem aterra a margem, e não faz muro nem degrau', () => {
    const { nos, em } = juntoDaAgua(s), ruins: string[] = [];
    let molhados = 0, margem = 0, pares = 0;
    const erro = (o: string, i: number, j: number, quanto: number): void => { ruins.push(`${o} ${i * NO},${j * NO}: ${quanto.toFixed(2)}`); };
    for (const { i, j, com, sem, rocha, nivel } of nos) {
      if (nivel !== null) {
        molhados++;
        if (Math.abs(com - sem) > 1e-4) erro('leito', i, j, com - sem);
        for (const [a, b] of LADOS) {
          const o = em(i + a, j + b);
          if (!o || o.nivel !== null || o.rocha) continue;
          margem++;
          if (o.com - o.sem > 0.25 || o.com < Math.min(o.sem, nivel) - 0.05) erro('margem', o.i, o.j, o.com - o.sem);
        }
      }
      if (rocha) continue;
      for (const [a, b] of LADOS.slice(0, 2)) {
        // Em 2 u, onde o terreno desce menos de 45°, talude de mais de 68° já é muro (a falésia do jogo começa em 70°).
        const l = em(i + 4 * a, j + 4 * b);
        if (l && !l.rocha && Math.abs(l.com - com) > 5 && Math.abs(l.sem - sem) < 2) erro('talude', i, j, l.com - com);
        const o = em(i + a, j + b);
        if (!o || o.rocha) continue;
        pares++;
        const passo = Math.abs(o.com - com);
        if (passo < 1) continue;
        // O maior degrau do terreno a até 1 u dali.
        let dele = 0;
        for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) for (const [c, d] of LADOS) dele = Math.max(dele, Math.abs((em(i + u, j + v)?.sem ?? NaN) - (em(i + u + c, j + v + d)?.sem ?? NaN)) || 0);
        if (passo - dele > 1.25) erro('degrau', i, j, passo - dele);
      }
    }
    expect(molhados).toBeGreaterThan(1000);
    expect(margem).toBeGreaterThan(300);
    expect(pares).toBeGreaterThan(20_000);
    expect(ruins).toEqual([]);
  });

  it('perto da água o leito da trilha segue na altura dela e se sobe a pé', () => {
    let perto = 0, fora = 0, ingreme = 0;
    for (const { x, z, h } of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0; i < x.length; i++) {
      if (LONGE_DO_RELEVO(x[i], z[i], 16, s) >= 16) continue;
      const y = (a: number, b: number): number => chaoDoMiolo(x[i] + a, z[i] + b, s, LONGE_DO_RELEVO);
      perto++;
      if (Math.abs(y(0, 0) - h[i]) > 0.5) fora++;
      ingreme = Math.max(ingreme, Math.hypot(y(NO, 0) - y(-NO, 0), y(0, NO) - y(0, -NO)));
    }
    // Só não chega à altura dela onde passaria em vala ou aterro fundo ao lado da água.
    expect(perto).toBeGreaterThan(200);
    expect(fora / perto).toBeLessThan(0.05);
    expect(ingreme).toBeLessThan(1.5);
  });
});
