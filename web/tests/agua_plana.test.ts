/** AE2 — a água plana do ARTÍSTICO: a chave nos materiais, o risco no rumo da corrente e o NATURAL intocado. */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import estiloJson from '../../dados/estilo.json';
import { AGUA_MICRO, criarMicrofaunaView, geometriaDaAgua } from '../src/microfauna_view';
import { configurarAguaPlana, COR_DA_AGUA_PLANA, DECLARA_AGUA_PLANA, definirAguaPlana, FRAGMENTO_COMPOR_PLANA, GRAVA_AGUA_PLANA, pixelsDoRisco, RISCO_LADO, uniformsAguaPlana } from '../src/agua_plana';
import { aguaMenor, prepararAguaMenor } from '../src/agua_menor';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { BEIRA_VIVA_GLSL } from '../src/beira_viva_view';
import { ESTILO_PADRAO, lerEstilo } from '../src/estilo';
import { QuedasView } from '../src/quedas_view';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

// Aqui a lâmina é a cheia, que corta os campos ela mesma; os de cada passo do alvo menor pedem a gêmea.
aguaMenor.escolha = 0;
afterEach(() => {
  aguaMenor.escolha = 0;
  prepararAguaMenor(720, 1280, false);
  definirAguaPlana(false);
});

/** O texto como o compilador o vê: só os ramos que valem da chave da água plana e das `outras` (o resto fica). */
function ramo(fonte: string, plana: boolean, outras: Record<string, boolean> = {}): string {
  const chaves: Record<string, boolean> = { ...outras, AGUA_PLANA: plana };
  const pilha: (boolean | null)[] = [];
  return fonte.split('\n').filter((l) => {
    const t = l.trim();
    if (/^#if/.test(t)) {
      const nossa = /^#ifdef (\w+)$/.exec(t)?.[1] ?? '';
      pilha.push(chaves[nossa] ?? null);
      if (nossa in chaves) return false;
    } else if (/^#else/.test(t) && pilha.at(-1) !== null) {
      pilha[pilha.length - 1] = !pilha.at(-1);
      return false;
    } else if (/^#endif/.test(t) && pilha.pop() !== null) return false;
    return !pilha.includes(false);
  }).join('\n');
}
const quedas = (): THREE.Material => new QuedasView(new THREE.Scene()).agua.material;
const peixes = (): THREE.ShaderMaterial => {
  const cena = new THREE.Scene();
  criarMicrofaunaView(cena, 1);
  return (cena.getObjectByName('microfauna-agua') as THREE.InstancedMesh).material as THREE.ShaderMaterial;
};

describe('a chave', () => {
  it.each([['lâmina', () => materialAguaRasa()], ['queda', quedas], ['peixe', peixes]])('%s: troca com o modo, pede programa só quando muda, e quem nasce depois já vem certo', (_, criar) => {
    const m = criar(), v = m.version;
    definirAguaPlana(false);
    expect(['AGUA_PLANA' in (m.defines ?? {}), m.version]).toEqual([false, v]);
    definirAguaPlana(true);
    definirAguaPlana(true);
    expect(['AGUA_PLANA' in m.defines!, m.version]).toEqual([true, v + 1]);
    expect(criar().defines).toHaveProperty('AGUA_PLANA');
    definirAguaPlana(false);
    expect('AGUA_PLANA' in m.defines!).toBe(false);
  });

  it('a gêmea do alvo menor segue o modo com a lâmina', () => {
    const copiar = THREE.MeshLambertMaterial.prototype.copy, gemeas: THREE.Material[] = [];
    THREE.MeshLambertMaterial.prototype.copy = function (m) { gemeas.push(this); return copiar.call(this, m); };
    try {
      definirAguaPlana(true);
      materialAguaRasa(undefined, { fixa: true });
    } finally { THREE.MeshLambertMaterial.prototype.copy = copiar; }
    expect(gemeas.map((m) => Object.keys(m.defines!).sort())).toEqual([['AGUA_MENOR', 'AGUA_PLANA', 'BEIRA_VIVA']]);
    definirAguaPlana(false);
    expect(gemeas.map((m) => Object.keys(m.defines!).sort())).toEqual([['AGUA_MENOR', 'BEIRA_VIVA']]);
  });
});

describe('os programas', () => {
  it('no NATURAL nada da água plana entra: nem cor, nem textura, nem conta', () => {
    for (const m of [materialAguaRasa(), quedas()]) {
      const f = ramo(compilar(m).fragmentShader, false);
      expect(f).not.toMatch(/plana/i);
      expect(f).toMatch(/uAguaBrilho|uQuedaFunda/);
    }
  });

  it('a lâmina plana não lê o fundo, o espelho nem a cáustica, e o risco custa quatro leituras', () => {
    const f = ramo(compilar(materialAguaRasa()).fragmentShader, true), cor = f.slice(f.indexOf('vec3 outgoingLight ='));
    expect(cor).toContain('planaPinta(planaCampos, planaMargem, aguaEspumaLinha, vTurvoAgua, irr)');
    expect(cor).not.toMatch(/tAguaFundo|tAguaCaustica|tEspelho|aguaReflexoAstro/);
    const risco = f.slice(f.indexOf('float planaRisco('), f.indexOf('vec3 outgoingLight ='));
    expect(risco.match(/planaLe\(p/g)).toHaveLength(4);
    // Os riscos do NATURAL não se somam aos dela.
    expect(f).toContain('const float riscos = 0.0;');
    expect(f).not.toContain('float riscos = smoothstep');
  });

  it('a linha branca segue a borda que se vê: a margem depois de tudo o que a move', () => {
    for (const fixa of [true, false]) {
      const m = materialAguaRasa(undefined, { fixa }), tem = (c: string): boolean => c in m.defines!;
      const f = ramo(compilar(m).fragmentShader, true, { BEIRA_VIVA: tem('BEIRA_VIVA'), BEIRA_POCA: tem('BEIRA_POCA'), AGUA_MENOR: false }), guarda = f.indexOf('planaMargem = dMargem;');
      expect(guarda).toBeGreaterThan(0);
      expect(f).not.toContain('planaMargem +=');
      expect(guarda).toBeGreaterThan(Math.max(f.lastIndexOf('dMargem +='), f.lastIndexOf('dMargem -=')));
      expect(guarda).toBeLessThan(f.indexOf('recorte = smoothstep(-0.02, 0.05, dMargem)'));
      expect(f).toMatch(/float beira = [^;]*margem - /);
    }
  });

  it('a queda e a lâmina têm a mesma luz, e nenhuma lê a sombra do sol', () => {
    const l = ramo(compilar(materialAguaRasa()).fragmentShader, true), q = ramo(compilar(quedas()).fragmentShader, true);
    const luz = (t: string): string => t.slice(t.indexOf('vec3 planaLuz('), t.indexOf('}', t.indexOf('vec3 planaLuz(')));
    expect(luz(q)).toBe(luz(l));
    expect(luz(q)).toContain('uAguaLuz');
    expect(q).toMatch(/^#undef USE_SHADOWMAP/m);
    expect(ramo(compilar(quedas()).fragmentShader, false)).not.toMatch(/^#undef USE_SHADOWMAP/m);
  });
});

describe('o risco', () => {
  const px = pixelsDoRisco(), em = (x: number, y: number): number => px[((y + RISCO_LADO) % RISCO_LADO) * RISCO_LADO + ((x + RISCO_LADO) % RISCO_LADO)];
  /** Comprimento médio do que passa do corte do desenho, andando no x ou no y. */
  const corrida = (dx: number, dy: number): number => {
    let acesos = 0, comecos = 0;
    for (let y = 0; y < RISCO_LADO; y++) for (let x = 0; x < RISCO_LADO; x++) {
      if (em(x, y) <= 0.62 * 255) continue;
      acesos++;
      if (em(x - dx, y - dy) <= 0.62 * 255) comecos++;
    }
    return acesos / comecos;
  };

  it('é comprido no rumo da corrente e fino de lado, e cobre pouco da água', () => {
    expect(corrida(1, 0)).toBeGreaterThan(3 * corrida(0, 1));
    const aceso = px.reduce((n, v) => n + (v > 0.62 * 255 ? 1 : 0), 0) / px.length;
    expect(aceso).toBeGreaterThan(0.01);
    expect(aceso).toBeLessThan(0.15);
  });

  it('a textura repete sem emenda: a borda não salta mais que o miolo', () => {
    const salto = (x: number, dx: number): number => { let m = 0; for (let i = 0; i < RISCO_LADO; i++) m = Math.max(m, dx ? Math.abs(em(x, i) - em(x + 1, i)) : Math.abs(em(i, x) - em(i, x + 1))); return m; };
    for (const dx of [1, 0]) {
      let miolo = 0;
      for (let x = 0; x < RISCO_LADO - 1; x++) miolo = Math.max(miolo, salto(x, dx));
      expect(salto(RISCO_LADO - 1, dx)).toBeLessThanOrEqual(miolo);
    }
  });

  // O texto do jogo rodando em Node, com a textura filtrada como na GPU.
  const mistura = (a: number, b: number, k: number): number => a + (b - a) * k;
  // `pinta` é o trecho da lâmina que chama o risco: positivo, dentro dele.
  const programa = new Glsl(`${BEIRA_VIVA_GLSL}\n${DECLARA_AGUA_PLANA}
float pinta(vec2 vAguaXZ, vec3 vFluxoAgua, float uAguaTempo, float ponto) {
  float corrente = vFluxoAgua.z, rumo = length(vFluxoAgua.xy), risco = -1.0;
  ${trecho(COR_DA_AGUA_PLANA, 'float corre =', 'planaCampos.z =')}
  return step(0.0, risco);
}`, ['AGUA_PLANA']).por({
    tPlanaRisco: { em: (u: number, v: number) => {
      const x = u * RISCO_LADO - 0.5, y = v * RISCO_LADO - 0.5, i = Math.floor(x), k = Math.floor(y), m = RISCO_LADO - 1;
      const le = (a: number, b: number): number => px[(b & m) * RISCO_LADO + (a & m)] / 255;
      return [mistura(mistura(le(i, k), le(i + 1, k), x - i), mistura(le(i, k + 1), le(i + 1, k + 1), x - i), y - k), 0, 0, 1];
    } },
  }), risco = programa.funcao('planaRisco'), pinta = programa.funcao('pinta');
  const PONTOS = Array.from({ length: 160 }, (_, i): [number, number] => [-987 + (i % 16) * 1.37, 605 + Math.floor(i / 16) * 1.91]), VEL = 0.8;
  /** Quanto o desenho muda, em média, de cada ponto (no tempo `t`) para o deslocado (`dt` depois). */
  const muda = (d: [number, number], ao: [number, number], t = 3.1, dt = 0): number =>
    PONTOS.reduce((s, p) => s + Math.abs(risco(p, d, VEL, t, 0.03) - risco([p[0] + ao[0], p[1] + ao[1]], d, VEL, t + dt, 0.03)), 0) / PONTOS.length;
  const rumo = (graus: number): [number, number] => [Math.cos((graus * Math.PI) / 180), Math.sin((graus * Math.PI) / 180)];

  it.each([0, 7.5, 40, 90, 171, 180, 222, 300])('a corrente a %i°: o risco se estica no rumo dela, e não atravessado', (graus) => {
    const d = rumo(graus);
    expect(muda(d, [d[0] * 0.25, d[1] * 0.25])).toBeLessThan(0.75 * muda(d, [-d[1] * 0.25, d[0] * 0.25]));
  });

  it.each([0, 60, 135, 255])('a corrente a %i°: o risco anda rio abaixo, com a velocidade da água', (graus) => {
    const d = rumo(graus), dt = 0.1, anda = 4 * VEL * dt;
    const passo = (k: number): number => muda(d, [d[0] * k * anda / 4, d[1] * k * anda / 4], 3.1, dt);
    expect(passo(1)).toBeLessThan(0.75 * passo(-1));
    expect(passo(1)).toBeLessThan(0.75 * passo(0));
  });

  it.each([20, 100, 260])('na lâmina, com a corrente a %i°, o que se pinta é pouco, comprido no rumo dela, fino de lado, e desce o rio', (graus) => {
    const d = rumo(graus), n = 60, passo = 0.06;
    const pintado = (t: number, desce: number): boolean[] => Array.from({ length: n * n }, (_, i) => {
      const ao = (i % n) * passo + desce, de = Math.floor(i / n) * passo;
      return pinta([-987 + d[0] * ao - d[1] * de, 605 + d[1] * ao + d[0] * de], [...d, VEL], t, 0.03) > 0.5;
    });
    const aceso = pintado(3.1, 0);
    const quantos = aceso.filter(Boolean).length, comecos = (pula: number): number => aceso.filter((x, i) => x && !aceso[i - pula]).length;
    expect(quantos / aceso.length).toBeGreaterThan(0.01);
    expect(quantos / aceso.length).toBeLessThan(0.25);
    expect(comecos(1)).toBeLessThan(0.6 * comecos(n));
    const dt = 0.1, mudou = (desce: number): number => pintado(3.1 + dt, desce).filter((x, i) => x !== aceso[i]).length;
    expect(mudou(VEL * dt)).toBeLessThan(0.75 * Math.min(mudou(-VEL * dt), mudou(0)));
    expect(pinta([-987, 605], [...d, 0], 3.1, 0.03)).toBe(0);
  });

  it('na água parada há poucos riscos, que somem no raso e onde ela começa a andar', () => {
    const campo = new Glsl(`${BEIRA_VIVA_GLSL}\nfloat aguaHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n${DECLARA_AGUA_PLANA}
float campo(vec2 vAguaXZ, float vProfAgua, vec3 vFluxoAgua, float uAguaTempo) {
  float ponto = 0.03;
  ${trecho(COR_DA_AGUA_PLANA, 'float prof =', 'planaIrr =')}
  return planaCampos.z;
}`, ['AGUA_PLANA']).funcao('campo') as unknown as (p: number[], prof: number, fluxo: number[], t: number) => number;
    const riscados = (prof: number, corrente: number): number => { let n = 0; for (let i = 0; i < 1600; i++) if (campo([600 + (i % 40) * 0.23, 360 + Math.floor(i / 40) * 0.11], prof, [0, 0, corrente], 3.1) > 0) n++; return n / 1600; };
    expect(riscados(0.6, 0)).toBeGreaterThan(0.003);
    expect(riscados(0.6, 0)).toBeLessThan(0.1);
    expect(riscados(0.09, 0)).toBe(0);
    expect(riscados(0.6, 0.12)).toBe(0);
  });

  it('onde o ângulo da corrente dá a volta (±180°) o desenho não se corta', () => {
    for (const p of PONTOS) expect(risco(p, [-1, 1e-6], VEL, 3.1, 0.03)).toBeCloseTo(risco(p, [-1, -1e-6], VEL, 3.1, 0.03), 2);
  });
});

describe('no alvo menor', () => {
  const CORES = { uPlanaRasa: [0.1, 0.4, 0.6], uPlanaMeio: [0.08, 0.35, 0.55], uPlanaFunda: [0.05, 0.3, 0.5], uPlanaEspuma: [0.9, 0.95, 0.9], uPlanaTurva: [0.16, 0.2, 0.07], uAguaLuz: [1, 1, 1] };
  const semTela = (t: string): string => t.replace(/fwidth\(\w+\)/g, '0.004');
  const grava = new Glsl(`vec4 grava(int qual, vec3 planaCampos, float planaMargem, float aguaEspumaLinha, float vTurvoAgua, vec3 planaIrr, float alfa) {
  vec4 gl_FragColor = vec4(0.0, 0.0, 0.0, alfa), saiK, saiD;
  ${GRAVA_AGUA_PLANA}
  return qual == 0 ? gl_FragColor : qual == 1 ? saiK : saiD;
}`).funcao('grava') as unknown as (...x: (number | number[])[]) => number[];
  const direto = new Glsl(semTela(`uniform vec3 uAguaLuz;\n${DECLARA_AGUA_PLANA}`), ['AGUA_PLANA']).por(CORES).funcao('planaPinta') as unknown as (...x: (number | number[])[]) => number[];
  /** A lâmina que compõe, lendo os três alvos em 8 bits e com a cobertura do pixel da beira. */
  const compoe = (...x: (number | number[])[]): number[] => {
    const alvos = [0, 1, 2].map((q) => grava(q, ...x)), a = alvos[0][3], oito = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255;
    const le = (q: number) => ({ em: () => [...alvos[q].slice(0, 3).map((v) => oito(v) * a), a] });
    const texto = `${semTela(trecho(FRAGMENTO_COMPOR_PLANA, 'uniform vec3 uAguaLuz;', 'void main()'))}
vec4 compoe(vec4 vColor, vec2 uv, float opacity) {
  ${trecho(FRAGMENTO_COMPOR_PLANA, 'vec4 d =', '#include <fog_fragment>').replace('gl_FragColor = vec4(', 'return vec4(')}
}`;
    return (new Glsl(texto).por({ ...CORES, tAguaA: le(0), tAguaK: le(1), tAguaD: le(2) }).funcao('compoe') as unknown as (...y: (number | number[])[]) => number[])([1, 1, 1, 1], [0.5, 0.5], 1);
  };

  it.each([
    ['rasa', [-0.05, -0.2, -0.1], 0.5, 0, 0], ['média', [0.1, -0.1, -0.1], 0.5, 0, 0], ['funda', [0.3, 0.15, -0.1], 0.5, 0, 0], ['risco', [0.2, -0.05, 0.05], 0.5, 0, 0],
    ['rente às bordas, por dentro', [0.015, 0.015, 0.01], 0.5, 0, 0], ['rente às bordas, por fora', [-0.015, -0.015, -0.01], 0.5, 0, 0], ['barrenta', [0.1, 0.1, -0.1], 0.5, 0, 1], ['linha da margem', [-0.05, -0.2, -1], 0.07, 0, 0], ['espuma da pedra', [0.1, -0.1, -0.1], 0.5, 0.6, 0],
  ] as [string, number[], number, number, number][])('%s: a cor que compõe é a que a água cheia pinta, também no pixel meio coberto', (_, campos, margem, linha, turvo) => {
    for (const irr of [[1, 0.8, 0.5], [0.06, 0.08, 0.14]]) for (const alfa of [1, 0.4]) {
      const certo = direto(campos, margem, linha, turvo, irr), veio = compoe(campos, margem, linha, turvo, irr, alfa);
      certo.forEach((c, i) => expect(Math.abs(veio[i] - c)).toBeLessThan(0.012 + 0.03 * c));
    }
  });

  it('a espuma da margem não tem linha mais fina que o pixel do alvo, que viraria pontilhado', () => {
    const f = ramo(compilar(materialAguaRasa()).fragmentShader, true);
    const linha = new Glsl(`float linha(float dMargem, float nBeira, float uAguaTempo) {
  ${trecho(f, 'float linha = ', '// A8b')}
  return linha + marolaBeira;
}`).funcao('linha') as unknown as (...x: number[]) => number;
    for (const n of [0, 0.5, 1]) for (const t of [0, 1.3, 2.9]) {
      const branco = Array.from({ length: 600 }, (_, i) => linha(i / 1000, n, t) > 0.23);
      // Uma faixa só, a partir da linha d'água.
      expect(branco.filter((x, i) => x !== branco[i - 1])).toEqual([true, false]);
    }
  });

  it('o anel da chuva tem a mesma grossura do começo ao fim: afinando, se quebraria em traços', () => {
    const f = ramo(compilar(materialAguaRasa()).fragmentShader, true);
    const anel = new Glsl(`float anel(float d, float vida) {
  ${trecho(f, 'return clamp(0.42', ';')};
}`).funcao('anel') as unknown as (d: number, vida: number) => number;
    const grosso = (vida: number): number => Array.from({ length: 500 }, (_, i) => anel(i / 1000, vida)).filter((a) => a * 0.55 * 0.9 > 0.23).length;
    for (const vida of [0.1, 0.2, 0.3, 0.4, 0.5]) expect(grosso(vida), String(vida)).toBeGreaterThan(95);
    expect(grosso(0.56)).toBe(0);
    // Só a grade larga: na outra os anéis são menores que o pixel do alvo com a câmera longe.
    expect(f.split('aguaAnelChuva(vAguaXZ').length).toBe(2);
  });

  it('um passo do alvo vale menos de 0,002 u de profundidade nas duas faixas: mais que isso deixa a borda em degraus no fundo quase plano', () => {
    // Em sRGB um passo de 8 bits perto do meio vale 0,006.
    for (const c of [0, 1]) {
      const em = (x: number): number => grava(1, [0, 1, 2].map((i) => (i === c ? x : 0)), 0.5, 0, 0, [1, 1, 1], 1)[c];
      expect(0.006 / ((em(0.01) - em(0)) / 0.01)).toBeLessThan(0.002);
    }
  });

  it('fora da margem a lâmina que compõe não pinta', () => {
    expect(compoe([0.1, -0.1, -0.1], -0.05, 0, 0, [1, 1, 1], 1)[3]).toBe(0);
  });
});

describe('o peixe', () => {
  it('não tem sombra, dorsal nem peitorais, e a cauda se deita', () => {
    const g = geometriaDaAgua(), v = ramo(peixes().vertexShader, true), forma = (sombra: boolean): number[][] => {
      const roda = new Glsl(`vec3 forma(vec3 position, float aParte, float aTom, vec4 aDado) {
  ${trecho(v, 'vec3 p = position;', 'if (peixe) {').replace('vec3 n = normal;', '')}
  return p;
}`);
      return Array.from({ length: g.attributes.position.count }, (_, i) => roda.funcao('forma')([0, 1, 2].map((c) => g.attributes.position.getComponent(i, c)), g.attributes.aParte.getX(i), g.attributes.aTom.getX(i), [sombra ? 1 : 0, 1, 0, 0]) as unknown as number[]);
    };
    expect(forma(true).flat().every((x) => x === 0)).toBe(true);
    const p = forma(false), nadadeira = p.filter((_, i) => g.attributes.aTom.getX(i) > 2.5 && Math.hypot(...p[i]) > 0);
    expect(p.filter((q) => q[0] > 0.4).length).toBeGreaterThan(0);
    expect(nadadeira.length).toBeGreaterThan(0);
    // A cauda começa embaixo do corpo: rente ao fim dele, abria um vão.
    const fimDoCorpo = Math.min(...p.filter((_, i) => g.attributes.aTom.getX(i) < 2.5).map((q) => q[0]));
    expect(Math.max(...nadadeira.map((q) => q[0]))).toBeGreaterThan(fimDoCorpo + 0.1);
    expect(nadadeira.every((q) => q[0] < -0.1 && q[1] < -0.04 && q[1] > -0.1)).toBe(true);
    expect(Math.max(...nadadeira.map((q) => q[2]))).toBeGreaterThan(0.1);
  });

  it('é a água embaixo dele, mais escura e no mesmo tom, com qualquer luz: nem some, nem vira mancha', () => {
    const texto = ramo(peixes().fragmentShader, true);
    expect(texto).not.toContain('#include <fog_fragment>');
    const pinta = new Glsl(`vec4 pinta(vec4 vDado, vec3 uLuz, float uElNoite, vec3 vLuzNoite) {
  ${trecho(texto, 'float alfa;', 'if (alfa < 0.01) discard;')}
  return vec4(cor, alfa);
}`).funcao('pinta') as unknown as (...x: (number | number[])[]) => number[];
    for (const luz of [0.05, 0.4, 1]) for (const noite of [0, 0.5, 1]) for (const agua of [[0.07, 0.4, 0.55], [0.16, 0.2, 0.07], [0.001, 0.009, 0.04]]) {
      const [r, g, b, a] = pinta([0, AGUA_MICRO.alfaPeixe, 0, 0.3], [luz, luz, luz], noite, [luz, luz, luz]);
      const k = [r, g, b].map((c, i) => (c * a + agua[i] * (1 - a)) / agua[i]);
      for (const x of k) {
        expect(x).toBeCloseTo(k[0], 5);
        expect(x).toBeGreaterThan(0.4);
        expect(x).toBeLessThan(0.75);
      }
    }
  });
});

describe('as faixas', () => {
  const faixa = new Glsl(`${BEIRA_VIVA_GLSL}\n${DECLARA_AGUA_PLANA}
vec3 faixa(vec2 vAguaXZ, float vProfAgua) {
  ${trecho(COR_DA_AGUA_PLANA, 'float prof =', '// Água parada')}
  ${trecho(DECLARA_AGUA_PLANA, 'float raso =', 'cor = mix(cor, uPlanaTurva').replaceAll('campos.', 'planaCampos.')}
  return cor;
}`.replace(/fwidth\(\w+\)/g, '0.004'), ['AGUA_PLANA']).por({ uPlanaRasa: [1, 0, 0], uPlanaMeio: [0, 1, 0], uPlanaFunda: [0, 0, 1] }).funcao('faixa') as unknown as (p: number[], prof: number) => number[];
  const pontos = Array.from({ length: 200 }, (_, i) => [600 + (i % 20) * 0.83, 360 + Math.floor(i / 20) * 1.27]);

  it('a borda entre elas é nítida: quase nenhum ponto fica no meio do caminho', () => {
    let meio = 0, n = 0;
    for (const p of pontos) for (let d = 0.02; d < 0.6; d += 0.02, n++) if (Math.max(...faixa(p, d)) < 0.99) meio++;
    expect(meio / n).toBeLessThan(0.05);
  });

  it('raso, médio e fundo pela profundidade, com a borda da funda variando de lugar para lugar', () => {
    const fundos = (d: number): number => pontos.filter((p) => faixa(p, d)[2] > 0.5).length / pontos.length;
    expect(pontos.every((p) => faixa(p, 0.03)[0] > 0.99)).toBe(true);
    expect(fundos(0.15)).toBe(0);
    // A ondinha sozinha só leva a borda 0,05 para cada lado: além disso, é o ruído largo.
    expect(fundos(0.22)).toBeGreaterThan(0);
    expect(fundos(0.38)).toBeLessThan(1);
    expect(fundos(0.3)).toBeGreaterThan(0.2);
    expect(fundos(0.3)).toBeLessThan(0.8);
    expect(fundos(0.45)).toBe(1);
  });
});

it('as três faixas são quase a mesma cor (operador): distância de 3 a 8 no Lab', () => {
  const lab = (hex: string): number[] => {
    const { r, g, b } = new THREE.Color(hex), f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const { aguaRasa, aguaMeio, aguaFunda } = lerEstilo(estiloJson).artistico, [r, m, f] = [aguaRasa, aguaMeio, aguaFunda].map(lab);
  for (const [a, b] of [[r, m], [m, f]]) {
    const d = Math.hypot(...a.map((x, i) => x - b[i]));
    expect(d).toBeGreaterThan(3);
    expect(d).toBeLessThan(8);
  }
});

it('as cores vêm do estilo, e a inválida cai no padrão', () => {
  configurarAguaPlana(lerEstilo({ artistico: { agua_rasa: '#112233', agua_funda: 'azul' } }).artistico);
  expect(uniformsAguaPlana.uPlanaRasa.value.getHexString()).toBe('112233');
  expect(`#${uniformsAguaPlana.uPlanaFunda.value.getHexString()}`).toBe(ESTILO_PADRAO.artistico.aguaFunda);
});
