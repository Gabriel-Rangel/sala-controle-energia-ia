from backend import model as M


def test_frota_e_herois():
    eqs = {e[0] for e in M.EQUIPAMENTOS}
    assert M.HEROIS <= eqs
    assert len(M.all_tags()) == 312


def test_cenario_onda_de_calor_leva_c201_ao_alarme():
    loa = next(t for t in M.all_tags() if t.equipamento_id == "C-201" and "LOA" in t.tag_id and t.sigla.startswith("VIB"))
    antes = M.scenario_value(loa, 0.0)
    pico = M.scenario_value(loa, 1.0)
    assert pico > antes
    assert M.severidade(loa, pico) >= 2
    assert M.severidade(loa, antes) < 2
