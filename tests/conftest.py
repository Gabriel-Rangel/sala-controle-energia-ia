import os, sys

# Sem workspace real: o SDK só precisa de host/token sintéticos para importar os módulos.
os.environ.setdefault("DATABRICKS_HOST", "http://127.0.0.1:9")   # porta fechada: falha rápido se algo tentar a rede
os.environ.setdefault("DATABRICKS_TOKEN", "dapi-teste")
os.environ.setdefault("LIVE_FONTE", "memoria")
os.environ.setdefault("ZEROBUS_SERVER_ENDPOINT", "")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "app"))
os.environ.setdefault("SALA_SEM_AQUECIMENTO", "1")
