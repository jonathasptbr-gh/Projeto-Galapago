import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEITURA_PADRAO } from '../src/estilo_imagem';
import { fragmentoAquarela, fragmentoXbr } from '../src/estilo2';
import { ESTILO2_LIGADO, PINTADO_CHAO, PINTADO_CHAO_ANCORA, trocarUma } from '../src/estilo2_glsl';
import {
  ENCOLHE,
  ESCALA_AQUARELA,
  ESTILOS2,
  PINTADO,
  cartaoFica,
  estilo2DaUrl,
  papelAquarela,
  partesEstilo2,
  raioDaUrl,
} from '../src/sim/estilo2';

describe('estudo ESTILO2: parâmetro do endereço', () => {
  it('sem ?estilo2= o estudo fica desligado (nada compila)', () => {
    expect(estilo2DaUrl('')).toBeNull();
    expect(estilo2DaUrl('?semente=42&debug=1')).toBeNull();
    // Nos testes não há `location`: desligado.
    expect(ESTILO2_LIGADO).toBe(false);
  });

  it('cada nome conhecido volta igual; desconhecido liga o estudo no Normal', () => {
    for (const n of ESTILOS2) expect(estilo2DaUrl(`?estilo2=${n}`)).toBe(n);
    expect(estilo2DaUrl('?estilo2=')).toBe('normal');
    expect(estilo2DaUrl('?estilo2=pixel9')).toBe('normal');
  });

  it('partes: xbr é o pixel; aquarela e chão combinam', () => {
    expect(partesEstilo2('normal')).toEqual({ pixel: false, aquarela: false, chao: false });
    expect(partesEstilo2('xbr')).toEqual({ pixel: true, aquarela: false, chao: false });
    expect(partesEstilo2('aquarela')).toEqual({ pixel: false, aquarela: true, chao: false });
    expect(partesEstilo2('chao')).toEqual({ pixel: false, aquarela: false, chao: true });
    expect(partesEstilo2('aquarelachao')).toEqual({ pixel: false, aquarela: true, chao: true });
    expect(ESCALA_AQUARELA).toBe(50);
  });

  it('raio do chão pintado: padrão, pedido e limites', () => {
    expect(raioDaUrl('')).toEqual({ raio: PINTADO.raio, borda: PINTADO.borda });
    expect(raioDaUrl('?raio=8')).toEqual({ raio: 8, borda: PINTADO.borda });
    expect(raioDaUrl('?raio=0.2').raio).toBe(0.5);
    expect(raioDaUrl('?raio=0.2').borda).toBe(0.5);
    expect(raioDaUrl('?raio=999').raio).toBe(30);
    expect(raioDaUrl('?raio=abc').raio).toBe(PINTADO.raio);
  });
});

describe('estudo ESTILO2: quais cartões ficam', () => {
  const { raio, borda } = PINTADO;

  it('perto do lobo fica inteiro; longe some; o capim alto fica sempre', () => {
    for (const sorte of [0, 0.5, 1]) {
      expect(cartaoFica(0, 0, raio, borda, sorte)).toBe(1);
      expect(cartaoFica(0, raio + borda + 0.01, raio, borda, sorte)).toBe(0);
      expect(cartaoFica(1, 100, raio, borda, sorte)).toBe(1);
      expect(cartaoFica(0.4, 100, raio, borda, sorte)).toBeCloseTo(0.4, 9);
    }
  });

  it('cada tufo tem o seu raio na borda (a borda rareia, não é um círculo)', () => {
    const d = raio;
    // Com o mesmo `d`, o tufo de sorte baixa já sumiu e o de sorte alta está inteiro.
    expect(cartaoFica(0, d, raio, borda, 0)).toBe(0);
    expect(cartaoFica(0, d, raio, borda, 1)).toBe(1);
    // Encolhe sem degrau em ENCOLHE u depois do raio do tufo.
    const r = raio;
    const meio = cartaoFica(0, r - ENCOLHE / 2, raio, borda, 0.5);
    expect(meio).toBeGreaterThan(0.2);
    expect(meio).toBeLessThan(0.8);
  });

  it('não cresce ao se afastar do lobo', () => {
    for (const sorte of [0.1, 0.6, 0.93]) {
      let antes = 2;
      for (let d = 0; d < 10; d += 0.05) {
        const f = cartaoFica(0, d, raio, borda, sorte);
        expect(f).toBeLessThanOrEqual(antes + 1e-12);
        antes = f;
      }
    }
  });
});

describe('estudo ESTILO2: papel da aquarela', () => {
  const lado = 64;
  const p = papelAquarela(lado);

  it('determinístico e do tamanho certo', () => {
    expect(p.length).toBe(lado * lado * 4);
    expect(papelAquarela(lado)).toEqual(p);
    expect(papelAquarela(lado, 7)).not.toEqual(p);
  });

  it('relevo usa a faixa inteira; os canais lentos e a luz ficam em volta do meio', () => {
    let min = 255, max = 0;
    const soma = [0, 0, 0, 0];
    for (let i = 0; i < lado * lado; i++) {
      min = Math.min(min, p[i * 4]);
      max = Math.max(max, p[i * 4]);
      for (let c = 0; c < 4; c++) soma[c] += p[i * 4 + c];
    }
    expect(min).toBe(0);
    expect(max).toBe(255);
    const media = soma.map((s) => s / (lado * lado) / 255);
    for (const c of [1, 2, 3]) {
      expect(media[c]).toBeGreaterThan(0.3);
      expect(media[c]).toBeLessThan(0.7);
    }
  });

  it('emenda no giro da textura (o papel se repete sem costura)', () => {
    const n = 256;
    const q = papelAquarela(n);
    // Canal lento (G): vizinhos pela costura diferem tão pouco quanto vizinhos no meio.
    let costura = 0, meio = 0;
    for (let y = 0; y < n; y++) {
      costura += Math.abs(q[(y * n + n - 1) * 4 + 1] - q[(y * n) * 4 + 1]);
      meio += Math.abs(q[(y * n + 127) * 4 + 1] - q[(y * n + 128) * 4 + 1]);
    }
    expect(costura / n).toBeLessThan(meio / n + 2);
  });
});

describe('estudo ESTILO2: trechos de shader', () => {
  const render = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
  const base = `varying vec2 vUv;\nconst vec3 LUMA = vec3(1.0);\nvoid main(){ ${LEITURA_PADRAO}\n  gl_FragColor = vec4(srgb, 1.0);\n}`;

  it('as âncoras do passe final existem uma vez no render.ts', () => {
    expect(render.split(LEITURA_PADRAO).length - 1).toBe(1);
    expect(render.split('gl_FragColor = vec4(srgb, 1.0);').length - 1).toBe(1);
  });

  it('xBR: troca a leitura pela ampliação e mantém o centro do texel para névoa e feixes', () => {
    const f = fragmentoXbr(base.replace('void main(){', 'void main() {'));
    expect(f).toContain('vec3 col = xbr(texelCont);');
    expect(f).toContain('vec2 vUv = (texelPx + 0.5) / uResolution;');
    expect(f).not.toContain(LEITURA_PADRAO);
  });

  it('aquarela: leitura, pigmento e papel', () => {
    const f = fragmentoAquarela(base);
    expect(f).toContain('uniform sampler2D tPapel;');
    expect(f).toContain('aqBorda');
    expect(f).toContain('srgb - (srgb - srgb * srgb) * (aqD - 1.0)');
    expect(f).not.toContain(LEITURA_PADRAO);
  });

  it('chão pintado: a âncora do chão existe uma vez e a troca a mantém no fim', () => {
    const chao = readFileSync(new URL('../src/chao_view.ts', import.meta.url), 'utf8');
    expect(chao.split(PINTADO_CHAO_ANCORA).length - 1).toBe(1);
    const t = trocarUma(`a ${PINTADO_CHAO_ANCORA} b`, PINTADO_CHAO_ANCORA, PINTADO_CHAO);
    expect(t.trim().endsWith(`${PINTADO_CHAO_ANCORA} b`)).toBe(true);
    expect(() => trocarUma('nada', PINTADO_CHAO_ANCORA, 'x')).toThrow();
  });
});
