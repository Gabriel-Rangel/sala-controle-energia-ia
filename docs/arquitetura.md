# Arquitetura

```mermaid
flowchart LR
  subgraph Fontes
    GW["Gateway de borda / SCADA<br/>(simulado pelo app)"]
    SAP["SAP PM/MM<br/>(exemplo: tabelas simuladas)"]
    NEG["Produção, despacho ONS,<br/>PLD, contratos, clientes"]
  end
  subgraph Databricks
    ZB["Zerobus Ingest"]
    RAW[("&lt;schema&gt;_raw.scada_leituras<br/>bronze")]
    SDP["Lakeflow Spark Declarative Pipelines<br/>leitura_live → tag_estado (AUTO CDC)"]
    UC[("Unity Catalog · &lt;schema&gt;<br/>18 tabelas com PK/FK e comentários")]
    APP["Databricks App<br/>gêmeo 3D · grafo · agentes · Genie"]
    LB[("Lakebase<br/>ações, diagnósticos, memória")]
    FM["Foundation Model APIs<br/>(agentes)"]
    GN["Genie"]
  end
  GW -- "312 tags a cada 2 s" --> ZB --> RAW --> SDP --> UC
  SAP --> UC
  NEG --> UC
  APP -- "leitura ao vivo do bronze" --> RAW
  APP -- "SQL warehouse" --> UC
  APP --> LB
  APP --> FM
  APP --> GN --> UC
```

## Fluxo

1. **OT ao vivo.** O app tem um simulador do gateway de borda que publica as 312 tags SCADA da frota a cada 2 s pelo **Zerobus Ingest** (SDK Python, credenciais OAuth do service principal do app) na tabela `<schema>_raw.scada_leituras`. Não há barramento intermediário: o dado chega direto em uma tabela Delta governada. Em produção, quem publica é o gateway real (OPC-UA/MQTT/historian), com o mesmo contrato.
2. **Tratamento.** O pipeline **Lakeflow** `telemetria_ao_vivo.sql`:
   - enriquece cada leitura com componente, unidade e limites de engenharia (`tag_scada`);
   - calcula a severidade (0 normal, 1 atenção, 2 alarme, 3 trip);
   - mantém em `tag_estado` o último valor de cada tag via **AUTO CDC** (SCD tipo 1).

   O pipeline pode rodar sob demanda (padrão) ou em modo contínuo (`pipeline_continuous: true`).
3. **Contexto.** As tabelas de engenharia (componentes, documentos), de SAP (ordens de serviço, materiais, estoque por centro) e de negócio (produção, despacho ONS, PLD, contratos de gás, clientes críticos) ficam no mesmo schema. Elas têm **chaves primárias e estrangeiras** e comentários em português.

   Essas relações formam a ontologia que o app usa: o grafo OT·ET·IT e a cascata "do sensor ao cliente" são derivados delas.
4. **Ação.** O **Databricks App** (FastAPI + React/three.js) mostra:
   - a visão geral da cadeia;
   - o gêmeo 3D de cada equipamento crítico;
   - o grafo e a cascata de impacto;
   - os agentes;
   - o Genie.

   Os **agentes** (Saúde de Ativos, Produção & Despacho, Rede) seguem três passos:
   - levantam os fatos de forma determinística (SCADA + SAP + engenharia + negócio, seguindo o grafo);
   - pedem a um modelo da **Foundation Model API** o raciocínio e o ranking das ações em R$;
   - pedem **aprovação humana** para as ações críticas, que geram uma ordem de serviço na tabela de SAP.

   O estado operacional (ações, diagnósticos, memória dos agentes) fica no **Lakebase**.
5. **Perguntas.** O **Genie** responde em português sobre as mesmas tabelas, com instruções de negócio, exemplos de SQL e relacionamentos configurados pelo job de setup.

## Identidades e permissões

Tudo roda com o **service principal do app**, criado automaticamente pelo Databricks Apps.

| Recurso | Permissão | Quem concede |
|---|---|---|
| SQL warehouse | `CAN_USE` | recurso do app (`resources/app.yml`) |
| Endpoints dos agentes | `CAN_QUERY` | recurso do app |
| Lakebase (branch `production`) | `CAN_CONNECT_AND_CREATE` | recurso do app |
| Catálogo / schemas | `USE CATALOG`, `USE SCHEMA`, `SELECT` | tarefa `grants` do job de setup |
| `ordem_servico` | `MODIFY` (OS aprovada pelos agentes) | tarefa `grants` |
| `<schema>_raw.scada_leituras` | `SELECT`, `MODIFY` (exigido pelo Zerobus) | tarefa `grants` |
| Espaço Genie | `CAN_RUN` | tarefa `genie` |

O Zerobus exige também o direito "Workspace access" no service principal, que os apps já recebem. Veja a [documentação do Zerobus Ingest](https://docs.databricks.com/aws/en/ingestion/zerobus-ingest).

## Endpoint do Zerobus

| Nuvem | Formato |
|---|---|
| AWS | `https://<workspace-id>.zerobus.<região>.cloud.databricks.com` |
| Azure | `https://<workspace-id>.zerobus.<região>.azuredatabricks.net` ([documentação Azure](https://learn.microsoft.com/azure/databricks/ingestion/zerobus-ingest)) |

O `workspace-id` é o número que aparece em `?o=` na URL do workspace.

## Referências

- [Zerobus Ingest](https://docs.databricks.com/aws/en/ingestion/zerobus-overview)
- [Lakeflow Spark Declarative Pipelines](https://docs.databricks.com/aws/en/ldp/) e [AUTO CDC](https://docs.databricks.com/aws/en/ldp/cdc)
- [Restrições de chave primária e estrangeira no Unity Catalog](https://docs.databricks.com/aws/en/tables/constraints)
- [Databricks Apps](https://docs.databricks.com/aws/en/dev-tools/databricks-apps/)
- [Lakebase](https://docs.databricks.com/aws/en/oltp/)
- [Genie](https://docs.databricks.com/aws/en/genie/)
- [Declarative Automation Bundles](https://docs.databricks.com/aws/en/dev-tools/bundles/)
