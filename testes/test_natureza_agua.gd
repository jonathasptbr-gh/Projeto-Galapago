extends "res://testes/caso.gd"
## O CAMPO DE ÁGUA DO MAPA NATUREZA (Fase B): sim/natureza.gd::agua_mapa.
## O riacho é célula FIXA de sim/agua.gd (nível constante, fluxo prescrito para
## z+, umidade 1), a margem fica úmida, o vau é cascalho acima da água e o resto
## da grade é terra seca. `passo` não muda o rio nem cria água dinâmica.
const Natureza := preload("res://sim/natureza.gd")

## cfg real do jogo (dados/agua.json): o mapa tem de aceitar o arquivo.
func _cfg() -> Dictionary:
	var d = JSON.parse_string(FileAccess.get_file_as_string("res://dados/agua.json"))
	return d if typeof(d) == TYPE_DICTIONARY else {}


func test_grade_do_campo_casa_com_o_mapa() -> void:
	var g := Natureza.agua_mapa(_cfg())
	igual(g.largura, Natureza.LARGURA, "a grade do campo é a do mapa (largura)")
	igual(g.altura, Natureza.ALTURA, "a grade do campo é a do mapa (altura)")
	# a contagem de células "~" do mundo_dict é a dos rios do campo
	var mapa := Natureza.mundo_dict()
	var til := 0
	var vaus: Array[Vector2i] = []
	for cz in range(Natureza.ALTURA):
		var linha: String = mapa["celulas"][cz]
		for cx in range(Natureza.LARGURA):
			if linha[cx] == "~":
				til += 1
			elif linha[cx] == "v":
				vaus.append(Vector2i(cx, cz))
	checar(til > 100, "o riacho cruza o mapa inteiro (%d células)" % til)
	igual(g.rios.size(), til, "cada célula '~' é uma célula fixa de rio")
	checar(not vaus.is_empty(), "o mapa tem vaus")
	# profundidade FIXA 0,36 = SUPERFICIE_RIO − FUNDO_RIO em TODA célula de rio
	var prof := Natureza.SUPERFICIE_RIO - Natureza.FUNDO_RIO
	perto(prof, 0.36, 0.000001, "profundidade de projeto")
	for chave in g.rios:
		var i: int = chave
		perto(float(g.rios[i]), prof, 0.000001, "rio %d: nível fixo" % i)
		perto(float(g.agua[i]), prof, 0.000001, "rio %d: água = profundidade" % i)
		perto(float(g.umidade[i]), 1.0, 0.000001, "rio %d: molhado" % i)
		perto(float(g.chao[i]), Natureza.FUNDO_RIO, 0.000001, "rio %d: chão do leito" % i)
	# fluxo prescrito: unitário × CORRENTE_RIO, apontando para o sul (z+)
	for chave in g.rios:
		var i: int = chave
		var c := Vector2i(i % g.largura, int(i / float(g.largura)))
		var f: Vector2 = g.fluxo[i]
		perto(f.length(), Natureza.CORRENTE_RIO, 0.000001, "rio %d: fluxo prescrito" % i)
		checar(f.y > 0.0, "rio %d: correnteza para z+" % i)
		perto_v(f.normalized(), Natureza.direcao_rio(Natureza.centro_local(c).y), 0.000001,
			"rio %d: tangente do canal" % i)
	# o vau NÃO é rio: cascalho acima da água, umidade da travessia
	for c in vaus:
		var i: int = g.indice(c)
		checar(not g.rios.has(i), "vau %s fora do rio" % c)
		perto(float(g.chao[i]), Natureza.VAU_CHAO, 0.000001, "vau %s: cascalho acima da água" % c)
		perto(float(g.umidade[i]), Natureza.MARGEM_VAU, 0.000001, "vau %s: umidade da travessia" % c)
		checar(float(g.chao[i]) > Natureza.SUPERFICIE_RIO, "vau %s acima da superfície" % c)
	# margem úmida > 0 e nenhuma água dinâmica fora do rio
	var margens := 0
	for cz in range(g.altura):
		for cx in range(g.largura):
			var c := Vector2i(cx, cz)
			var i: int = g.indice(c)
			if g.rios.has(i):
				continue
			perto(float(g.agua[i]), 0.0, 0.000001, "terra %s sem água dinâmica" % c)
			if float(g.umidade[i]) > 0.0:
				margens += 1
	checar(margens > 0, "há margem úmida (%d células)" % margens)
	# conservação do que existe: só o rio tem água
	perto(g.total(), g.rios.size() * prof, 0.001, "total = rios × 0,36")
	# o nó de desenho lê `versao`; o campo nasce "sujo"
	checar(g.versao > 0, "versao nasce > 0 (o desenho envia a textura)")


func test_direcao_rio_e_unitária_e_para_o_sul() -> void:
	for z in [-38.0, -27.5, -13.0, -0.5, 9.5, 22.0]:
		var d := Natureza.direcao_rio(z)
		perto(d.length(), 1.0, 0.000001, "direção unitária em z=%s" % z)
		checar(d.y > 0.0, "correnteza para z+ em z=%s" % z)
		# a tangente acompanha o meandro: dx/dz do canal
		var h := 0.01
		var esperado := Vector2((Natureza.rio_x(z + h) - Natureza.rio_x(z - h)) / (2.0 * h), 1.0).normalized()
		perto_v(d, esperado, 0.0001, "tangente numérica em z=%s" % z)


func test_passo_nao_muda_o_rio_nem_cria_agua() -> void:
	var g := Natureza.agua_mapa(_cfg())
	var profundidades := {}
	var fluxos := {}
	for chave in g.rios:
		profundidades[chave] = float(g.agua[chave])
		fluxos[chave] = g.fluxo[chave]
	var total0: float = g.total()
	var versao0: int = g.versao
	for _i in range(90):
		g.passo(1.0 / 30.0)
	for chave in g.rios:
		igual(float(g.agua[chave]), float(profundidades[chave]), "o nível do rio não muda")
		igual(g.fluxo[chave], fluxos[chave], "o fluxo do rio não muda")
	perto(g.total(), total0, 0.000001, "o rio não cria nem consome água")
	igual(g.versao, versao0, "sem depósito, o campo não muda (o desenho não reenvia)")
	# e nenhuma célula de terra ganhou água do rio
	for cz in range(g.altura):
		for cx in range(g.largura):
			var i: int = g.indice(Vector2i(cx, cz))
			if not g.rios.has(i):
				perto(float(g.agua[i]), 0.0, 0.000001, "a água não vaza do rio")
