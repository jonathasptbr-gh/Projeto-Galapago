/**
 * AC16 — a água no TESTE DE GPU e a cáustica, que é uma só, a de textura. As
 * etapas existem só no perfil e na cena que desenham a parte medida.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { atualizarFluidezAgua, configurarQualidadeAgua, copiarFundoAgua, definirPesoCheia, materialAguaRasa } from '../src/agua_relevo_view';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';
import { CAUSTICA_LADO, pixelsCaustica, texturaDaCaustica } from '../src/agua_caustica';
import { PERFIS } from '../src/qualidade';
import { etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { compilar } from './apoio/shader';

describe('AC16 — a cáustica e as etapas da água', () => {
  it('o fragmento tem o desfoque e só a cáustica de textura', () => {
    const f = compilar(materialAguaRasa(undefined, { fixa: true })).fragmentShader;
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
      chegarPerto: () => () => {},
      invalidarSombra: () => {},
      estavel: () => true,
      aoTerminar: () => {},
      dadosRegistro: () => ({}),
    });
    const sempre = ['agua-luz', 'agua-contato', 'agua-movimento'];
    const daAgua = (ids: string[]): string[] => ids.filter((id) => id.startsWith('agua-') && !sempre.includes(id));
    const ids = (p: (typeof PERFIS)[keyof typeof PERFIS]): string[] => {
      try {
        return daAgua(etapasDoJogo(ctx(p)).map((e) => e.id));
      } catch {
        return [];
      }
    };
    // Sem rio nem lago na cena, ninguém anda o raio: ficam a refração e a cópia da cena.
    expect(ids(PERFIS.alta)).toEqual(['agua-sem-refracao', 'agua-copia', 'agua-espelho', 'agua-espelho-refeito']);
    const riscos = ['agua-riscos-textura', 'agua-sem-riscos'];
    // Céu limpo, com um lago: entram também o reflexo e o passe do raio.
    const lago = new THREE.Mesh(new THREE.BufferGeometry(), materialAguaRasa(undefined, { fixa: true }));
    cena.add(lago);
    expect(ids(PERFIS.alta)).toEqual(['agua-reflexo-ceu', 'agua-sem-refracao', 'agua-copia', 'agua-raio', 'agua-espelho', 'agua-espelho-refeito', ...riscos]);
    expect(ids(PERFIS.media)).toEqual(riscos);
    expect(ids(PERFIS.baixa)).toEqual(riscos);
    // Chovendo, com a lâmina das poças na tela: as das poças entram.
    const pocas = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    pocas.name = 'pocas_relevo';
    cena = new THREE.Scene();
    cena.add(pocas, lago);
    atualizarFluidezAgua({ chuva: 1, criatura: null, obstaculos: [] });
    expect(ids(PERFIS.alta)).toEqual(['agua-sem-pocas', 'agua-reflexo-ceu', 'agua-sem-refracao', 'agua-copia', 'agua-raio', 'agua-espelho', 'agua-espelho-refeito', ...riscos]);
    // Na cheia a lâmina da grade cobre o lago, que some: as duas do raio mediriam zero.
    definirPesoCheia(1);
    expect(ids(PERFIS.alta)).toEqual(['agua-sem-pocas', 'agua-sem-refracao', 'agua-copia', 'agua-espelho', 'agua-espelho-refeito']);
    definirPesoCheia(0);
    expect(ids(PERFIS.alta)).toContain('agua-raio');
    expect(ids(PERFIS.media)).toEqual(['agua-sem-pocas', ...riscos]);
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [] });
    for (const fora of ['agua-sem-causticas', 'agua-reflexo-sem-desfoque', 'agua-reflexo-16-passos', 'agua-sem-r8-b45', 'agua-chuva-1-camada', 'agua-caustica-nova', 'agua-poca-na-grama'])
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
