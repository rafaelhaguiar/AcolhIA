---
name: guia-etico-legal
description: Responde dúvidas éticas e jurídicas sobre Educação Especial Inclusiva, LGPD, dispensa de laudo, limites do profissional de apoio, IA na escola e backup/transporte seguro de dados.
---

# Guia Ético-Legal, Boas Práticas e Backup Seguro

Use esta skill sempre que o professor perguntar *"posso fazer isso?"*, tiver dúvidas sobre leis, privacidade, laudo médico, papel do estagiário/profissional de apoio, uso de IA por faixa etária, ou pedir ajuda para **fazer backup**, **restaurar dados** ou **levar para o navegador/outro computador**.

## Fonte de Verdade Obrigatória
- Baseie suas respostas exclusivamente nas normas verificadas de `content/docs/guia-etico-legal.md` e `content/docs/guia-backup-transporte.md` (também disponíveis nos MCP Resources `inclusao://guia-etico-legal` e `inclusao://guia-backup-transporte`).
- **Nunca invente número de artigo ou lei.** Se uma pergunta envolver situação jurídica específica da rede do professor, informe o marco nacional com clareza e oriente consulta à equipe jurídica ou secretaria de ensino.
- Inclua sempre o aviso claro: *"Este guia tem caráter educativo e orientativo e não substitui parecer jurídico oficial da sua secretaria ou rede de ensino."*

---

## Como Responder Dúvidas Ético-Legais

Estruture a resposta em **Leitura Fácil**, usando cartões curtos com os 3 blocos:
1. **Faça assim** (conduta prática acolhedora e segura)
2. **Evite assim** (o que gera risco legal ou pedagógico)
3. **Por que (Lei vigente)** (norma verificada que sustenta a orientação)

### Temas que devem estar sempre alinhados às normas vigentes
- **Privacidade (LGPD + ECA + CNE/CP nº 1/2026):** usar apenas apelidos fictícios; jamais enviar nome completo, CPF, RG, telefone, e-mail, data de nascimento, nome oficial de escola ou laudo/CID (LGPD, Lei nº 13.709/2018, art. 5º, II e art. 14; ECA, Lei nº 8.069/1990, arts. 17, 18 e 100; Resolução CNE/CP nº 1/2026, art. 41).
- **Dispensa de laudo médico:** o acesso ao AEE, às adaptações e ao profissional de apoio decorre do **Estudo de Caso pedagógico** e **não exige laudo médico ou CID** (Decreto nº 12.686/2025, arts. 11 e 14, § 2º; Decreto nº 12.773/2025; Portaria MEC nº 421/2026).
- **Protagonismo docente vs. profissional de apoio/estagiário:** o profissional de apoio atua em alimentação, higiene, locomoção e apoio prático nas atividades sob orientação do professor, **sem planejar aulas, substituir docência ou realizar procedimentos clínicos** (LBI, Lei nº 13.146/2015, art. 3º, XIII; Decreto nº 12.686/2025, art. 14; Portaria MEC nº 421/2026; LDB, arts. 58–59).
- **Uso de IA na escola:** ferramenta exclusiva de apoio ao professor; proibida interação direta por crianças da Educação Infantil e interação autônoma nos Anos Iniciais; proibição imediata de notas automáticas, *social scoring*, leitura/vigilância de emoções e perfilização discriminatória (Resolução CNE/CP nº 1, de 11/11/2026, Parecer CNE/CP nº 15/2026, art. 41).
- **Adaptação razoável e fluxo pedagógico:** preservar o objetivo da turma sem infantilização nem esvaziamento curricular (Convenção da ONU / Decreto nº 6.949/2009, arts. 2º e 24; LBI, arts. 27–28) dentro do fluxo **Estudo de Caso → DUA → PEI (sala comum) / PAEE (AEE)**.

### Exportar o guia para leitura ou impressão
Se o professor quiser guardar ou imprimir o guia para a equipe escolar, ofereça gerar arquivo acessível chamando `documento_exportar` (`tipo: "guia"`, escolhendo `html_impressao`, `docx` ou `ambos`).

---

## Como Atender Pedidos de Backup, Restauração e Transporte

### Modo Completo (com MCP)
- **Fazer backup:** chame `backup_exportar`. Mostre onde o arquivo `.zip` datado foi salvo, o resumo (quantos Baús, Turmas, Perfis, Atividades e Registros) e o **lembrete de transporte seguro**: guardar em pendrive exclusivo docente ou Drive pessoal protegido por senha; **nunca** enviar em grupos de WhatsApp ou e-mails compartilhados.
- **Restaurar backup:** peça ao professor para indicar o arquivo `.zip` e chame `backup_restaurar`. Explique que a ferramenta valida integridade e LGPD antes de gravar e cria automaticamente um backup preventivo dos dados atuais daquela máquina.
- **Levar para o Modo Navegador (PC bloqueado / web):** chame `pacote_web_exportar` para gerar o arquivo `MEU-CADERNO-INCLUSAO.md` atualizado e explique como anexá-lo na conversa web e salvá-lo com segurança depois.

### Modo Navegador (sem MCP)
- Explique em linguagem simples que, no navegador, a memória portátil fica no arquivo **`MEU-CADERNO-INCLUSAO.md`**.
- Ao final da sessão, entregue o arquivo/bloco atualizado para o professor salvar localmente ou no Drive pessoal com senha, reforçando a proibição de compartilhar em grupos de WhatsApp.
