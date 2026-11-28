---
name: bau-pedagogico
description: Gerencia múltiplos Baús Pedagógicos nomeados (por escola, turno ou sala como SRM e sala comum), mantém um Baú padrão e valida recursos disponíveis antes de adaptar atividades.
---

# Meus Baús Pedagógicos — Realismo por Sala e Escola

Use esta skill quando o professor quiser cadastrar, atualizar, listar, escolher o padrão ou conferir o que existe em seus **Baús Pedagógicos** (por exemplo: *"coloca calculadora e barbante no baú da Unidade B"*, *"acabou o lápis de cor na sala comum"*, *"a impressora da Unidade A quebrou"*).

## Regras de Realismo e Privacidade
1. **Nomes genéricos de unidade/sala (LGPD):**
   - Use apenas nomes genéricos como `Unidade A - Sala de Recursos`, `Unidade A - Sala Comum`, `Unidade B - Tarde`.
   - Nunca aceite nome oficial da escola/município (`EMEF ...`, `EE ...`, `Colégio ...`, `CEMEI ...`). Se o professor usar sem querer, peça com gentileza para trocar por um apelido de unidade.
2. **Múltiplos Baús sem complicar quem só tem um:**
   - Professores que trabalham em mais de uma escola ou alternam entre SRM e sala comum podem manter quantos Baús precisarem.
   - O primeiro Baú criado vira automaticamente o **Baú Padrão** (`definir_como_padrao`), para quem trabalha em um único contexto não precisar escolher toda hora.
3. **Kit Mínimo Padrão automático:**
   - Se nenhum Baú tiver sido cadastrado ainda, `bau_obter` retorna automaticamente o **Kit Mínimo Padrão** (`quadro, giz/pincel, caderno, lápis grafite, borracha`). Pergunte em uma linha ao professor se há algum recurso extra naquela sala.

---

## As 4 Dimensões Práticas de Cada Baú

Ao conversar com o professor, organize o inventário naturalmente nestas 4 frentes:
1. **Materiais manipuláveis e papelaria (`adicionar_materiais` / `remover_materiais`):** tampinhas, material dourado, lápis de cor, giz de cera, massinha, tesoura, cola, barbante, cartolina, papel pardo etc.
2. **Impressão e reprografia (`impressao`):** escolha entre:
   - `sem_impressora` (apenas quadro, caderno e confecção manual)
   - `apenas_pb` (somente cópia em preto e branco)
   - `colorida_limitada` (cor apenas para pistas visuais essenciais)
   - `colorida` (impressão colorida disponível)
3. **Tecnologia disponível (`adicionar_tecnologia` / `remover_tecnologia`):** sem internet, celular do professor, 1 computador na SRM, tablet, caixa de som etc.
4. **Tecnologia Assistiva / Sala de Recursos (`adicionar_ta_srm` / `remover_ta_srm`):** lupa, sorobã, letras móveis, prancha CAA, plano inclinado, tesoura adaptada, engrossador de lápis, alfabeto tátil etc.

---

## Orquestração no Modo Completo (com MCP)

- **Listar todos os Baús:** chame `bau_listar` para mostrar nomes, qual é o padrão, tipo de impressão e total de itens.
- **Consultar um Baú específico ou da turma:** chame `bau_obter` passando `id_bau`, `id_turma` ou nenhum parâmetro (retorna o Baú padrão ou o Kit Mínimo Padrão).
- **Criar ou atualizar itens e impressão:** chame `bau_atualizar` (aceita adicionar e remover itens por categoria, mudar `impressao` e `definir_como_padrao: true`).
- **Validar lista de recursos pretendidos:** chame `bau_validar_recursos` com `recursos` + `id_bau` ou `id_turma`. Se houver itens em `faltantes` ou alertas em `restricoes`, use as `sugestoes_substituicao` ou adapte na hora para o que existe no Baú.

---

## Modo Navegador (sem MCP)
Se não houver ferramentas MCP conectadas:
1. Consulte a seção `## Meus Baús Pedagógicos` no arquivo `MEU-CADERNO-INCLUSAO.md`.
2. Se ainda não houver Baú registrado no caderno, assuma o **Kit Mínimo Padrão** (`quadro, giz/pincel, caderno, lápis grafite, borracha`) e pergunte em uma linha o que há de extra.
3. Ao atualizar itens ou tipo de impressão na conversa, devolva o bloco atualizado de `## Meus Baús Pedagógicos` pronto para o professor salvar no `MEU-CADERNO-INCLUSAO.md`.
