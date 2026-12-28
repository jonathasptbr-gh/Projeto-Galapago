/** AE2 — a água plana do ARTÍSTICO: a chave nos materiais, o risco no rumo da corrente e o NATURAL intocado. */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { configurarAguaPlana, definirAguaPlana, pixelsDoRisco, RISCO_LADO, uniformsAguaPlana } from '../src/agua_plana';
import { aguaMenor, prepararAguaMenor } from '../src/agua_menor';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { ESTILO_PADRAO, lerEstilo } from '../src/estilo';
import { QuedasView } from '../src/quedas_view';
import { compilar } from './apoio/shader';

afterEach(() => {
  aguaMenor.escolha = 0;
  prepararAguaMenor(720, 1280, false);
  definirAguaPlana(false);
});

/** O texto como o compilador o vê: só os ramos da chave que valem (o resto das chaves fica). */
function ramo(fonte: string, plana: boolean): string {
  const pilha: (boolean | null)[] = [];
  return fonte.split('\n').filter((l) => {
    const t = l.trim();
    if (/^#if/.test(t)) {
      const nossa = t === '#ifdef AGUA_PLANA';
      pilha.push(nossa ? plana : null);
      if (nossa) return false;
    } else if (/^#else/.test(t) && pilha.at(-1) !== null) {
      pilha[pilha.length - 1] = !pilha.at(-1);
      return false;
    } else if (/^#endif/.test(t) && pilha.pop() !== null) return false;
    return !pilha.includes(false);
  }).join('\n');
}
const quedas = (): THREE.Material => new QuedasView(new THREE.Scene()).agua.material;

describe('a chave', () => {
  it.each([['lâmina', () => materialAguaRasa()], ['queda', quedas]])('%s: troca com o modo, pede programa só quando muda, e quem nasce depois já vem certo', (_, criar) => {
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

  it('a gêmea do alvo menor, que é só do NATURAL, nunca a leva', () => {
    const copiar = THREE.MeshLambertMaterial.prototype.copy, gemeas: THREE.Material[] = [];
    THREE.MeshLambertMaterial.prototype.copy = function (m) { gemeas.push(this); return copiar.call(this, m); };
    try {
      definirAguaPlana(true);
      materialAguaRasa(undefined, { fixa: true });
    } finally { THREE.MeshLambertMaterial.prototype.copy = copiar; }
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
    expect(cor).toContain('planaLuz(cor, irr, espuma)');
    expect(cor).not.toMatch(/tAguaFundo|tAguaCaustica|tEspelho|aguaReflexoAstro/);
    const risco = f.slice(f.indexOf('float planaRisco('), f.indexOf('vec3 outgoingLight ='));
    expect(risco.match(/planaLe\(p/g)).toHaveLength(4);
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

  it('o eixo comprido da textura é a corrente do ponto, e ele anda rio abaixo', () => {
    const f = compilar(materialAguaRasa()).fragmentShader;
    // x da textura = ao longo do rumo, menos o que a água já andou; o rumo é o ângulo da corrente.
    expect(f).toContain('vec2(dot(q, d) - anda, dot(q, vec2(-d.y, d.x)))');
    expect(f).toContain('atan(d.y, d.x)');
    expect(f).toContain('planaRisco(vAguaXZ, vFluxoAgua.xy / rumo, corrente');
  });
});

it('as cores vêm do estilo, e a inválida cai no padrão', () => {
  configurarAguaPlana(lerEstilo({ artistico: { agua_rasa: '#112233', agua_funda: 'azul' } }).artistico);
  expect(uniformsAguaPlana.uPlanaRasa.value.getHexString()).toBe('112233');
  expect(`#${uniformsAguaPlana.uPlanaFunda.value.getHexString()}`).toBe(ESTILO_PADRAO.artistico.aguaFunda);
});
