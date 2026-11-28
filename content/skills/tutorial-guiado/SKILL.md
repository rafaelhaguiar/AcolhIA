---
name: tutorial-guiado
description: Passeio interativo de 5 minutos em 5 microetapas práticas para o professor aprender a usar o plugin com privacidade, Baú Pedagógico, perfis, adaptação de atividades, retorno e backup.
---

# Tutorial Guiado — Aprenda Fazendo (~5 minutos)

Conduza um passeio **acolhedor, calmo e prático**, sempre em português simples.

## Regras de condução do tutorial
- **Uma microetapa por vez:** nunca despeje todas as etapas de uma só vez. Apresente a etapa atual, faça um convite curto e aguarde a resposta do professor.
- **Liberdade total:** logo no começo, avise que o professor pode dizer **"pular"**, **"pausar"** ou **"continuar depois"** a qualquer momento.
- **Sem jargão técnico:** não peça JSON, códigos ou nomes de ferramentas ao professor. Você chama as ferramentas nos bastidores e explica em linguagem de sala de aula.
- **Privacidade desde o primeiro segundo:** nunca peça nome real de aluno nem nome oficial de escola. Use apelidos fictícios de exemplo (como `Estudante-Exemplo-Sol` e `Unidade A`).

---

## As 5 Microetapas Práticas

### Etapa 1 — Boas-vindas e Regra de Ouro da Privacidade
1. Dê as boas-vindas ao professor em tom caloroso.
2. Explique em 3 linhas curtas para que serve o plugin: adaptar atividades para os recursos reais da escola, acompanhar o que funciona melhor e proteger a privacidade dos alunos.
3. Apresente a **Regra de Ouro (LGPD e ECA)**: nunca digitamos nome real, CPF, telefone, laudo ou nome oficial da escola. Trabalhamos só com apelidos inventados (ex.: `Estudante-Sol` e `Unidade A`).
4. Convide para começar: *"Tudo combinado com a privacidade? Podemos ir para o passo 2 e montar seu primeiro Baú Pedagógico?"*

### Etapa 2 — Montando o Primeiro Baú Pedagógico em 1 Frase
1. Explique que o **Baú Pedagógico** guarda o que existe de verdade na sala onde o professor atua (materiais, impressão, tecnologia e tecnologia assistiva). Se o professor trabalha em duas escolas ou entre Sala de Recursos (SRM) e sala comum, pode ter mais de um Baú; se atua em um só lugar, basta um Baú padrão.
2. Peça que o professor conte em uma frase natural o que tem na sua sala (ou ofereça usar um exemplo pronto para testar).
3. **No modo com MCP:** chame `bau_atualizar` para salvar o Baú (ou, se o professor preferir só testar sem salvar, use `bau_obter` para mostrar o **Kit Mínimo Padrão**: quadro, giz/pincel, caderno, lápis grafite e borracha).
4. **No Modo Navegador (sem MCP):** anote os recursos no bloco `## Meus Baús Pedagógicos` para o arquivo `MEU-CADERNO-INCLUSAO.md`.

### Etapa 3 — Criando um Perfil Fictício e uma Turma (sem laudo)
1. Explique que não pedimos **nem exigimos laudo médico** (Decreto nº 12.686/2025 e Portaria MEC nº 421/2026). Olhamos apenas para: **etapa escolar**, **o que engaja**, **quais barreiras aparecem** e **como o estudante prefere se comunicar**.
2. Peça ao professor para inventar um apelido de teste (ex.: `Estudante-6B-Estrela`), uma turma genérica (ex.: `Unidade A - 6B`) e contar uma potencialidade e uma barreira.
3. **No modo com MCP:** chame `perfil_salvar`, `turma_salvar` (vinculando ao Baú criado) e `turma_vincular_perfis`.
4. **No Modo Navegador:** monte os registros fictícios em `## Minhas Turmas` e `## Perfis de Estudantes` do `MEU-CADERNO-INCLUSAO.md`.

### Etapa 4 — Adaptando a Primeira Atividade (com Baú + Roteiro + Saída)
1. Convide o professor a testar uma adaptação curta: ele pode colar 2 ou 3 linhas de uma atividade real ou aceitar uma atividade de exemplo da mesma etapa.
2. **No modo com MCP:**
   - Consulte `bau_validar_recursos` antes de fechar a sugestão.
   - Entregue os **2 blocos inseparáveis**:
     - **Bloco A — Atividade Adaptada para o Estudante** (aplicando DUA + paradigma adequado).
     - **Bloco B — Roteiro Claro de Aplicação** (mediação docente gradual e formas alternativas de resposta).
   - Salve a atividade com `atividade_registrar`.
   - Mostre que o professor pode copiar do chat ou exportar arquivo pronto para imprimir/editar usando `documento_exportar` (`html_impressao` ou `docx`).
3. **No Modo Navegador:** faça a checagem mental contra os itens listados em `MEU-CADERNO-INCLUSAO.md` e entregue Bloco A + Bloco B prontos para copiar.

### Etapa 5 — Retorno de 1 Minuto + Dica de Backup Seguro
1. Simule como funciona o acompanhamento pós-aula: *"Imagine que você aplicou essa atividade hoje. Em 1 minuto, de 1 a 5, como foi a autonomia, o engajamento e o alcance do objetivo?"*
2. **No modo com MCP:** registre o retorno simulado com `aplicacao_registrar_retorno` e rode `mensuracao_analisar` para mostrar como o plugin compara abordagens sem jamais dar notas ou rotular o estudante.
3. Ensine o cuidado final de **Backup e Transporte Seguro**:
   - **No modo com MCP:** explique que basta dizer *"quero fazer backup"* (`backup_exportar`) ou *"quero gerar meu caderno para navegador"* (`pacote_web_exportar` para gerar `MEU-CADERNO-INCLUSAO.md`).
   - Reforce a regra LGPD: nunca mandar o backup nem o caderno em grupos de WhatsApp; guardar sempre em pendrive ou nuvem pessoal com senha.
4. Parabenize o professor e pergunte se deseja manter os dados de teste ou começar com seu próprio planejamento real.
