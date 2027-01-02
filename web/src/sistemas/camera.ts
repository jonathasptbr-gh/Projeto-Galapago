/**
 * A CÂMERA: segue a criatura, vira para o fim do caminho e fica mais íngreme quando um morro a tapa. Só aqui o `CameraRig`
 * muda; os outros o leem e pedem.
 */
import * as THREE from 'three';
import { gravarPreferencia, lerPreferencia } from '../armazenamento';
import { ateOPlano, raioDoCanto } from '../camera_vista';
import { CameraRig, aproximacao, calmaDoGiro, vistaAMais, vistaDePerto } from '../controls';
import type { Caixa } from '../coordenador_fila';
import type { Ator } from '../corpos/ator';
import { caixaNaTela, desvioNaTela, eixosDoOlhar, parteDaVolta, pontosDoCorpo, type Olhar, type QuadroDoMenu, type TelaDoMenu } from '../enquadrar';
import { naJanela } from '../sim/altura_da_rota';
import { AlturaNaVista, NO_TETO, cresceNoTeto } from '../sim/altura_na_vista';
import {
  ADIANTO_CAMINHO, CameraAuto, FRENTE_MAX, FRENTE_TRECHO, FrenteDaCorrida, PitchSemOclusaoMemo, SEM_OCLUSAO_MONTANHA, giroAutomatico, type CaminhoAFrente, type OpcoesSemOclusao,
} from '../sim/camera3d';
import { eixoDaLinha, formaAMais, linhaDaVista, pitchComChao } from '../sim/camera_proxima';
import { LARGURA_JANELA } from '../sim/mapa/campo';
import { pontoEm } from '../sim/trajetoria';
import type { Vec2 } from '../sim/vec';
import { VISTA_LARGA } from '../sim/vista_larga';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDaCamera, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** O GIRO AUTOMÁTICO de ⚙. */
const CHAVE_GIRO_AUTO = 'galapago-giro-automatico';
/** O ritmo (1/s) com que a vista do menu sobe por cima do que taparia o animal naquele giro. */
const INCLINA_RITMO = 8;
/** O ritmo (1/s) com que a vista baixa para achar chão. */
const DESCE_RITMO = 1.2;

/** L4: folga (células) da pegada em volta do que se vê. */
const MARGEM_PEGADA = 4;
/**
 * L4: altura (u) das copas que fazem sombra: a sombra de um chunk fora da tela
 * entra nela até `ALTURA_SOMBRA_PEGADA / tan(elevação do sol)` células.
 */
const ALTURA_SOMBRA_PEGADA = 15;
/** L4: teto desse alcance da sombra (sol rasante), em células. */
const ALCANCE_SOMBRA_MAX = 32;
/** L4: o chão vê-se entre o foco e este tanto (u) abaixo dele (vales, beira d'água). */
const DESCIDA_PEGADA = 3;
/**
 * L7: o objeto mais alto (árvore de ~12,4 u e folga) visto
 * a este tanto (u) acima do foco: na borda de baixo da tela (o lado da câmera)
 * ele aparece até `ALTURA_OBJETOS_PEGADA / tan(pitch)` células além do chão
 * (até 21 no zoom mais perto); sem este plano, o chunk dele podia montar já na
 * tela e a árvore surgir na borda de baixo.
 */
const ALTURA_OBJETOS_PEGADA = 15;
const CANTOS_PEGADA: ReadonlyArray<readonly [number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

export function criarCamera(jogo: Pick<Jogo, 'janela' | 'chao' | 'criatura' | 'caminho'>) {
  const rig = new CameraRig();
  const auto = new CameraAuto(lerPreferencia('galapago-camera-auto') !== '0');
  auto.ritmo = giroAutomatico(lerPreferencia(CHAVE_GIRO_AUTO));
  /** R24: a velocidade medida da corrida e o foco à frente dela. */
  const frente = new FrenteDaCorrida();
  const livre = new PitchSemOclusaoMemo();
  /** A altura do voo dela, na tela. */
  const naAltura = new AlturaNaVista();
  const ela = { x: 0, y: 0, z: 0 };
  /** NDC do alvo (reutilizado; evita alocar um Vector3 por quadro). */
  const ndcAlvo = new THREE.Vector3();
  /** CÂMERA PRÓXIMA: quanto (radianos, ≤ 0) a vista já baixou para achar chão. */
  let desceNoVazio = 0;
  /** A última tela (px de CSS). */
  let largura = 0, altura = 0, toque = false;
  /** A vista se afasta ou se aproxima sozinha até esta altura; `null`: ela é de quem faz a pinça. */
  let viagem: { readonly de: number; readonly ate: number; readonly s: number; t: number } | null = null;

  function viajar(dt: number): void {
    if (!viagem) return;
    viagem.t = Math.min(1, viagem.t + dt / viagem.s);
    rig.setHeight(THREE.MathUtils.lerp(viagem.de, viagem.ate, THREE.MathUtils.smootherstep(viagem.t, 0, 1)));
    if (viagem.t === 1) viagem = null;
  }

  /** O menu: o que ele pede, o corpo medido na pose em que surgiu e a tela de agora com a parte dela que se vê; `null`, jogando. */
  let menu: { readonly quadro: QuadroDoMenu; ator: Ator | null; pontos: Float32Array; tela: TelaDoMenu | null; parte: number } | null = null;
  /** Saindo do menu, a vista abre da parte que se via até a toda, e o que ela olha vai do meio do corpo ao ponto do jogo (`sai`, o que falta). */
  let abre: { readonly de: number; readonly s: number; t: number; sai: THREE.Vector3 | null } | null = null;
  /** Quanto (0 a 1) a vista já é a do jogo. */
  const aberta = (): number => (abre ? THREE.MathUtils.smootherstep(abre.t, 0, 1) : 1);

  function abrir(dt: number): void {
    if (!abre) return;
    abre.t = Math.min(1, abre.t + dt / abre.s);
    rig.enquadrar(abre.de ** (1 - aberta()));
    if (abre.t === 1) abre = null;
  }

  /** Parada no meio do corpo dela. Medir é caro (a pele, vértice a vértice): só quando ela surge, troca de animal ou a tela muda. */
  function posar(m: NonNullable<typeof menu>, dt: number): void {
    const ator = jogo.criatura.ator(), { root } = ator, { olho } = rig.camera, { inclina } = m.quadro;
    rig.ajustePitch += (-inclina(rig.yaw) - rig.ajustePitch) * (m.ator ? 1 - Math.exp(-INCLINA_RITMO * dt) : 1);
    if (m.ator !== ator) {
      m.ator = ator;
      m.pontos = pontosDoCorpo(root);
      m.tela = null;
    }
    if (!m.tela) {
      m.tela = { alto: rig.alturaNaTela, aspect: rig.aspect, vaga: m.quadro.vaga() };
      m.parte = parteDaVolta(m.pontos, (yaw) => ({ yaw, pitch: rig.pitch - inclina(yaw), olho }), m.tela);
    }
    rig.enquadrar(m.parte);
    const olhar: Olhar = { yaw: rig.yaw, pitch: rig.pitch + rig.ajustePitch, olho }, caixa = caixaNaTela(m.pontos, olhar), eixos = eixosDoOlhar(olhar);
    const [lado, alto] = desvioNaTela(caixa, m.parte, m.tela);
    rig.ela.copy(root.position);
    eixos.forEach((e, k) => rig.ela.addScaledVector(eixo.set(...e), caixa.meio[k]));
    foco.copy(rig.ela).addScaledVector(eixo.set(...eixos[0]), lado).addScaledVector(eixo.set(...eixos[1]), alto);
    rig.focusOn(foco.x, foco.y, foco.z);
  }
  const foco = new THREE.Vector3(), eixo = new THREE.Vector3();

  /** As opções do raio pela distância da câmera; o mesmo objeto enquanto ela não muda (a memória do raio o compara). */
  let semOclusao: OpcoesSemOclusao = SEM_OCLUSAO_MONTANHA;
  function semOclusaoDaqui(): OpcoesSemOclusao {
    const distancia = rig.camera.olho;
    if (distancia === Infinity) return SEM_OCLUSAO_MONTANHA;
    if (semOclusao.distancia !== distancia) semOclusao = { ...SEM_OCLUSAO_MONTANHA, distancia };
    return semOclusao;
  }

  function virar(passo: number): void {
    if (passo === 0) return;
    rig.yaw = Math.atan2(Math.sin(rig.yaw + passo), Math.cos(rig.yaw + passo));
    rig.updatePosition();
  }

  /** Câmera automática (`CameraAuto`): vira a vista para o fim do caminho, ou para trás dela, no joystick. */
  function seguirOCaminho(dt: number): void {
    if (!auto.ligada) return;
    const { corpo } = jogo.criatura, { caminho } = jogo;
    const perto = vistaDePerto(rig.height);
    const calma = perto > 0 ? calmaDoGiro(rig.height) : 1;
    if (caminho.noJoystick()) {
      const gesto = caminho.gesto();
      // A caminho de tronco ou pedra, em cima, e com o dedo andando, a vista espera.
      const passo = auto.noJoystick(dt, gesto?.angulo() ?? null, perto, calma, !corpo.emTravessia() && (gesto?.sossegado() ?? true));
      virar(passo);
      gesto?.girou(passo);
      return;
    }
    let alvo: Vec2 | null = null;
    if (caminho.vale()) alvo = corpo.traco.length ? corpo.traco[corpo.traco.length - 1] : caminho.fim();
    if (!alvo) {
      virar(auto.assentar(dt, perto, calma));
      return;
    }
    // B102: a altura é a do ponto, ou a da beira da janela mais perto dele: além dela não há chão desenhado, e a de lá leria a rocha a frio.
    const alvoLocal = jogo.chao.local(alvo), naBeira = naJanela(jogo.janela.mapa, alvoLocal.x, alvoLocal.y);
    // `lookAt` não atualiza a matriz inversa; sem isto o NDC usaria a câmera do
    // quadro anterior (e a borda errada no primeiro quadro).
    rig.camera.updateMatrixWorld();
    ndcAlvo.set(alvoLocal.x, jogo.chao.visivel(naBeira.x, naBeira.z), alvoLocal.y).project(rig.camera);
    virar(auto.giro(dt, {
      dx: alvo.x - corpo.pos.x,
      dz: alvo.y - corpo.pos.y,
      ndcX: ndcAlvo.x,
      desenhando: caminho.desenhando(),
      altura: rig.height,
      yaw: rig.yaw,
      perto,
      calma,
    }));
  }

  /** Quanto (0 a 1) a vista vai à frente dela e com o passo dela (`FrenteDaCorrida`). No joystick não há caminho que a adiante: inteiro, em todo zoom. */
  const adiante = (): number => (jogo.caminho.noJoystick() ? 1 : vistaDePerto(rig.height));

  function seguir(dela: VistaDela, dtReal: number): void {
    const { corpo } = jogo.criatura, { x, z, chao, acima, meio, ponto } = dela;
    // Eixo da câmera: no animal, mas ADIANTADO ao longo do caminho conforme o
    // trecho que falta. Caminhos longos mostram o destino; a mola abaixo evita
    // que arrancadas/recuos sacudam a vista.
    let fx = x, fy = meio, fz = z;
    let aFrente: CaminhoAFrente | null = null;
    if (corpo.traco.length >= 2 && jogo.caminho.vale()) {
      const total = corpo.totalTraco();
      const restante = Math.max(0, total - corpo.tracoT);
      const arco = Math.min(restante, FRENTE_TRECHO * rig.height * PX);
      const adiante = pontoEm(corpo.traco, corpo.tracoT + arco) ?? ponto;
      aFrente = { dx: (adiante.x - ponto.x) / PX, dz: (adiante.y - ponto.y) / PX, arco: arco / PX, total: total / PX };
      if (restante > 8) {
        const leadPx = Math.min(restante * 0.42, 10 * PX * rig.aberta);
        const ahead = pontoEm(corpo.traco, Math.min(total, corpo.tracoT + leadPx));
        if (ahead) {
          const al = jogo.chao.local(ahead);
          // O meio dela, que a vista segue também mais à frente no caminho.
          const { meio_m } = jogo.criatura.medidas(), ali = jogo.chao.visivel(al.x, al.y) + meio_m;
          // Voando alto, o que a vista subiu com ela não se perde no chão de lá.
          const ah = acima > 0 ? ali + (meio - ali) * THREE.MathUtils.clamp(meio - chao - meio_m, 0, 1) : ali;
          fx = x + (al.x - x) * ADIANTO_CAMINHO;
          fz = z + (al.y - z) * ADIANTO_CAMINHO;
          fy = fy + (ah - fy) * ADIANTO_CAMINHO;
        }
      }
    }
    // R24: perto, a vista vai para o lado do caminho; do meio da pinça para perto, só ela.
    const perto = adiante();
    const vista = rig.vistaDaFrente();
    const junto = frente.junto(dtReal, vista);
    frente.rumo(aFrente, rig.height, dtReal);
    if (perto > 0) {
      const f = frente.foco(vista);
      const falta = frente.falta;
      rig.focus.x += junto.x * perto;
      rig.focus.z += junto.z * perto;
      fx = THREE.MathUtils.lerp(fx, x + f.x - falta.x, perto);
      fz = THREE.MathUtils.lerp(fz, z + f.z - falta.z, perto);
      fy = THREE.MathUtils.lerp(fy, meio, perto);
    }
    if (abre) abre.sai ??= rig.ela.clone().sub(eixo.set(x, meio, z));
    rig.ela.set(x, meio, z);
    if (abre?.sai) rig.ela.addScaledVector(abre.sai, 1 - aberta());
    rig.elasticFollow(fx, fy - naAltura.sai, fz, dtReal, perto);
  }

  /** O VOO ALTO: a vista abre e deixa ela subir e descer na tela. */
  function verAAltura({ voo, andou }: VistaDela, dtReal: number): void {
    naAltura.quadro(dtReal, voo, { metros: rig.alturaNaTela / 2 / Math.cos(rig.pitch + rig.ajustePitch), aproxima: aproximacao(rig.height) }, andou === null);
    rig.abrir(THREE.MathUtils.lerp(1, NO_TETO.abre, naAltura.noAlto));
  }
  /** O chão da região, tanto (m) abaixo do foco: no voo comum, nada a mais; no alto, a altura inteira, com o atraso da vista. */
  function chaoAbaixo(meio: number): number {
    const { voo, meio_m } = jogo.criatura.medidas(), { acima } = naAltura;
    return voo ? acima + (voo.cruza_m[1] + meio_m + rig.focus.y - meio) * Math.min(1, acima) : 0;
  }
  /** E ela cresce na imagem: o corpo desenhado compensa a vista que abriu e o que a perspectiva já o aumenta. Rente ao chão, o de verdade. */
  function crescer({ voo }: VistaDela): void {
    const { criatura } = jogo;
    if (!voo && rig.corpo === 1) return;
    const ator = criatura.ator(), { x, y, z } = ator.root.position, meio = y + ator.foot + criatura.medidas().toque_m;
    const noTeto = cresceNoTeto(aproximacao(rig.height), ator.comprimento() / (rig.height * rig.escala * rig.aspect)), quer = THREE.MathUtils.lerp(1, noTeto, naAltura.noAlto) * rig.aberta;
    rig.corpo = voo ? 1 + Math.max(0, quer / rig.aumentoNoPonto(x, meio, z) - 1) * voo.solta : 1;
    rig.corpo = criatura.crescer(rig.corpo);
  }

  /**
   * MORRO NÃO TAPA A CRIATURA (T4, decisão D4): se o chão entre a câmera e o
   * animal subir acima do eixo de visão, a câmera fica mais íngreme (sobe) só o
   * necessário; sobe depressa e volta devagar, para não pulsar no relevo.
   */
  function passarPorCima(dela: VistaDela, dtReal: number): void {
    const { mapa } = jogo.janela, { raio } = jogo.chao;
    ela.x = dela.x;
    ela.y = dela.meio;
    ela.z = dela.z;
    // CÂMERA PRÓXIMA: o que tapa é o chão na linha dela à câmera, que só no centro da tela é o eixo.
    const proxima = rig.vistaProxima(rig.pitch);
    const linha = proxima ? linhaDaVista(ela, rig.focus, proxima) : rig;
    // D-L4: parada e sem girar, a câmera reaproveita a conta do quadro anterior.
    const linhaLivre = livre.calcular(raio, ela, linha.yaw, linha.pitch, mapa, (mapa.relevo as { edicoes?: number } | undefined)?.edicoes ?? 0, semOclusaoDaqui());
    const pitchLivre = !proxima ? linhaLivre : linhaLivre < linha.pitch ? eixoDaLinha(linhaLivre, ela, rig.focus, proxima) : rig.pitch;
    // Na descida a vista baixa um pouco, devagar, para o alto da tela achar chão.
    const descer = proxima ? pitchComChao(raio.chao, rig.focus, proxima) - rig.pitch : 0;
    desceNoVazio += (descer - desceNoVazio) * (1 - Math.exp(-DESCE_RITMO * Math.max(0, dtReal)));
    const ajusteAlvo = Math.min(pitchLivre - rig.pitch, proxima ? desceNoVazio : 0);
    const kAjuste = 1 - Math.exp(-(ajusteAlvo < rig.ajustePitch ? 10 : 2.5) * Math.max(0, dtReal));
    rig.ajustePitch += (ajusteAlvo - rig.ajustePitch) * kAjuste;
  }

  /** Nem o vazio aparece, nem ela sai da tela. */
  function segurarNaTela({ x, z, meio }: VistaDela, dtReal: number): void {
    const { origem } = jogo.janela;
    rig.manterNaJanela(origem, LARGURA_JANELA, chaoAbaixo(meio));
    // Zoom perto numa curva comprida: o adianto e a mola não a tiram da tela.
    // Com a vista girando, o adianto de lado não passa do dele; só o tranco dela (a falta) passa, macio.
    const falta = frente.falta, perto = adiante();
    // Saindo do menu, o que se segura vai do meio do corpo ao ponto do jogo, e o aperto de lado chega aos poucos.
    const a = aberta(), sai = abre?.sai, px = x + (sai ? sai.x * (1 - a) : 0), py = meio + (sai ? sai.y * (1 - a) : 0), pz = z + (sai ? sai.z * (1 - a) : 0);
    // No joystick a vista gira depressa, e o aperto chega macio.
    const macio = jogo.caminho.noJoystick() ? 1 : 0;
    rig.manterNaVista(px - falta.x * perto, py, pz - falta.z * perto, dtReal, macio, 1 - perto * a * (1 - FRENTE_MAX));
    rig.manterNaVista(px, py, pz, dtReal, perto);
  }

  function verOFundo(): void {
    rig.fecharNoVeu(jogo.janela.origem, LARGURA_JANELA);
    rig.lerChaoPerto(jogo.chao.raio.chao);
  }

  const caixa: Caixa = { x0: 0, z0: 0, x1: 0, z1: 0 };
  /** DO1: a pegada sem a margem nem o sol: o que aparece na tela. */
  const naTela: Caixa = { x0: 0, z0: 0, x1: 0, z1: 0 };
  const canto = new THREE.Vector3(), rumo = new THREE.Vector3();
  /** As alturas (a partir do foco) em que a pegada corta a vista, e o chão embaixo dela no último quadro. */
  const planos = [0, -DESCIDA_PEGADA, ALTURA_OBJETOS_PEGADA];
  let chaoDela = Infinity;
  /**
   * L4: a PEGADA DA CÂMERA — a caixa (células de MUNDO) que envolve os 4 cantos
   * da vista intersectados com o chão em `focus.y` e `focus.y − 3` (L7: e com
   * o plano dos objetos altos, `focus.y + 15`), ampliada por
   * `MARGEM_PEGADA` e estendida PARA O SOL (as copas dos chunks de lá projetam
   * sombra para dentro da vista). Sem alocação por quadro (o objeto é o mesmo).
   */
  function pegada(sol: THREE.Vector3): Caixa | null {
    const { camera } = rig;
    camera.updateMatrixWorld();
    camera.getWorldDirection(rumo);
    if (Math.abs(rumo.y) < 0.05) return null;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    // No voo alto o foco sobe com ela, e o chão que se vê fica mais abaixo dele.
    planos[1] = Math.min(-DESCIDA_PEGADA, chaoDela - rig.focus.y);
    for (const [sx, sy] of CANTOS_PEGADA) {
      canto.set(sx, sy, -1).unproject(camera);
      raioDoCanto(camera, sx, sy, canto, rumo);
      for (const plano of planos) {
        const y = rig.focus.y + plano;
        const t = ateOPlano(camera, canto, rumo, y);
        const x = canto.x + rumo.x * t;
        const z = canto.z + rumo.z * t;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    }
    if (!Number.isFinite(x0) || !Number.isFinite(z0) || !Number.isFinite(x1) || !Number.isFinite(z1)) return null;
    naTela.x0 = x0; naTela.z0 = z0; naTela.x1 = x1; naTela.z1 = z1;
    x0 -= MARGEM_PEGADA; z0 -= MARGEM_PEGADA; x1 += MARGEM_PEGADA; z1 += MARGEM_PEGADA;
    // Para o sol: `sol` aponta do chão para ele.
    const horizontal = Math.hypot(sol.x, sol.z);
    if (sol.y > 0 && horizontal > 1e-6) {
      const alcance = Math.min(ALTURA_SOMBRA_PEGADA * horizontal / sol.y, ALCANCE_SOMBRA_MAX);
      const ex = (sol.x / horizontal) * alcance;
      const ez = (sol.z / horizontal) * alcance;
      if (ex < 0) x0 += ex; else x1 += ex;
      if (ez < 0) z0 += ez; else z1 += ez;
    }
    caixa.x0 = x0; caixa.z0 = z0; caixa.x1 = x1; caixa.z1 = z1;
    return caixa;
  }

  return {
    mudou: { janela: 'relê a cada uso', salto: 'não o afeta', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },
    tela(t): void {
      if (t.largura === largura && t.altura === altura && t.toque === toque) return;
      ({ largura, altura, toque } = t);
      rig.setViewport(largura, altura, toque);
      VISTA_LARGA.aMais = vistaAMais(rig.aspect, rig.escala);
      if (menu) menu.tela = null;
    },
    passo({ real, dt }: Quadro, dela: VistaDela): void {
      if (dela.andou) frente.medir(dela.andou.x, dela.andou.z, dt);
      viajar(real);
      abrir(real);
      verAAltura(dela, real);
      if (menu) posar(menu, real);
      else {
        seguir(dela, real);
        seguirOCaminho(real);
        passarPorCima(dela, real);
      }
      rig.passoTremor(real);
      rig.updatePosition();
      if (!menu) segurarNaTela(dela, real);
      chaoDela = dela.chao;
      verOFundo();
      crescer(dela);
      VISTA_LARGA.forma = formaAMais(aproximacao(rig.height));
    },
    rig, naTela, pegada,
    girar(px: number): void {
      if (px === 0) return;
      auto.girouNaMao(px);
      rig.rotatePixels(px);
    },
    olharPara(yaw: number): void {
      rig.yaw = yaw;
    },
    zoom(h: number): void {
      viagem = null;
      rig.setHeight(h);
    },
    irAoZoom(ate: number, s: number): void { viagem = { de: rig.height, ate, s, t: 0 }; },
    enquadrar(quadro: QuadroDoMenu | null, s = 0): void {
      if (menu && !quadro) abre = { de: menu.parte, s, t: 0, sai: null };
      menu = quadro && { quadro, ator: null, pontos: new Float32Array(), tela: null, parte: 1 };
    },
    focar: (x: number, y: number, z: number): void => rig.focusOn(x, y, z),
    chacoalhar: (): void => rig.chacoalhar(),
    fecharNoVeu: (): void => rig.fecharNoVeu(jogo.janela.origem, LARGURA_JANELA),
    automatica: () => auto.ligada,
    ligarAutomatica: (on: boolean): void => auto.ligar(on),
    giroAutomatico: () => auto.ritmo,
    mudarGiroAutomatico(v: number): void {
      auto.ritmo = giroAutomatico(v);
      gravarPreferencia(CHAVE_GIRO_AUTO, String(auto.ritmo));
    },
    esperarOTraco: (): void => auto.pausar(),
    esperar: (): void => auto.esperar(),
    tracoNovo: (): void => auto.tracoNovo(),
  } satisfies Sistema & FaceDaCamera & Record<string, unknown>;
}
