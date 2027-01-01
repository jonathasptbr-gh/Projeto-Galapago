/**
 * O FOGO: a grade da janela (`sim/fogo`), o raio da tempestade seca, as copas que ele leva e o desenho (`fogo_view`). A grade
 * é só daqui: os outros perguntam e pedem em metros de mundo.
 */
import fogoJson from '../../../dados/fogo.json';
import { DESLOCAMENTOS } from '../aquecer_troca';
import { criarFogoView } from '../fogo_view';
import { type AmbienteFogo, type Fogo, AMBIENTE_NEUTRO, crescimentoDaEstacao, securaDoTempo } from '../sim/fogo';
import { CopasDoFogo, abrigoDePlantasDePe, aplicarSeloAoFogo, fogoDaJanela, juncoDePe, miudaDePe, plantaQueimada, raioDaTempestade } from '../sim/fogo_janela';
import type { CopaParticula } from '../sim/mapa/estatico_janela';
import type { MapaGerado } from '../sim/mapa/janela';
import { COMBUSTIVEIS, type Combustivel, lugaresDeCadaPlanta } from '../sim/fogo_mostra';
import { Fumaca } from '../sim/fumaca';
import { Queimada } from '../sim/queimada';
import { Queimadura } from '../sim/queimadura';
import { Rng } from '../sim/rng';
import { fogoMaisPerto } from '../sim/som';
import type { FaceDoFogo, FatosDoCorpo, Jogo, Ponto, Preparo, Quadro, Sistema, Tela } from './tipos';

/** O ensaio reacende o fogo em volta dela quando sobram menos células queimando que isto. */
const FOGO_DO_ENSAIO = 24;
/** Onde ele o reacende (m dela): na tela em pé e deitada, sem queimar o chão dela. */
const ANEL_DO_ENSAIO = { de: 2, ate: 9 } as const;
/** O incêndio de teste começa entre estas distâncias dela (m), no primeiro lugar com `basta` células secas no quadrado de meio lado `em`, ou no mais seco: numa ilha de seco no verde ele não andaria. */
const INCENDIO_DE_TESTE = { de: 7, ate: 34, em: 4, basta: 55 } as const;

/** A árvore de teste é a mais perto dela entre estas distâncias (m): inteira na tela, e sem queimar a criatura. */
const ARVORE_DE_TESTE = { de: 5, ate: 30 } as const;

/** O raio (m) da queimada de teste. */
const QUEIMADA_DE_TESTE = 11;

/** A grade de um mapa em preparo, com quantos selos ela já viu e o que a refaz se vier outro. */
interface Pronta extends Omit<Preparo, 'mapa' | 'estatico'> {
  readonly serra: Uint8Array | undefined;
  readonly verdor: Float32Array | undefined;
  readonly selos: number;
  readonly fogo: Fogo;
}

export function criarFogo(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'mudancas' | 'clima' | 'tempo' | 'vento' | 'camera' | 'chao' | 'criatura' | 'fauna' | 'corte' | 'troncos' | 'avisar'>) {
  let grade: Fogo | null = null, fumaca: Fumaca | null = null;
  const queimadura = new Queimadura(fogoJson), queimada = new Queimada(fogoJson);
  const prontas = new WeakMap<MapaGerado, Pronta>();
  /** Segue a chuva de agora e seca com os dias de jogo. */
  let chuvaRecente = 0;
  const sorte = new Rng(0x5eed1234);
  const copas = new CopasDoFogo<CopaParticula>();
  const vista = criarFogoView(jogo.palco, () => jogo.corte.desenho(), () => jogo.troncos.levados());
  let ouvindo = false;

  const daqui = (): Fogo => {
    if (!grade) throw new Error('o fogo foi lido antes de haver janela');
    return grade;
  };
  const celula = (x: number, z: number): { x: number; y: number } => {
    const [ox, oz] = daqui().origem;
    return { x: Math.floor(x - ox), y: Math.floor(z - oz) };
  };
  const montar = (mapa: MapaGerado, { vegetacao, serra, verdor }: Pick<Pronta, 'vegetacao' | 'serra' | 'verdor'>, comSelos = true): Fogo =>
    fogoDaJanela(mapa, vegetacao, comSelos ? jogo.mudancas.edicoes : [], fogoJson, serra, verdor);

  /** A árvore cortada não tem copa que arda. */
  function semCopa(fogo: Fogo, arvores: readonly Ponto[]): void {
    for (const a of arvores) {
      const c = { x: Math.floor(a.x - fogo.origem[0]), y: Math.floor(a.z - fogo.origem[1]) };
      if (fogo.dentro(c)) fogo.carga.arvore[fogo.indice(c)] = fogo.resta.arvore[fogo.indice(c)] = 0;
    }
  }

  /** Os dias de rebrota deste quadro (0 com o tempo voltando). */
  function avancarChuva(calendario: number): number {
    const dias = calendario / 86400;
    chuvaRecente = Math.max(jogo.clima.chuva, chuvaRecente * Math.exp(-dias));
    return jogo.tempo.velocidade < 0 ? 0 : dias;
  }
  function secura(): number {
    const { estacao, diaDaEstacao, diasDaEstacao } = jogo.tempo.estado();
    return securaDoTempo(estacao, diasDaEstacao > 0 ? diaDaEstacao / diasDaEstacao : 0.5, chuvaRecente, fogoJson);
  }
  /** Clima, estação, vento por célula e rebrota. */
  function ambiente(calendario: number): AmbienteFogo {
    const dias = avancarChuva(calendario), { superficie } = jogo.janela, [ox, oz] = daqui().origem;
    return {
      vento: { x: 0, y: 0 },
      chuva: jogo.clima.chuva,
      neve: jogo.clima.agora?.neve ?? 0,
      neveEm: (x, z) => superficie.neveEm(ox + x + 0.5, oz + z + 0.5),
      secura: secura(),
      crescimento: crescimentoDaEstacao(jogo.tempo.estado().estacao, fogoJson),
      dias,
      ventoEm: (x, z) => jogo.vento.em(ox + x + 0.5, oz + z + 0.5),
    };
  }
  const queimando = (x: number, z: number): boolean => daqui().estado(celula(x, z)) === 'queimando';
  const acender = (x: number, z: number, amb = ambiente(0)): void => void daqui().acender(celula(x, z), amb, jogo.janela.agua);

  return {
    mudou: {
      /** A parte comum passa com o fogo aceso e a queimada. */
      janela: () => {
        const { mapa } = jogo.janela, pronta = prontas.get(mapa), antes = daqui();
        grade = pronta?.selos === jogo.mudancas.edicoes.length ? pronta.fogo : montar(mapa, { vegetacao: pronta?.vegetacao ?? jogo.cena.vegetacao, serra: pronta?.serra, verdor: pronta?.verdor });
        // A janela que voltar a ser esta não herda a grade já usada.
        if (pronta) prontas.set(mapa, { ...pronta, selos: -1 });
        semCopa(grade, jogo.corte.derrubadas());
        grade.copiarSobreposicaoDe(antes, grade.origem[0] - antes.origem[0], grade.origem[1] - antes.origem[1]);
        queimada.sair(antes, grade);
        queimada.entrar(grade, antes, jogo.janela.agua);
        fumaca?.mudarPara(grade.origem);
      },
      salto: 'não o afeta', relevo: ({ selo }) => void aplicarSeloAoFogo(daqui(), selo, jogo.mudancas.edicoes),
      // É ele quem avisa a queimada, e as copas passam por `copasDePe` antes do aviso.
      queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
    },
    preparar({ mapa, vegetacao, estatico }: Preparo): void {
      const de = { vegetacao, serra: estatico?.serra, verdor: estatico?.verdor }, fogo = montar(mapa, de);
      prontas.set(mapa, { ...de, selos: jogo.mudancas.edicoes.length, fogo });
      if (grade) return;
      grade = fogo;
      semCopa(fogo, jogo.corte.derrubadas());
      queimada.ler(jogo.mudancas.queimadaDoSave(mapa.semente), fogo);
      queimada.entrar(fogo, null, jogo.janela.agua);
      fumaca = new Fumaca(fogo.largura, fogo.altura, fogo.origem, fogoJson);
      // A primeira, atrás da tela de carga: a herança roda sobre cópias, e a primeira troca do jogo não paga o código frio.
      for (const [dx, dz] of DESLOCAMENTOS) montar({ ...mapa, origem: [mapa.origem[0] + dx, mapa.origem[1] + dz] }, de, false).copiarSobreposicaoDe(fogo, dx, dz);
    },
    tela({ modo }: Tela): void {
      vista.facetada(modo === 'artistico');
    },
    aquecer(): void {
      if (ouvindo) return;
      ouvindo = true;
      // O chunk refeito ou novo entra com a flora inteira: a queima chega a ela no mesmo quadro.
      jogo.cena.grupoChunks.addEventListener('childadded', () => vista.floraMudou());
    },

    /** O tiro é de fogo: acende onde bate, e espanta e queima os bichos dali. */
    impactos({ impactos }: FatosDoCorpo): void {
      for (const { x, z } of impactos) {
        acender(x, z);
        queimadura.impacto(x, z);
        jogo.fauna.abalar('fogo', x, z);
      }
    },
    passo({ dt, tempo, calendario }: Quadro): void {
      const fogo = daqui(), { agua } = jogo.janela, clima = jogo.clima.agora;
      const raio = raioDaTempestade(sorte, clima?.tipo ?? '', clima?.chuva ?? 0, dt, fogo.largura, fogo.altura);
      if (!raio && fogo.nAtivos === 0 && !queimada.guarda) {
        // Apagado, o passo não lê o ambiente: só a chuva recente anda.
        avancarChuva(calendario);
        fogo.passo(dt, AMBIENTE_NEUTRO, agua);
      } else {
        const amb = ambiente(calendario);
        if (raio) fogo.acender(raio, amb, agua);
        fogo.passo(dt, amb, agua);
        queimada.passo(fogo, amb);
      }
      queimadura.passo(dt);
      fumaca?.passo(dt, fogo, jogo.vento.em);
      fumaca?.sustos(dt, (x, z) => jogo.fauna.abalar('fumaca', x, z));
      vista.atualizar(fogo, tempo, dt, jogo.camera.rig.focus, jogo.chao.visivel);
    },
    /** As copas que sobram, se alguma queimou ou voltou; senão `null`. */
    copas({ dt }: Quadro): readonly CopaParticula[] | null {
      const comCopa = copas.conferir(dt, daqui());
      if (comCopa) jogo.avisar.queimada({ comCopa });
      return comCopa;
    },

    get grade() { return daqui(); },
    guardar: () => (grade ? queimada.texto(grade) : ''),
    fere: (corpo) => queimadura.fere(corpo, queimando),
    fumaca: (x: number, z: number) => fumaca?.em(x, z) ?? 0,
    temFumaca: () => fumaca?.tem ?? false,
    maisPerto(x: number, z: number, raio: number) {
      const f = daqui();
      return fogoMaisPerto(f.origem, f.largura, f.calor, f.quentes(), x, z, raio);
    },
    semCopa(a) {
      const f = daqui(), c = { x: Math.floor(a.x - f.origem[0]), y: Math.floor(a.z - f.origem[1]) };
      return f.dentro(c) && f.copaQueimada(f.indice(c));
    },
    derrubou: (a) => semCopa(daqui(), [a]),
    dePe: (p) => !plantaQueimada(daqui(), p),
    abrigo: (plantas, x, z) => abrigoDePlantasDePe(plantas, daqui(), x, z),
    juncoDePe: (pe) => juncoDePe(pe, daqui()) !== null,
    miuda: (x: number, z: number) => (grade ? miudaDePe(grade, x, z) : 1),
    copasDePe(todas: readonly CopaParticula[], cortou: boolean) {
      const comCopa = copas.definir(todas, daqui(), cortou);
      return { comCopa, refazerChao: copas.refazerChao };
    },
    copasPerdidas: (janelas: number) => copas.soltar(janelas),

    testes: {
      queimando,
      grade: daqui,
      incendio(): boolean {
        // O momento é o de um verão sem chuva há dias, mesmo que o céu limpo só chegue no quadro seguinte.
        const hoje = ambiente(0);
        chuvaRecente = 0;
        const { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), amb = { ...hoje, chuva: 0, neve: 0, secura: secura() }, fogo = daqui(), { agua } = jogo.janela, { de, ate, em, basta } = INCENDIO_DE_TESTE;
        const seca = (c: { x: number; y: number }): boolean => fogo.dentro(c) && fogo.seca(fogo.indice(c), amb, agua);
        let onde: { x: number; y: number } | null = null, mais = 0;
        for (let r = de; r <= ate && mais < basta; r += 1.5) for (let k = 0; k < 16 && mais < basta; k++) {
          const c = celula(x + r * Math.cos((k * Math.PI) / 8), z + r * Math.sin((k * Math.PI) / 8));
          if (!seca(c)) continue;
          let n = 0;
          for (let dy = -em; dy <= em; dy++) for (let dx = -em; dx <= em; dx++) n += Number(seca({ x: c.x + dx, y: c.y + dy }));
          if (n > mais) [onde, mais] = [c, n];
        }
        return onde !== null && fogo.acender(onde, amb, agua);
      },
      arvore(): boolean {
        const hoje = ambiente(0);
        chuvaRecente = 0;
        const amb = { ...hoje, chuva: 0, neve: 0, secura: secura() }, { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), fogo = daqui(), { de, ate } = ARVORE_DE_TESTE;
        const perto: { c: { x: number; y: number }; d: number }[] = [];
        for (let dz = -ate; dz <= ate; dz++) for (let dx = -ate; dx <= ate; dx++) {
          const c = celula(x + dx, z + dz), d = Math.hypot(dx, dz);
          if (d >= de && d <= ate && fogo.dentro(c) && fogo.carga.arvore[fogo.indice(c)] > 0 && fogo.resta.arvore[fogo.indice(c)] > 0.9 && fogo.calor[fogo.indice(c)] <= 0) perto.push({ c, d });
        }
        return perto.sort((a, b) => a.d - b.d).some(({ c }) => fogo.acender(c, amb, jogo.janela.agua));
      },
      cadaPlanta(): readonly Combustivel[] {
        const hoje = ambiente(0);
        chuvaRecente = 0;
        const amb = { ...hoje, chuva: 0, neve: 0, secura: secura() }, fogo = daqui(), { grama, abrigosPlantas } = jogo.cena;
        const onde = lugaresDeCadaPlanta(fogo, jogo.chao.cena(jogo.criatura.corpo.pos), abrigosPlantas(), (x, z) => grama.alturaEm(x, z));
        return COMBUSTIVEIS.filter((c) => onde.get(c)?.filter((p) => fogo.acender(celula(p.x, p.z), amb, jogo.janela.agua)).length);
      },
      queimada(capim: number): boolean {
        const fogo = daqui(), { capim: dias, arbusto, arvore } = fogoJson.camadas, p = jogo.chao.cena(jogo.criatura.corpo.pos);
        let n = 0;
        for (let dz = -QUEIMADA_DE_TESTE; dz <= QUEIMADA_DE_TESTE; dz++) for (let dx = -QUEIMADA_DE_TESTE; dx <= QUEIMADA_DE_TESTE; dx++) {
          const c = celula(p.x + dx, p.z + dz), i = fogo.indice(c), a = Math.atan2(dz, dx);
          if (Math.hypot(dx, dz) > QUEIMADA_DE_TESTE * (0.85 + 0.1 * Math.sin(3 * a) + 0.05 * Math.sin(7 * a)) || !fogo.dentro(c)) continue;
          // Só onde o fogo de verdade passaria: a margem e o banhado não queimam.
          if (fogo.exposta[i] || fogo.calor[i] > 0 || fogo.carga.capim[i] <= 0 || fogo.umidade(i, AMBIENTE_NEUTRO, jogo.janela.agua) >= fogoJson.campo.umidade_nao_queima) continue;
          // A mesma idade em dias, camada por camada.
          fogo.restaurar(i, capim, (capim * dias.rebrota_dias) / arbusto.rebrota_dias, (capim * dias.rebrota_dias) / arvore.rebrota_dias);
          fogo.apagouEm[i] = capim > 0 ? 0 : Math.max(1e-3, fogo.relogio);
          fogo.semBrasa[i] = 0;
          n++;
        }
        return n > 0;
      },
      manterAceso(): void {
        if (daqui().queimando() >= FOGO_DO_ENSAIO) return;
        const { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), amb = ambiente(0), fogo = daqui(), { de, ate } = ANEL_DO_ENSAIO;
        for (let dz = -ate; dz <= ate; dz++) for (let dx = -ate; dx <= ate; dx++) {
          const r = Math.hypot(dx, dz), c = celula(x + dx, z + dz);
          // A cena se mede logo: o fogo dela já nasce crescido, e não fagulha.
          if (r >= de && r <= ate && fogo.acender(c, amb, jogo.janela.agua)) fogo.calor[fogo.indice(c)] = fogo.calorCheio(fogo.indice(c));
        }
      },
    },
  } satisfies Sistema & FaceDoFogo & Record<string, unknown>;
}
