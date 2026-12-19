/**
 * AC16 — chaves de medição da água (`agua_medicao`). No padrão, o fragmento
 * da lâmina leva os mesmos trechos de antes (os defines recolocam cada um) e
 * a chave de programa não muda; cada chave tira (ou troca) só o seu trecho, e
 * a troca recompila no próximo desenho. As etapas novas do TESTE DE GPU
 * existem só no perfil que desenha a parte medida.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { atualizarFluidezAgua, configurarQualidadeAgua, copiarFundoAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';
import { CAUSTICA_LADO, definesDaAgua, estadoChavesDaAgua, pixelsCaustica, texturaDaCaustica } from '../src/agua_medicao';
import { OTIM } from '../src/otim';
import { PERFIS } from '../src/qualidade';
import { etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

function compilar(mat: THREE.Material): Shader {
  const sh: Shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
}
const quadro = (mat: THREE.Material): void =>
  mat.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);

/** O fragmento com os #if resolvidos pelos defines do começo (só os nossos). */
function resolver(frag: string): string {
  const defs = new Set([...frag.matchAll(/^#define (AGUA_[A-Z0-9_]+)$/gm)].map((m) => m[1]).filter((d) => /CAUSTICA|REF_DESFOQUE|SEM_RAIO/.test(d)));
  const nossos = /AGUA_CAUSTICA|AGUA_REF_DESFOQUE|AGUA_SEM_RAIO/;
  const saida: string[] = [];
  const pilha: { nosso: boolean; vale: boolean; ja: boolean }[] = [];
  const ativo = (): boolean => pilha.every((p) => !p.nosso || p.vale);
  const avaliar = (cond: string): boolean =>
    cond.split('||').some((parte) => {
      const m = /defined\((\w+)\)/.exec(parte) ?? /^\s*(\w+)\s*$/.exec(parte);
      return !!m && defs.has(m[1]);
    });
  for (const linha of frag.split('\n')) {
    const t = linha.trim();
    let m: RegExpExecArray | null;
    if ((m = /^#ifdef (\w+)/.exec(t)) || (m = /^#if (.+)/.exec(t))) {
      const cond = m[1];
      const nosso = nossos.test(cond);
      const vale = nosso ? avaliar(t.startsWith('#ifdef') ? cond : cond) : true;
      pilha.push({ nosso, vale, ja: vale });
      if (!nosso) saida.push(linha);
      continue;
    }
    if ((m = /^#elif (.+)/.exec(t))) {
      const p = pilha[pilha.length - 1];
      if (p.nosso) {
        p.vale = !p.ja && avaliar(m[1]);
        p.ja ||= p.vale;
        continue;
      }
    }
    if (t === '#else') {
      const p = pilha[pilha.length - 1];
      if (p.nosso) {
        p.vale = !p.ja;
        p.ja = true;
        continue;
      }
    }
    if (t === '#endif') {
      const p = pilha.pop();
      if (p?.nosso) continue;
    }
    if (ativo()) saida.push(linha);
  }
  return saida.join('\n');
}

afterEach(() => {
  OTIM.aguaCausticasNoShader = true;
  OTIM.aguaCausticaNova = false;
  OTIM.aguaReflexoDesfoque = true;
  OTIM.aguaPocasComRaio = true;
});

describe('AC16 — chaves de medição da água', () => {
  it('nascem no padrão de hoje e não mudam a chave de programa', () => {
    expect([OTIM.aguaCausticasNoShader, OTIM.aguaCausticaNova, OTIM.aguaReflexoDesfoque]).toEqual([true, false, true]);
    expect(estadoChavesDaAgua()).toBe('');
    expect(definesDaAgua()).toBe('#define AGUA_CAUSTICA_RUIDO\n#define AGUA_REF_DESFOQUE\n');
    const m = materialAguaRasa(undefined, { contorno: true, fixa: true });
    expect(m.customProgramCacheKey()).not.toContain('ac16');
  });

  it('no padrão, o fragmento resolvido tem os trechos de antes (o ANTIGO, a cáustica de ruído, o desfoque)', () => {
    const f = resolver(compilar(materialAguaRasa(undefined, { contorno: true })).fragmentShader);
    expect(f).toContain('// ANTIGO: o círculo (x, z, raio)');
    for (const fora of ['rB45', 'uAguaR8', 'aguaObstaculoB45', 'aguaEsteiraV', 'aguaFervuraB45', 'uAguaCriaV', 'AGUA_R8_B45']) expect(f).not.toContain(fora);
    expect(f).toContain('float c2 = aguaRuido(pc * 1.37');
    expect(f).toContain('float causticaRede = 1.0 - smoothstep(0.0, 0.1, abs(c1 - c2));');
    expect(f).toContain('if (uAguaRefRefino > 3.0 && raioPx > 0.75) {');
    expect(f).not.toContain('tAguaCaustica');
    expect(f).not.toContain('if (false) {');
  });

  it('sem cáusticas, cáustica nova e sem desfoque trocam só o seu trecho', () => {
    OTIM.aguaCausticasNoShader = false;
    let f = resolver(compilar(materialAguaRasa(undefined, { contorno: true })).fragmentShader);
    expect(f).toContain('float causticaRede = 0.0;');
    expect(f).not.toContain('float c1 = aguaRuido(pc');
    OTIM.aguaCausticaNova = true;
    f = resolver(compilar(materialAguaRasa(undefined, { contorno: true })).fragmentShader);
    expect(f).toContain('uniform sampler2D tAguaCaustica;');
    expect(f).toContain('float causticaRede = min(1.0, min(k1, k2) * 1.5);');
    OTIM.aguaReflexoDesfoque = false;
    f = resolver(compilar(materialAguaRasa(undefined, { contorno: true })).fragmentShader);
    expect(f).toContain('if (false) {');
    expect(f).not.toContain('if (uAguaRefRefino > 3.0 && raioPx > 0.75) {');
    expect(estadoChavesDaAgua()).toBe('|ac16:cn-');
  });

  it('poças só com o céu: só a lâmina das poças perde o raio; a de lagos e rios fica', () => {
    expect(resolver(compilar(materialAguaRasa(undefined, { contorno: true })).fragmentShader)).toContain('if (uAguaRefPassos > 0.5) {');
    OTIM.aguaPocasComRaio = false;
    const poca = materialAguaRasa(undefined, { contorno: true });
    const fixa = materialAguaRasa(undefined, { contorno: true, fixa: true });
    expect(resolver(compilar(poca).fragmentShader)).not.toContain('if (uAguaRefPassos > 0.5) {');
    expect(resolver(compilar(fixa).fragmentShader)).toContain('if (uAguaRefPassos > 0.5) {');
    expect(poca.customProgramCacheKey()).toContain('|ac16:');
    expect(fixa.customProgramCacheKey()).not.toContain('ac16');
  });

  it('trocar a chave recompila no próximo desenho e a chave de programa acompanha', () => {
    const m = materialAguaRasa(undefined, { contorno: true });
    const v0 = m.version;
    quadro(m);
    expect(m.version).toBe(v0);
    OTIM.aguaCausticaNova = true;
    quadro(m);
    expect(m.version).toBe(v0 + 1);
    expect(m.customProgramCacheKey()).toContain('|ac16:');
    OTIM.aguaCausticaNova = false;
    quadro(m);
    expect(m.version).toBe(v0 + 2);
    expect(m.customProgramCacheKey()).not.toContain('ac16');
  });

  it('a rede da cáustica nova repete sem emenda e tem linhas claras finas', () => {
    const px = pixelsCaustica();
    expect(px).toHaveLength(CAUSTICA_LADO * CAUSTICA_LADO);
    expect(pixelsCaustica()).toEqual(px);
    const n = CAUSTICA_LADO;
    // Emenda: a borda de um lado e a do outro diferem como vizinhos quaisquer.
    let emenda = 0, dentro = 0;
    for (let y = 0; y < n; y++) {
      emenda += Math.abs(px[y * n] - px[y * n + n - 1]);
      dentro += Math.abs(px[y * n + n / 2] - px[y * n + n / 2 - 1]);
    }
    expect(emenda).toBeLessThan(dentro * 2 + n * 4);
    // Linhas finas: pouca área clara, quase toda a área escura.
    const claros = [...px].filter((v) => v > 160).length / px.length;
    const escuros = [...px].filter((v) => v < 60).length / px.length;
    expect(claros).toBeGreaterThan(0.03);
    expect(claros).toBeLessThan(0.3);
    expect(escuros).toBeGreaterThan(0.4);
    const t = texturaDaCaustica();
    expect(t.wrapS).toBe(THREE.RepeatWrapping);
    expect(t.generateMipmaps).toBe(true);
  });

  it('AC17: as etapas da água seguem o perfil, as escolhas e a chuva (as que não mediam nada saíram)', () => {
    let cena = new THREE.Scene();
    const ctx = (perfil: (typeof PERFIS)[keyof typeof PERFIS]): ContextoTesteGpu => ({
      pipeline: { dpr: 1 } as never,
      cena,
      camera: () => new THREE.OrthographicCamera(),
      sol: () => null,
      lobo: () => null,
      perfil: () => perfil,
      prepararQuadro: () => {},
      invalidarSombra: () => {},
      estavel: () => true,
      aoTerminar: () => {},
      dadosRegistro: () => ({}),
    });
    const daAgua = (ids: string[]): string[] => ids.filter((id) => id.startsWith('agua-') && id !== 'agua-luz');
    const ids = (p: (typeof PERFIS)[keyof typeof PERFIS]): string[] => {
      try {
        return daAgua(etapasDoJogo(ctx(p)).map((e) => e.id));
      } catch {
        return [];
      }
    };
    // Céu limpo, sem poças: o reflexo e a cáustica nova.
    expect(ids(PERFIS.alta)).toEqual(['agua-reflexo-ceu', 'agua-caustica-nova']);
    expect(ids(PERFIS.media)).toEqual(['agua-caustica-nova']);
    expect(ids(PERFIS.baixa)).toEqual([]);
    // Chovendo, com a lâmina das poças na tela: as das poças entram.
    const pocas = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    pocas.name = 'pocas_relevo';
    cena = new THREE.Scene();
    cena.add(pocas);
    atualizarFluidezAgua({ chuva: 1, criatura: null, obstaculos: [] });
    expect(ids(PERFIS.alta)).toEqual(['agua-sem-pocas', 'agua-pocas-so-ceu', 'agua-reflexo-ceu', 'agua-caustica-nova']);
    expect(ids(PERFIS.media)).toEqual(['agua-sem-pocas', 'agua-caustica-nova']);
    // A escolha em TESTES DA VERSÃO tira a etapa que já é ela.
    OTIM.aguaCausticaNova = true;
    expect(ids(PERFIS.alta)).toEqual(['agua-sem-pocas', 'agua-pocas-so-ceu', 'agua-reflexo-ceu']);
    OTIM.aguaCausticaNova = false;
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [] });
    for (const fora of ['agua-sem-refracao', 'agua-sem-causticas', 'agua-reflexo-sem-desfoque', 'agua-reflexo-16-passos', 'agua-sem-r8-b45', 'agua-chuva-1-camada'])
      expect(etapasDoJogo(ctx(PERFIS.alta)).map((e) => e.id)).not.toContain(fora);
  });

  it('ANÉIS DE CHUVA: as grades do perfil vão direto ao uniform (2 no ALTA, 1 no MÉDIA), também a cada lâmina desenhada', () => {
    const sh = compilar(materialAguaRasa(undefined, { contorno: true }));
    configurarQualidadeAgua(true, true, 'cheio', PERFIS.alta.fluidezAgua);
    copiarFundoAgua({ getRenderTarget: () => null } as never);
    expect(sh.uniforms.uAguaChuvaCamadas.value).toBe(2);
    configurarQualidadeAgua(false, true, 'ceu', PERFIS.media.fluidezAgua);
    copiarFundoAgua({ getRenderTarget: () => null } as never);
    expect(sh.uniforms.uAguaChuvaCamadas.value).toBe(1);
    configurarQualidadeAgua(true, true, 'cheio');
    expect(sh.uniforms.uAguaChuvaCamadas.value).toBe(2);
    expect(TESTES_LIGA_DESLIGA.map((t) => t.botao)).not.toContain('testeAneisChuva');
  });
});
