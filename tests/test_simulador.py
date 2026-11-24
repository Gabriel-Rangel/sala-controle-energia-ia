import time
from backend.simulator import Simulator


def test_pausa_congela_cenario():
    s = Simulator()
    s.iniciar()
    s.cenario_inicio -= 30            # 30 s de cenário
    s.parar()
    p1 = s.p()
    time.sleep(0.3)
    assert s.p() == p1                # congelado durante a pausa
    assert s.status()["pausado"] is True
    s.retomar()
    assert s.status()["pausado"] is False
    assert abs(s.p() - p1) < 0.05     # retoma de onde parou


def test_reset_volta_ao_normal():
    s = Simulator()
    s.iniciar(); s.reset()
    assert s.status()["fase"] == "normal"
