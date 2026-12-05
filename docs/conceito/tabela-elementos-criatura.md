# Tabela de Elementos da Criatura — 5 × 5

> Referência de design para o sistema de progressão/habilidades elementais da criatura.
> Item **#13 da Fase 3** do [roadmap](../ROADMAP.md). Depende da decisão de design do núcleo de jogo.

---

## Matriz 5 × 5 (Primário ↓ / Secundário →)

| Primário ↓ / Secundário → | **Terra** | **Água** | **Ar** | **Fogo** | **Energia** |
|---------------------------|-----------|----------|--------|----------|-------------|
| **Terra** | Terremoto | Vegetal | Carapaça alada | Metal | Cristal |
| **Água** | Lodo | Maremoto | Nuvem | Gêiser | Gelo |
| **Ar** | Poeira | Tempestade | Furacão | Fumaça | Som |
| **Fogo** | Lava | Brasas | Plasma | Explosão | Eletricidade |
| **Energia** | Fósseis | Ácido | Vazio | Luz | **Mitológico** |

---

## Regras Fundamentais

### 1. Ordem de Absorção
- **Elemento Primário (1º):** Define a **substância, defesa e silhueta** da criatura. É a "base" do corpo.
- **Elemento Secundário (2º):** Define o **ataque, mobilidade e comportamento**. É a "expressão" ativa.

> Exemplo: **Terra (Primário) + Ar (Secundário) = Carapaça alada**
> - Corpo denso, defensivo, silhueta pesada (Terra)
> - Ataque aéreo, mobilidade vertical, comportamento de planador (Ar)

### 2. Catástrofes (Elementos Iguais)
Combinações de mesmo elemento representam **catástrofes naturais em expressão máxima** — picos de poder, instáveis, de curta duração ou alto custo.

| Combinação | Catástrofe | Natureza |
|------------|------------|----------|
| Terra + Terra | **Terremoto** | Onda sísmica local, derruba estruturas, atordoa em área |
| Água + Água | **Maremoto** | Onda massiva, varre tudo à frente, recuo violento |
| Ar + Ar | **Furacão** | Vórtice sustentado, puxa inimigos, nega projéteis |
| Fogo + Fogo | **Explosão** | Detonação instantânea, dano massivo em raio, auto-dano |
| Energia + Energia | **Mitológico** | *(ver regra 3)* |

### 3. A Exceção Mitológica
**Energia + Energia = Mitológico** — única combinação que foge da lógica de "fenômeno natural".

- Gera uma **criatura com identidade única e sprite próprio** (inspirada em animais primitivos/extintos).
- **Sem módulos de mutação** — não segue o sistema de partes intercambiáveis.
- Exemplo visual: *Tiktaalik, Anomalocaris, Hallucigenia, Opabinia* — formas "impossíveis" da explosão cambriana.
- É o **pico de progressão** da linhagem Energia; não há "além".

### 4. Energia Pura (Primário = Energia, sem Secundário)
Uma criatura só com **Energia** (sem segundo elemento absorvido):

- **Aparência:** Animal real, sem marcas elementais fortes (lobo, cervo, águia — forma "base").
- **Função:** Suporte e neutralidade fora do RPS (Pedra-Papel-Tesoura).
- **Papel:** Mediadora, curadora, buff/debuff, observadora. Não domina nem é dominada.
- **Progressão:** É o **estado inicial** ou o **estado de "reset"** entre especializações.

---

## Interpretação das 25 Combinações

### Linha Terra (Primário = Corpo denso, defensivo, silhueta pesada)

| Secundário | Resultado | Leitura |
|------------|-----------|---------|
| Terra | Terremoto | Catástrofe: onda sísmica, área, atordoamento |
| Água | **Lodo** | Corpo viscoso, adere, ralentiza inimigos, armadilha |
| Ar | **Carapaça alada** | Casco pesado que abre asas; planador blindado |
| Fogo | **Metal** | Corpo metálico, condutor, reflete calor, afia arestas |
| Energia | **Cristal** | Corpo facetado, refrata luz/energia, ressonância |

### Linha Água (Primário = Corpo fluido, adaptável, silhueta mutável)

| Secundário | Resultado | Leitura |
|------------|-----------|---------|
| Terra | **Lodo** | Lama densa, gruda, sufoca, cria terreno difícil |
| Água | Maremoto | Catástrofe: onda massiva, varre linha reta |
| Ar | **Nuvem** | Corpo gasoso, evasivo, flutua, nega físico |
| Fogo | **Gêiser** | Jato vertical pressurizado, lança + queima |
| Energia | **Gelo** | Corpo sólido frio, perfura, congela, preserva |

### Linha Ar (Primário = Corpo leve, veloz, silhueta etérea)

| Secundário | Resultado | Leitura |
|------------|-----------|---------|
| Terra | **Poeira** | Partículas abrasivas, cega, erosiona, persiste |
| Água | **Tempestade** | Chuva+vento combinados, controle de área, molha+empurra |
| Ar | Furacão | Catástrofe: vórtice sustentado, puxa, nega projéteis |
| Fogo | **Fumaça** | Ofusca, tóxico, esconde movimento, sufoca |
| Energia | **Som** | Ondas de choque, atordoa à distância, ressonância |

### Linha Fogo (Primário = Corpo energético, agressivo, silhueta radiante)

| Secundário | Resultado | Leitura |
|------------|-----------|---------|
| Terra | **Lava** | Fluxo derretido, nega terreno, queima contato, cria rocha |
| Água | **Brasas** | Brasas flutuantes, adiam dano, explodem ao toque |
| Ar | **Plasma** | Corte fino, perfura armadura, ignita ar |
| Fogo | Explosão | Catástrofe: detonação instantânea, auto-dano |
| Energia | **Eletricidade** | Arcos, encadeia alvos, atordoa, velocidade |

### Linha Energia (Primário = Corpo neutro, suporte, silhueta "animal real")

| Secundário | Resultado | Leitura |
|------------|-----------|---------|
| Terra | **Fósseis** | Invoca restos ancestrais, buffs de linhagem, memória genética |
| Água | **Ácido** | Corrosão, remove defesas/buffs, dano por tempo |
| Ar | **Vazio** | Silêncio, anula habilidades, teleporte curto, anti-magia |
| Fogo | **Luz** | Cura, revela, cega inimigos, santuário |
| Energia | **Mitológico** | Forma única, sprite próprio, animal primitivo, sem módulos |

---

## Integração com o Jogo (Roadmap Fase 3, Item #13)

### Progressão de Absorção
1. **Início:** Criatura nasce **Energia Pura** (forma base, ex: filhote canino).
2. **Absorção 1 (Primário):** Primeiro elemento absorvido do ambiente → define silhueta base.
3. **Absorção 2 (Secundário):** Segundo elemento → define ataque/mobilidade → **combinação final (25 opções)**.
4. **Reabsorção/Mutação:** Eventos raros permitem trocar Primário ou Secundário (custo alto, cooldown longo).

### Fontes de Absorção (Narrativa + Mecânica)
| Elemento | Fonte no Mundo | Gesto/Interação |
|----------|----------------|-----------------|
| **Terra** | Cristais, rochas, fósseis, terra profunda | Escavar, comer minério, tocar monólito |
| **Água** | Rios, lagos, chuva, géiseres, gelo | Beber, mergulhar, tocar água viva |
| **Ar** | Ventania, tempestades, nuvens, alturas | Pular alto, planar, tocar vento forte |
| **Fogo** | Lava, raios, brasas, vulcões, relâmpagos | Tocar fogo, ser atingido, canalizar calor |
| **Energia** | Ruínas, tecnologia antiga, anomalias, eclipse | Investigar ruína, absorver anomalia, ritual |

### RPS (Pedra-Papel-Tesoura) Elemental
```
Terra > Água  (absorve/barreira)
Água > Fogo   (apaga/resfria)
Fogo > Ar     (consome oxigênio)
Ar > Terra    (erosiona/corta)
Energia = Neutro (fora do ciclo, suporte)
```
- **Vantagem:** +50% efeito, -25% custo
- **Desvantagem:** -50% efeito, +50% custo, risco de backfire

### Catástrofes como "Ultimates"
- Requerem **dupla absorção do mesmo elemento** (raro, arriscado).
- Duração curta (5–10 s), cooldown longo (5–10 min de jogo).
- Podem destruir ambiente permanente (terra, vegetação, estruturas).
- **Risco:** Auto-dano, fadiga extrema, perda temporária de elemento.

---

## Arquivos Relacionados

- **Roadmap:** Item #13 Fase 3 — `docs/ROADMAP.md`
- **Conceito base:** `docs/conceito/elementos.md` (decisões abertas)
- **Sistemas ambiente (EXISTEM):** `dados/fogo.json`, `dados/agua.json`, `dados/vento.json`, `dados/clima.json`
- **Narrativa:** `docs/ESTUDO-CONCEITO-NARRATIVO.md` (camadas 1, 2, 3)
- **Núcleo de jogo:** `docs/conceito/nucleo.md` (perguntas abertas)

---

## Próximos Passos (Workshop de Design)

Antes de implementar (#13), alinhar com operador:

1. **Quantos elementos a criatura carrega?** Só 2 (Primário+Secundário) ou mais slots?
2. **Absorção é permanente ou mutável?** Troca livre? Custo? Cooldown?
3. **Catástrofes são "equipáveis" ou eventos contextuais?** Só com Primário=Secundário?
4. **RPS afeta só dano ou também comportamento da IA inimiga?**
5. **Mitológico:** Como desbloqueia? Quest única? Fim de linhagem Energia?
6. **Visual:** Como cada combinação muda o sprite/modelo? Módulos? Paletas? Shaders?
7. **Integração com sistemas ambiente:** Fogo da criatura acende `fogo.json` real? Água enche `agua.json`?
8. **Progressão narrativa:** Absorção ligada a marcos da história (adoção, descoberta, clímax)?

---

> **Nota:** Esta tabela define o sistema de **habilidades elementais da CRIATURA** (progressão, combos, build).
> Os sistemas de **elementos do MUNDO** (fogo, água, vento, clima em `dados/*.json`) já existem e funcionam como sistemas ambientais.
> A integração entre os dois (criatura usa fogo → mundo queima) é parte da implementação do item #13.