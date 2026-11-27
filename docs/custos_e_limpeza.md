# Custos e limpeza

O acelerador usa apenas serviços serverless e cobra pelo uso. O que mais pesa:

| Componente | Quando consome | Como controlar |
|---|---|---|
| **SQL warehouse** | Consultas do app, do Genie e dos agentes | Use um warehouse serverless pequeno (2X-Small) com **auto-stop curto (5–10 min)**. Com o app aberto, o painel consulta o warehouse a cada poucos segundos |
| **Databricks App** | Enquanto o app estiver em execução | Pare o app quando não estiver em uso: `databricks apps stop <app_name>` |
| **Pipeline de telemetria** | No setup e a cada ~2 min enquanto a onda de calor roda (disparado pelo app); **sempre** se `pipeline_continuous: true` | Mantenha o padrão (`false`); pause ⏸ ou reinicie ↻ o cenário ao terminar |
| **Zerobus Ingest** | Enquanto o simulador publica (156 leituras/s) | O simulador liga quando o app é usado, desliga após 30 min sem acesso e pode ser pausado no botão ⏸ |
| **Lakebase** | Enquanto houver conexões | Escala a zero após 5 min ocioso (`suspend_timeout_duration` em `resources/lakebase.yml`) |
| **Foundation Model APIs** | Cada diagnóstico dos agentes (1 chamada) e cada pergunta ao Genie | Cobrado por token |

Para acompanhar o consumo, use as [tabelas de sistema de billing](https://docs.databricks.com/aws/en/admin/system-tables/billing) filtrando pelo `workspace_id` e pelas tags dos recursos.

## Limpeza

```bash
./scripts/destroy.sh
```

O script executa `databricks bundle destroy` (app, job, pipeline e projeto Lakebase). Depois apaga os schemas `<schema>` e `<schema>_raw`, com as funções dos agentes, e o espaço Genie criado pelo setup.

Se você publicou os agentes no Agent Runtime, remova-os também: `agentbricks deployments delete agent-bricks-sala-agentes --delete-source`.
