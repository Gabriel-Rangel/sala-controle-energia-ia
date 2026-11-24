# Roteiro de demonstração — Sala de Controle (≈6 minutos)


**App:** a URL impressa no fim do `./scripts/deploy.sh` (ou em *Compute → Apps*).
**Ideia central:** *"Uma Sala de Controle, não 12 sistemas: OT, engenharia e SAP falando a mesma língua — a ontologia — e agentes agindo sobre ela."*

## Mapa da tela (onde fica cada coisa)

- **Abas, no topo ao centro:** `01 Visão Geral` · `02 Gêmeo 3D` · `03 Grafo OT · ET · IT` · `04 Agentes` · `05 Genie`.
- **Controle da onda de calor, no topo à direita:**
  - o rótulo "ONDA DE CALOR · tempo" mostra a fase (Normal → Degradação → Pico · alarme);
  - o contador "Zerobus · 156 msg/s";
  - três botões redondos, da esquerda para a direita:
    - **🔥 (coral) = Iniciar onda de calor**. Fica cinza (desabilitado) enquanto o cenário roda.
    - **⏸ / ▶ = Pausar / retomar o Zerobus** (a telemetria). Com a pausa, o contador mostra "pausado" e o cenário congela até retomar.
    - **↻ = Reiniciar** o cenário. Pede **2 cliques** e volta tudo a "Normal".
- **Gêmeo 3D:**
  - os 4 equipamentos ficam em **cartões no topo** (`BCS-P07`, `C-201`, `TG-01`, `TR-07`);
  - os botões da cena ficam numa **barra embaixo, no centro** (`Vista explodida`, `Raio-X`, `Sensores`, `Auto-rotação`, `Recentralizar`);
  - à direita, o **painel do equipamento**, com a lista **"Componentes · clique para detalhar"**. Ao clicar num componente, o painel mostra o detalhe; o botão **"← Equipamento"** volta.
- **Grafo:**
  - barra no **topo à esquerda**: campo `Foco: C-201`, controle `Vizinhança`, botão coral **`Mostrar cascata`** e, se configurado, o botão **`Abrir no OntoBricks`**;
  - durante a cascata aparecem `Repetir` e `Sair da cascata`;
  - no fim, o painel da direita mostra **"Conclusão"** e o botão coral **`Pedir diagnóstico aos agentes →`**.
- **Agentes:** no **topo à direita**, o seletor **`Sintoma`** (deixe em `TG-01`) e o botão coral **`Diagnóstico 360°`**.
  - Nos cards de ação, **`Executar`** é para ações autônomas e **`Aprovar`** para as que exigem aprovação.
  - O `Aprovar` abre a confirmação no próprio card: **`Confirmar`** / `Cancelar`.
- **Genie:**
  - perguntas prontas (chips) no centro, quando a conversa está vazia;
  - **`Nova conversa`** no topo à direita, que limpa a conversa e traz os chips de volta;
  - **`▸ SQL gerado`** em cada resposta.

## Antes da demonstração (30 min antes)

1. **Dados no dia:** rode `databricks bundle run setup`. O histórico de 7 dias fica ancorado em "agora".
2. **Estado ao vivo para o Genie:** use `pipeline_continuous: true` no `target.yml` e refaça o deploy, ou rode o pipeline `sala-controle-telemetria-<target>` logo antes do passo do Genie.
   - Se o app ficou aberto por dias, o Zerobus acumula milhões de leituras e o pipeline demora para alcançar. Nesse caso, ajuste `starting_timestamp` para cerca de 15 min atrás, refaça o deploy e rode um **full refresh** do pipeline.
3. **Aquecer** (deixa o warehouse e os modelos quentes):
   1. na aba `05 Genie`, clique em qualquer pergunta pronta e espere a resposta;
   2. na aba `04 Agentes`, clique em `Diagnóstico 360°` e espere as ações.
4. **Zerar o cenário:**
   1. clique em **↻ duas vezes** no topo à direita (a fase volta a "Normal");
   2. na aba Genie, clique em `Nova conversa`;
   3. deixe o app na aba `01 Visão Geral`.
5. **Tela:** 1600×900 ou mais, zoom 100%, tela cheia e notificações desligadas.

## Roteiro clique a clique

### Parte 1 · Visão Geral (0:00–0:25)

1. **Já na aba `01 Visão Geral`:** passe o mouse sobre a cena, sem clicar.
   - **Fala:** "Esta é a Atlântica: campos, gasoduto, UTE e subestações numa tela só. A telemetria SCADA chega via **Zerobus** direto no Lakehouse: olhem o contador, 156 leituras por segundo. Tudo verde."
2. **Clique no 🔥 coral** (topo à direita: o 1º dos três botões redondos, ao lado de "Zerobus · 156 msg/s").
   - **O que acontece:** a fase muda para **"Degradação"** e o relógio da onda de calor começa a contar.
   - **Fala:** "Agora vem a onda de calor."

### Transição → Parte 2 · Gêmeo 3D (0:25–1:20)

3. **Clique na aba `02 Gêmeo 3D`** (topo, ao centro).
4. **Clique no cartão `C-201`** (topo, 2º cartão), se ele não estiver selecionado.
   - **Fala:** "O compressor C-201, na ECOMP Sul. Cada sensor está na peça certa."
5. **Espere o pino "Vibração mancal LOA" ficar coral**, perto de 0:40 no relógio da onda de calor.
   - **Fala:** "O mancal do lado oposto ao acoplamento passou de 6 mm/s, e o selo seco começou a vazar."
6. **Clique em `Raio-X`** na barra de baixo e, logo depois, **clique de novo** para desligar (~2 s).
   - Opcional: `Vista explodida` (liga/desliga).
7. **No painel da direita, clique em "Selo seco tandem"** na lista "Componentes".
   - **O que aparece:** tendência do vazamento, a **OS 4000123 "Vencida"** e "Sobressalentes por centro logístico" (Base Norte 0 · **Base Macaé 1**).
   - **Fala:** "No SAP, a OS de inspeção do selo está vencida. E a peça? **Zero na Base Norte, uma em Macaé.** Tudo sem trocar de sistema."

### Transição → Parte 3 · Grafo e ontologia (1:20–2:20)

8. **Clique na aba `03 Grafo OT · ET · IT`.**
   - **Fala** (enquanto o grafo se acomoda, ~5 s): "Isto é **ontologia**: o significado do negócio. Cada cor é um mundo: ciano a operação, âmbar a engenharia, violeta o SAP, verde o negócio. A tabela diz 'C-201'; a ontologia diz o que ele é e do que depende. Construída sobre as chaves e relações do Unity Catalog."
9. **Clique em `Mostrar cascata`** (botão coral, topo à esquerda) e **não clique em mais nada** por ~30 s.
   - **O que acontece:** a câmera percorre os saltos e o painel da direita narra cada um.
   - **Fala:** acompanhe o painel: "tag em alarme → mancal → C-201 → OS vencida → selo → Base Macaé… e o C-201 alimenta a TG-01, que alimenta o TR-07, onde está o hospital. **Dez saltos, uma resposta.**"

### Transição → Parte 4 · Agentes (2:20–3:30)

10. **No painel da direita, clique em `Pedir diagnóstico aos agentes →`** (botão coral dentro de "Conclusão").
    - Se a cascata ainda não terminou, clique na aba **`04 Agentes`**.
11. **Confira o `Sintoma` em `TG-01`** (topo à direita) e **clique em `Diagnóstico 360°`** (botão coral ao lado).
    - **O que acontece:** em ~10–15 s, os 3 agentes escrevem o raciocínio, aparece a **"Causa raiz identificada"** e os cards de **"Ações recomendadas"**.
    - **Fala** (enquanto o texto aparece): "Três agentes (Saúde de Ativos, Produção & Despacho e Rede) partem do sintoma, a UTE abaixo do despacho, e chegam sozinhos à causa no C-201. As ações vêm **ranqueadas em reais**."
12. **No card que fala do C-201 e tem a etiqueta "requer aprovação", clique em `Aprovar`**, e depois em **`Confirmar`** no mesmo card.
    - **O que aparece:** o número da OS no SAP (ex.: **4000188**).
    - **Fala:** "A ação de baixo risco é autônoma; a crítica pede **aprovação humana**. Aprovo… e a **OS nasce no SAP**, registrada para auditoria."

### Transição → Parte 5 · Genie (3:30–4:15)

13. **Clique na aba `05 Genie`.**
14. **Clique no chip "Quais ativos críticos têm alarme ativo e OS atrasada no SAP?".**
    - Se os chips não aparecerem, clique antes em **`Nova conversa`** (topo à direita).
    - **Enquanto pensa (20–40 s):** "O gestor que não escreve SQL pergunta em português. O Genie usa as **mesmas tabelas governadas** que os agentes usaram: o mesmo número para todo mundo."
15. **Quando a resposta chegar, clique em `▸ SQL gerado`.**
    - **Fala:** "E é auditável: este é o SQL que ele escreveu. A resposta: o C-201, com o alarme e a OS vencida."

### Transição → Parte 6 · Cliente final (4:15–4:40)

16. **Clique na aba `02 Gêmeo 3D`** e depois **no cartão `TR-07`** (4º cartão, topo).
    - **Fala:** "Na ponta da cadeia, o transformador TR-07: carga acima do limite e o hidrogênio dissolvido subindo. São **2.302 clientes, um hospital** entre eles. Agora é uma manobra planejada, não uma falha."

### Fechamento (4:40–5:00)

17. **Clique na aba `01 Visão Geral`** (agora com as instalações em alarme).
    - **Fala:** "Do sensor à decisão em segundos, numa plataforma só: **Zerobus, Lakeflow, Unity Catalog, Lakebase, Agentes e Genie**. Com os dados de vocês, o mesmo desenho roda sobre os seus ativos."
18. **Ao terminar:** clique **↻ duas vezes** para reiniciar o cenário.

## Se estiver atrasado

- **Passo 6:** pule o Raio-X (ganha 5 s).
- **Passo 15:** não abra o SQL (ganha 10 s).
- **Passo 16:** pule o TR-07 e cite o hospital na fala da cascata (ganha 25 s).

## Momentos que não podem falhar

- **Passo 2:** o primeiro alarme do C-201 aparece ~40 s depois do 🔥. Se demorar, prolongue a fala sobre a peça e o SAP (passo 7).
- **Passo 9:** não clique durante a cascata; ela termina sozinha em ~30 s.
- **Passo 11:** os agentes levam ~10–15 s. O texto aparece em sequência; narre enquanto aparece.
- **Passo 12:** o `Aprovar` só conclui depois do `Confirmar`.

## Plano B

| Problema | O que fazer |
|---|---|
| App não abre / rede caiu | Tocar um vídeo gravado do mesmo roteiro. |
| App abre mas sem dados ao vivo | Abrir a URL com **`?mocks=1`** no fim do endereço: mesma interface, dados simulados no navegador. |
| 🔥 está cinza (fase não está "Normal") | Clicar **↻ duas vezes** e esperar ~3 s. |
| Contador mostra "Zerobus · pausado" | Clicar no **▶** (2º botão redondo) para retomar a telemetria. |
| Precisa ganhar tempo no meio da demo | Clicar no **⏸** (2º botão): a telemetria e o cenário congelam; o **▶** retoma de onde parou. |
| Agentes demoram > 30 s | Ir para o Genie (passo 13) e voltar à aba `04 Agentes` no fechamento; o resultado já estará pronto. |
| Genie demora | Falar da governança e seguir para o passo 16; voltar se der tempo. |
| Alguém pergunta "como foi modelado?" | Mostrar as chaves primárias e estrangeiras no Catalog Explorer; com o OntoBricks configurado, clicar em **`Abrir no OntoBricks`** na aba do Grafo (ver `ontobricks.md`). |

## Perguntas prováveis (respostas de 1 frase)

- **"Isso substitui meu SCADA / PI / SAP?"** Não. Eles continuam onde estão; a plataforma conecta o dado deles com governança única.
- **"O dado é real?"** A empresa e os dados são fictícios; a arquitetura e os produtos são os mesmos que rodam em produção.
- **"E a segurança do OT?"** O fluxo é só de saída, do edge para a nuvem, com credencial de serviço; o Lakehouse não abre conexão com a rede de controle.
- **"O agente pode errar?"** Ações críticas exigem aprovação humana, e cada decisão fica registrada (Lakebase + Unity Catalog).
