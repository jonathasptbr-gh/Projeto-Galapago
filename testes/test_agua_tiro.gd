extends "res://testes/caso.gd"
## A BOLA DE ÁGUA do TIRO CARREGADO (Fase C do pacote de água).
##
## - o tiro padrão nasce `"elemento": "agua"` e leva `agua_volume`/`agua_raio`,
##   que crescem com a carga (0,35 × 2,5 e 0,9 × 1,4); o resto do tiro
##   (raio/alcance/empurrão/velocidade) e a recarga NÃO mudam;
## - ao TERMINAR (acerto ou fim do alcance) a bola deixa um depósito em
##   `depositos`, que `drenar_depositos()` entrega ao jogo e limpa;
## - `definir_tiro_agua(false)` (o `--tiro=pedra` do main) volta à pedra e não
##   deposita nada; `combate.tiro_agua: false` também desliga o padrão;
## - o depósito, convertido pela célula (`mundo.celula_de`, como no main) e
##   despejado com `agua.adicionar_agua`, vira água no campo do riacho.

const M := preload("res://sim/mundo.gd")
const Corpo := preload("res://sim/corpo.gd")
const Adversario := preload("res://sim/adversario.gd")
const Natureza := preload("res://sim/natureza.gd")

var terrenos: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://dados/terrenos.json"))
var acoes: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://dados/acoes.json"))

## mapa amplo (8×12 células = 384×256 px), terra firme: o tiro anda 280 px.
const MAPA := [
	",,,,,,,,,,,,", ",,,,,,,,,,,,", ",,,,,,,,,,,,", ",,,,,,,,,,,,",
	",,,,,,,,,,,,", ",,,,,,,,,,,,", ",,,,,,,,,,,,", ",,,,,,,,,,,,",
]


func _mundo() -> RefCounted:
	return M.criar({"celula_px": 32, "celulas": MAPA, "subsolo": []}, terrenos)


func _corpo(cfg: Dictionary = {}) -> RefCounted:
	var c := Corpo.new(acoes if cfg.is_empty() else cfg)
	c.rng.seed = 5
	c.pos = Vector2(48, 48)
	return c


func _rodar(c: RefCounted, m: RefCounted, segundos: float, alvos: Array = []) -> Array:
	var todos: Array = []
	var t := 0.0
	while t < segundos:
		c.passo(1.0 / 30.0, m, alvos)
		todos.append_array(c.drenar_eventos())
		t += 1.0 / 30.0
	return todos


func _efeito_tiro(c: RefCounted) -> Dictionary:
	var ef := {}
	for e in c.efeitos:
		if str(e["tipo"]) == "tiro":
			ef = e
	return ef


func _alvo_adv(id: String, adv: RefCounted) -> Dictionary:
	return {"id": id, "tipo": "adversario", "pos": adv.pos, "raio": adv.raio,
		"travavel": true, "dados": adv}


## O TIRO PADRÃO É ÁGUA, e volume/raio do que cai crescem com a carga — sem
## mexer no raio, no alcance nem no empurrão do projétil.
func test_tiro_padrao_e_agua_e_o_volume_cresce_com_a_carga() -> void:
	var c := _corpo()
	checar(c.tiro_agua, "o tiro padrão é a bola de água")
	# carga 0 = tiro BASE
	c._atirar(Vector2.RIGHT, 0.0)
	var base := _efeito_tiro(c)
	checar(not base.is_empty(), "o tiro base existe")
	if not base.is_empty():
		igual(str(base["elemento"]), "agua", "o tiro base é água")
		perto(float(base["agua_volume"]), 0.35, 0.0001, "volume base = tiro_agua_volume")
		perto(float(base["agua_raio"]), 0.9, 0.0001, "raio da bola base = tiro_agua_raio")
		perto(float(base["raio"]), 9.0, 0.0001, "o raio do projétil NÃO muda")
		perto(float(base["alcance"]), 280.0, 0.0001, "o alcance NÃO muda")
		perto(float(base["empurrao"]), 24.0, 0.0001, "o empurrão NÃO muda")
		perto(float(base["velocidade"]), 420.0, 0.0001, "a velocidade NÃO muda")
	# carga 1 = tiro MÁXIMO
	c.efeitos.clear()
	c._atirar(Vector2.RIGHT, 1.0)
	var cheio := _efeito_tiro(c)
	checar(not cheio.is_empty(), "o tiro cheio existe")
	if not cheio.is_empty():
		igual(str(cheio["elemento"]), "agua", "o tiro cheio é água")
		perto(float(cheio["agua_volume"]), 0.875, 0.0001, "volume máximo = 0,35 × 2,5")
		perto(float(cheio["agua_raio"]), 1.26, 0.0001, "raio da bola máximo = 0,9 × 1,4")
		perto(float(cheio["raio"]), 13.5, 0.0001, "o raio do projétil segue a regra antiga")
		perto(float(cheio["alcance"]), 448.0, 0.01, "o alcance segue a regra antiga")
		perto(float(cheio["empurrao"]), 48.0, 0.0001, "o empurrão segue a regra antiga")


## PELO COMANDO (o toque carregado de verdade): o projétil é água e a recarga
## de 1 s continua segurando o tiro seguinte.
func test_tiro_por_comando_e_agua_e_a_recarga_continua() -> void:
	var m := _mundo()
	var c := _corpo()
	igual(c.comandar({"acao": "tiro"}, m, []), "recusado: sem destino",
		"sem caminho e sem marca continua recusado")
	checar(c.efeitos.is_empty(), "nenhum projétil sem destino")
	checar(c.comandar({"acao": "mover", "pontos": PackedVector2Array([c.pos + Vector2(0, 120)])},
		m, []).begins_with("ok"), "rota para ter destino")
	# carga instantânea: o tiro sai no próprio comando, com o volume base
	c.carga_tiro_s = 0.0
	igual(c.comandar({"acao": "tiro", "alvo": c.pos + Vector2(0, 100)}, m, []),
		"ok: tiro", "o instantâneo dispara no comando")
	var ef := _efeito_tiro(c)
	checar(not ef.is_empty(), "o projétil do comando existe")
	if not ef.is_empty():
		igual(str(ef["elemento"]), "agua", "o tiro do comando é água")
		perto(float(ef["agua_volume"]), 0.35, 0.0001, "carga 0 = volume base")
	perto(float(c._recargas.get("tiro", 0.0)), 1.0, 0.001, "a recarga do tiro continua 1 s")
	igual(c.comandar({"acao": "tiro"}, m, []), "recusado: recarga",
		"a recarga segura o segundo toque")


## ACERTO: a bola termina no alvo, empurra (regra antiga) e deixa UM depósito
## no ponto onde parou.
func test_acerto_gera_deposito_e_empurra() -> void:
	var m := _mundo()
	var c := _corpo()
	var adv := Adversario.new(3)
	adv.pos = c.pos + Vector2(100, 0)
	adv.velocidade = 0.0
	var alvos := [_alvo_adv("adversario:0", adv)]
	checar(c.drenar_depositos().is_empty(), "sem tiro não há depósito")
	c._atirar(Vector2.RIGHT, 0.0)
	var evs := _rodar(c, m, 0.4, alvos)
	checar("acerto:adversario:0" in evs, "acertou o alvo (%s)" % [evs])
	checar(c.efeitos.is_empty(), "o projétil saiu depois do acerto")
	checar(adv._empurrao.length() > 0.0, "o alvo recebeu o empurrão do tiro")
	var dep: Array = c.drenar_depositos()
	igual(dep.size(), 1, "o acerto deixou UM depósito")
	if dep.size() == 1:
		var d: Dictionary = dep[0]
		perto(float(d["volume"]), 0.35, 0.0001, "o depósito leva o volume do tiro")
		perto(float(d["raio"]), 0.9, 0.0001, "o depósito leva o raio da bola")
		var p := Vector2(d["pos"])
		checar(p.distance_to(c.pos) > 60.0, "o depósito fica onde o tiro parou, não na criatura")
		checar(p.distance_to(Vector2(adv.pos)) < 30.0, "o depósito fica no alvo atingido")
	checar(c.drenar_depositos().is_empty(), "drenar devolve e LIMPA")


## FIM DO ALCANCE (sem alvo): a bola cai no fim do voo e também deposita.
func test_fim_do_alcance_gera_deposito() -> void:
	var m := _mundo()
	var c := _corpo()
	var inicio: Vector2 = c.pos
	c._atirar(Vector2.RIGHT, 0.0)
	_rodar(c, m, 0.8)
	checar(c.efeitos.is_empty(), "o projétil morreu no fim do alcance")
	var dep: Array = c.drenar_depositos()
	igual(dep.size(), 1, "o fim do alcance deixou UM depósito")
	if dep.size() == 1:
		var p := Vector2(dep[0]["pos"])
		perto(p.distance_to(inicio), 280.0, 15.0, "o depósito cai no fim do alcance")
		perto(float(dep[0]["volume"]), 0.35, 0.0001, "o volume do depósito é o do tiro")
		perto(float(dep[0]["raio"]), 0.9, 0.0001, "o raio do depósito é o da bola")


## PEDRA (`--tiro=pedra`): sem volume/raio de água e sem depósito — nem no
## acerto, nem no fim do alcance.
func test_pedra_nao_gera_deposito() -> void:
	var m := _mundo()
	var c := _corpo()
	c.definir_tiro_agua(false)
	checar(not c.tiro_agua, "a bola de água está desligada")
	c._atirar(Vector2.RIGHT, 0.0)
	var ef := _efeito_tiro(c)
	checar(not ef.is_empty(), "o projétil de pedra existe")
	if not ef.is_empty():
		igual(str(ef["elemento"]), "pedra", "o tiro desligado é pedra")
		checar(not ef.has("agua_volume"), "a pedra não carrega volume de água")
		checar(not ef.has("agua_raio"), "a pedra não carrega raio de água")
		perto(float(ef["raio"]), 9.0, 0.0001, "a pedra mantém o raio antigo")
	_rodar(c, m, 0.8)
	checar(c.efeitos.is_empty(), "o projétil de pedra terminou")
	checar(c.drenar_depositos().is_empty(), "a pedra não deposita água")
	# o mesmo desligamento vem do dado (é o que o `--tiro=pedra` do main lê)
	var cfg: Dictionary = acoes.duplicate(true)
	cfg["combate"]["tiro_agua"] = false
	var c2 := Corpo.new(cfg)
	checar(not c2.tiro_agua, "combate.tiro_agua=false desliga o padrão")
	c2._atirar(Vector2.RIGHT, 0.0)
	var ef2 := _efeito_tiro(c2)
	if not ef2.is_empty():
		igual(str(ef2["elemento"]), "pedra", "o corpo configurado sem água atira pedra")


## O DEPÓSITO VIRA ÁGUA NO CAMPO: a conversão do main (`mundo.celula_de`) e o
## despejo (`agua.adicionar_agua`) molham a célula e mudam `versao` (o desenho
## reenvia a textura quando o campo muda).
func test_deposito_vira_agua_no_campo() -> void:
	var mapa := Natureza.mundo_dict()
	var m := M.criar(mapa, terrenos)
	var c := Corpo.new(acoes)
	c.rng.seed = 20261120
	c.pos = m.centro(Vector2i(mapa["inicio"][0], mapa["inicio"][1]))
	# para OESTE a partir do início: mata firme, longe do riacho
	c._atirar(Vector2.LEFT, 0.0)
	_rodar(c, m, 0.8)
	checar(c.efeitos.is_empty(), "o tiro da criatura terminou")
	var dep: Array = c.drenar_depositos()
	igual(dep.size(), 1, "o tiro deixou um depósito")
	if dep.size() != 1:
		return
	var d: Dictionary = dep[0]
	var cel: Vector2i = m.celula_de(Vector2(d["pos"]))
	var agua: RefCounted = Natureza.agua_mapa({})
	checar(not agua.rios.has(agua.indice(cel)),
		"o depósito caiu em terra, não no rio (célula %s)" % [cel])
	var antes: float = agua.total()
	var versao0: int = agua.versao
	var aplicado: float = agua.adicionar_agua(cel, float(d["volume"]), float(d["raio"]))
	checar(aplicado > 0.0, "o campo aceitou o depósito")
	checar(float(agua.agua[agua.indice(cel)]) > 0.0, "a célula do depósito ficou molhada")
	checar(agua.versao > versao0, "o campo mudou de versão (o desenho reenvia a textura)")
	checar(agua.total() > antes, "o depósito entrou no total do campo")


## A BOLA DE ÁGUA CAI NO PONTO MARCADO: o destino do caminho encurta o voo
## (o `_disparar_carga` passa a distância ao `_atirar`); a pedra continua indo
## até o alcance máximo, sem depósito.
func test_bola_de_agua_cai_no_ponto_marcado_e_a_pedra_nao() -> void:
	var m := _mundo()
	var c := _corpo()
	c.carga_tiro_s = 0.0
	var destino: Vector2 = c.pos + Vector2(0, 100)
	checar(c.tracar(PackedVector2Array([c.pos, destino]), m, true, []).begins_with("ok"),
		"caminho curto para marcar o chão")
	igual(c.comandar({"acao": "tiro"}, m, []), "ok: tiro", "o tiro instantâneo sai no comando")
	var ef := _efeito_tiro(c)
	checar(not ef.is_empty(), "o projétil existe")
	if not ef.is_empty():
		perto(float(ef["alcance"]), 100.0, 0.01, "o voo da água termina no ponto marcado")
	_rodar(c, m, 0.5)
	var dep: Array = c.drenar_depositos()
	igual(dep.size(), 1, "a bola deixou UM depósito no ponto marcado")
	if dep.size() == 1:
		var d: Vector2 = Vector2(dep[0]["pos"])
		checar(d.distance_to(c.pos) > 85.0 and d.distance_to(c.pos) < 130.0,
			"o depósito caiu perto dos 100 px marcados (%.1f)" % d.distance_to(c.pos))
	# PEDRA: mesmo caminho, sem encurtar o voo e sem depósito
	var p := _corpo()
	p.definir_tiro_agua(false)
	p.carga_tiro_s = 0.0
	checar(p.tracar(PackedVector2Array([p.pos, destino]), m, true, []).begins_with("ok"),
		"mesmo caminho para a pedra")
	p.comandar({"acao": "tiro"}, m, [])
	var efp := _efeito_tiro(p)
	if not efp.is_empty():
		perto(float(efp["alcance"]), 280.0, 0.01, "a pedra mantém o alcance de 280")
	_rodar(p, m, 1.0)
	igual(p.drenar_depositos().size(), 0, "a pedra não deposita água")
