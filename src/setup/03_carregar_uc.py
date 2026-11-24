# -*- coding: utf-8 -*-
"""Cria as tabelas de exemplo a partir dos Parquet no Volume, com comentários (pt-BR), PK/FK informativas
e Liquid Clustering na telemetria. Uso (tarefa do job de setup): 03_carregar_uc.py --catalog <c> --schema <s>"""
import os, sys
from _comum import args, spark

A = args()
C = f"`{A.catalog}`.`{A.schema}`"
SRC = f"/Volumes/{A.catalog}/{A.schema}/landing/v1"
_spark = spark()

T = {  # tabela: (comentário, dominio, pk, {coluna: comentário}, [fk (col, ref_tabela, ref_col)])
 "instalacao": ("Instalações da Atlântica Energia: campos de produção, estações de compressão (ECOMP), usina termelétrica (UTE) e subestações.", "OT",
   ["instalacao_id"], {"tipo": "CAMPO, ECOMP, UTE ou SUBESTACAO", "segmento": "Upstream, Midstream, Geração ou Distribuição"}, []),
 "fluxo_instalacao": ("Topologia física: de qual instalação para qual instalação flui gás ou energia.", "OT", None,
   {"tipo_fluxo": "gas ou energia"}, [("origem_instalacao_id", "instalacao", "instalacao_id"), ("destino_instalacao_id", "instalacao", "instalacao_id")]),
 "equipamento": ("Equipamentos críticos (modelo do ativo): bombas BCS, compressores, turbinas a gás e transformadores. numero_sap = EQUNR no SAP PM.", "OT",
   ["equipamento_id"], {"classe": "BCS, COMPRESSOR, TURBINA_GAS ou TRANSFORMADOR", "criticidade": "A (mais crítico), B ou C"},
   [("instalacao_id", "instalacao", "instalacao_id")]),
 "fluxo_equipamento": ("Cascata física entre equipamentos: qual equipamento alimenta qual (gás ou energia).", "OT", None, {},
   [("origem_equipamento_id", "equipamento", "equipamento_id"), ("destino_equipamento_id", "equipamento", "equipamento_id")]),
 "componente": ("Componentes de cada equipamento (mancais, selo seco, motor, buchas, OLTC...). posicao_3d liga o componente à peça do gêmeo 3D.", "OT",
   ["componente_id"], {"material_id": "Material SAP (sobressalente) usado no componente"},
   [("equipamento_id", "equipamento", "equipamento_id"), ("material_id", "material", "material_id")]),
 "tag_scada": ("Pontos de medição SCADA/historian (PI) por componente, com limites de alarme e trip.", "OT", ["tag_id"],
   {"direcao_limite": "alto = alarma acima do limite; baixo = alarma abaixo", "ponto_historian": "Referência do ponto no historian PI"},
   [("componente_id", "componente", "componente_id"), ("equipamento_id", "equipamento", "equipamento_id")]),
 "leitura_minuto": ("Telemetria SCADA consolidada em 1 minuto (últimos 7 dias).", "OT", None, {"valor": "Valor medido na unidade do tag"},
   [("tag_id", "tag_scada", "tag_id")]),
 "documento": ("Documentos de engenharia (ET): manuais, P&IDs, laudos de inspeção e procedimentos, com resumo do conteúdo.", "ET",
   ["documento_id"], {"resumo": "Trecho-chave do documento"}, [("equipamento_id", "equipamento", "equipamento_id"), ("componente_id", "componente", "componente_id")]),
 "centro_logistico": ("Centros logísticos SAP (WERKS): bases de manutenção e almoxarifados.", "IT", ["centro"], {}, []),
 "material": ("Mestre de materiais SAP MM (MATNR): sobressalentes críticos, lead time e preço.", "IT", ["material_id"], {}, []),
 "estoque": ("Estoque SAP MM por material e centro (MARD).", "IT", None, {"quantidade": "Quantidade disponível em estoque"},
   [("material_id", "material", "material_id"), ("centro", "centro_logistico", "centro")]),
 "lista_tecnica": ("Lista técnica (BOM) SAP: quais materiais compõem cada componente de equipamento.", "IT", None, {},
   [("equipamento_id", "equipamento", "equipamento_id"), ("componente_id", "componente", "componente_id"), ("material_id", "material", "material_id")]),
 "ordem_servico": ("Ordens de manutenção SAP PM (AUFNR): PM01 corretiva, PM02 preventiva, PM03 preditiva.", "IT", ["ordem_id"],
   {"status_sistema": "ABER aberta, LIB liberada, ENCE encerrada", "atrasada": "Ordem não encerrada com data planejada vencida"},
   [("equipamento_id", "equipamento", "equipamento_id"), ("componente_id", "componente", "componente_id"), ("nota_id", "nota_manutencao", "nota_id")]),
 "nota_manutencao": ("Notas de manutenção SAP PM (QMEL): sintomas registrados pela operação.", "IT", ["nota_id"], {},
   [("equipamento_id", "equipamento", "equipamento_id"), ("componente_id", "componente", "componente_id")]),
 "contrato_gas": ("Contratos de fornecimento/transporte de gás, com take-or-pay e penalidade diária.", "NEG", ["contrato_id"], {},
   [("origem_instalacao_id", "instalacao", "instalacao_id")]),
 "producao_diaria": ("Produção diária por campo (óleo, gás, boe) vs plano.", "NEG", None, {}, [("instalacao_id", "instalacao", "instalacao_id")]),
 "despacho_ons": ("Despacho horário do ONS por turbina: MW despachado vs gerado e PLD (R$/MWh).", "NEG", None, {},
   [("instalacao_id", "instalacao", "instalacao_id"), ("equipamento_id", "equipamento", "equipamento_id")]),
 "cliente_critico": ("Clientes atendidos por cada transformador, incluindo hospitais e eletrodependentes (DEC/FEC).", "NEG", ["cliente_id"],
   {"prioritario": "Cliente com prioridade de atendimento"}, [("equipamento_id", "equipamento", "equipamento_id")]),
}


def sql(s):
    return _spark.sql(s)


def esc(s):
    return s.replace("'", "\\'")


for t, (com, dom, pk, cols, fks) in T.items():
    cluster = " CLUSTER BY (tag_id, ts)" if t == "leitura_minuto" else ""
    sql(f"CREATE OR REPLACE TABLE {C}.{t}{cluster} COMMENT '{esc(com)} [domínio {dom}]' AS "
        f"SELECT * FROM read_files('{SRC}/{t}.parquet', format => 'parquet')")
    for col, cc in cols.items():
        sql(f"ALTER TABLE {C}.{t} ALTER COLUMN {col} COMMENT '{esc(cc)}'")
    if pk:
        for c in pk:
            sql(f"ALTER TABLE {C}.{t} ALTER COLUMN {c} SET NOT NULL")
        sql(f"ALTER TABLE {C}.{t} ADD CONSTRAINT pk_{t} PRIMARY KEY ({', '.join(pk)})")
    print("ok", t)
for t, (com, dom, pk, cols, fks) in T.items():
    for i, (col, rt, rc) in enumerate(fks):
        sql(f"ALTER TABLE {C}.{t} ADD CONSTRAINT fk_{t}_{i} FOREIGN KEY ({col}) REFERENCES {C}.{rt} ({rc})")
    if fks:
        print("fk", t, len(fks))
print("done")
