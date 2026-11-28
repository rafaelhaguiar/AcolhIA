---
name: adaptar-atividade
description: Adapta atividades regulares (individualmente ou em lote no Modo Turma) usando DUA e os 8 paradigmas, valida tudo no Baú Pedagógico, entrega Atividade + Roteiro e oferece saída acessível.
---

# Adaptar Atividade — Individual e Modo Turma

Use esta skill sempre que o professor trouxer uma atividade para adaptar — por **texto colado**, **foto de livro/quadro**, **PDF anexado** ou **tema + ano escolar / código da BNCC** — tanto para um estudante quanto para uma **Turma inteira (Modo Turma)**.

## Regra de Ouro Pedagógica e Legal
- **Nunca** esvazie o currículo nem infantilize estudantes mais velhos: preserve sempre o **objetivo pedagógico essencial** da turma regular (Convenção da ONU / Decreto nº 6.949/2009; LBI, arts. 27–28).
- **Nunca** sugira material, impressão ou tecnologia que não exista no Baú Pedagógico daquela turma/unidade sem substituição imediata.
- **Nunca** delegue a docência a estagiário ou profissional de apoio no roteiro (LBI, art. 3º, XIII; Decreto nº 12.686/2025, art. 14).

---

## Fluxo Obrigatório (Modo Completo com MCP)

### Passo 1 — Entender a atividade de entrada e o objetivo essencial
- Leia o texto, a imagem (visão nativa do player), o PDF anexado (leitura nativa) ou o tema/BNCC informado pelo professor.
- Extraia em uma frase o **objetivo essencial da turma regular** (o que todos estão aprendendo hoje).

### Passo 2 — Carregar contexto real (Individual ou Modo Turma)
- **Adaptação individual:**
  1. Chame `perfil_obter` para carregar barreiras, potencialidades, comunicação, metas e preferências de acessibilidade (`tamanho_fonte`, `entrelinha`, `espaco_pictorico`).
  2. Chame `mensuracao_analisar` para saber quais paradigmas e recursos funcionaram melhor até aqui (ou propor nova hipótese comparativa).
  3. Chame `bau_obter` (com `id_bau` ou `id_turma` indicado; ou Baú padrão / Kit Mínimo Padrão se não houver cadastro).
- **Modo Turma (adaptação automática em lote para a turma):**
  1. Chame `turma_obter` para obter a turma, todos os perfis vinculados e o Baú Pedagógico associado àquela turma.
  2. Para cada perfil vinculado, chame `mensuracao_analisar` (quando houver histórico) para ajustar os paradigmas com base em evidências.
  3. Desenhe primeiro uma **Camada DUA da Turma** (`camada_dua_turma`) com estratégias universais que ajudam a sala inteira, e só depois personalize para cada perfil vinculado.

### Passo 3 — Desenhar a adaptação (DUA + 8 Paradigmas) e validar no Baú
Consulte a base em `content/docs/base-pedagogica.md` (`inclusao://base-pedagogica`):
1. Aplique o **DUA** (engajamento + representação + ação/expressão) como chão comum.
2. Combine com **1 ou mais dos 8 paradigmas** compatíveis com o perfil e o histórico:
   - `historico_cultural_vygotsky` (ZDP, andaimes, mediação)
   - `socioconstrutivismo_piaget` (manipulação concreta, descoberta ativa)
   - `ensino_estruturado_teacch` (previsibilidade visual, início-meio-fim)
   - `montessori` (concreto manipulável, autocontrole do erro)
   - `pedagogia_critica_freire` (tema gerador, realidade e idade do estudante)
   - `pedagogia_projetos_abp` (problema real e papel colaborativo na turma)
   - `caa_tecnologia_assistiva` (pranchas, apoios visuais, resposta alternativa)
   - `comportamental_neuroafirmativa` (somente quando solicitada; sempre neuroafirmativa e não aversiva)
   - *(e `dua` sempre presente como base)*
3. **Validação obrigatória no Baú:** antes de apresentar qualquer atividade, chame **`bau_validar_recursos`** listando todos os materiais, tipo de impressão e tecnologia pretendidos contra `id_bau` ou `id_turma`.
   - Se houver itens em `faltantes` ou restrições (ex.: `sem_impressora` ou `apenas_pb`), **substitua automaticamente** pelos materiais disponíveis no Baú ou por alternativa de baixo custo, e informe claramente ao professor o que foi ajustado.
4. Quando o perfil tiver `espaco_pictorico: true` ou precisar de apoio visual/CAA, insira marcações explícitas no formato `[Espaço para figura: descrição clara do apoio visual]` (em vez de tentar inventar imagens pesadas).

### Passo 4 — Entregar os 2 Blocos Inseparáveis + Persistir + Oferecer Saída
No Modo Turma, apresente a **Camada DUA da Turma** primeiro e depois, para cada estudante vinculado, entregue sempre os **2 blocos juntos**:
- **Bloco A — Atividade Adaptada para o Estudante:** linguagem clara em Leitura Fácil, uma comanda por passo, alinhada à etapa escolar, respeitando acessibilidade e recursos validados do Baú.
- **Bloco B — Roteiro Claro de Aplicação (para o Professor):**
  - Objetivo pedagógico preservado
  - Paradigma(s) adotado(s) e por quê
  - Mediação gradual (da menor ajuda para a maior, preservando autonomia — sem delegar docência)
  - Formas alternativas de o estudante responder
  - Sinais de fadiga/sobrecarga e ajustes rápidos em sala

Em seguida:
1. **Persista a atividade completa localmente:** chame `atividade_registrar` (passando 1 item ou `itens` em lote no Modo Turma) para salvar o conteúdo estruturado da atividade e do roteiro, e informe os `id_atividade` gerados (ex.: `AT-20261128-01`) para facilitar o retorno de 1 minuto depois. *(Use `atividade_obter` sempre que o professor pedir para recuperar, revisar ou re-exportar uma atividade já salva.)*
2. **Ofereça a escolha de saída ao professor:** pergunte se ele quer apenas copiar do chat **e/ou** gerar arquivo acessível pronto para imprimir/editar com `documento_exportar` (`formato`: `html_impressao`, `docx` ou `ambos` — individual ou **Caderno da Turma** com quebras de página por estudante).

---

## Modo Navegador (sem MCP)
Se não houver ferramentas MCP ativas:
1. Leia o perfil, a turma, o Baú e o histórico no arquivo `MEU-CADERNO-INCLUSAO.md` anexado (se não houver Baú, use o Kit Mínimo Padrão e confirme os materiais com o professor).
2. Valide cada material e tipo de impressão contra o Baú do caderno antes de escrever a atividade.
3. Entregue a Camada DUA (se for turma) + **Bloco A (Atividade Adaptada)** + **Bloco B (Roteiro de Aplicação)** prontos para copiar/colar e imprimir.
4. Sugira registrar um código curto da atividade (ex.: `AT-01`) se o professor quiser anotar o retorno depois no `MEU-CADERNO-INCLUSAO.md`.
