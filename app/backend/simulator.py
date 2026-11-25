# -*- coding: utf-8 -*-
"""Gateway SCADA simulado: publica a telemetria de todos os tags via Zerobus Ingest a cada 2 s.

Cenário "onda de calor": `iniciar()` faz o progresso p subir de 0 a 1 em RAMP_SEG segundos (degradação do C-201,
derate da TG-01, sobrecarga do TR-07, BCS-P07 oscilando). A telemetria liga sozinha quando alguém usa o app e
desliga após IDLE_SEG sem acesso (para não gravar dados à toa)."""
from __future__ import annotations
import os, time, math, threading, logging, random
from datetime import datetime, timezone
from . import model as M

log = logging.getLogger("atl.sim")
PERIODO = float(os.getenv("SIM_PERIODO_SEG", "2"))
RAMP_SEG = float(os.getenv("SIM_RAMP_SEG", "150"))
IDLE_SEG = float(os.getenv("SIM_IDLE_SEG", "1800"))
ENDPOINT = os.getenv("ZEROBUS_SERVER_ENDPOINT", "")
TABLE = os.getenv("ZEROBUS_TABLE_NAME") or (os.getenv("CATALOG", "main") + "." + os.getenv("SCHEMA", "sala_controle") + "_raw.scada_leituras")
TAGS = M.all_tags()


class Simulator:
    def __init__(self):
        self.lock = threading.Lock()
        self.ligado = False
        self.pausado = False          # pausa explícita do operador: o acesso ao app NÃO religa a telemetria
        self.cenario_inicio: float | None = None
        self.enviadas = 0
        self.erros = 0
        self.taxa = 0.0
        self.ultimo_acesso = 0.0
        self.ultimos: dict[str, tuple[float, float]] = {}   # tag -> (epoch, valor) — espelho em memória
        self.modo = "zerobus" if ENDPOINT else "local"
        self.erro_msg = ""
        self._stream = None
        self._rng = random.Random(7)
        self._thread = threading.Thread(target=self._loop, daemon=True, name="scada-sim")
        self._thread.start()

    # ------------------------------------------------------------ controle
    def tocar(self):
        if not self.ligado and not self.pausado and self.ultimo_acesso and time.time() - self.ultimo_acesso > IDLE_SEG:
            self.cenario_inicio = None    # app ficou sem uso: recomeça do normal
        self.ultimo_acesso = time.time()
        if not self.ligado and not self.pausado:
            self.ligado = True

    def iniciar(self):
        self._pausa_t = None
        self.pausado = False
        self.tocar()
        self.cenario_inicio = time.time()

    def parar(self):
        """Pausa a publicação no Zerobus (o cenário fica congelado até retomar)."""
        if not self.pausado:
            self._pausa_t = time.time()
        self.pausado = True
        self.ligado = False

    def retomar(self):
        if self.pausado and getattr(self, "_pausa_t", None) and time.time() - self._pausa_t > IDLE_SEG:
            self.reset()          # pausa longa: o próximo uso começa do cenário normal
            return
        if self.pausado and self.cenario_inicio is not None and getattr(self, "_pausa_t", None):
            self.cenario_inicio += time.time() - self._pausa_t   # o cenário fica congelado durante a pausa
        self._pausa_t = None
        self.pausado = False
        self.tocar()

    def reset(self):
        self.cenario_inicio = None
        self._pausa_t = None
        self.pausado = False
        self.tocar()

    def p(self) -> float:
        if self.cenario_inicio is None:
            return 0.0
        agora = self._pausa_t if self.pausado and getattr(self, "_pausa_t", None) else time.time()
        return max(0.0, min(1.0, (agora - self.cenario_inicio) / RAMP_SEG))

    def status(self) -> dict:
        p = self.p()
        fase = "normal" if self.cenario_inicio is None else ("degradacao" if p < 1 else "pico")
        return {"ativo": self.ligado, "pausado": self.pausado, "cenario": self.cenario_inicio is not None, "fase": fase, "progresso": round(p, 3),
                "t_seg": int((self._pausa_t if self.pausado and getattr(self, "_pausa_t", None) else time.time()) - self.cenario_inicio) if self.cenario_inicio else 0,
                "taxa_msgs_s": round(self.taxa, 1), "mensagens_enviadas": self.enviadas, "erros": self.erros,
                "modo": self.modo, "erro": self.erro_msg, "destino": TABLE}

    # ------------------------------------------------------------ física
    def valor(self, tag: M.Tag, now: float, p: float) -> float:
        v = M.scenario_value(tag, p, 1.0) + M.oscillation(tag, now, p)
        if tag.sigla in ("CARG", "TOLEO", "TSAI"):
            h = datetime.fromtimestamp(now, timezone.utc).hour + datetime.fromtimestamp(now, timezone.utc).minute / 60
            v += 0.07 * tag.nominal * math.sin((h - 9) / 24 * 2 * math.pi)
        if tag.ruido:
            v += self._rng.gauss(0, abs(tag.nominal) * tag.ruido)
        if tag.sigla == "TAP":
            v = round(v)
        if tag.sigla == "GAS":
            v = 0.0
        return round(v, 3)

    # ------------------------------------------------------------ zerobus
    def _ensure_stream(self):
        if self._stream is not None or not ENDPOINT:
            return self._stream
        from zerobus.sdk.sync import ZerobusSdk
        from zerobus.sdk.shared import TableProperties
        host = os.environ.get("DATABRICKS_HOST", "")
        if host and not host.startswith("http"):
            host = "https://" + host
        sdk = ZerobusSdk(ENDPOINT, host)
        self._stream = sdk.create_stream(os.environ["DATABRICKS_CLIENT_ID"], os.environ["DATABRICKS_CLIENT_SECRET"],
                                         TableProperties(TABLE))
        log.info("stream Zerobus aberto para %s", TABLE)
        return self._stream

    def _send(self, recs: list[dict]):
        if not ENDPOINT:
            return
        try:
            st = self._ensure_stream()
            for r in recs:
                st.ingest_record_offset(r)
            self.erro_msg = ""
        except Exception as e:  # recria o stream na próxima rodada
            self.erros += 1
            self.erro_msg = str(e)[:300]
            log.warning("falha no Zerobus: %s", e)
            try:
                if self._stream:
                    self._stream.close()
            except Exception:
                pass
            self._stream = None

    def _loop(self):
        janela = []
        while True:
            t0 = time.time()
            if self.ligado and t0 - self.ultimo_acesso > IDLE_SEG:
                log.info("telemetria desligada por inatividade; cenário volta ao normal")
                self.ligado = False
                self.cenario_inicio = None    # quem abrir o app depois começa do zero, não no meio da onda de calor
                self._pausa_t = None
            if self.ligado:
                p = self.p()
                ts_us = int(t0 * 1_000_000)
                recs = []
                for tag in TAGS:
                    v = self.valor(tag, t0, p)
                    self.ultimos[tag.tag_id] = (t0, v)
                    recs.append({"tag_id": tag.tag_id, "equipamento_id": tag.equipamento_id, "ts": ts_us, "valor": v,
                                 "qualidade": "GOOD", "origem": "gateway-edge-atl-01"})
                self._send(recs)
                self.enviadas += len(recs)
                janela.append((t0, len(recs)))
                janela = [x for x in janela if t0 - x[0] < 10]
                self.taxa = sum(n for _, n in janela) / 10.0
            else:
                self.taxa = 0.0
            time.sleep(max(0.05, PERIODO - (time.time() - t0)))

    def close(self):
        try:
            if self._stream:
                self._stream.flush()
                self._stream.close()
        except Exception:
            pass


SIM = Simulator()
