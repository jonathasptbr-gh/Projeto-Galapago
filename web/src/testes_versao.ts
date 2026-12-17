import { gravarPreferencia, lerPreferencia } from './armazenamento';
import { NITIDEZ_PADRAO, nitidezDaUrl } from './nitidez';
import { OTIM } from './otim';
import { ESTILO_RASTRO_AGUA, MODOS_RASTRO_AGUA, type ModoRastroAgua } from './agua_relevo_view';
import { definirCartaoAjustadoCopas } from './flora_detalhada';
import { ATRIBUTOS_COMPACTOS } from './atributos_compactos';
import { ESTILO_MANCHA, SOMBRA_ARBUSTO, aplicarPresetMancha } from './mancha_contato_view';
import { PRESETS_MANCHA } from './sim/mapa/mancha_contato';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { MARGEM_JANELA } from './sim/mapa/gerenciador';

/**
 * TESTES DA VERSÃO (operador, 2026-12-16): todo teste que o operador faz numa
 * versão ganha um botão em ⚙ > MEDIÇÃO E TESTES, nunca só um parâmetro na URL.
 * Cada botão troca em tempo real o que o TESTE DE GPU já troca (chaves `OTIM`,
 * a força da nitidez, o corte do FXAA), grava a escolha como as outras
 * preferências e mostra o estado no rótulo. A URL continua valendo e vence a
 * preferência (como o `?tetoSombra=`). O teto da sombra (AC6b) fica no
 * subgrupo SOMBRA (TESTE), com os outros testes da sombra.
 *
 * R19 (operador, 2026-12-17): aqui ficam só os de desempenho, as escolhas
 * visuais ainda abertas e as entregas que o operador ainda não viu; a entrega
 * aprovada perde o liga/desliga e fica fixa. Levar a um lugar ou disparar um
 * momento mora na aba TELEPORTE de ⚙ (LUGARES e MOMENTOS), com os mesmos ids.
 *
 * T1b (operador, 2026-12-17): quem aplica o resultado de um teste guiado tira,
 * no mesmo commit, o teste e o liga/desliga do que foi aprovado. Saíram assim
 * SOM: AU1b / AU1 (AU1b aprovado) e as escolhas do T1 — COR DO CAMINHO (A,
 * creme), CONTORNO DO CAMINHO (sem), FAIXA DO JUNCO (A, 0,6 · 0,9 u) e SOPRO
 * DO BOTE (1×).
 */

/** Onde o teste liga: as chaves OTIM e o passe final. */
export interface AlvoTestes {
  /** Força da nitidez (0–1) do passe final (`Pipeline.nitidez`). */
  nitidez: number;
  /** FXAA na ALTA com a nitidez ligada (`Pipeline.fxaaForcado`). */
  fxaaForcado: boolean;
}

/** Forças do botão NITIDEZ (AC4). */
export const FORCAS_NITIDEZ = [0, 0.4, 0.6, 0.8, 1] as const;

/** `1`/`0` (ou `on`/`off`) da URL vence o guardado; senão o padrão. */
export function ligadoInicial(busca: string, param: string, salvo: string | null, padrao: boolean): boolean {
  const daUrl = new URLSearchParams(busca).get(param);
  for (const v of [daUrl, salvo]) {
    if (v === '1' || v === 'on') return true;
    if (v === '0' || v === 'off') return false;
  }
  return padrao;
}

/** `?nitidez=` (0–1) vence o guardado; senão `NITIDEZ_PADRAO` (1). */
export function nitidezInicial(busca: string, salvo: string | null): number {
  if (new URLSearchParams(busca).has('nitidez')) return nitidezDaUrl(busca);
  return salvo === null ? NITIDEZ_PADRAO : nitidezDaUrl(`?nitidez=${encodeURIComponent(salvo)}`);
}

/** 0 → 0,4 → 0,6 → 0,8 → 1 → 0; um valor fora da lista vai ao próximo acima. */
export function proximaNitidez(atual: number): number {
  return FORCAS_NITIDEZ.find((f) => f > atual + 1e-6) ?? FORCAS_NITIDEZ[0];
}

export function rotuloNitidez(v: number): string {
  return `${String(Math.round(v * 100) / 100).replace('.', ',')}×`;
}

/** Um botão liga/desliga sobre uma chave `OTIM` (ou outra troca booleana). */
export interface TesteLigaDesliga {
  /** `id` do botão no `index.html`. */
  readonly botao: string;
  /** Rótulo antes dos dois-pontos. */
  readonly nome: string;
  /** Parâmetro da URL (`?<param>=1|0`). */
  readonly param: string;
  /** Chave do `localStorage`. */
  readonly chave: string;
  readonly ler: (alvo: AlvoTestes) => boolean;
  readonly escrever: (alvo: AlvoTestes, on: boolean) => void;
  /** Rótulos do estado (padrão ON/OFF). */
  readonly sim?: string;
  readonly nao?: string;
  /** A troca só vale com o jogo recarregado (ex.: as malhas da flora): o clique grava e recarrega. */
  readonly recarrega?: boolean;
}

/** Os liga/desliga vigentes (a nitidez, que tem 5 forças, fica à parte). */
export const TESTES_LIGA_DESLIGA: readonly TesteLigaDesliga[] = [
  {
    // AC4: com a nitidez a ALTA em 720p fica sem FXAA; ligado, o corte volta a 2 (D-L9).
    botao: 'testeFxaa', nome: 'FXAA NA ALTA', param: 'fxaaAlta', chave: 'galapago-teste-fxaa-alta',
    ler: (a) => a.fxaaForcado, escrever: (a, on) => { a.fxaaForcado = on; },
    sim: 'LIGADO', nao: 'DESLIGADO',
  },
  {
    // AC3: espessura mínima da lâmina da grama na tela.
    botao: 'testeLamina', nome: 'LÂMINA MÍNIMA', param: 'laminaMinima', chave: 'galapago-teste-lamina-minima',
    ler: () => OTIM.laminaMinima, escrever: (_a, on) => { OTIM.laminaMinima = on; },
  },
  {
    // AC7: o cartão da grama no contorno da lâmina (ON) ou no quadrado inteiro (OFF).
    botao: 'testeCartaoAjustado', nome: 'CARTÃO AJUSTADO', param: 'cartaoAjustado', chave: 'galapago-teste-cartao-ajustado',
    ler: () => OTIM.cartaoAjustado, escrever: (_a, on) => { OTIM.cartaoAjustado = on; },
  },
  {
    // AC7b: o ramo e o miolo das copas T3 no contorno do desenho (ON) ou no triângulo e no quadrado inteiros (OFF); troca ao vivo.
    // AC7c: padrão OFF; chave nova para o ON guardado antes não valer.
    botao: 'testeCartaoCopas', nome: 'CARTÃO AJUSTADO NAS COPAS', param: 'cartaoAjustadoCopas', chave: 'galapago-teste-cartao-ajustado-copas-ac7c',
    ler: () => OTIM.cartaoAjustadoCopas, escrever: (_a, on) => { definirCartaoAjustadoCopas(on); },
  },
  {
    // AC13: a sombra da faixa que entra aparece aos poucos (e a da que sai se apaga) em ~1 s (ON) ou de uma vez (OFF).
    botao: 'testeEsmaecerSombra', nome: 'SOMBRA DA FAIXA NOVA', param: 'esmaecerSombra', chave: 'galapago-teste-esmaecer-sombra',
    ler: () => OTIM.esmaecerSombra, escrever: (_a, on) => { OTIM.esmaecerSombra = on; },
    sim: 'ESMAECE', nao: 'DE UMA VEZ',
  },
  {
    // AC8: ordem dos opacos (sem discard primeiro).
    botao: 'testeOrdemOpacos', nome: 'ORDEM DOS OPACOS', param: 'ordemOpacos', chave: 'galapago-teste-ordem-opacos',
    ler: () => OTIM.ordemOpacos, escrever: (_a, on) => { OTIM.ordemOpacos = on; },
  },
  {
    // AC5: mediump no fragmento da grama, da copa T3 e do chão (recompila no próximo desenho).
    botao: 'testeMediump', nome: 'MEDIUMP', param: 'mediump', chave: 'galapago-teste-mediump',
    ler: () => OTIM.mediumpFragmento, escrever: (_a, on) => { OTIM.mediumpFragmento = on; },
  },
  {
    // R14: a lâmina da grama lê a sombra do sol perto da base (a sombra do arbusto aparece na grama) × no fragmento, como antes.
    botao: 'testeSombraArbusto', nome: 'SOMBRA DO ARBUSTO', param: 'sombraArbusto', chave: 'galapago-teste-sombra-arbusto',
    ler: () => SOMBRA_ARBUSTO.nova, escrever: (_a, on) => { SOMBRA_ARBUSTO.nova = on; },
    sim: 'NOVA', nao: 'ANTIGA',
  },
  {
    // AC9: atributos de vértice da flora e da grama compactos (f16, int8, uint8, uint16) × todos em Float32.
    botao: 'testeAtributosCompactos', nome: 'ATRIBUTOS COMPACTOS', param: 'atributosCompactos', chave: 'galapago-teste-atributos-compactos',
    ler: () => ATRIBUTOS_COMPACTOS.ligado, escrever: (_a, on) => { ATRIBUTOS_COMPACTOS.ligado = on; },
    recarrega: true,
  },
];

/**
 * AC12: RAJADA FORTE AGORA solta uma banda de rajada forte atrás do animal,
 * no rumo do vento, que passa por ele em ~2 s (sem esperar o clima). A força
 * vai ao `Vento.criarFrente` e, como as outras bandas, sai × o fator do clima
 * no `main` (no dia limpo ~1,2: acima do limiar do vento visível, 0,7–1,1).
 */
export const RAJADA_TESTE = { forca: 1.05, atras: 9, entrada: 3 } as const;

export function rotuloRajadaTeste(n: number): string {
  return n > 0 ? `RAJADA FORTE AGORA (${n})` : 'RAJADA FORTE AGORA';
}

/**
 * R13: SOPRO DO PULO AGORA solta o sopro do bote (1×) como se ela pulasse
 * `avanco` m para a frente (a linha do bote do lugar dela ao ponto à frente
 * do olhar), sem pular: as folhas sobem do chão rolando no rumo do pulo.
 */
export const SOPRO_PULO_TESTE = { avanco: 2.5 } as const;

export function rotuloSoproPulo(n: number): string {
  return n > 0 ? `SOPRO DO PULO AGORA (${n})` : 'SOPRO DO PULO AGORA';
}

export const CHAVE_NITIDEZ = 'galapago-teste-nitidez';

/**
 * AC10: VIRADA DA ESTAÇÃO pula o relógio para o MEIO da próxima virada (dia 3
 * às 12 h da estação seguinte = 3,5 dos 7 dias da rampa, mistura de 50 %), para
 * ver grama, chão e copas meio a meio. Daí o acelerador do HUD mostra o resto
 * (a 100× a rampa inteira leva ~27 s). `estacaoAtual` é `EstadoTempo.estacao`.
 */
export function alvoDaVirada(estacaoAtual: number, total = 4): { estacao: number; diaDaEstacao: number; hora: number } {
  const n = Math.max(1, Math.floor(total));
  const e = Number.isFinite(estacaoAtual) ? Math.floor(estacaoAtual) : 0;
  return { estacao: (((e + 1) % n) + n) % n, diaDaEstacao: 3, hora: 12 };
}

export function rotuloVirada(nomeDestino?: string): string {
  return nomeDestino ? `VIRADA DA ESTAÇÃO: MEIO → ${nomeDestino.toUpperCase()}` : 'VIRADA DA ESTAÇÃO: PULAR AO MEIO';
}

const virgula = (v: number): string => String(v).replace('.', ',');

/**
 * R14: a MANCHA DE CONTATO das plantas baixas (`mancha_contato_view`): A (a
 * padrão, 0,6 · 0,9 raio, como o junco), B mais escura, C mais larga, OFF sem
 * mancha. O shader lê `ESTILO_MANCHA` a cada desenho.
 */
export const CHAVE_MANCHA = 'galapago-teste-mancha-contato';

/** A → B → C → OFF → A; um nome fora da lista volta à A. */
export function proximaMancha(atual: string): string {
  const i = PRESETS_MANCHA.findIndex((p) => p.nome === atual);
  return PRESETS_MANCHA[i < 0 ? 0 : (i + 1) % PRESETS_MANCHA.length].nome;
}

export function rotuloMancha(nome: string): string {
  const p = PRESETS_MANCHA.find((x) => x.nome === nome) ?? PRESETS_MANCHA[0];
  return p.forca > 0 ? `MANCHA DE CONTATO: ${p.nome} (${virgula(p.forca)} · ${virgula(p.alcance)} RAIO)` : 'MANCHA DE CONTATO: OFF';
}

/** `?manchaContato=A|B|C|OFF` vence o guardado; senão A. */
export function manchaInicial(busca: string, salvo: string | null): string {
  for (const v of [new URLSearchParams(busca).get('manchaContato'), salvo]) {
    const p = PRESETS_MANCHA.find((x) => x.nome === v?.toUpperCase());
    if (p) return p.nome;
  }
  return PRESETS_MANCHA[0].nome;
}

/**
 * B45c: RASTRO NA ÁGUA, só para comparar: ANTIGO (padrão, a 0.1.106) → R8
 * (0.1.107) → B45 (B45b). `?rastroAgua=antigo|r8|b45` (os antigos `1`/`0`
 * valem R8 e ANTIGO) vence o guardado. Chave nova a cada troca de padrão: o
 * B45 guardado antes do B45c não vale. A INTENSIDADE DO RASTRO saiu (ganho
 * fixo, `GANHO_RASTRO_AGUA`).
 */
export const CHAVE_MODO_RASTRO = 'galapago-teste-rastro-agua-b45c';

export function proximoModoRastro(m: ModoRastroAgua): ModoRastroAgua {
  const i = MODOS_RASTRO_AGUA.indexOf(m);
  return MODOS_RASTRO_AGUA[(i < 0 ? 0 : i + 1) % MODOS_RASTRO_AGUA.length];
}

export function rotuloModoRastro(m: ModoRastroAgua): string {
  return `RASTRO NA ÁGUA: ${m === 'b45' ? 'B45' : m === 'r8' ? 'R8' : 'ANTIGO'}`;
}

export function modoRastroInicial(busca: string, salvo: string | null): ModoRastroAgua {
  for (const v of [new URLSearchParams(busca).get('rastroAgua'), salvo]) {
    if (v === null) continue;
    const x = v.trim().toLowerCase();
    if ((MODOS_RASTRO_AGUA as readonly string[]).includes(x)) return x as ModoRastroAgua;
    if (x === '1' || x === 'novo') return 'r8';
    if (x === '0') return 'antigo';
  }
  return 'antigo';
}

/** B45: rótulos dos botões de nado e do tronco depois do clique (null = nada na janela). */
export function rotuloNado(rio: boolean, v?: number | null): string {
  const nome = rio ? 'LOBO NADANDO NO RIO' : 'LOBO NADANDO NA ÁGUA PARADA';
  if (v === undefined) return nome;
  if (v === null) return `${nome}: NADA AQUI`;
  return rio ? `${nome} · ${virgula(Math.round(v * 10) / 10)} U/S` : nome;
}

export function rotuloTroncoAgua(v?: number | null): string {
  if (v === undefined) return 'LOBO NO TRONCO NA ÁGUA';
  if (v === null) return 'LOBO NO TRONCO NA ÁGUA: NADA AQUI';
  return `LOBO NO TRONCO NA ÁGUA · ${virgula(Math.round(v * 10) / 10)} U/S`;
}

/** R8: rótulo do LOBO NO RIO COM PEDRA depois do clique (null = nada na janela). */
export function rotuloRioPedra(v?: number | null, pedra = true): string {
  if (v === undefined) return 'LOBO NO RIO COM PEDRA';
  if (v === null) return 'LOBO NO RIO COM PEDRA: NADA AQUI';
  return `LOBO NO RIO COM PEDRA: ${pedra ? 'PEDRA' : 'TRONCO'} · ${virgula(Math.round(v * 10) / 10)} U/S`;
}

export function rotuloLigaDesliga(t: TesteLigaDesliga, on: boolean): string {
  return `${t.nome}: ${on ? (t.sim ?? 'ON') : (t.nao ?? 'OFF')}`;
}

/** Estado inicial: URL, senão guardado, senão o padrão de agora (o do código). */
export function aplicarTestesIniciais(alvo: AlvoTestes, busca: string, ler = lerPreferencia): void {
  alvo.nitidez = nitidezInicial(busca, ler(CHAVE_NITIDEZ));
  aplicarPresetMancha(manchaInicial(busca, ler(CHAVE_MANCHA)));
  ESTILO_RASTRO_AGUA.modo = modoRastroInicial(busca, ler(CHAVE_MODO_RASTRO));
  for (const t of TESTES_LIGA_DESLIGA) t.escrever(alvo, ligadoInicial(busca, t.param, ler(t.chave), t.ler(alvo)));
}

/** Liga os botões do subgrupo TESTES DA VERSÃO. `aoTrocar`: o mapa de sombra refaz. */
export function ligarBotoesTestes(alvo: AlvoTestes, aoTrocar: () => void): void {
  const nit = document.getElementById('testeNitidez');
  const pintarNitidez = (): void => {
    if (!nit) return;
    nit.textContent = `NITIDEZ: ${rotuloNitidez(alvo.nitidez)}`;
    nit.classList.toggle('on', alvo.nitidez > 0);
  };
  nit?.addEventListener('click', () => {
    alvo.nitidez = proximaNitidez(alvo.nitidez);
    gravarPreferencia(CHAVE_NITIDEZ, String(alvo.nitidez));
    pintarNitidez();
    aoTrocar();
  });
  pintarNitidez();
  // R14: MANCHA DE CONTATO: A → B → C → OFF (o shader da mancha lê a cada desenho).
  const mancha = document.getElementById('testeManchaContato');
  const pintarMancha = (): void => {
    if (!mancha) return;
    mancha.textContent = rotuloMancha(ESTILO_MANCHA.nome);
    mancha.classList.toggle('on', ESTILO_MANCHA.forca > 0);
  };
  mancha?.addEventListener('click', () => {
    aplicarPresetMancha(proximaMancha(ESTILO_MANCHA.nome));
    gravarPreferencia(CHAVE_MANCHA, ESTILO_MANCHA.nome);
    pintarMancha();
  });
  pintarMancha();
  // B45c: RASTRO NA ÁGUA: ANTIGO → R8 → B45 (uniform a cada quadro); aceso = fora do padrão.
  const modoR = document.getElementById('testeRastroAgua');
  const pintarModoR = (): void => {
    if (!modoR) return;
    modoR.textContent = rotuloModoRastro(ESTILO_RASTRO_AGUA.modo);
    modoR.classList.toggle('on', ESTILO_RASTRO_AGUA.modo !== 'antigo');
  };
  modoR?.addEventListener('click', () => {
    ESTILO_RASTRO_AGUA.modo = proximoModoRastro(ESTILO_RASTRO_AGUA.modo);
    gravarPreferencia(CHAVE_MODO_RASTRO, ESTILO_RASTRO_AGUA.modo);
    pintarModoR();
  });
  pintarModoR();
  for (const t of TESTES_LIGA_DESLIGA) {
    const b = document.getElementById(t.botao);
    if (!b) continue;
    const pintar = (): void => {
      const on = t.ler(alvo);
      b.textContent = rotuloLigaDesliga(t, on);
      b.classList.toggle('on', on);
    };
    b.addEventListener('click', () => {
      const on = !t.ler(alvo);
      t.escrever(alvo, on);
      gravarPreferencia(t.chave, on ? '1' : '0');
      pintar();
      if (t.recarrega) {
        location.reload();
        return;
      }
      aoTrocar();
    });
    pintar();
  }
}

/**
 * AC13 (momento SOL BAIXO NA TROCA DE FAIXA): de onde ela sai e aonde vai, em
 * células locais da janela, para cruzar a borda do lado do sol (o eixo que
 * mais pesa no azimute) — a faixa que entra fica entre ela e o sol, e as
 * árvores dela fazem a sombra longa na direção da tela. Sai a
 * `MARGEM_JANELA + 14` células daquela borda e anda até `MARGEM_JANELA − 4`
 * (a troca acontece ao cruzar a margem); no outro eixo fica onde está, longe
 * das bordas.
 */
export function planoSolNaTroca(
  azimuteGraus: number,
  localX: number,
  localZ: number,
): { de: { x: number; z: number }; para: { x: number; z: number }; lado: 'leste' | 'oeste' | 'norte' | 'sul' } {
  const az = (azimuteGraus * Math.PI) / 180;
  // `direcaoDoLuminar`: x = sen(az), z = −cos(az) (para o sol).
  const sx = Math.sin(az);
  const sz = -Math.cos(az);
  const meio = (v: number, lado: number): number => Math.min(lado - MARGEM_JANELA - 8, Math.max(MARGEM_JANELA + 8, v));
  const longe = MARGEM_JANELA + 14;
  const perto = MARGEM_JANELA - 4;
  if (Math.abs(sx) >= Math.abs(sz)) {
    const z = meio(localZ, ALTURA_JANELA);
    return sx > 0
      ? { de: { x: LARGURA_JANELA - longe, z }, para: { x: LARGURA_JANELA - perto, z }, lado: 'leste' }
      : { de: { x: longe, z }, para: { x: perto, z }, lado: 'oeste' };
  }
  const x = meio(localX, LARGURA_JANELA);
  return sz > 0
    ? { de: { x, z: ALTURA_JANELA - longe }, para: { x, z: ALTURA_JANELA - perto }, lado: 'sul' }
    : { de: { x, z: longe }, para: { x, z: perto }, lado: 'norte' };
}
