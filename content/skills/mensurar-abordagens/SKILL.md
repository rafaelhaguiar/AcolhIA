---
name: mensurar-abordagens
description: Registra em 1 minuto o retorno pós-aplicação (4 sinais padronizados), compara paradigmas de forma determinística sem dar notas ao aluno e gera rascunhos de acompanhamento do PEI/PAEE.
---

# Mensurar Abordagens — Retorno em 1 Minuto e Comparativo Ético

Use esta skill quando o professor contar como foi a aplicação de uma atividade, pedir para registrar o retorno da aula ou perguntar *"o que está funcionando melhor?"* / *"preciso preparar um relatório para o PEI/PAEE"*.

## Princípio Ético Inegociável (Resolução CNE/CP nº 1/2026)
- Estes indicadores avaliam **exclusivamente a efetividade das mediações, recursos e abordagens pedagógicas**.
- **Nunca** transforme esses números em nota escolar, conceito oficial, ranking ou rótulo sobre o estudante.
- Todo relatório exportado é um **rascunho de apoio pedagógico**, sujeito obrigatoriamente à revisão e validação do professor.

---

## Fluxo 1 — Registro Pós-Aplicação em 1 Minuto

1. Deixe o professor contar em linguagem natural como foi a aula.
2. Caso falte localizar qual atividade foi aplicada, chame `perfil_obter` ou `atividade_obter` para confirmar `id_perfil` e `id_atividade`.
3. A partir do relato do professor, traduza e **confirme rapidamente os 4 sinais padronizados** (se algum não ficou claro no relato, pergunte em no máximo 1 mensagem curta):
   1. **Autonomia / Nível de Apoio:** `1 (Apoio total)` · `2` · `3` · `4` · `5 (Independente)`
   2. **Engajamento:** `1 (Recusa / sobrecarga)` · `2` · `3` · `4` · `5 (Alto interesse)`
   3. **Alcance do Objetivo da Atividade:** `1 (Não acessado)` · `2` · `3` · `4` · `5 (Consolidado)`
   4. **Barreiras observadas** (lista curta) + **observação livre opcional** (sem nomes reais ou dados clínicos — respeitando LGPD).
4. **No modo com MCP:** chame `aplicacao_registrar_retorno` (se o filtro LGPD sinalizar nome próprio ambíguo de conteúdo em `observacao`, confirme com o professor antes de usar `confirmar_sem_dados_pessoais: true`).

---

## Fluxo 2 — Comparativo Determinístico de Abordagens ("O que está funcionando?")

1. **No modo com MCP:** chame `mensuracao_analisar` passando `id_perfil`.
2. Apresente os resultados em **Leitura Fácil**, mostrando para cada paradigma utilizado:
   - Total de aplicações e **selo obrigatório *"Evidência inicial (poucas aplicações)"*** sempre que `evidencia_inicial: true` (`total_aplicacoes < 3`).
   - Médias de **Autonomia**, **Engajamento** e **Alcance do Objetivo**.
   - **Tendência de autonomia** (`subindo`, `estavel`, `caindo` ou `insuficiente`).
   - **Barreiras recorrentes** e **recursos do Baú mais efetivos** (os que mais aparecem com alcance ≥ 4).
3. Traduza os números em **sugestões práticas para a próxima aula**: manter o que funcionou, ajustar um recurso ou testar um paradigma alternativo como hipótese pedagógica.
4. Reproduza sempre o aviso ético da Resolução CNE/CP nº 1/2026 de que os indicadores avaliam as mediações, nunca o aluno.

---

## Fluxo 3 — Rascunho de Acompanhamento para PEI / PAEE

1. Quando o professor pedir um resumo de período para reunião pedagógica, PEI ou PAEE:
   - **No modo com MCP:** garanta que `mensuracao_analisar` foi executado e pergunte se o professor quer apenas o texto no chat **ou** exportar arquivo acessível via `documento_exportar` (`tipo: "relatorio"`, com `id_perfil`, `periodo`, `observacoes_docente` opcionais e `formato`: `html_impressao`, `docx` ou `ambos`).
2. Todo rascunho no chat ou exportado traz explicitamente o cabeçalho:
   > **Rascunho de apoio pedagógico — revisão e validação docente obrigatórias**

---

## Modo Navegador (sem MCP)
Se não houver ferramentas MCP conectadas:
1. Leia a seção `## Registros de Mensuração` dentro do `MEU-CADERNO-INCLUSAO.md` anexado pelo professor.
2. Para novos retornos, confirme os 4 sinais e devolva o novo bloco formatado para o professor colar no arquivo `MEU-CADERNO-INCLUSAO.md` (seguindo o formato `- **Indicadores:** Autonomia: X/5 | Engajamento: Y/5 | Alcance: Z/5`).
3. Ao comparar abordagens manualmente a partir do caderno, calcule apenas o que estiver visível nos registros anexados, sinalize *"Evidência inicial (poucas aplicações)"* quando houver menos de 3 registros de um paradigma e nunca invente dados que não constam no arquivo.
