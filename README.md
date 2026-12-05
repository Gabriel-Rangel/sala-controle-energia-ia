# Sala de Controle Inteligente para Energia

Acelerador Databricks para unir **operação (OT/SCADA)**, **engenharia (ET)** e **corporativo (IT/SAP)** de uma cadeia de energia numa única sala de controle. A telemetria chega ao vivo, um gêmeo digital 3D mostra os equipamentos, a ontologia liga o sensor ao cliente final, agentes de IA fazem diagnósticos e um espaço Genie responde perguntas em português. Tudo isso roda no seu workspace e é governado pelo Unity Catalog.

![Gêmeo digital 3D do compressor C-201: alarme, raio-X e vista explodida](docs/telas/demo_gemeo.gif)

O acelerador vem com um conjunto de dados de exemplo pronto para rodar: a **Atlântica Energia**, uma empresa **fictícia** integrada "do gás ao fio" (campos de produção → estações de compressão → usina térmica → subestações). O cenário de demonstração é uma **onda de calor**: a demanda dispara, o ONS despacha as térmicas e um compressor começa a degradar.

![Visão geral da Sala de Controle](docs/telas/01_visao_pico.jpg)

## Aviso legal — leia antes de usar

- Este repositório **não é um produto Databricks**. É um ponto de partida para você adaptar ao seu ambiente.
- Ele **não tem** SLA, suporte oficial, garantia nem manutenção da Databricks.
- Ele é fornecido **"como está"**, sem garantias de qualquer natureza; veja [LICENSE.md](LICENSE.md) e [NOTICE.md](NOTICE.md).
- A empresa, os equipamentos, os clientes e todos os números do exemplo são **fictícios**.
- Antes de usar em produção, revise segurança, custos e permissões com o seu time.

## O que o acelerador entrega

| Capacidade | Produto Databricks | No acelerador |
|---|---|---|
| Telemetria SCADA direto no lakehouse | [Zerobus Ingest](https://docs.databricks.com/aws/en/ingestion/zerobus-overview) | O simulador do gateway de borda publica 312 tags a cada 2 s na tabela bronze |
| Tratamento contínuo da telemetria | [Lakeflow Spark Declarative Pipelines](https://docs.databricks.com/aws/en/ldp/) | Bronze → `leitura_live` (com limites e severidade) → `tag_estado` (AUTO CDC, último valor por tag) |
| Governança e significado dos dados | [Unity Catalog](https://docs.databricks.com/aws/en/data-governance/unity-catalog/) | 18 tabelas com comentários e chaves primárias e estrangeiras: a base do grafo OT·ET·IT e da cascata de impacto |
| Aplicação para a operação | [Databricks Apps](https://docs.databricks.com/aws/en/dev-tools/databricks-apps/) | Gêmeo digital 3D, grafo, agentes e Genie numa única interface (FastAPI + React) |
| Estado operacional dos agentes | [Lakebase](https://docs.databricks.com/aws/en/oltp/) | Ações, diagnósticos e memória dos agentes em Postgres serverless |
| Agentes de IA | [Foundation Model APIs](https://docs.databricks.com/aws/en/machine-learning/foundation-model-apis/) | 3 agentes (Saúde de Ativos, Produção & Despacho, Rede) com causa raiz, ações ranqueadas em R$ e aprovação humana |
| Perguntas em linguagem natural | [Genie](https://docs.databricks.com/aws/en/genie/) | Espaço com instruções, exemplos de SQL e relacionamentos, sobre as mesmas tabelas |

A arquitetura e o papel de cada produto estão em [docs/arquitetura.md](docs/arquitetura.md).

## Pré-requisitos

- Workspace Databricks com **Unity Catalog**, **serverless** (jobs, pipelines e SQL), **Databricks Apps** e **Lakebase** habilitados.
- **Zerobus Ingest** disponível na região do workspace. Veja a [disponibilidade por região](https://docs.databricks.com/aws/en/ingestion/zerobus-limits).
- Um **catálogo existente** no qual você possa criar schemas.
- Um **SQL warehouse** (serverless recomendado).
- Endpoints de chat da Foundation Model API. O padrão é `databricks-gpt-6-luna` com alternativa `databricks-claude-sonnet-5-5`; qualquer endpoint de chat funciona.
- [Databricks CLI](https://docs.databricks.com/aws/en/dev-tools/cli/install) **v0.270 ou superior**, autenticado no workspace.
- Para quem faz o deploy: permissão para criar apps, jobs, pipelines e projetos Lakebase, e para conceder `USE CATALOG` no catálogo.

## Início rápido

```bash
git clone https://github.com/Gabriel-Rangel/sala-controle-energia-ia.git
cd sala-controle-energia-ia
cp target.yml.example target.yml      # preencha host, catálogo, warehouse e endpoint Zerobus
./scripts/deploy.sh                   # deploy do bundle + job de setup (~10 min)
```

O script `deploy.sh` roda três etapas:

1. `databricks bundle deploy` cria o pipeline, o projeto Lakebase, o app (já iniciado) e o job de setup.
2. `databricks bundle run setup` cria os schemas e a tabela do Zerobus, gera e carrega os dados de exemplo, roda o pipeline uma vez, cria o espaço Genie e concede as permissões ao app.
3. No fim, ele imprime a URL do app.

Abra o app e clique no **🔥** no canto superior direito para começar a onda de calor. O passo a passo da demonstração está em [docs/roteiro_demo.md](docs/roteiro_demo.md).

## Configuração (`target.yml`)

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `catalog` | sim | — | Catálogo existente |
| `warehouse_id` | sim | — | SQL warehouse usado pelo app e pelo Genie |
| `zerobus_endpoint` | sim | — | AWS: `https://<workspace-id>.zerobus.<região>.cloud.databricks.com` · Azure: `https://<workspace-id>.zerobus.<região>.azuredatabricks.net` ([documentação](https://docs.databricks.com/aws/en/ingestion/zerobus-ingest)) |
| `schema` | não | `sala_controle` | Schema principal; o bronze do Zerobus fica em `<schema>_raw` |
| `app_name` | não | `sala-controle-<usuário>` | Nome do app (até 30 caracteres) |
| `llm_endpoint` / `llm_fallback_endpoint` | não | `databricks-gpt-6-luna` / `databricks-claude-sonnet-5-5` | Endpoints dos agentes |
| `lakebase_project` | não | `sala-controle` | ID do projeto Lakebase criado pelo bundle |
| `pipeline_continuous` | não | `false` | `false`: o app atualiza o pipeline durante a onda de calor. `true`: atualização contínua (consome mais) |
| `starting_timestamp` | não | `1970-01-01T00:00:00Z` | Num full refresh, ignora telemetria anterior a este instante |
| `ontobricks_url` | não | `__unset__` | URL do app OntoBricks (opcional; veja abaixo) |
| `agent_url` | não | `__unset__` | URL do agente no Agent Runtime (opcional; [docs/agentes.md](docs/agentes.md)) |
| `genie_space_title` | não | `Sala de Controle — <catálogo>.<schema>` | Título usado para criar e localizar o espaço Genie |

> **Mais de uma instalação no mesmo workspace** (por exemplo, duas pessoas ou dois ambientes): use um nome de target diferente em cada `target.yml` (`dev`, `demo`, `teste`...) e valores próprios de `schema`, `app_name` e `lakebase_project`. O estado do bundle é guardado por usuário e target; com o mesmo target, um deploy passa a gerenciar os recursos do outro.

## Rodar passo a passo

- **Depois de alterar o código:** rode `./scripts/deploy.sh` de novo, ou `databricks bundle deploy && databricks bundle run sala_controle`. O `bundle run` publica o código novo do app.
- **Antes de uma demonstração:** rode `databricks bundle run setup` de novo. O histórico de 7 dias volta a terminar "agora", e o job pode ser re-executado sem efeitos colaterais.
- **Estado ao vivo para o Genie:** enquanto a onda de calor está rodando, o próprio app dispara uma atualização do pipeline a cada ~2 min. A primeira sai cerca de 45 s depois do 🔥. Assim o Genie e os agentes enxergam os alarmes sem o pipeline ficar ligado o tempo todo. Com `pipeline_continuous: true`, o estado é atualizado continuamente, a um custo maior.
- **App sem dados ao vivo:** acrescente `?mocks=1` à URL. A interface é a mesma, com dados simulados no navegador.

## Trazer os seus dados

O acelerador separa **cenário** de **dados**:

- **Cenário:** a frota e a física do exemplo ficam em `app/backend/model.py` e servem para o simulador e a demonstração.
- **Dados:** as tabelas do Unity Catalog. O app, os agentes e o Genie leem só delas.

Para usar dados reais, alimente as mesmas tabelas a partir das suas fontes. O contrato das tabelas e as rotas de ingestão estão em [docs/contrato_de_dados.md](docs/contrato_de_dados.md):
- **SAP:** [SAP Business Data Cloud Connect](https://docs.databricks.com/aws/en/opensharing/sap-bdc), sem cópia.
- **SCADA/historian:** Zerobus.
- **Demais sistemas:** [Lakeflow Connect](https://docs.databricks.com/aws/en/ingestion/lakeflow-connect/).

## Agentes no Agent Runtime (opcional)

Os três agentes podem rodar como um **agente hospedado no Agent Runtime** (Agent Bricks). Nesse formato, um supervisor aciona os três especialistas, as ferramentas são funções do Unity Catalog, os modelos passam pelo Unity Gateway e há tracing no MLflow. Passo a passo em [docs/agentes.md](docs/agentes.md): `./scripts/configurar_agentes.sh <catálogo> <schema>` → `./scripts/publicar_agentes.sh` → `agent_url` no `target.yml`. Sem isso, os agentes rodam embutidos no app.

## Ontologia com OntoBricks (opcional)

O grafo OT·ET·IT e a cascata de impacto do app vêm das **chaves primárias e estrangeiras do Unity Catalog** e funcionam sem nenhum componente extra. Para modelar a ontologia formalmente (OWL/R2RML) e explorá-la num app próprio, siga [docs/ontobricks.md](docs/ontobricks.md) e preencha `ontobricks_url`. O botão **Abrir no OntoBricks** passa a aparecer na aba do grafo.

## Custos e limpeza

- **O que consome:** o SQL warehouse, o app (enquanto estiver ligado), o Lakebase (escala a zero quando ocioso), o pipeline (muito mais se estiver contínuo) e os endpoints de IA (por token).
- **Dicas e estimativas:** veja [docs/custos_e_limpeza.md](docs/custos_e_limpeza.md).
- **Para remover tudo:** `./scripts/destroy.sh`, que executa `databricks bundle destroy` e apaga os schemas e o espaço Genie criados pelo setup.

## Desenvolvimento local

```bash
python3.11 -m venv .venv && .venv/bin/pip install -r app/requirements.txt pytest
.venv/bin/pytest -q                                   # testes sem workspace
cd app/frontend && npm ci && npm run dev              # frontend com dados simulados (http://localhost:5173)
./scripts/build_frontend.sh                           # recompila app/frontend/dist (versionado no repositório)
```

Para rodar o backend local contra o seu workspace:

```bash
cd app && LIVE_FONTE=memoria DATABRICKS_CONFIG_PROFILE=<perfil> CATALOG=<c> SCHEMA=<s> DATABRICKS_WAREHOUSE_ID=<id> \
  ../.venv/bin/uvicorn backend.main:app --port 8000
```

## Estrutura do repositório

```
databricks.yml, target.yml.example   bundle (variáveis) e configuração por workspace
resources/        app, job de setup, pipeline, Lakebase
src/setup/        tarefas do job: DDL, geração e carga dos dados de exemplo, pipeline, Genie, permissões
src/pipelines/    pipeline SQL de telemetria (Lakeflow)
app/backend/      API FastAPI: simulador Zerobus, gêmeo, grafo, agentes, Genie, Lakebase
app/frontend/     React + three.js (fonte) e dist/ (compilado)
docs/             arquitetura, contrato de dados, roteiro, custos, OntoBricks, telas
scripts/          deploy, destroy, build do frontend
tests/            testes do modelo, do simulador e da API
```

## Licença

Distribuído sob a licença em [LICENSE.md](LICENSE.md). Para relatar problemas de segurança, veja [SECURITY.md](SECURITY.md).
