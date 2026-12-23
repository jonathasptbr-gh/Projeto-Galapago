/**
 * AC16 — chave de medição da água (`agua_medicao`). No padrão, nenhum define
 * entra e a chave de programa não muda; ela tira só o seu trecho, e a troca
 * recompila no próximo desenho. A cáustica é uma só, a de textura. As etapas novas do TESTE DE GPU
 * existem só no perfil que desenha a parte medida.
 */
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { atualizarFluidezAgua, configurarQualidadeAgua, copiarFundoAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';
import { CAUSTICA_LADO, pixelsCaustica, texturaDaCaustica } from '../src/agua_caustica';
import { definesDaAgua, estadoChavesDaAgua } from '../src/agua_medicao';
import { OTIM } from '../src/otim';
import { PERFIS } from '../src/qualidade';
import { etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { compilar, quadro } from './apoio/shader';

/** O fragmento com os #if resolvidos pelos defines do começo (só os nossos). */
function resolver(frag: string): string {
  const defs = new Set([...frag.matchAll(/^#define (AGUA_[A-Z0-9_]+)$/gm)].map((m) => m[1]).filter((d) => /SEM_RAIO/.test(d)));
  const nossos = /AGUA_SEM_RAIO/;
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
  OTIM.aguaPocasComRaio = true;
});

describe('AC16 — chaves de medição da água', () => {
  it('nascem no padrão de hoje e não mudam a chave de programa', () => {
    expect(OTIM.aguaPocasComRaio).toBe(true);
    expect(estadoChavesDaAgua()).toBe('');
    expect(definesDaAgua()).toBe('\n');
    const m = materialAguaRasa(undefined, { fixa: true });
    expect(m.customProgramCacheKey()).not.toContain('ac16');
  });

  it('no padrão, o fragmento resolvido tem os trechos de antes (o ANTIGO, o desfoque) e só a cáustica de textura', () => {
    const f = resolver(compilar(materialAguaRasa()).fragmentShader);
    expect(f).toContain('// ANTIGO: o círculo (x, z, raio)');
    for (const fora of ['rB45', 'uAguaR8', 'aguaObstaculoB45', 'aguaEsteiraV', 'aguaFervuraB45', 'uAguaCriaV', 'AGUA_R8_B45']) expect(f).not.toContain(fora);
    expect(f).toContain('uniform sampler2D tAguaCaustica;');
    expect(f).toContain('float causticaRede = min(1.0, min(k1, k2) * 1.5);');
    expect(f).not.toContain('aguaRuido(pc');
    expect(f).toContain('if (uAguaRefRefino > 3.0 && raioPx > 0.75) {');
    expect(f).not.toContain('if (false) {');
  });

  it('a textura da cáustica chega ao shader das duas lâminas (a das poças e a de lagos e rios)', () => {
    for (const m of [materialAguaRasa(), materialAguaRasa(undefined, { fixa: true })]) {
      const sh = compilar(m);
      expect(sh.uniforms.tAguaCaustica.value).toBe(texturaDaCaustica());
      expect(sh.fragmentShader).not.toContain('AGUA_CAUSTICA');
    }
  });

  it('poças só com o céu: só a lâmina das poças perde o raio; a de lagos e rios fica', () => {
    expect(resolver(compilar(materialAguaRasa()).fragmentShader)).toContain('if (uAguaRefPassos > 0.5) {');
    OTIM.aguaPocasComRaio = false;
    const poca = materialAguaRasa();
    const fixa = materialAguaRasa(undefined, { fixa: true });
    expect(resolver(compilar(poca).fragmentShader)).not.toContain('if (uAguaRefPassos > 0.5) {');
    expect(resolver(compilar(fixa).fragmentShader)).toContain('if (uAguaRefPassos > 0.5) {');
    expect(poca.customProgramCacheKey()).toContain('|ac16:');
    expect(fixa.customProgramCacheKey()).not.toContain('ac16');
  });

  it('trocar a chave recompila no próximo desenho e a chave de programa acompanha', () => {
    const m = materialAguaRasa();
    const v0 = m.version;
    quadro(m);
    expect(m.version).toBe(v0);
    OTIM.aguaPocasComRaio = false;
    quadro(m);
    expect(m.version).toBe(v0 + 1);
    expect(m.customProgramCacheKey()).toContain('|ac16:');
    OTIM.aguaPocasComRaio = true;
    quadro(m);
    expect(m.version).toBe(v0 + 2);
    expect(m.customProgramCacheKey()).not.toContain('ac16');
  });

  it('a rede da cáustica repete sem emenda e tem linhas claras finas', () => {
    const px = pixelsCaustica();
    expect(px).toHaveLength(CAUSTICA_LADO * CAUSTICA_LADO);
    expect(pixelsCaustica()).toEqual(px);
    // A rede aprovada, pixel a pixel (muda só com o operador vendo a água).
    expect(createHash('sha256').update(px).digest('hex').slice(0, 16)).toBe('effe05284a36f4ed');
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
    expect(t.version).toBeGreaterThan(0); // sem `needsUpdate` ela não sobe à GPU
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
    // Céu limpo, sem poças: o reflexo.
    expect(ids(PERFIS.alta)).toEqual(['agua-reflexo-ceu']);
    expect(ids(PERFIS.media)).toEqual([]);
    expect(ids(PERFIS.baixa)).toEqual([]);
    // Chovendo, com a lâmina das poças na tela: as das poças entram.
    const pocas = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    pocas.name = 'pocas_relevo';
    cena = new THREE.Scene();
    cena.add(pocas);
    atualizarFluidezAgua({ chuva: 1, criatura: null, obstaculos: [] });
    expect(ids(PERFIS.alta)).toEqual(['agua-sem-pocas', 'agua-pocas-so-ceu', 'agua-reflexo-ceu', 'agua-poca-na-grama']);
    expect(ids(PERFIS.media)).toEqual(['agua-sem-pocas', 'agua-poca-na-grama']);
    // Com pedra na água perto dela, a das opções da correnteza.
    atualizarFluidezAgua({ chuva: 1, criatura: null, obstaculos: [{ x: 0, z: 0, raio: 0.3 }] });
    expect(ids(PERFIS.media)).toEqual(['agua-sem-pocas', 'agua-correnteza', 'agua-poca-na-grama']);
    // O jogo está parado no teste: a etapa troca a opção e reenvia o que ela lê, na ida e na volta; já ligada, ela a desliga.
    for (const [id, chaves] of [['agua-correnteza', ['aguaEspumaPedra', 'aguaRastroV']], ['agua-poca-na-grama', ['pocaNaGrama']]] as const) {
      for (const ligada of [false, true]) {
        for (const c of chaves) OTIM[c] = ligada;
        const lidas: boolean[] = [];
        const e = etapasDoJogo({ ...ctx(PERFIS.alta), reenviarAgua: () => void lidas.push(chaves.every((c) => OTIM[c] === !ligada)) }).find((x) => x.id === id)!;
        expect(e.rotulo).toContain(ligada ? ': sem ' : ': com ');
        e.aplicar()();
        expect(lidas).toEqual([true, false]);
        for (const c of chaves) { expect(OTIM[c]).toBe(ligada); OTIM[c] = false; }
      }
    }
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [] });
    for (const fora of ['agua-sem-refracao', 'agua-sem-causticas', 'agua-reflexo-sem-desfoque', 'agua-reflexo-16-passos', 'agua-sem-r8-b45', 'agua-chuva-1-camada', 'agua-caustica-nova'])
      expect(etapasDoJogo(ctx(PERFIS.alta)).map((e) => e.id)).not.toContain(fora);
  });

  it('ANÉIS DE CHUVA: as grades do perfil vão direto ao uniform (2 no ALTA, 1 no MÉDIA), também a cada lâmina desenhada', () => {
    const sh = compilar(materialAguaRasa());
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
