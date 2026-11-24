# Sala de Controle Atlântica — frontend

Gêmeo digital da cadeia gas-to-wire da **Atlântica Energia** (empresa fictícia): campos → estações de compressão → UTE → subestações.
React 18 + Vite + TypeScript, `@react-three/fiber` / `drei` / `postprocessing`, `react-force-graph-3d`. Toda a UI em pt-BR. Sem CDNs externos (fontes via `@fontsource`).

Contrato de API: [`../../docs/contrato_api.md`](../../docs/contrato_api.md) (inclui a seção **Frontend notes**).

## Rodar

```bash
# instalar
npm ci

# 1) somente frontend, com mocks e feed ao vivo simulado (padrão em dev)
npm run dev                      # http://localhost:5173

# 2) frontend em dev contra o backend FastAPI local (proxy /api -> :8000)
npm run dev:api                  # VITE_API_TARGET=http://host:porta para outro alvo

# 3) build de produção (servido pelo FastAPI em "/", API em "/api")
npm run build                    # gera dist/ (tsc + vite), sem mocks
```

| Variável | Onde | Efeito |
|---|---|---|
| `VITE_USE_MOCKS` | `.env.development` = `true`, `.env.production` = `false` | liga/desliga a camada de mocks |
| `?mocks=1` / `?mocks=0` na URL | runtime | força mocks (plano B se o backend cair durante a apresentação) |
| `VITE_API_TARGET` | `npm run dev:api` | destino do proxy `/api` |

O build usa `base: './'` e roteamento por hash (`#/visao`, `#/gemeo/C-201`, `#/grafo`, `#/agentes`, `#/genie`), então funciona servido de qualquer caminho sem fallback de SPA. Os mocks são carregados sob demanda (chunk separado) e não entram no caminho de produção.

## Páginas

1. **Visão Geral** — cena isométrica 3D procedural da cadeia inteira (bombeios mecânicos animados, plataforma offshore, ECOMPs com air coolers, UTE com chaminés e torre de resfriamento, subestações, torres de transmissão), gasodutos com partículas ciano e linhas com pulsos âmbar, halos de risco pulsantes, KPIs no topo. Clique numa instalação → câmera voa até ela e lista os equipamentos; equipamentos herói abrem o Gêmeo 3D.
2. **Gêmeo 3D** — `BCS-P07`, `C-201`, `TG-01`, `TR-07` modelados com primitivas three.js (lathe, extrusões, tubos, instancing), materiais PBR e iluminação procedural (Lightformers, sem HDR externo). Cada peça do CONTRACT é um grupo nomeado (`posicao_3d`). Severidade ao vivo (peças em alarme pulsam em coral), pinos de sensor, hover + tooltip, painel com tendências (alarme/trip), OS do SAP, sobressalentes por centro e trechos de documentos, **vista explodida**, **raio-X** (carcaças translúcidas revelam rotor/estágios/enrolamentos), auto-rotação quando ocioso. Polling `/api/live/{id}` a cada 2 s.
3. **Grafo OT · ET · IT** — grafo 3D com forma por domínio (OT esfera, ET octaedro, IT cubo, NEG icosaedro), anel de severidade em nós OT, busca, foco e vizinhança 1–3. **Mostrar cascata** anima os `ramos` com partículas, câmera acompanhando e painel narrativo.
4. **Agentes** — status ao vivo dos 3 agentes; **Diagnóstico 360°** revela o raciocínio passo a passo por agente, a causa raiz e ações ranqueadas por R$ com **Aprovar** (confirmação inline → número da ordem SAP).
5. **Genie** — chat em linguagem natural (`/api/genie/perguntar`) com SQL gerado recolhível, tabela de resultados e gráfico automático; iframe opcional se `embed_url` existir.

Cabeçalho: controle do **simulador** (iniciar/pausar/reiniciar — reiniciar pede um 2º clique) e contador "Zerobus · N msg/s".

## Estrutura

```
src/
  api/        client.ts (fetch + modo mock), hooks.ts (usePoll), types.ts (contrato)
  mocks/      *.json (fixtures do contrato) + sim.ts (feed ao vivo) + handlers.ts (rotas)
  scenes/     OverviewScene, facilities, FlowLines, primitives, TwinScene
  models/     kit.tsx (Part, materiais, primitivas) + um arquivo por equipamento herói
  pages/      OverviewPage, TwinPage, GraphPage (lazy), AgentsPage, GeniePage
  components/ Header, Simulator, TrendChart (SVG), Sev, Icons, ErrorBoundary
```

## Mocks e cenário "onda de calor"

`src/mocks/sim.ts` mantém um escalar de progressão `p ∈ [0,1]`; com o simulador ativo `p` sobe (~7 min até o pico, depois platô). Cada tag interpola entre valor saudável e degradado com ruído determinístico:
C-201 vibração LOA cruza o alarme (6,0 mm/s) ~30 s após abrir a página; selo seco passa de 3 Nm³/h; TG-01 cai para ~182 MW vs 198 despachados; TR-07 a ~98%; corrente da BCS-P07 oscila. **Reiniciar** volta `p` a 0 (tudo normal) e **Iniciar** reproduz a degradação ao vivo.

## Notas de operação para a demo

- Abra a aba antes de apresentar para o layout do grafo e os shaders aquecerem.
- Se o backend falhar ao vivo, recarregue com `?mocks=1`.
- Testado a 1600×900 e 1920×1080 (DPR 2); a cena principal roda a ~100–120 fps num MacBook.
