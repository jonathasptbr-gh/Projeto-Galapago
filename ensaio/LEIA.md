# Ensaio da chama líquida: como gravar

Scripts do contêiner, fora do jogo. Trocar `S=` (e `const S`, `S =` nos .mjs e .py) pela pasta de rascunho da sessão; o clone está em `/home/user/Projeto-Galapago`.

- `foto.mjs`: abre o jogo sem desenhar, acende um ponto e fotografa. Cenas `capim`, `ralo`, `cheio`, `arvore`, `mata`.
- `video.mjs`: o mesmo, e depois grava N quadros a 30 por segundo só com o fogo refeito (a cena fica congelada; ~0,25 s por quadro).
- `vid.sh <nome> <dist> <cena> <t> <n> <dia|noite> [yaw alvo alt foco]`; `pares.sh <P|L>` grava as três cenas; `monta.sh` põe lado a lado.
- `vteste.sh`: 20 quadros de cada cena e uma folha de perto, em ~1 min. `trancos.py` conta quadro parado.
- `ver.mjs` + `pagina.ts`: só o fluido, numa página solta (4 s).
- Lado `P` (antiga): build do commit e605b616. Lado `L`: build do ramo `claude/vf1-chama-liquida`.
- O fluido só anda quando se desenha: a captura chama `pipeline.fluidoDaChama.esquecer()` antes de gravar.
