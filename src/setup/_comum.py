# -*- coding: utf-8 -*-
"""Utilitários das tarefas de setup (rodam como spark_python_task em job serverless)."""
import argparse, os, sys

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def args(*extra):
    p = argparse.ArgumentParser()
    p.add_argument("--catalog", required=True)
    p.add_argument("--schema", required=True)
    for e in extra:
        p.add_argument(f"--{e}", default="")
    a, _ = p.parse_known_args()
    a.raw = f"{a.schema}_raw"
    return a


def spark():
    from pyspark.sql import SparkSession
    return SparkSession.builder.getOrCreate()


def modelo():
    """Modelo do domínio (fonte única em app/backend/model.py)."""
    sys.path.insert(0, os.path.join(RAIZ, "app", "backend"))
    import model  # noqa: E402
    return model
