"""A cascata é calculada pelo grafo: com outra frota (ids e topologia diferentes do exemplo) ela segue os dados."""
from collections import defaultdict
from backend import graph


def _meta():
    eq = {e: {"equipamento_id": e, "nome": e, "instalacao_id": i, "criticidade": "A"}
          for e, i in [("P-1", "POCO"), ("K-9", "EST"), ("GT-5", "USINA"), ("XF-3", "SUB")]}
    comp = {"K-9.ROLAMENTO": {"componente_id": "K-9.ROLAMENTO", "equipamento_id": "K-9", "nome": "Rolamento", "material_id": "M-77"}}
    cpe = defaultdict(list); cpe["K-9"].append(comp["K-9.ROLAMENTO"])
    return {
        "equipamento": eq, "componente": comp, "comp_por_eq": cpe,
        "instalacao": {i: {"nome": i} for i in ["POCO", "EST", "USINA", "SUB"]},
        "tag": {"K-9.VIB": {"tag_id": "K-9.VIB", "equipamento_id": "K-9", "componente_id": "K-9.ROLAMENTO"}},
        "ordem": [{"ordem_id": "OS-1", "equipamento_id": "K-9", "componente_id": "K-9.ROLAMENTO", "status_sistema": "LIB",
                   "atrasada": True, "data_planejada": "2026-01-01"}],
        "estoque": [{"material_id": "M-77", "centro": "C1", "quantidade": 0}, {"material_id": "M-77", "centro": "C2", "quantidade": 3}],
        "centro": {"C1": {"nome_centro": "Base 1"}, "C2": {"nome_centro": "Base 2"}},
        "fluxo_equipamento": [{"origem_equipamento_id": "P-1", "destino_equipamento_id": "K-9", "tipo_fluxo": "gas"},
                              {"origem_equipamento_id": "K-9", "destino_equipamento_id": "GT-5", "tipo_fluxo": "gas"},
                              {"origem_equipamento_id": "GT-5", "destino_equipamento_id": "XF-3", "tipo_fluxo": "energia"}],
        "cliente": [{"cliente_id": "CL-A", "equipamento_id": "XF-3", "prioritario": True, "unidades_consumidoras": 900},
                    {"cliente_id": "CL-B", "equipamento_id": "XF-3", "prioritario": False, "unidades_consumidoras": 5000}],
        "despacho": [{"equipamento_id": "GT-5", "mw_despachado": 120.0}],
    }


def test_ramo_manutencao_segue_os_dados():
    m = _meta()
    st = {"K-9.VIB": {"valor": 9.0, "severidade": 2}}
    r = graph._ramo_manutencao("K-9", m, st, {"K-9.ROLAMENTO": 2})
    assert r == ["K-9.VIB", "K-9.ROLAMENTO", "K-9", "OS-1", "M-77", "C2"]   # centro com estoque, não o vazio


def test_ramo_impacto_chega_ao_cliente_prioritario():
    m = _meta()
    assert graph._ramo_impacto("K-9", m) == ["K-9", "GT-5", "XF-3", "CL-A"]


def test_narrativa_gerada_dos_dados(monkeypatch):
    monkeypatch.setattr(graph.live, "sev_equipamentos", lambda st: {})
    m = _meta()
    txt = graph._narrativa([["K-9", "GT-5", "XF-3", "CL-A"], ["K-9.VIB", "K-9.ROLAMENTO", "K-9", "OS-1", "M-77", "C2"]], m, {})
    assert "K-9 (EST) fornece o gás que alimenta GT-5" in txt["K-9"]
    assert "120 MW" in txt["GT-5"]
    assert txt["C2"].startswith("Base 2 tem 3 un.") and "Base 1" in txt["C2"]
