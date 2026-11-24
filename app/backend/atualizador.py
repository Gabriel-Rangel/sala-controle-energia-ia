# -*- coding: utf-8 -*-
"""Mantém o estado ao vivo (tag_estado) atualizado para o Genie e os agentes sem deixar o pipeline contínuo:
enquanto o cenário estiver rodando, dispara uma atualização do pipeline a cada INTERVALO segundos.
Com o pipeline em modo contínuo, as chamadas são recusadas pela API e ignoradas."""
from __future__ import annotations
import os, time, threading, logging
from .db import w
from .simulator import SIM

log = logging.getLogger("atl.pipeline")
PIPELINE_ID = os.getenv("PIPELINE_ID", "").strip().replace("__unset__", "")
INTERVALO = float(os.getenv("PIPELINE_INTERVALO_SEG", "120"))
PRIMEIRO = float(os.getenv("PIPELINE_PRIMEIRO_SEG", "45"))   # 1ª atualização depois que os alarmes já apareceram
estado = {"ultimo": 0.0, "erro": "", "disparos": 0}


def _loop():
    while True:
        time.sleep(10)
        try:
            if not PIPELINE_ID or SIM.cenario_inicio is None or SIM.pausado:
                continue
            agora = time.time()
            if agora - SIM.cenario_inicio < PRIMEIRO or agora - estado["ultimo"] < INTERVALO:
                continue
            estado["ultimo"] = agora
            w.pipelines.start_update(PIPELINE_ID)
            estado["disparos"] += 1
            estado["erro"] = ""
            log.info("atualização do pipeline disparada (%d)", estado["disparos"])
        except Exception as e:   # já em execução, contínuo ou sem permissão
            estado["erro"] = str(e)[:200]
            log.info("pipeline não atualizado: %s", estado["erro"])


def iniciar():
    if PIPELINE_ID:
        threading.Thread(target=_loop, daemon=True, name="pipeline-auto").start()
