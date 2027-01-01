import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  configurarEstiloAgua, configurarQualidadeAgua, copiarFundoAgua, ligarFundoAgua, materialAguaRasa, NOME_NEVOA_DA_QUEDA,
} from '../src/agua_relevo_view';
import { ESTILO_PADRAO } from '../src/estilo';
import { comSombraDeNuvens, criarNuvens } from '../src/nuvens';
import { Ceu } from '../src/ceu_view';
import type { World } from '../src/world';
import { Tempo } from '../src/sim/tempo';
import type { EstadoClima } from '../src/sim/clima';
import calendario from '../../dados/calendario.json';
import { PALETA_AGUA_INTERIOR } from '../src/terreno_relevo_view';
import { compilar } from './apoio/shader';

/**
 * ÁGUA E CÉU (E6). Sem GPU: o patch roda sobre o fonte real do Lambert e
 * confere âncoras e ligação de uniforms (sem recompilar). A imagem e o FPS
 * não são provados aqui.
 */

describe('estilo pintado — água e céu', () => {
  it('a água usa a paleta dos dados e a mesma em todos os materiais', () => {
    const s = compilar(materialAguaRasa());
    expect(s.fragmentShader).toContain('mix(aguaAqui[0], aguaAqui[1], profCor)');
    expect(s.fragmentShader).toContain('fresnelRef * aguaEspelha.x');
    expect(s.fragmentShader).not.toContain('uAguaEstilo');
    configurarEstiloAgua(ESTILO_PADRAO.agua);
    const u = s.uniforms;
    expect((u.uAguaRasa.value as THREE.Color).getHexString()).toBe(ESTILO_PADRAO.agua.rasa.slice(1));
    expect((u.uAguaFunda.value as THREE.Color).getHexString()).toBe(ESTILO_PADRAO.agua.funda.slice(1));
    expect((u.uAguaEspuma.value as THREE.Color).getHexString()).toBe(ESTILO_PADRAO.agua.espuma.slice(1));
    expect(u.uAguaEspumaForca.value).toBe(ESTILO_PADRAO.agua.espumaForca);
    expect(u.uAguaReflexo.value).toBe(ESTILO_PADRAO.agua.reflexo);
    // Um material novo divide os MESMOS uniforms (rio, lago e poças).
    expect(compilar(materialAguaRasa()).uniforms.uAguaRasa).toBe(u.uAguaRasa);
  });

  it('cada malha recupera a profundidade pela própria reta antiga (lago ≠ poça)', () => {
    const poca = compilar(materialAguaRasa()).uniforms;
    const lago = compilar(materialAguaRasa(PALETA_AGUA_INTERIOR)).uniforms;
    expect(lago.uAguaRasaAntiga.value).toBe(PALETA_AGUA_INTERIOR[0]);
    expect(lago.uAguaFundaAntiga.value).toBe(PALETA_AGUA_INTERIOR[1]);
    expect((lago.uAguaRasaAntiga.value as THREE.Color).equals(poca.uAguaRasaAntiga.value as THREE.Color)).toBe(false);
    expect(lago.uAguaRasa).toBe(poca.uAguaRasa);
    for (const u of [poca, lago]) {
      const rasa = u.uAguaRasaAntiga.value as THREE.Color;
      const funda = u.uAguaFundaAntiga.value as THREE.Color;
      const eixo = new THREE.Vector3(funda.r - rasa.r, funda.g - rasa.g, funda.b - rasa.b);
      for (const t of [0, 0.3, 0.75, 1]) {
        const c = rasa.clone().lerp(funda, t);
        const d = new THREE.Vector3(c.r - rasa.r, c.g - rasa.g, c.b - rasa.b);
        expect(d.dot(eixo) / eixo.lengthSq()).toBeCloseTo(t, 5);
      }
    }
  });

  it('lago com leito, absorção por canal, refração e cáusticas por perfil', () => {
    const s = compilar(materialAguaRasa(PALETA_AGUA_INTERIOR));
    expect(s.vertexShader).toContain('vProfAgua = profAgua;');
    // A6: no pântano a absorção mistura para a turva pela turbidez do vértice.
    expect(s.fragmentShader).toContain('vec3 absorve = mix(aguaAqui[2], uAguaAbsorcaoTurva, turvo) / ');
    expect(s.fragmentShader).toContain('vec3 transm = exp(-absorve * (profAgua + fundaAMais));');
    // O desvio só vale onde o alfa da cena marca leito (aqui e no ponto desviado):
    // o lobo e os troncos não são puxados para a água ao lado.
    expect(s.fragmentShader).toContain('aguaAtras(tAguaFundo, uAguaTela, uvFundo, desvio)');
    const u = s.uniforms;
    configurarEstiloAgua(ESTILO_PADRAO.agua);
    expect((u.uAguaAbsorcao.value as THREE.Vector3).toArray()).toEqual(ESTILO_PADRAO.agua.absorcao);
    configurarQualidadeAgua(false, false);
    expect(u.uAguaCausticas.value).toBe(0);
    expect(u.uAguaRefracao.value).toBe(0);
    configurarQualidadeAgua(true, true);
    expect(u.uAguaCausticas.value).toBe(ESTILO_PADRAO.agua.causticas);

    // A cópia da cena: uma vez por quadro, só no alvo do mesmo tamanho.
    const fundo = { textura: new THREE.FramebufferTexture(8, 4), copiado: false };
    ligarFundoAgua(fundo);
    let copias = 0;
    let alvo: { width: number; height: number } | null = { width: 8, height: 4 };
    const renderer = {
      getRenderTarget: () => alvo,
      copyFramebufferToTexture: () => { copias++; },
    } as unknown as THREE.WebGLRenderer;
    copiarFundoAgua(renderer);
    copiarFundoAgua(renderer);
    expect(copias).toBe(1);
    expect(u.uAguaRefracao.value).toBe(1);
    expect(u.tAguaFundo.value).toBe(fundo.textura);
    alvo = { width: 16, height: 4 };
    copiarFundoAgua(renderer);
    expect(u.uAguaRefracao.value).toBe(0);
    // Sem refração: nada é copiado.
    configurarQualidadeAgua(false, true, 'ceu');
    alvo = { width: 8, height: 4 };
    fundo.copiado = false;
    copiarFundoAgua(renderer);
    expect(copias).toBe(1);
    ligarFundoAgua(null);
    configurarQualidadeAgua(true, true);
  });

  it('a câmera do shader e a cópia da cena por perfil', () => {
    const lago = materialAguaRasa(PALETA_AGUA_INTERIOR);
    const s = compilar(lago);
    expect(s.fragmentShader).toContain('reflect(-vistaAgua, normalRef)');
    expect(s.fragmentShader).toContain('smoothstep(-0.06, 0.6, dirRef.y)');
    // Vista ortográfica: no lago a direção é a da câmera, não a do ponto.
    expect(s.fragmentShader).toContain('vec3 vistaAgua = uAguaOlho > 0.0 ? normalize(uAguaCamPos - vAguaMundo) : -uAguaCamDir;');
    const u = s.uniforms;
    configurarEstiloAgua(ESTILO_PADRAO.agua);
    expect(u.uAguaRefNitidez.value).toBe(ESTILO_PADRAO.agua.reflexoNitidez);

    // A cor se copia uma vez por quadro, mesmo com várias lâminas; a profundidade, só com a névoa da queda à vista.
    const nevoa = { name: NOME_NEVOA_DA_QUEDA };
    const comNevoa = new THREE.Scene();
    const profundidade = new THREE.DepthTexture(8, 4);
    const alvoProf = new THREE.WebGLRenderTarget(8, 4, { depthTexture: profundidade });
    const fundo = { textura: new THREE.FramebufferTexture(8, 4), profundidade, alvoProf, copiado: false };
    ligarFundoAgua(fundo);
    const depthCena = new THREE.DepthTexture(8, 4);
    const alvo = { width: 8, height: 4, depthTexture: depthCena, samples: 0 };
    const chamadas: string[] = [];
    const renderer = {
      renderLists: { get: () => ({ opaque: [], transparent: [{ object: nevoa }] }) },
      getRenderTarget: () => alvo,
      copyFramebufferToTexture: () => chamadas.push('cor'),
      copyTextureToTexture: (de: unknown, para: unknown) => chamadas.push(de === depthCena && para === profundidade ? 'prof' : 'errado'),
      setRenderTarget: (t: unknown) => chamadas.push(t === alvo ? 'religa' : 'errado'),
    } as unknown as THREE.WebGLRenderer;
    const camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 1, 200);
    camera.position.set(3, 40, 30);
    camera.lookAt(3, 0, 0);
    camera.updateMatrixWorld();
    configurarQualidadeAgua(true, true, 'cena');
    copiarFundoAgua(renderer, undefined, camera);
    copiarFundoAgua(renderer, undefined, camera);
    expect(chamadas).toEqual(['cor']);
    fundo.copiado = false;
    chamadas.length = 0;
    copiarFundoAgua(renderer, comNevoa, camera);
    expect(chamadas).toEqual(['cor', 'prof', 'religa']);
    expect(u.tAguaProf.value).toBe(profundidade);

    // A câmera do shader reproduz a projeção do three: tela (NDC) e profundidade
    // linear (near + d·(far − near)) do mesmo ponto do mundo.
    const p = new THREE.Vector3(5, 0.7, -3);
    const ndc = p.clone().project(camera);
    const rel = p.clone().sub(u.uAguaCamPos.value as THREE.Vector3);
    const meia = u.uAguaMeiaTela.value as THREE.Vector2;
    expect(rel.dot(u.uAguaCamDireita.value as THREE.Vector3) / meia.x).toBeCloseTo(ndc.x, 5);
    expect(rel.dot(u.uAguaCamCima.value as THREE.Vector3) / meia.y).toBeCloseTo(ndc.y, 5);
    const plano = u.uAguaPlano.value as THREE.Vector2;
    expect(plano.x + (ndc.z * 0.5 + 0.5) * (plano.y - plano.x)).toBeCloseTo(rel.dot(u.uAguaCamDir.value as THREE.Vector3), 4);

    // Alvo multiamostrado: a profundidade não está resolvida no meio do quadro.
    fundo.copiado = false;
    chamadas.length = 0;
    (alvo as { samples: number }).samples = 4;
    copiarFundoAgua(renderer, comNevoa, camera);
    expect(chamadas).toEqual(['cor']);
    (alvo as { samples: number }).samples = 0;

    // Uma textura anexada ao alvo atual nunca pode ser entregue ao sampler.
    fundo.profundidade = depthCena;
    fundo.copiado = false;
    chamadas.length = 0;
    copiarFundoAgua(renderer, comNevoa, camera);
    expect(chamadas).toEqual(['cor']);
    fundo.profundidade = profundidade;

    // Só o céu pintado — nada é copiado.
    // A câmera ainda acompanha yaw/zoom no MESMO quadro, sem trocar material.
    const versao = lago.version;
    configurarQualidadeAgua(false, false, 'ceu');
    fundo.copiado = false;
    chamadas.length = 0;
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      for (const zoom of [0.6, 1.8]) {
        camera.position.set(3 + 30 * Math.sin(yaw), 40, 30 * Math.cos(yaw));
        camera.lookAt(3, 0, 0);
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        copiarFundoAgua(renderer, undefined, camera);
        const proj = p.clone().project(camera);
        const relativo = p.clone().sub(u.uAguaCamPos.value as THREE.Vector3);
        expect(relativo.dot(u.uAguaCamDireita.value as THREE.Vector3) / meia.x).toBeCloseTo(proj.x, 5);
        expect(relativo.dot(u.uAguaCamCima.value as THREE.Vector3) / meia.y).toBeCloseTo(proj.y, 5);
      }
    }
    expect(lago.version).toBe(versao);
    expect(chamadas).toEqual([]);
    ligarFundoAgua(null);
    configurarQualidadeAgua(true, true);
    profundidade.dispose();
    alvoProf.dispose();
  });

  it('céu, nuvens e névoa seguem a paleta do estilo; a noite é a do calendário', () => {
    // Só a criação da textura radial pede canvas; nenhuma imagem é renderizada.
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    try {
      const scene = new THREE.Scene();
      const world = {
        sun: new THREE.DirectionalLight(),
        hemi: new THREE.HemisphereLight(),
        sunDir: new THREE.Vector3(),
        waterUniforms: { uLuz: { value: new THREE.Color() } },
      } as unknown as World;
      const ceu = new Ceu(scene, world, calendario, criarNuvens(), ESTILO_PADRAO.luz, ESTILO_PADRAO.ceu);
      const domo = scene.getObjectByName('ceu_domo') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      const u = domo.material.uniforms;
      const versao = domo.material.version;
      const tempo = new Tempo(calendario);
      tempo.pularPara({ hora: 12 });
      const clima: EstadoClima = {
        nuvens: 0, precipitacao: 0, vento: 0.5, neblina: 0, temperatura: 0,
        tipo: 'limpo', rotulo: 'limpo', chuva: 0, neve: 0,
      };
      const atualizar = () => ceu.atualizar(tempo.estado(), clima, new THREE.Vector3());
      atualizar();
      const fog = scene.fog as THREE.Fog;
      expect(fog.color.equals(new THREE.Color(ESTILO_PADRAO.ceu.horizonteDia))).toBe(true);
      const distancias = [fog.near, fog.far];
      // CÂMERA PRÓXIMA: com o véu fechado o domo não se desenha, e volta com a ortográfica.
      ceu.cobrirComVeu(true);
      expect(domo.visible).toBe(false);
      ceu.cobrirComVeu(false);
      expect(domo.visible).toBe(true);
      // CÂMERA PRÓXIMA: a névoa se mede da criatura; a câmera mais longe ou mais perto a leva junto.
      ceu.distanciaFoco = 400;
      atualizar();
      expect([fog.near, fog.far]).toEqual(distancias.map((d) => d + 340));
      ceu.distanciaFoco = 60;
      atualizar();
      expect((scene.background as THREE.Color).equals(fog.color)).toBe(true);
      expect((u.uZenite.value as THREE.Color).equals(new THREE.Color(ESTILO_PADRAO.ceu.zeniteDia))).toBe(true);
      expect([fog.near, fog.far]).toEqual(distancias);
      clima.nuvens = 0.75;
      clima.neblina = 0.8;
      atualizar();
      const nublado = new THREE.Color(ESTILO_PADRAO.ceu.horizonteDia)
        .lerp(new THREE.Color(ESTILO_PADRAO.ceu.nubladoHorizonte), clima.nuvens * 0.65);
      expect(fog.color.equals(nublado)).toBe(true);
      expect(fog.far).toBeLessThan(distancias[1]);
      // A névoa da cena só se vê com névoa no ar; no tempo limpo, a qualquer hora, não muda um tom.
      const noFundo = (): number => THREE.MathUtils.smoothstep(120, fog.near, fog.far);
      expect(noFundo()).toBe(1);
      for (const [nuvens, neblina] of [[0.08, 0.05], [0.03, 0.02], [0.75, 0.115], [0.35, 0.09]]) for (const hora of [0, 6, 12, 18]) {
        tempo.pularPara({ hora });
        Object.assign(clima, { nuvens, neblina });
        atualizar();
        expect(ceu.nevoaAgora).toBe(0);
        expect(noFundo()).toBeLessThan(1 / 255 / 4);
      }
      // No banhado, de manhã cedo, ela entra em alguns segundos mesmo com o tempo limpo; sai ao deixá-lo e chega a zero.
      const passa = (s: number): void => { for (let i = 0; i < s * 10; i++) ceu.atualizar(tempo.estado(), clima, new THREE.Vector3(), 0.1); };
      let comNevoa = 0;
      for (let dia = 0; dia < 20; dia++) {
        tempo.pularPara({ diaDaEstacao: dia, hora: 6 });
        ceu.lama = 1;
        ceu.atualizar(tempo.estado(), clima, new THREE.Vector3(), 0.1);
        expect(ceu.nevoaAgora).toBeLessThan(0.05);
        passa(15);
        if (ceu.nevoaAgora > 0.5 && noFundo() > 0.1) comNevoa++;
        ceu.lama = 0;
        passa(20);
        expect(ceu.nevoaAgora).toBe(0);
      }
      expect(comNevoa).toBeGreaterThan(3);
      expect(comNevoa).toBeLessThan(18);
      tempo.pularPara({ diaDaEstacao: 0, hora: 12 });
      clima.nuvens = 0;
      clima.neblina = 0;
      atualizar();
      expect(fog.color.equals(new THREE.Color(ESTILO_PADRAO.ceu.horizonteDia))).toBe(true);
      expect([fog.near, fog.far]).toEqual(distancias);
      // A paleta noturna do horizonte continua a do calendário.
      tempo.pularPara({ hora: 0 });
      atualizar();
      expect(fog.color.equals(new THREE.Color(calendario.ceu.horizonte_noite))).toBe(true);
      expect(domo.material.version).toBe(versao);
      expect(domo.material.uniforms).toBe(u);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sombra da nuvem: a tinta vem dos uniforms e entra no shader', () => {
    const nuvens = criarNuvens();
    // O padrão do módulo é preto (1 - força × sombra); a cena pinta a tinta azulada.
    expect(nuvens.uNuvemTinta.value.getHex()).toBe(0);
    nuvens.uNuvemTinta.value.set(ESTILO_PADRAO.ceu.nuvemSombra);
    expect(nuvens.uNuvemTinta.value.getHexString()).toBe(ESTILO_PADRAO.ceu.nuvemSombra.slice(1));
    const mat = new THREE.MeshLambertMaterial();
    comSombraDeNuvens(mat, nuvens);
    const s = compilar(mat);
    expect(s.uniforms.uNuvemTinta).toBe(nuvens.uNuvemTinta);
    expect(s.fragmentShader).toContain('mix(vec3(1.0), uNuvemTinta, uNuvemForca * sombraNuvem)');
  });
});
