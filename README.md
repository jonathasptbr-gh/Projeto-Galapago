# Projeto Galápago

Jogo indie mobile de vínculo e comunicação entre uma IA e uma criatura que
evolui pela vivência. **Capítulo 1:** uma ilha simulada, um drone, um slime.
**Capítulo 2:** a cidade real, o robô humanoide, os aliados e o clone.

- **Versão oficial:** web pura — TypeScript + three.js, mobile-first, PWA.
- **Jogar:** **https://jonathasptbr-gh.github.io/Projeto-Galapago/**
- **Código do jogo:** [`web/`](web/)
- **Conceito:** [`docs/CONCEITO.md`](docs/CONCEITO.md) (v2, 2026-11-29).
- **História:** [`docs/gdd/historia.md`](docs/gdd/historia.md).
- **Comunicação:** [`docs/gdd/comunicacao.md`](docs/gdd/comunicacao.md).
- **Execução e estado técnico datado:** [WEB](<docs/WEB.md>).
- **Arquitetura:** [ARQUITETURA](<docs/ARQUITETURA.md>).
- **Medição gráfica:** [OTIMIZACAO](<docs/OTIMIZACAO.md>)
  (referência web datada + histórico Godot, não benchmark do HEAD atual).
- **Para quem desenvolve:** [AGENTS](<AGENTS.md>) e o método em
  [PROTOCOLO-AGENTES](<docs/PROTOCOLO-AGENTES.md>). Leitura por tarefa; mapa
  documental completo no contrato, sem obrigação de ler todo o acervo.

## Desenvolvimento local

Com dependências já disponíveis, use o servidor local para iterar. Instalação
é preparação de ambiente, não parte de toda tarefa documental.

```bash
cd web
pnpm install   # somente quando necessário e autorizado
pnpm dev      # jogo local com recarga imediata
pnpm test     # suíte Vitest; consultar o resultado, sem contagem fixa
pnpm build    # typecheck + bundle em web/dist
```

Só documentação: `tools/docs.sh`, na raiz (inclui testes com temporários).
Fechamento de código: `tools/testes.sh`. Iteração seletiva, aceite e limites
seguem o [protocolo](<docs/PROTOCOLO-AGENTES.md#verificações-proporcionais>).

O GitHub Pages recebe o `main` pelo [workflow Web](<.github/workflows/web.yml>):
o mesmo build que passou no gate `tools/testes.sh`, carimbado com o SHA. Não é
preciso esperar publicação para iterar; editar não autoriza push. Testes/build
não comprovam aceite visual nem desempenho. Qual revisão o site serve:
`tools/estado.sh --ci` (detalhes no [guia web](<docs/WEB.md#como-provar-o-que-está-publicado>)).

**Estado técnico em 2026-12-02 (base `4c17907`):** o jogo abre no mundo procedural
em chunks, o único caminho: o mundo antigo (`?mundo=antigo`, cena exportada
`cena.json`) foi removido em 2026-12-02 por decisão do operador. Isso descreve a
integração no código, não declara paridade visual ou garantia completa do jogo.

O build Godot 4.7.2 (v0.48.1) foi **removido** como produto e como código. A
flora detalhada (`web/public/data/flora.json`, agora o asset-fonte dela) e o
`Lobo.glb` continuam como assets visuais; os documentos Godot que restaram em
`docs/` são **históricos** e estão marcados como tal.

Todos os direitos reservados.
