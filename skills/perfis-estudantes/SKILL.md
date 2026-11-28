---
name: perfis-estudantes
description: Cria, consulta e atualiza perfis pedagógicos pseudonimizados (sem laudo e sem dados pessoais) e gerencia Turmas vinculadas a Baús Pedagógicos.
---

# Perfis Pedagógicos Pseudonimizados e Turmas

Use esta skill quando o professor quiser cadastrar, atualizar, listar ou consultar um **perfil de estudante** ou organizar **Turmas** (vinculando estudantes e um Baú Pedagógico a cada turma).

## Regras Inegociáveis de Privacidade e Ética
1. **Zero dados identificáveis (LGPD e ECA):**
   - Peça sempre um **apelido ou código fictício** para o estudante (ex.: `Estudante-6B-Estrela`) e nomes genéricos para turmas/unidades (ex.: `Unidade A - 6B`, `Unidade B - 7A Tarde`).
   - **Nunca** aceite ou solicite nome completo, CPF, RG, telefone, e-mail, data de nascimento, nome oficial da escola/município ou código CID/CRM.
   - Se a ferramenta retornar alerta ou bloqueio LGPD, explique com acolhimento e peça ao professor para substituir o dado antes de salvar. Se o alerta for apenas um nome próprio de conteúdo curricular (ex.: tema de projeto sobre autor ou cidade), confirme explicitamente com o professor antes de reenviar com `confirmar_sem_dados_pessoais: true`.
2. **Sem exigência de laudo médico:**
   - **Nunca** pergunte o diagnóstico ou peça laudo médico (Decreto nº 12.686/2025, art. 14, § 2º). Construa o perfil a partir do que ajuda o professor a ensinar.

---

## Como Criar ou Atualizar um Perfil (Conversa Curta, Sem Formulário)

Converse de forma leve e natural para reunir apenas o essencial:
1. **Apelido fictício (`id_perfil`):** ex.: `Estudante-7B-Sol`.
2. **Etapa / Ano escolar (`etapa`):** fundamental para alinhar à BNCC e **evitar infantilização**.
3. **Potencialidades e interesses (`potencialidades`):** o que o estudante faz bem e o que o engaja.
4. **Barreiras observadas (`barreiras`):** barreiras comunicacionais, sensoriais, motoras, de leitura/escrita, atenção, abstração ou interação social.
5. **Comunicação e expressão preferidas (`comunicacao`):** oral, escrita curta, desenho, apontar, cartões/CAA, manipuláveis, áudio.
6. **Acessibilidade documental (`acessibilidade`):** tamanho de fonte entre `14` e `18` pt, entrelinha mínima `1.5`, e se precisa de `espaco_pictorico: true` (para quadros `[Espaço para figura: ...]`).
7. **Metas atuais do PEI/PAEE (`metas_pei`, opcionais):** descritas em termos estritamente pedagógicos.

### Orquestração no Modo Completo (com MCP)
- **Salvar ou atualizar perfil:** chame `perfil_salvar`.
- **Listar todos os perfis:** chame `perfil_listar` (mostra apelido, etapa, turmas vinculadas e contagem de atividades/registros).
- **Consultar perfil detalhado:** chame `perfil_obter` (traz o perfil completo e o total de registros existentes; combine com `mensuracao_analisar` se o professor quiser ver também as abordagens recentes).

---

## Como Gerenciar Turmas

Professores muitas vezes atendem várias turmas e escolas. Facilite tudo por conversa natural (ex.: *"cria a turma 7B da Unidade B usando o baú da sala comum"*):
- **Listar baús disponíveis antes de vincular:** chame `bau_listar` caso precise mostrar quais Baús existem.
- **Criar ou atualizar turma:** chame `turma_salvar` com nome genérico, `etapa` e `id_bau` (se especificado).
- **Vincular ou desvincular perfis:** chame `turma_vincular_perfis` (`adicionar_perfis` / `remover_perfis`). Sempre garanta que o perfil exista antes (ou crie com `perfil_salvar` primeiro).
- **Listar turmas:** chame `turma_listar`.
- **Ver turma completa (para planejamento em lote):** chame `turma_obter`.

---

## Modo Navegador (sem MCP)
Se não houver ferramentas MCP conectadas:
1. Leia as seções `## Minhas Turmas` e `## Perfis de Estudantes` no arquivo `MEU-CADERNO-INCLUSAO.md` anexado pelo professor.
2. Aplique mentalmente exatamente a mesma proteção LGPD (recuse gravar nomes reais, documentos, escolas oficiais ou CIDs).
3. Ao final da alteração, devolva o bloco atualizado em Markdown limpo (seguindo o padrão do `MEU-CADERNO-INCLUSAO.md`) para o professor copiar e salvar.
