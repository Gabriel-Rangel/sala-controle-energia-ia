# -*- coding: utf-8 -*-
"""Funções do Unity Catalog usadas como ferramentas pelos agentes (Agent Bricks): governadas pelo UC
(EXECUTE + linhagem) e reaproveitáveis por qualquer agente ou pelo Genie.
Uso (tarefa do job de setup): 06_funcoes_agentes.py --catalog <c> --schema <s> [--app_sp <client_id do app de agentes>]"""


def ddl(catalog: str, schema: str) -> list[str]:
    cs = f"`{catalog}`.`{schema}`"
    eq = "equipamento STRING COMMENT 'Id do equipamento (ex.: C-201). Vazio = todos.'"
    return [
        f"""CREATE OR REPLACE FUNCTION {cs}.alarmes_ativos({eq})
RETURNS TABLE (equipamento_id STRING, tag_id STRING, componente_id STRING, componente STRING, grandeza STRING,
               valor DOUBLE, unidade STRING, limite_alarme DOUBLE, limite_trip DOUBLE, severidade INT, ts TIMESTAMP)
COMMENT 'Tags SCADA fora do normal agora (severidade 1 atenção, 2 alarme, 3 trip), com componente e limites de engenharia. Use para saber o que está anormal num equipamento.'
RETURN SELECT e.equipamento_id, e.tag_id, e.componente_id, c.nome, e.grandeza, e.valor, e.unidade,
              t.limite_alarme, t.limite_trip, CAST(e.severidade AS INT), e.ts
       FROM {cs}.tag_estado e
       JOIN {cs}.tag_scada t ON t.tag_id = e.tag_id
       LEFT JOIN {cs}.componente c ON c.componente_id = e.componente_id
       WHERE e.severidade >= 1 AND (alarmes_ativos.equipamento IS NULL OR alarmes_ativos.equipamento = ''
                                    OR e.equipamento_id = alarmes_ativos.equipamento)
       ORDER BY e.severidade DESC, e.equipamento_id""",
        f"""CREATE OR REPLACE FUNCTION {cs}.equipamentos_conectados({eq},
    direcao STRING COMMENT 'montante (quem alimenta o equipamento) ou jusante (quem ele alimenta)')
RETURNS TABLE (nivel INT, equipamento_id STRING, nome STRING, classe STRING, instalacao_id STRING, tipo_fluxo STRING, via STRING)
COMMENT 'Cadeia de equipamentos ligados por gás ou energia, a montante ou a jusante, até 3 níveis (nivel 1 = vizinho direto; via = equipamento do nível anterior). Use uma vez para enxergar a cadeia inteira.'
RETURN WITH f AS (SELECT CASE WHEN equipamentos_conectados.direcao = 'montante' THEN destino_equipamento_id ELSE origem_equipamento_id END AS de,
                         CASE WHEN equipamentos_conectados.direcao = 'montante' THEN origem_equipamento_id ELSE destino_equipamento_id END AS para,
                         tipo_fluxo FROM {cs}.fluxo_equipamento),
            n1 AS (SELECT 1 AS nivel, para, tipo_fluxo, de AS via FROM f WHERE de = equipamentos_conectados.equipamento),
            n2 AS (SELECT 2 AS nivel, f.para, f.tipo_fluxo, f.de AS via FROM f JOIN n1 ON f.de = n1.para),
            n3 AS (SELECT 3 AS nivel, f.para, f.tipo_fluxo, f.de AS via FROM f JOIN n2 ON f.de = n2.para),
            todos AS (SELECT * FROM n1 UNION ALL SELECT * FROM n2 UNION ALL SELECT * FROM n3)
       SELECT t.nivel, q.equipamento_id, q.nome, q.classe, q.instalacao_id, t.tipo_fluxo, t.via
       FROM todos t JOIN {cs}.equipamento q ON q.equipamento_id = t.para
       ORDER BY t.nivel, q.equipamento_id""",
        f"""CREATE OR REPLACE FUNCTION {cs}.ordens_abertas({eq})
RETURNS TABLE (ordem_id STRING, tipo_ordem STRING, descricao STRING, componente_id STRING, status_sistema STRING,
               prioridade BIGINT, data_planejada DATE, atrasada BOOLEAN)
COMMENT 'Ordens de manutenção do SAP PM ainda não encerradas, atrasadas primeiro.'
RETURN SELECT o.ordem_id, o.tipo_ordem, o.descricao, o.componente_id, o.status_sistema, CAST(o.prioridade AS BIGINT),
              CAST(o.data_planejada AS DATE), o.atrasada
       FROM {cs}.ordem_servico o
       WHERE o.status_sistema <> 'ENCE' AND o.equipamento_id = ordens_abertas.equipamento
       ORDER BY o.atrasada DESC, o.data_planejada""",
        f"""CREATE OR REPLACE FUNCTION {cs}.estoque_pecas({eq})
RETURNS TABLE (componente_id STRING, componente STRING, material_id STRING, material STRING, lead_time_dias BIGINT,
               centro STRING, centro_nome STRING, quantidade BIGINT)
COMMENT 'Peças de reposição (SAP MM) de cada componente do equipamento e o estoque por centro logístico.'
RETURN SELECT k.componente_id, k.nome, m.material_id, m.descricao, CAST(m.lead_time_dias AS BIGINT),
              s.centro, cl.nome_centro, CAST(s.quantidade AS BIGINT)
       FROM {cs}.componente k
       JOIN {cs}.material m ON m.material_id = k.material_id
       JOIN {cs}.estoque s ON s.material_id = m.material_id
       JOIN {cs}.centro_logistico cl ON cl.centro = s.centro
       WHERE k.equipamento_id = estoque_pecas.equipamento
       ORDER BY k.componente_id, s.quantidade DESC""",
        f"""CREATE OR REPLACE FUNCTION {cs}.despacho_geracao({eq})
RETURNS TABLE (equipamento_id STRING, mw_despachado DOUBLE, mw_gerado DOUBLE, deficit_mw DOUBLE, pld_rs_mwh DOUBLE,
               exposicao_rs_dia DOUBLE)
COMMENT 'Despacho do ONS × geração atual (telemetria) de uma unidade geradora, com o PLD e a exposição financeira diária do déficit.'
RETURN WITH d AS (SELECT * FROM {cs}.despacho_ons WHERE equipamento_id = despacho_geracao.equipamento
                  QUALIFY row_number() OVER (ORDER BY ts_hora DESC) = 1),
            g AS (SELECT max(e.valor) AS mw FROM {cs}.tag_estado e JOIN {cs}.tag_scada t ON t.tag_id = e.tag_id
                  WHERE t.equipamento_id = despacho_geracao.equipamento AND t.sigla = 'MW')
       SELECT d.equipamento_id, d.mw_despachado, coalesce(g.mw, d.mw_gerado),
              greatest(0, d.mw_despachado - coalesce(g.mw, d.mw_gerado)), d.pld_rs_mwh,
              greatest(0, d.mw_despachado - coalesce(g.mw, d.mw_gerado)) * d.pld_rs_mwh * 24
       FROM d CROSS JOIN g""",
        f"""CREATE OR REPLACE FUNCTION {cs}.clientes_atendidos({eq})
RETURNS TABLE (cliente_id STRING, nome STRING, tipo_cliente STRING, unidades_consumidoras BIGINT, prioritario BOOLEAN)
COMMENT 'Clientes atendidos diretamente por um equipamento da distribuição (ex.: transformador), incluindo os prioritários.'
RETURN SELECT c.cliente_id, c.nome, c.tipo_cliente, CAST(c.unidades_consumidoras AS BIGINT), c.prioritario
       FROM {cs}.cliente_critico c WHERE c.equipamento_id = clientes_atendidos.equipamento
       ORDER BY c.prioritario DESC, c.unidades_consumidoras DESC""",
    ]


FUNCOES = ["alarmes_ativos", "equipamentos_conectados", "ordens_abertas", "estoque_pecas", "despacho_geracao",
           "clientes_atendidos"]


if __name__ == "__main__":
    from _comum import args, spark
    A = args("app_sp")
    s = spark()
    for q in ddl(A.catalog, A.schema):
        s.sql(q)
        print("ok", q.split("(")[0].split(".")[-1])
    if A.app_sp:   # o service principal do app de agentes precisa ler as tabelas por trás das funções
        sp, cs = f"`{A.app_sp}`", f"`{A.catalog}`.`{A.schema}`"
        for q in [f"GRANT USE CATALOG ON CATALOG `{A.catalog}` TO {sp}", f"GRANT USE SCHEMA, SELECT, EXECUTE ON SCHEMA {cs} TO {sp}"]:
            s.sql(q)
            print(q)
