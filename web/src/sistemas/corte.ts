/**
 * O CORTE (VF1e): o que os golpes já cortaram no mundo (`sim/corte`), a árvore que tomba agora e o que ficou no chão. O resto do
 * jogo pergunta aqui o que segue de pé. O golpe é o do bote, até as habilidades de vento, e o do teste. As árvores saem uma por quadro: a
 * conta de onde ela cai e a malha deitada dela custam alguns ms cada.
 */
import { criarCorteView, type Cortada, type Entalhada, type Tombo } from '../corte_view';
import { largarFrutos } from '../frutos_view';
import { assetFloraAtual } from '../mundo_chunks';
import { obstaculosNaAgua } from '../sim/agua_fluidez';
import { balancoDe, type Balanco } from '../sim/balanco_baque';
import { malhaEntalhada } from '../sim/arvore_cortada';
import type { Baque, Barreira, Vao } from '../sim/baque';
import { formasDeCaidas, type FormaCaida } from '../sim/caidas';
import { CONTATO_DADOS, colisoresDaFlora, raioDoTroncoEmPe } from '../sim/contato';
import {
  CORTE, Cortes, alturaDoCorte, arvoresNoGolpe, chaveDe, entalheDe, escalaDaDeitada, girarNaQueda, itensDaCortada, itensDeitados, quandoGira, tocoCortado, troncoCortado, type CaidaDoPlano, type Golpe, type Levada, type Queda,
} from '../sim/corte';
import { arvoreDesenhada, copaCaidaDoTronco, medidaCortada, troncoDePe } from '../sim/flora_plano';
import { tetosDoEntalhe, type Entalhe } from '../sim/entalhe';
import { folhaNaCopa, folhagemDaArvore } from '../sim/folhas_especie';
import { fracaoDoAno } from '../sim/frutos';
import type { ArvoreMapa } from '../sim/mapa/vegetacao';
import { SUPERFICIE } from '../sim/mundo';
import { distAoSegmento } from '../sim/rng';
import { medidasDe } from '../sim/animal';
import { golpesDe } from '../sim/golpes';
import { pesoDoTronco, pesoNaBoca } from '../sim/tronco_levado';
import { PERTO_M } from '../barreiras';
import type { FaceDoCorte, FatosDoCorpo, ForaDoLugar, Jogo, Ponto, Quadro, Sistema } from './tipos';

/** O golpe dela: a quanto dela começa e a meia largura (m), com a força de uma lâmina fraca. */
const GOLPE = { de: 0.3, meia: 0.4, forca: 1 } as const;
/** Até onde (m) vai o do teste; e quanto o do bote passa do pouso, para pegar o tronco diante do qual o voo para. */
const TESTE_ATE = 3.2, ALEM_DO_POUSO = 0.5;
/** TESTE: a que distância do tronco que vai cair ela aparece (m). */
const AO_LADO_M = 1.1;

/** A que o corpo de alguém leva: cai de uma vez, já inclinada disto (rad), neste ritmo, para o lado em que está dele, a isto (rad) do rumo. */
const LEVADA = { de: 0.15, ritmo: 5.5, lado: 0.7 } as const;

/** Uma que tomba: nos primeiros quadros as malhas dela se fazem, e a de pé ainda aparece. */
interface Tombando extends Cortada { /** Quantas vezes mais depressa que só pelo peso. */ ritmo: number; /** Os golpes que levou, com o último. */ golpes: readonly Entalhe[]; faltam: number; tombo: Tombo | null; t: number; /** A linha do tronco, como ele vai ficar. */ forma: FormaCaida; /** O que a copa tem de folha, se o fogo não a levou. */ copa: { folhagem: number; folhas: number } | null; /** Como balança depois da batida. */ balanco: Balanco }
/** O giro (rad) em que o tronco ainda está alto para todos, e em quanto tempo (s) sai de cima dele quem pousou ali. */
const PERTO_DO_CHAO = 0.3, SAI_DEPOIS_S = 0.1;
/** Até onde (m), do tronco que desce, se olha o que barra quem sai. */
const EM_VOLTA = 5;
/** O alcance do susto é de uns metros: a árvore inteira espanta em alguns pontos dela. */
const SUSTOS = [0.25, 0.65, 1] as const;

export function criarCorte(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'mudancas' | 'chao' | 'criatura' | 'elemento' | 'vento' | 'fogo' | 'fauna' | 'tempo'>) {
  const cortes = new Cortes(), vista = criarCorteView(jogo.palco);
  let lido = false;
  const fila: { a: ArvoreMapa; g: Golpe; ritmo?: number }[] = [];
  let tombando: Tombando[] = [];
  /** As que já bateram e ainda balançam (`t` desde a batida): no contato estão deitadas; no desenho, com a malha própria. */
  let assentando: Tombando[] = [];
  /** As que bateram no chão neste quadro, e as que alguém no ar ainda sobrevoava na batida. */
  const baques: Baque[] = [];
  let pousando: Tombando[] = [];
  /** O que já está no desenho e no contato: a cena, as árvores dela e a versão dos cortes. `sujo`: refazer tudo; `mudou`: só o que for outro. */
  const posto = { mundo: null as unknown, arvores: null as unknown, versao: -1, sujo: false, mudou: false, desenho: [null] as (Queda | null)[], contato: [null] as (Queda | null)[] };
  /** O tronco e o toco das que estão no chão, para o contato e a água. */
  let deitados: Omit<Parameters<typeof jogo.cena.porCortadas>[0], 'rocado'> = { formas: [], colisores: [], naAgua: [] };
  /** Os troncos das que já assentaram, e de que cada um é. */
  let noChao: CaidaDoPlano[] = [];
  const cortadaDe = new WeakMap<CaidaDoPlano, Cortada>();
  /** O tronco das árvores de pé, por célula, enquanto a janela e o chão forem os mesmos. */
  const troncos = new Map<string, { raio: number; altura: number } | null>();
  let porCelula: { arvores: unknown; de: Map<string, ArvoreMapa> } = { arvores: null, de: new Map() };
  const desenho = { versao: 0, derrubadas: new Set<string>(), entalhadas: new Set<string>(), mato: cortes.matoCortadoEm() };
  /** A última resposta de `dePe` por lista: quem pergunta a cada quadro compara a identidade. */
  const respostas = new WeakMap<object, { n: number; versao: number; lista: readonly Ponto[] }>();

  const daqui = (): Cortes => {
    if (!lido) {
      lido = true;
      cortes.ler(jogo.mudancas.cortesDoSave(jogo.janela.mapa.semente));
    }
    return cortes;
  };
  function dePe<T extends Ponto>(arvores: readonly T[]): readonly T[] {
    const { versao } = daqui(), tem = respostas.get(arvores);
    if (tem && tem.n === arvores.length && tem.versao === versao) return tem.lista as readonly T[];
    const lista = cortes.dePe(arvores);
    respostas.set(arvores, { n: arvores.length, versao, lista });
    return lista;
  }
  function arvoreEm({ x, z }: Ponto): ArvoreMapa | undefined {
    const { arvores } = jogo.cena.vegetacao;
    if (porCelula.arvores !== arvores) {
      porCelula = { arvores, de: new Map(arvores.map((a) => [chaveDe(a.x, a.z), a])) };
      troncos.clear();
    }
    return porCelula.de.get(chaveDe(x, z));
  }
  const montar: Parameters<typeof vista.deitadas>[2] = (itens) => jogo.cena.montarFlora(itens);
  const raioEmPe = (a: ArvoreMapa): number => raioDoTroncoEmPe(a.porte, CONTATO_DADOS.raio_arvore_m);

  function cortada(a: ArvoreMapa, queda: Queda): Cortada | null {
    const asset = assetFloraAtual(), d = asset && arvoreDesenhada(asset, a, jogo.janela.mapa.semente, jogo.chao.leito);
    return d && { queda, desenho: { ...d, x: a.x, z: a.z, giro: a.giro, copa: medidaCortada(asset, d.tronco)?.k ?? 1 } };
  }

  const deitado = ({ queda, desenho: d }: { readonly queda: Queda; readonly desenho: { readonly tronco: string } }) => troncoCortado(queda, d.tronco, copaCaidaDoTronco(assetFloraAtual()!, d.tronco) ?? undefined);

  /** A que está no chão, para quem a leva ou empurra, e o que dela se desenha. */
  const noPlano = (c: Pick<Levada, 'queda' | 'desenho'>): { de: CaidaDoPlano; itens: ForaDoLugar['itens'] } => {
    const itens = itensDeitados(c.queda, c.desenho);
    return { de: { ...deitado(c), cor: c.desenho.cor, peca: itens[0].malha }, itens };
  };
  const comoEstava = (l: Levada): ForaDoLugar => ({ ...noPlano(l), onde: l });

  /** O tronco que desce, para quem está embaixo; `atraso`: ele já pousou, e quem volta do ar sai em mais ou menos isto (s). */
  function vaoDe({ queda, forma, t, ritmo }: Tombando, dt: number, atraso?: number): Vao {
    const { x0, z0, x1, z1, raio } = forma, { mundo } = jogo.janela, perto = (x: number, z: number, r: number): boolean => distAoSegmento(x, z, x0, z0, x1, z1) < r + EM_VOLTA;
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, ex = (x1 - x0) / L, ez = (z1 - z0) / L;
    const tronco = (f: FormaCaida): Barreira => ({ ax: f.x0, az: f.z0, bx: f.x1, bz: f.z1, raio: f.raio, altura: f.altura });
    return {
      faixa: { x: x0, z: z0, x1, z1, raio }, dt,
      // O chão dali, a ponte ou a laje o deixam mais perto do tronco, ou mais longe, que o chão do pé.
      falta: (s, alto) => atraso ?? (quandoGira(queda, Math.atan2(s, alto + jogo.chao.doCorpo(x0 + ex * s, z0 + ez * s, 0) - queda.y)) - t) / ritmo,
      barra: [
        ...jogo.cena.colisoresCorpo().filter((c) => c.tipo !== 'travessia' && perto((c.ax + c.bx) / 2, (c.az + c.bz) / 2, c.raio + Math.hypot(c.bx - c.ax, c.bz - c.az) / 2)),
        ...dePe(jogo.cena.vegetacao.arvores).filter((a) => perto(a.x, a.z, 1)).map((a) => ({ ax: a.x, az: a.z, bx: a.x, bz: a.z, raio: raioEmPe(a), altura: Infinity })),
        ...tombando.filter((o) => o.tombo && o.forma !== forma).map((o) => tronco(o.forma)),
        // A que bateu neste mesmo quadro ainda não está no contato.
        ...baques.map((b) => ({ ax: b.x, az: b.z, bx: b.x1, bz: b.z1, raio: b.raio, altura: 2 * b.raio })),
      ],
      firme(x, z) {
        const p = jogo.chao.px(x, z);
        return jogo.chao.dentro(x, z) && mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) !== 'terreno' && !mundo.falesiaEm(p);
      },
      fundura: jogo.chao.funduraSentida,
    };
  }
  /** O tronco chegou: quem estava embaixo já saiu, e o que salta, o som e o susto são de quem lê. */
  function baterNoChao(c: Tombando): void {
    const { x0, z0, x1, z1, raio, copa } = c.forma;
    baques.push({ x: x0, z: z0, x1, z1, raio, copa: c.copa && copa ? { x: copa.x, z: copa.z, a: copa.a, b: copa.b, ...c.copa } : null });
    for (const k of SUSTOS) jogo.fauna.abalar('baque', x0 + (x1 - x0) * k, z0 + (z1 - z0) * k);
  }

  /** Um golpe numa árvore: `true` se ela caiu. `ritmo`: levada por um corpo, e não só pelo peso. */
  function bater(a: ArvoreMapa, g: Golpe, ritmo = 1): boolean {
    const asset = assetFloraAtual(), { leito } = jogo.chao, viva = asset && troncoDePe(asset, a, jogo.janela.mapa.semente, leito, alturaDoCorte);
    if (!viva || daqui().caiu(a.x, a.z)) return false;
    const perto = jogo.cena.vegetacao.arvores.filter((o) => Math.hypot(o.x - a.x, o.z - a.z) < 2 * viva.altura).map((o) => ({ x: o.x, z: o.z, raio: raioEmPe(o) }));
    const emVolta = { chao: leito, arvores: perto, noChao: jogo.cena.colisoresCorpo(), caidas: jogo.cena.troncos() };
    const golpes = [...cortes.entalhes(a.x, a.z), entalheDe(g)], queda = cortes.golpear({ ...viva, queimada: jogo.fogo.semCopa(a) }, g, emVolta);
    if (!queda) {
      jogo.vento.bater({ x: g.x0, z: g.z0 }, a);
      return false;
    }
    const c = cortada(a, queda);
    if (c) {
      const [forma] = formasDeCaidas([deitado(c)]), folhagem = folhagemDaArvore(a);
      tombando.push({ ...c, ritmo, golpes, tetos: tetosDoEntalhe(golpes, viva.raio, a.giro, medidaCortada(asset, c.desenho.tronco)!.discos, true), faltam: 2, tombo: null, t: ritmo > 1 ? quandoGira(queda, LEVADA.de) : 0, forma, balanco: balancoDe(queda, cortes.embaixo(queda, emVolta)), copa: queda.queimada ? null : { folhagem: folhagem.indice, folhas: folhaNaCopa(folhagem, a.porte ?? 1, fracaoDoAno(jogo.tempo.estado())) } });
    }
    jogo.chao.tirarArvores([a]);
    jogo.fogo.derrubou(a);
    largarFrutos(a.x, a.z);
    return true;
  }

  /** Um quadro das que balançam no chão; a que parou passa a ser das deitadas do desenho. */
  function assentar(dt: number): void {
    for (const c of assentando) {
      c.t += dt;
      if (c.t < c.balanco.dura) c.tombo!.balancar(c.balanco, c.t);
      else {
        c.tombo!.soltar();
        posto.mudou = true;
      }
    }
    assentando = assentando.filter((c) => c.t < c.balanco.dura);
  }

  /** Um quadro das que tombam; a que chegou ao chão passa a balançar. `prepara`: há tempo para fazer as malhas da próxima. */
  function tombar(dt: number, prepara: boolean): void {
    for (const c of tombando) {
      if (c.tombo) {
        c.t += dt * c.ritmo;
        const caminho = girarNaQueda(c.queda, c.t);
        c.tombo.por(caminho);
        // Antes disso ninguém está ao alcance dele, nem rente ao pé.
        if (caminho.angulo > PERTO_DO_CHAO) {
          const vao = vaoDe(c, dt);
          jogo.fauna.abrirCaminho(vao);
          if (jogo.criatura.abrirCaminho(vao) && caminho.parte >= 1) pousando.push(c);
        }
        if (caminho.parte < 1) continue;
        tombando = tombando.filter((o) => o !== c);
        baterNoChao(c);
        assentando.push(Object.assign(c, { t: 0 }));
        posto.mudou = true;
      } else if (!prepara) {
        continue;
      } else if (c.faltam > 0) {
        // O tronco num quadro e a copa no outro: montar e soltar deixa a malha feita.
        const item = itensDaCortada(c.queda, c.desenho)[c.faltam--];
        if (item) montar([item])?.descartar();
        return;
      } else {
        const asset = assetFloraAtual()!;
        c.tombo = vista.tombar(c, medidaCortada(asset, c.desenho.tronco)!, montar);
        c.tombo?.por(girarNaQueda(c.queda, c.t));
        if (!c.tombo) tombando = tombando.filter((o) => o !== c);
        posto.sujo = true;
        return;
      }
    }
  }

  /** O tronco de uma que levou estes golpes e segue de pé. */
  function entalhada(asset: NonNullable<ReturnType<typeof assetFloraAtual>>, a: ArvoreMapa, golpes: readonly Entalhe[]): ReturnType<Entalhada['feita']> {
    const de = [asset, a, jogo.janela.mapa.semente, jogo.chao.leito] as const, viva = troncoDePe(...de, alturaDoCorte), d = arvoreDesenhada(...de), m = d && medidaCortada(asset, d.tronco);
    return viva && m && {
      desenho: { ...d, x: a.x, z: a.z, giro: a.giro, copa: m.k }, corte: JSON.stringify([d.tronco, viva.raio, a.giro, golpes]),
      malha: () => malhaEntalhada(asset.meshes[d.tronco], m, tetosDoEntalhe(golpes, viva.raio, a.giro, m.discos)),
    };
  }

  /** O que está deitado na janela de agora, no desenho e no contato. */
  function refazer(sujo: boolean, cortou: boolean): void {
    const { arvores } = jogo.cena.vegetacao, asset = assetFloraAtual(), caidas: Cortada[] = [], tocos: Cortada[] = [], paradas: Cortada[] = [], soTocos: Cortada[] = [], balancam = new Set<Cortada>();
    desenho.derrubadas.clear();
    for (const a of arvores) {
      const queda = cortes.quedaDe(a.x, a.z), agora = queda && tombando.find((c) => c.queda === queda);
      if (!queda || (agora && !agora.tombo)) continue;
      const assenta = assentando.find((c) => c.queda === queda), c = agora ?? assenta ?? cortada(a, queda);
      if (!c) continue;
      if (assenta) balancam.add(assenta);
      desenho.derrubadas.add(chaveDe(a.x, a.z));
      // A que alguém levou dali é só o toco.
      const foi = !agora && !assenta && cortes.foiLevada(queda);
      (agora || foi ? tocos : caidas).push(c);
      // No desenho, a que balança é só o toco: o resto é a malha própria dela.
      (agora || assenta || foi ? soTocos : paradas).push(c);
    }
    // A que balançava e saiu da janela, ou foi com a cratera, não tem mais o que assentar.
    for (const c of assentando) if (!balancam.has(c)) c.tombo!.soltar();
    assentando = assentando.filter((c) => balancam.has(c));
    const lista = (deitadas: readonly Cortada[], dePeSo: readonly Cortada[]) => [...deitadas.map((c) => c.queda), null, ...dePeSo.map((c) => c.queda)];
    const outra = (antes: readonly unknown[], agora: readonly unknown[]): boolean => sujo || agora.length !== antes.length || agora.some((q, i) => q !== antes[i]);
    const noDesenho = lista(paradas, soTocos), noContato = lista(caidas, tocos), outroDesenho = outra(posto.desenho, noDesenho);
    if (outroDesenho) vista.deitadas(paradas, soTocos, montar);
    if (outroDesenho) {
      noChao = paradas.map((c): CaidaDoPlano => {
        const it = noPlano(c).de;
        cortadaDe.set(it, c);
        return it;
      });
    }
    // O golpe que só cortou mato não mexe no que está deitado: as mesmas listas, e ninguém refaz o contato nem a água.
    if (outra(posto.contato, noContato)) {
      const troncos = caidas.map(deitado);
      deitados = {
        formas: formasDeCaidas(troncos), colisores: [...colisoresDaFlora(troncos), ...[...caidas, ...tocos].map((c) => tocoCortado(c.queda))],
        naAgua: obstaculosNaAgua(troncos, jogo.chao.aguaDoMapa),
      };
    }
    Object.assign(posto, { desenho: noDesenho, contato: noContato });
    jogo.cena.porCortadas({ ...deitados, rocado: (x, z) => cortes.matoCortado(x, z) });
    const abertas = new Map(cortes.entalhadas().map((e) => [chaveDe(e.x, e.z), e.entalhes]));
    // A que vai tombar segue com o corte que tinha até as malhas da queda ficarem prontas.
    for (const c of tombando) if (!c.tombo) abertas.set(chaveDe(c.queda.x, c.queda.z), c.golpes.slice(0, -1));
    const entalhadas = arvores.flatMap((a): Entalhada[] => {
      const chave = chaveDe(a.x, a.z), golpes = abertas.get(chave);
      return golpes?.length && asset ? [{ chave, golpes: golpes.length, feita: () => entalhada(asset, a, golpes) }] : [];
    });
    vista.entalhes(entalhadas, sujo, montar);
    desenho.entalhadas.clear();
    for (const { chave } of entalhadas) desenho.entalhadas.add(chave);
    // No toque nada aparece nem some: o fogo não relê a flora.
    if (outroDesenho || cortou) desenho.versao++;
  }

  /** Corta o mato por onde passa e põe na fila as árvores que toca: quantas são. */
  function golpear(g: Golpe): number {
    daqui().cortarMato(g);
    const tocadas = arvoresNoGolpe(g, dePe(jogo.cena.vegetacao.arvores).map((a) => ({ x: a.x, z: a.z, raio: raioEmPe(a), a })));
    fila.push(...tocadas.map(({ a }) => ({ a, g })));
    return tocadas.length;
  }
  /** O golpe dela, de `p` para o rumo `(vx, vz)`, até `ate` m dali. */
  function golpearDaqui(p: Ponto, vx: number, vz: number, ate: number): number {
    const l = Math.hypot(vx, vz) || 1, dx = vx / l, dz = vz / l, { de, meia, forca } = GOLPE;
    return golpear({ x0: p.x + dx * de, z0: p.z + dz * de, x1: p.x + dx * ate, z1: p.z + dz * ate, meia, forca });
  }

  /** O raio dela de pé, e o peso que teria cortada: todo, e para quem a pega pelo pé. */
  function seCair(a: ArvoreMapa): { raio: number; kg: number; pe: number } | null {
    const asset = assetFloraAtual(), d = asset && arvoreDesenhada(asset, a, jogo.janela.mapa.semente, jogo.chao.leito), t = d && troncoDePe(asset, a, jogo.janela.mapa.semente, jogo.chao.leito, alturaDoCorte);
    if (!d || !t) return null;
    const it = deitado({ queda: { x: a.x, z: a.z, y: 0, raio: t.raio, escala: escalaDaDeitada(t.altura), rumo: 0, desce: 0 }, desenho: d });
    return { raio: t.raio, kg: pesoDoTronco(it), pe: pesoNaBoca(it, 0) };
  }

  return {
    mudou: {
      janela: 'relê a cada uso', salto: 'não o afeta', relevo: () => { posto.sujo = true; troncos.clear(); }, queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
    },
    /** O bote com o elemento corta por onde ela voa; o pulo automático, não. */
    bote({ corpo, eventos }: FatosDoCorpo): void {
      if (!eventos.includes('bote:on') || !jogo.elemento.ativo()) return;
      const de = jogo.chao.cena(corpo._boteDe), ate = jogo.chao.cena(corpo._boteAte), vx = ate.x - de.x, vz = ate.z - de.z, vai = Math.hypot(vx, vz);
      // Contra o tronco ou o paredão ela sobe no lugar: o golpe vai para onde ela olha.
      if (vai > 0.05) golpearDaqui(de, vx, vz, vai + ALEM_DO_POUSO);
      else golpearDaqui(de, corpo.olhar.x, corpo.olhar.y, ALEM_DO_POUSO);
    },

    /** `true`: caiu árvore neste quadro, e as listas de quem as lê mudaram. */
    passo({ dt }: Quadro): boolean {
      const { mundo } = jogo.janela, { arvores } = jogo.cena.vegetacao, { versao } = daqui();
      if (posto.mundo !== mundo) {
        posto.mundo = mundo;
        // O bloqueio da janela nova nasceu com a lista inteira.
        jogo.chao.tirarArvores(arvores.filter((a) => cortes.caiu(a.x, a.z)));
      }
      baques.length = 0;
      pousando = pousando.filter((c) => jogo.criatura.abrirCaminho(vaoDe(c, dt, SAI_DEPOIS_S)));
      const vez = fila.shift(), caiu = !!vez && bater(vez.a, vez.g, vez.ritmo);
      assentar(dt);
      tombar(dt, !caiu);
      if (posto.sujo || posto.mudou || posto.arvores !== arvores || posto.versao !== versao) {
        const sujo = posto.sujo || posto.arvores !== arvores, cortou = posto.versao !== versao;
        Object.assign(posto, { arvores, versao, sujo: false, mudou: false });
        refazer(sujo, cortou);
      }
      return caiu;
    },

    dePe,
    rocado: (x: number, z: number) => daqui().matoCortado(x, z),
    derrubadas: () => daqui().derrubadas(),
    baques: () => baques,
    tronco(p: Ponto) {
      const a = arvoreEm(p), asset = assetFloraAtual();
      if (!a || !asset || daqui().caiu(a.x, a.z)) return null;
      const chave = chaveDe(a.x, a.z);
      let t = troncos.get(chave);
      if (t === undefined) troncos.set(chave, (t = troncoDePe(asset, a, jogo.janela.mapa.semente, jogo.chao.leito, alturaDoCorte)));
      return t;
    },
    derrubar(p: Ponto, dx: number, dz: number): void {
      const a = arvoreEm(p), t = a && this.tronco(p);
      if (!a || !t) return;
      const de = jogo.chao.cena(jogo.criatura.corpo.pos), lado = (a.z - de.z) * dx - (a.x - de.x) * dz >= 0 ? 1 : -1, c = Math.cos(LEVADA.lado), s = Math.sin(LEVADA.lado) * lado;
      const rx = dx * c - dz * s, rz = dz * c + dx * s, { de: antes, meia } = GOLPE;
      fila.push({ a, g: { x0: a.x - rx * antes, z0: a.z - rz * antes, x1: a.x + rx * antes, z1: a.z + rz * antes, meia, forca: (2 * t.raio) / CORTE.golpe.raio_por_golpe }, ritmo: LEVADA.ritmo });
    },
    deitados: () => noChao,
    levar(p: Ponto): ForaDoLugar | null {
      const it = noChao.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.01), c = it && cortadaDe.get(it), l = c && cortes.levar(c.queda.x, c.queda.z, c.desenho);
      return l ? comoEstava(l) : null;
    },
    levadas: () => (assetFloraAtual() ? daqui().levadas().map(comoEstava) : null),
    desenho: () => desenho,
    guardar: () => daqui().texto(),
    testes: {
      golpe: (g?: Golpe): number => {
        if (g) return golpear(g);
        const { pos, olhar } = jogo.criatura.corpo;
        return golpearDaqui(jogo.chao.cena(pos), olhar.x, olhar.y, TESTE_ATE);
      },
      aoLado(x: number, z: number, n: number) {
        const { mundo } = jogo.janela, { animal } = jogo.criatura.corpo, c = golpesDe(animal).carrega, p = medidasDe(animal).empurra?.meio_kg;
        // A pequena, a média e a grande, na medida da força dele.
        const faixas = p ? [[p.anda * 0.1, p.anda * 0.4], [p.anda * 0.5, p.anda * 0.9], [p.anda * 1.1, p.corre]] : c ? [[c.livre_kg, c.leva_kg * 0.8], [c.leva_kg * 2, c.maximo_kg * 0.9], [c.maximo_kg * 1.2, 800]] : [[8, 800]];
        const [min, max] = faixas[n % faixas.length];
        const longe = (a: Ponto): number => Math.hypot(a.x - x, a.z - z);
        for (const a of dePe(jogo.cena.vegetacao.arvores).filter((o) => longe(o) < PERTO_M).sort((o, b) => longe(o) - longe(b))) {
          const t = seCair(a);
          if (!t || t.pe < min || t.pe > max) continue;
          for (let k = 0; k < 8; k++) {
            const r = (k * Math.PI) / 4, px = a.x + (t.raio + AO_LADO_M) * Math.cos(r), pz = a.z + (t.raio + AO_LADO_M) * Math.sin(r);
            if (!jogo.chao.dentro(px, pz) || jogo.chao.fundura(px, pz) > 0 || !mundo.andavel(mundo.celulaDe(jogo.chao.px(px, pz)), SUPERFICIE)) continue;
            return { x: px, z: pz, olha: { x: -Math.cos(r), y: -Math.sin(r) }, kg: t.kg, a };
          }
        }
        return null;
      },
    },
  } satisfies Sistema & FaceDoCorte & Record<string, unknown>;
}
