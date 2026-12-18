import { gravarPreferencia, lerPreferencia } from './armazenamento';
import { NITIDEZ_PADRAO, nitidezDaUrl } from './nitidez';
import { OTIM } from './otim';
import { definirCartaoAjustadoCopas, definirCopaCaidaRala } from './flora_detalhada';
import { ESCOLHAS_REFLEXO, definirEscolhaReflexo, escolhaDoReflexo, type EscolhaReflexo } from './agua_relevo_view';
import { ATRIBUTOS_COMPACTOS } from './atributos_compactos';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { MARGEM_JANELA } from './sim/mapa/gerenciador';
import {
  CHAO_MATA, CHAVE_CHAO_MATA, FATOR_CHAO_MATA_PADRAO, definirFatorChaoMata, fatorChaoMataInicial, proximoFatorChaoMata,
} from './sim/chao_mata';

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
 *
 * RT1 (TG1, operador, 2026-12-17): saíram SOMBRA DA FAIXA NOVA (AC13, ESMAECE),
 * RASTRO NA ÁGUA (B45c, ANTIGO), SOMBRA DO ARBUSTO (R14b, NOVA) e MANCHA DE
 * CONTATO (R14c: fica só nos cogumelos, no A).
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
    // AC9: atributos de vértice da flora e da grama compactos (f16, int8, uint8, uint16) × todos em Float32.
    botao: 'testeAtributosCompactos', nome: 'ATRIBUTOS COMPACTOS', param: 'atributosCompactos', chave: 'galapago-teste-atributos-compactos',
    ler: () => ATRIBUTOS_COMPACTOS.ligado, escrever: (_a, on) => { ATRIBUTOS_COMPACTOS.ligado = on; },
    recarrega: true,
  },
  {
    // B53: a copa T3 compacta (o caminho de antes, ON) × em Float32 (a correção, OFF); vale com ATRIBUTOS COMPACTOS ligado.
    botao: 'testeCopaT3Compacta', nome: 'COPA T3 COMPACTA', param: 'copaT3Compacta', chave: 'galapago-teste-copa-t3-compacta-b53',
    ler: () => ATRIBUTOS_COMPACTOS.copaT3, escrever: (_a, on) => { ATRIBUTOS_COMPACTOS.copaT3 = on; },
    recarrega: true,
  },
  {
    // AC16: a cáustica nova da água (rede de células numa textura, 2 leituras) × a de hoje; recompila a lâmina no próximo desenho.
    botao: 'testeCausticaNova', nome: 'CÁUSTICA', param: 'causticaNova', chave: 'galapago-teste-caustica-nova-ac16',
    ler: () => OTIM.aguaCausticaNova, escrever: (_a, on) => { OTIM.aguaCausticaNova = on; },
    sim: 'NOVA', nao: 'ATUAL',
  },
  {
    // RT2: a copa deitada da caída recente com ~50 % das folhas ou os ~70 % do B49c; troca ao vivo.
    botao: 'testeCopaCaida', nome: 'COPA CAÍDA', param: 'copaCaida', chave: 'galapago-teste-copa-caida',
    ler: () => OTIM.copaCaidaRala, escrever: (_a, on) => { definirCopaCaidaRala(on); },
    sim: '50 %', nao: '70 %',
  },
  {
    // AC17: o programa da água sem os ramos do R8 e do B45 (o ANTIGO é fixo e
    // eles nunca rodam: mesma imagem; 1,9 ms no 2º TESTE DE GPU da 0.1.169).
    // Desligado = a água de hoje; recompila no próximo desenho.
    botao: 'testeSemR8B45', nome: 'ÁGUA SEM R8/B45', param: 'aguaSemR8B45', chave: 'galapago-teste-agua-sem-r8-b45',
    ler: () => !OTIM.aguaCodigoR8B45, escrever: (_a, on) => { OTIM.aguaCodigoR8B45 = !on; },
  },
  {
    // AC17: os anéis de chuva numa grade só (de 2 no ALTA); só o uniform.
    botao: 'testeAneisChuva', nome: 'ANÉIS DE CHUVA', param: 'aneisChuva', chave: 'galapago-teste-aneis-chuva',
    ler: () => OTIM.aguaChuvaUmaGrade, escrever: (_a, on) => { OTIM.aguaChuvaUmaGrade = on; },
    sim: '1 GRADE', nao: '2 GRADES',
  },
  {
    // AG1b: a espuma, o anel e o V do rastro na seção do objeto na linha
    // d'água (o AG1, revertido no acf498b, agora como escolha isolada).
    // Desligado = a água de hoje; recompila a lâmina no próximo desenho.
    botao: 'testeContornoLinha', nome: "CONTORNO NA LINHA D'ÁGUA", param: 'contornoLinha', chave: 'galapago-teste-contorno-linha-ag1b',
    ler: () => OTIM.aguaContornoLinha, escrever: (_a, on) => { OTIM.aguaContornoLinha = on; },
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
 * AC17 (operador, 2026-12-18): REFLEXO da cena na água, para o teste guiado —
 * DE HOJE (o raio do perfil), SÓ DO CÉU (sem o raio: as árvores somem do
 * espelho) ou 16 PASSOS (o raio com metade dos passos no ALTA). Troca ao vivo.
 */
export const CHAVE_REFLEXO = 'galapago-teste-reflexo';
export const ROTULOS_REFLEXO: Readonly<Record<EscolhaReflexo, string>> = { hoje: 'DE HOJE', ceu: 'SÓ DO CÉU', '16': '16 PASSOS' };

/** `?reflexo=hoje|ceu|16` vence o guardado; senão DE HOJE. */
export function reflexoInicial(busca: string, salvo: string | null): EscolhaReflexo {
  for (const v of [new URLSearchParams(busca).get('reflexo'), salvo]) {
    if (v && (ESCOLHAS_REFLEXO as readonly string[]).includes(v)) return v as EscolhaReflexo;
  }
  return 'hoje';
}

/** DE HOJE → SÓ DO CÉU → 16 PASSOS → DE HOJE. */
export function proximoReflexo(atual: EscolhaReflexo): EscolhaReflexo {
  return ESCOLHAS_REFLEXO[(ESCOLHAS_REFLEXO.indexOf(atual) + 1) % ESCOLHAS_REFLEXO.length];
}

export function rotuloReflexo(e: EscolhaReflexo): string {
  return `REFLEXO: ${ROTULOS_REFLEXO[e]}`;
}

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

/** AG1b: os lugares das pedras por fundura (o nome do botão em ⚙ › TELEPORTE). */
export const NOME_PEDRA_FUNDURA = { meia: 'LEVAR À PEDRA MEIO AFUNDADA', submersa: 'LEVAR À PEDRA SUBMERSA' } as const;

/** AG1b: rótulo depois do clique — a fração da altura da pedra fora d'água (`fora`, 0..1) ou null (nenhuma na janela). */
export function rotuloPedraFundura(fundura: keyof typeof NOME_PEDRA_FUNDURA, fora?: number | null): string {
  const nome = NOME_PEDRA_FUNDURA[fundura];
  if (fora === undefined) return nome;
  if (fora === null) return `${nome}: NADA AQUI`;
  return fundura === 'submersa' ? `${nome}: INTEIRA NA ÁGUA` : `${nome}: ${Math.round(fora * 100)}% FORA D'ÁGUA`;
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
  definirEscolhaReflexo(reflexoInicial(busca, ler(CHAVE_REFLEXO)));
  for (const t of TESTES_LIGA_DESLIGA) t.escrever(alvo, ligadoInicial(busca, t.param, ler(t.chave), t.ler(alvo)));
  // FL1: o fator do chão da mata antes de qualquer flora planejada (e antes do Worker nascer).
  definirFatorChaoMata(fatorChaoMataInicial(busca, ler(CHAVE_CHAO_MATA)));
}

/**
 * AC21: o leitor do mundo de ensaio do MAPA DE TESTES — nenhuma escolha
 * guardada vale (cada chave de TESTES DA VERSÃO e de SOMBRA (TESTE) cai no
 * padrão do código, inclusive as que entrarem depois), só o SUB-BOSQUE do mapa.
 */
export function leitorDoEnsaio(subBosque: number): (chave: string) => string | null {
  return (chave) => (chave === CHAVE_CHAO_MATA ? String(subBosque) : null);
}

/** AC21: o estado de cada teste agora (nitidez, reflexo e os liga/desliga pelo `param`), para o MAPA DE TESTES. */
export function estadoDosTestes(alvo: AlvoTestes): { nitidez: number; reflexo: EscolhaReflexo; testes: Record<string, boolean> } {
  return {
    nitidez: alvo.nitidez,
    reflexo: escolhaDoReflexo(),
    testes: Object.fromEntries(TESTES_LIGA_DESLIGA.map((t) => [t.param, t.ler(alvo)])),
  };
}

/** FL1: rótulo do botão SUB-BOSQUE (o fator do chão da mata). */
export function rotuloChaoMata(fator: number): string {
  return `SUB-BOSQUE: ${fator}×${fator === FATOR_CHAO_MATA_PADRAO ? ' (PADRÃO)' : ''}`;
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
  // FL1: 1× (o chão de antes) → 2× (padrão) → 3×; a flora é planejada de novo, então recarrega.
  const chao = document.getElementById('testeSubBosque');
  if (chao) {
    chao.textContent = rotuloChaoMata(CHAO_MATA.fator);
    chao.classList.toggle('on', CHAO_MATA.fator > 1);
    chao.addEventListener('click', () => {
      const f = proximoFatorChaoMata(CHAO_MATA.fator);
      gravarPreferencia(CHAVE_CHAO_MATA, String(f));
      chao.textContent = `${rotuloChaoMata(f)} · RECARREGANDO`;
      location.reload();
    });
  }
  const refl = document.getElementById('testeReflexo');
  const pintarReflexo = (): void => {
    if (!refl) return;
    refl.textContent = rotuloReflexo(escolhaDoReflexo());
    refl.classList.toggle('on', escolhaDoReflexo() !== 'hoje');
  };
  refl?.addEventListener('click', () => {
    const e = proximoReflexo(escolhaDoReflexo());
    definirEscolhaReflexo(e);
    gravarPreferencia(CHAVE_REFLEXO, e);
    pintarReflexo();
  });
  pintarReflexo();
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
