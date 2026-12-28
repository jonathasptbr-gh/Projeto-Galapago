# Ensaio de estilo: a receita

Ensaio para ver imagens, **não é código para publicar**. Base: commit `81a39c06`. Referência de estilo citada: o jogo *The Edge of Water* (imagens dele não entram aqui).

## Como rodar

Sempre sobre uma cópia limpa do commit base (`git worktree add`), da raiz dela. Cada script falha se o texto que troca tiver mudado.

- Rodada 1: `python3 -I v1.py` (imagem 1); depois `v2.py` (imagem 2); depois `v3.py` (imagem 3). São cumulativos.
- Tons (já com o estilo 3): `python3 -I tom.py <frio|vivo|quente> <verde|outono>` e em seguida `python3 -I massa.py <topo>`; topo 1.3 no frio, **1.12 no vivo** e no quente.
- A cada troca: `cd web && pnpm build`.

Captura: `tools/captura.sh --local --largura 720 --altura 1280 --saida X.png` mais:

| cena | opções | script |
|---|---|---|
| mata primavera (rodada 1) | `--semente 5 --na-agua` | |
| lago primavera | `--semente 42 --na-agua --zoom 0.8` | `verde` |
| mata outono | `--semente 5 --na-agua --estacao 2` | `outono` |
| margem outono | `--semente 99 --na-agua --estacao 2` | `outono` |

## O que cada um troca

- `v1.py`: cor e contraste (`dados/estilo.json`, `dados/folhagem.json`), grama achatada (`grama_view.ts`), lobo emissivo (`criatura_estilo.ts`).
- `v2.py`: copas em massa (`flora_t3_bin.ts`: normais radiais e cor por altura; `copa_t3_view.ts`: textura quase lisa e corte de alfa 0,5→0,22). São os mesmos cartões, não volumes.
- `v3.py`: sombra (raio 4→9, intensidade 1→0,72, mapa 4096→1024 em `qualidade.ts` e `mundo_chunks.ts`).
- `tom.py`: v1 + v3 com os valores do tom. `massa.py`: v2 com o topo por argumento.

## Tom B (vivo); os valores só estão no `tom.py`

| o que | valor |
|---|---|
| copa primavera e verão: cor_a, cor_b, mistura | [0.24,0.54,0.22], [0.40,0.66,0.22], 0.55 |
| copa outono: cor_a, cor_b, mistura | [0.96,0.66,0.16], [0.80,0.28,0.14], 0.72 |
| grama, tom fixo (verde; outono), quanto achata | (0.18,0.30,0.05); (0.33,0.25,0.05), 0.35 |
| topo, meio, base da copa | 1.12, 0.92, 0.55 |
| tinta_sombra, forca_sombra | #1f4f62, 0.55 |
| tinta_luz, forca_luz | #ffe0a0, 0.12 |
| grama_base_cor, base, ponta, variação, grão, mancha | #557f48, 0.56, 0.72, 0.18, 0.1, 0.8 |
| contraste, saturação | 1.08, 1.14 |
| criatura claro, escuro, emissivo | #ffffff, #22100a, 0.22 |

## O que ficou errado ou sem prova

- Outono com chuva achata o contraste; os tons ficam parecidos.
- Junco e água quase não mudaram; o junco destoa.
- Grama com tom fixo por script: no jogo tem de seguir a estação.
- Copas claras e um pouco leitosas na rodada 1.
- Nada medido em desempenho. Mapa 1024: densidade não conferida em execução; só imagem parada, render por software, perfil ALTA.
- Não vistos: inverno, neve, noite, movimento.
