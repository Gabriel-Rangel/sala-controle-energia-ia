from fastapi.testclient import TestClient
from backend.main import app

c = TestClient(app)


def test_health_e_simulador():
    assert c.get("/api/health").json()["ok"] is True
    c.post("/api/simulador/reset")
    st = c.post("/api/simulador/iniciar").json()
    assert st["fase"] in ("degradacao", "pico")
    assert c.post("/api/simulador/parar").json()["pausado"] is True
    assert c.post("/api/simulador/retomar").json()["pausado"] is False


def test_config_ontobricks_desligado(monkeypatch):
    monkeypatch.setenv("ONTOBRICKS_URL", "__unset__")
    assert c.get("/api/config").json()["ontobricks_url"] == ""
