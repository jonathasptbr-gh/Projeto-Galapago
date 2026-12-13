import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Agua } from '../src/sim/agua';
import { CICLO_CHUVA, VAZAO_CHUVA, pulsoChuva } from '../src/sim/chuva_agua';
import { chaoDaCelula, criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { atualizarLuzDaAgua, criarPocas, geometriaPocas, materialAguaRasa } from '../src/agua_relevo_view';

/** A7d: a gota SEM o solo (a absorção, as poças rasas e o teto estão em agua_a7d.test.ts). */
function chover(g: Agua, intensidade: number, dt: number, passo: number): number {
  return g.chuvaEmFaixa(((passo % CICLO_CHUVA) + CICLO_CHUVA) % CICLO_CHUVA, CICLO_CHUVA, pulsoChuva(intensidade, dt));
}

describe('T5 — chuva, encosta e poça visível', () => {
  it('cobre a janela inteira uma vez por ciclo, sem sorteio, conservando a chuva sem evaporação', () => {
    const g = new Agua(48, 48, { campo: { evaporacao: 0 } });
    let deposito = 0;
    for (let n = 0; n < CICLO_CHUVA; n++) {
      deposito += chover(g, 1, 1 / 30, n);
    }
    // A7c: as 48×48 células, não mais só 24×24 em volta do animal.
    const esperado = 48 ** 2 * VAZAO_CHUVA * CICLO_CHUVA / 30;
    expect(deposito).toBeCloseTo(esperado, 4);
    expect(g.total()).toBeCloseTo(esperado, 4);
    expect(g.ativos()).toHaveLength(48 ** 2);
    expect(chover(g, 0, 1 / 30, 10)).toBe(0);
    expect(chover(g, 1, NaN, 10)).toBe(0);
    for (let n = 0; n < 180; n++) g.passo(1 / 30);
    expect(g.total()).toBeCloseTo(esperado, 3);
  });

  it('desce a encosta do mesmo relevo que o desenho e para na bacia', () => {
    const campo = criarCampoNiveis([0, 0], 12, 12, 2, (_x, z) =>
      2 - z * 0.08 - (z >= 7 && z <= 9 ? 0.4 : 0));
    const g = new Agua(12, 12, { campo: { evaporacao: 0 } });
    for (let z = 0; z < 12; z++) for (let x = 0; x < 12; x++) {
      // Contrato T5: a grade hidráulica lê a média dos triângulos do campo.
      g.definirChao({ x, y: z }, chaoDaCelula(campo, x, z, 'media'));
    }
    g.adicionarAgua({ x: 6, y: 2 }, 1.2, 0.9);
    const antes = g.total();
    for (let i = 0; i < 150; i++) g.passo(1 / 30);
    expect(g.total()).toBeCloseTo(antes, 3);
    expect(g.campo({ x: 6, y: 7 }).agua + g.campo({ x: 6, y: 8 }).agua)
      .toBeGreaterThan(g.campo({ x: 6, y: 2 }).agua);
  });

  it('poça plana: malha contínua na treliça do terreno, nível da água no miolo, borda que esmaece', () => {
    const campo = criarCampoNiveis([0, 0], 3, 3, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(3, 3);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) g.definirChao({ x, y: z }, 1);
    g.definirAgua({ x: 1, y: 1 }, 0.2);
    let geo = geometriaPocas(g, mapa);
    const pos = geo.getAttribute('position');
    const cor = geo.getAttribute('color');
    // A célula molhada e o anel: a treliça 7×7 de vértices COMPARTILHADOS.
    expect(pos.count).toBe(49);
    const chaves = new Set<string>();
    for (let i = 0; i < pos.count; i++) chaves.add(`${pos.getX(i)},${pos.getZ(i)}`);
    expect(chaves.size).toBe(pos.count);
    const em = (x: number, z: number): number => {
      for (let i = 0; i < pos.count; i++) if (pos.getX(i) === x && pos.getZ(i) === z) return i;
      throw new Error(`sem vértice em ${x},${z}`);
    };
    // Centro: superfície no nível da água (1,2), cobertura cheia.
    expect(pos.getY(em(1.5, 1.5))).toBeCloseTo(1.204, 5);
    expect(cor.getW(em(1.5, 1.5))).toBe(1);
    // A7: a borda é a linha d'água da margem (como nos lagos), não a cobertura:
    // positiva no miolo, negativa no centro do vizinho seco, a travessia entre eles.
    const margem = geo.getAttribute('margemAgua');
    expect(margem.getX(em(1.5, 1.5))).toBeGreaterThan(0.4);
    expect(margem.getX(em(1, 1.5))).toBeGreaterThan(0);
    expect(margem.getX(em(0.5, 1.5))).toBeLessThan(0);
    expect(cor.getW(em(1, 1.5))).toBe(1);
    geo.dispose();
    g.rio({ x: 1, y: 1 }, 0.2);
    geo = geometriaPocas(g, mapa);
    expect(geo.getIndex()?.count ?? 0).toBe(0);
    geo.dispose();
  });

  it('água que escorre na encosta acompanha o chão: sem degrau entre células e sem flutuar', () => {
    // Encosta de ~17° (0,3 u por célula), água rasa numa faixa de cima a baixo.
    const campo = criarCampoNiveis([0, 0], 6, 10, 2, (_x, z) => 4 - z * 0.3);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(6, 10);
    for (let z = 0; z < 10; z++) for (let x = 0; x < 6; x++) {
      g.definirChao({ x, y: z }, chaoDaCelula(campo, x, z, 'media'));
    }
    for (let z = 1; z <= 8; z++) for (const x of [2, 3]) g.definirAgua({ x, y: z }, 0.02);
    const geo = geometriaPocas(g, mapa);
    const pos = geo.getAttribute('position');
    const indice = geo.getIndex()!;
    expect(indice.count).toBeGreaterThan(0);
    const usados = new Set<number>();
    for (let k = 0; k < indice.count; k++) usados.add(indice.getX(k));
    let maiorAcima = 0;
    for (const i of usados) {
      const acima = pos.getY(i) - (4 - pos.getZ(i) * 0.3);
      // Nunca abaixo do chão (não some cortada) e nunca acima da água que há ali.
      expect(acima).toBeGreaterThanOrEqual(0.012 - 1e-5);
      maiorAcima = Math.max(maiorAcima, acima);
    }
    expect(maiorAcima).toBeLessThanOrEqual(0.02 + 0.012 + 1e-5);
    // A lâmina é contínua: ao longo da faixa, dois vértices vizinhos (0,5 u)
    // diferem só pela própria encosta — nada de degrau entre células.
    const perfil = [...usados]
      .filter((i) => pos.getX(i) === 3)
      .sort((a, b) => pos.getZ(a) - pos.getZ(b));
    for (let k = 1; k < perfil.length; k++) {
      const dy = pos.getY(perfil[k]) - pos.getY(perfil[k - 1]);
      const dz = pos.getZ(perfil[k]) - pos.getZ(perfil[k - 1]);
      expect(Math.abs(dy + 0.3 * dz)).toBeLessThan(0.012);
    }
    geo.dispose();
  });

  it('o material recorta a borda pela cobertura com ruído de mundo', () => {
    const mat = materialAguaRasa();
    const shader = {
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
      uniforms: {} as Record<string, { value: unknown }>,
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('vAguaMundo = (modelMatrix');
    expect(shader.vertexShader).toContain('vAguaXZ = vAguaMundo.xz;');
    expect(shader.fragmentShader).toContain('float cobertura = diffuseColor.a;');
    expect(shader.fragmentShader).toContain('aguaRuido(vAguaXZ');
    expect(shader.fragmentShader).toContain('float contato = smoothstep');
    expect(shader.fragmentShader).toContain('vec3 vistaAgua = normalize');
    expect(shader.fragmentShader).toContain('float reflexoSol = pow');
    const outro = materialAguaRasa();
    const shaderFixo = {
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
      uniforms: {} as Record<string, { value: unknown }>,
    };
    outro.onBeforeCompile(shaderFixo as never, undefined as never);
    const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 1, 200);
    camera.position.set(0, 30, 0);
    atualizarLuzDaAgua(2, new THREE.Color('#8a98aa'), new THREE.Vector3(0, 1, 0),
      new THREE.Color('#709ac7'), camera, new THREE.Color('#78b4cf'));
    expect(shader.uniforms.uAguaTempo).toBe(shaderFixo.uniforms.uAguaTempo);
    expect(shader.uniforms.uAguaTempo.value).toBe(2);
    expect(shader.uniforms.uAguaCeu.value).toEqual(new THREE.Color('#709ac7'));
    expect(shader.uniforms.uAguaZenite.value).toEqual(new THREE.Color('#78b4cf'));
    expect((shader.uniforms.uAguaCamera.value as THREE.Vector3).y).toBe(30);
    expect(mat.vertexColors).toBe(true);
    expect(mat.transparent).toBe(true);
    mat.dispose();
    outro.dispose();
  });

  it('a criação e o descarte da lâmina da janela', () => {
    const campo = criarCampoNiveis([0, 0], 3, 3, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(3, 3);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) g.definirChao({ x, y: z }, 1);
    g.definirAgua({ x: 1, y: 1 }, 0.2);
    const grupo = new THREE.Group();
    const pocas = criarPocas(grupo);
    pocas.atualizar(g, mapa, 1 / 30);
    expect(grupo.children[0].name).toBe('pocas_relevo');
    pocas.dispose();
    expect(grupo.children).toHaveLength(0);
  });
});
