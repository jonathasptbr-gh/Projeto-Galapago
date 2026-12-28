/** MA4c: a rocha solta grande só fica no chão, com apoio; a parede é dos blocos (`montanha_pedra`). */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { GRANDE, pedrasDaMontanha, type PedraDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { pedraEm } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, giganteDoRelevo } from '../src/sim/mapa/relevo';
import { malhaPedra, malhasDePedra } from '../src/sim/pedra_malha';
import { FUNDO_DO_ROCHEDO } from '../src/sim/pedra_peca';
import { LARGO_UNICA, TOPO_UNICA } from '../src/sim/pedra_unica';
import { facesDoPoliedro, normalGasta, pecaGasta, type Plano } from '../src/sim/rocha_gasta';
import { cruz, sub, type V3 } from '../src/sim/v3';
import { ehRochaPintada } from '../src/rocha_montanha_view';
import { criarRochaDaMontanha } from '../src/flora_detalhada';


afterEach(() => { MONTANHA.ligada = false; });

const inclinacao = (p: { x: number; z: number }, chao: (x: number, z: number) => number): number =>
  (Math.atan(Math.hypot(chao(p.x + 0.6, p.z) - chao(p.x - 0.6, p.z), chao(p.x, p.z + 0.6) - chao(p.x, p.z - 0.6)) / 1.2) * 180) / Math.PI;

describe('MA4c: rochas naturais', () => {
  it.each([42, 7, 99, 1234, 6, 20261130])('semente %i: na parede e em cima de bloco, nenhuma pedra solta grande; o rochedo tem apoio', (s) => {
    MONTANHA.ligada = true;
    const g = giganteDoRelevo(s), chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
    const x0 = Math.floor(g.x) - 20, z0 = Math.floor(g.z) - 20, janela = (dx: number): PedraDaMontanha[] => pedrasDaMontanha(x0 + dx, z0, x0 + dx + 40, z0 + 40, s, chao);
    const pedras = janela(0);
    // Há o que conferir: na 6 a trilha passa junto do paredão, e sobra menos chão para pedra solta.
    expect(pedras.length).toBeGreaterThan(5);
    for (const p of pedras) {
      if (p.zona === 'parede') expect(p.forma).toBe('cascalho');
      if (p.forma !== 'solta' || !p.barra || p.escala < GRANDE) continue;
      expect(inclinacao(p, chao)).toBeLessThan(50);
      expect(pedraEm(p.x, p.z, s, LONGE_DO_RELEVO).bloco).toBeNull();
      // Assentado em volta toda: o chão nunca fica abaixo de onde a malha acaba.
      for (let i = 0; i < 8; i++) {
        const c = Math.cos((i * Math.PI) / 4), q = Math.sin((i * Math.PI) / 4), r = 0.85 * p.escala, tomba = Math.sin(p.inclina?.[0] ?? 0) * r * (p.inclina ? c * p.inclina[1] + q * p.inclina[2] : 0);
        expect(chao(p.x, p.z) - p.afunda - FUNDO_DO_ROCHEDO * p.escala * p.alto - tomba - chao(p.x + r * c, p.z + r * q)).toBeLessThan(0.2);
      }
    }
    const miolo = (l: PedraDaMontanha[]): string[] => l.filter((p) => p.x > x0 + 14 && p.x < x0 + 30).map((p) => JSON.stringify(p)).sort();
    expect(miolo(janela(7))).toEqual(miolo(pedras));
  }, 60_000);

  it('as malhas grandes: normal unitária e para fora, tamanho do corpo que barram, e as duas rochas diferentes', () => {
    for (let v = 0; v < 4; v++) {
      const m = malhaPedra('solta', v);
      expect(m.n!.length).toBe(m.v.length);
      expect(m.c.length * 3).toBe(m.v.length);
      expect(m.tri).toBeLessThan(800);
      let topo = 0, longe = 0, todo = 0, torto = 0;
      for (let t = 0; t < m.v.length; t += 9) {
        const [a, b, c] = [0, 3, 6].map((k) => m.v.slice(t + k, t + k + 3)), n = m.n!.slice(t, t + 3);
        expect(Math.hypot(...n)).toBeCloseTo(1, 5);
        // Frente horária vista de fora: o produto aponta para dentro, contra a normal.
        const u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]), x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const area = Math.hypot(...x), lado = (x[0] * n[0] + x[1] * n[1] + x[2] * n[2]) / area;
        todo += area;
        if (lado > 0) torto += area;
        topo = Math.max(topo, a[1]);
        if (a[1] > 0) longe = Math.max(longe, Math.hypot(a[0], a[2]));
      }
      // Só uma lasca de chanfro, com a normal da face vizinha, passa de rasante.
      expect(torto / todo).toBeLessThan(0.002);
      expect(topo).toBeGreaterThan(0.8 * TOPO_UNICA);
      expect(topo).toBeLessThan(TOPO_UNICA + 1e-6);
      expect(longe).toBeLessThan(LARGO_UNICA + 1e-6);
    }
    // Toda rocha é pintada como o paredão.
    for (const [nome, m] of Object.entries(malhasDePedra())) expect(ehRochaPintada(nome) && m.n !== undefined).toBe(true);
  });

  it('a neve cobre a rocha pintada, e a rocha não balança com o vento', () => {
    const mat = criarRochaDaMontanha({}), shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    const f = shader.fragmentShader, main = f.indexOf('void main()'), rocha = f.indexOf('vec3 rochaCor', main), neve = f.indexOf('neveCor, clamp', main);
    expect(rocha).toBeGreaterThan(main);
    expect(neve).toBeGreaterThan(rocha);
    expect(shader.vertexShader).not.toContain('uVento');
  });

  it('o chanfro: a face segue plana e a normal passa de uma à outra', () => {
    const cubo: Plano[] = ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]).map((n) => ({ n, d: 1 }));
    const { planos: gasto, faces } = pecaGasta(cubo, 0.1, () => true);
    expect(gasto.length).toBe(6 + 12);
    // As faces saem do atalho iguais às da conta inteira.
    const area = (f: V3[]): number => f.reduce((s, p, i) => (i > 1 ? s + Math.hypot(...cruz(sub(f[i - 1], f[0]), sub(p, f[0]))) / 2 : s), 0);
    for (const [i, face] of facesDoPoliedro(gasto).entries()) expect(area(faces[i])).toBeCloseTo(area(face), 9);
    for (const face of faces) for (const p of face) expect(Math.max(...p.map(Math.abs))).toBeLessThanOrEqual(1 + 1e-9);
    expect(normalGasta(cubo, [1, 0.2, 0], 0.1, [1, 0, 0])).toEqual([1, 0, 0]);
    const quina = normalGasta(cubo, [0.93, 0.93, 0], 0.1, [0.7, 0.7, 0]);
    expect(quina[0]).toBeCloseTo(quina[1], 6);
    expect(quina[0]).toBeGreaterThan(0.6);
  });
});
