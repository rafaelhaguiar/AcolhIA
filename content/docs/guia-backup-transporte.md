# AcolhIA — Guia Acessível de Backup, Transporte Seguro e Troca de Computador ou IA

Você trabalha em mais de uma escola, usa computador em casa e na sala de professores, ou quer testar outro aplicativo de IA sem perder seus **Baús, Turmas, Perfis, Atividades e Mensurações** do **AcolhIA**?

Este guia explica tudo em **passos simples**, sem termos complicados de informática.

---

## 1. Onde ficam guardadas as suas informações?

- Seus dados ficam salvos **no próprio computador que você está usando** (por padrão, na pasta `InclusaoPedagogica/dados/` dentro da sua pasta pessoal), em vez de ficarem espalhados em um site desconhecido na internet.
- Isso protege a privacidade dos estudantes. Mas, justamente por ficarem no seu computador, é muito importante fazer uma **cópia de segurança (backup)** antes de trocar de máquina ou formatar o computador.

---

## 2. Como fazer o backup em 1 frase

Quando quiser guardar uma cópia completa de tudo o que já criou, abra o chat e diga:

> **"Quero fazer backup dos meus dados"**

**O que acontece automaticamente:**
1. O plugin executa a verificação de segurança e privacidade (`backup_exportar`), garantindo que nenhum dado proibido pela LGPD vá junto.
2. Ele junta todos os seus Baús, Turmas, Perfis, Atividades e Registros em **um único arquivo `.zip` com a data de hoje** (exemplo: `backup-inclusao-2026-11-28-143000.zip`), salvo na pasta `backups/`.
3. O assistente mostra na tela onde o arquivo foi salvo, quantos itens foram copiados e o lembrete de transporte seguro.

---

## 3. Como restaurar seus dados em outro computador (sem medo de perder nada)

No computador novo (já com o plugin instalado), copie o arquivo `.zip` para uma pasta sua e diga no chat:

> **"Quero restaurar meu backup"** *(informando qual é o arquivo `.zip`)*

**Por que você pode restaurar com tranquilidade (`backup_restaurar`):**
1. **Conferência antes de mexer em qualquer arquivo:** o plugin abre o `.zip` na memória e confere se o arquivo não está corrompido, se pertence mesmo ao plugin e se passa pelo filtro da LGPD. Se houver qualquer problema, **ele cancela na hora sem tocar no que você já tinha**.
2. **Cópia preventiva automática:** se já existia algum dado no computador novo, o plugin salva primeiro um **backup preventivo** automático antes de restaurar. Assim você nunca perde nada por acidente.

---

## 4. Trocando de Player de IA ou indo para o Modo Navegador

### Caso A — Trocar para outro aplicativo de IA no mesmo computador
Se você usava o plugin no **Antigravity** e passou a usar o **Claude Desktop**, **Codex**, **Gemini CLI** ou **GitHub Copilot** no mesmo computador, eles podem ler **exatamente a mesma pasta de dados**. E se estiver em outra máquina, basta usar o backup `.zip` com `backup_restaurar`.

### Caso B — Usar em computador bloqueado da escola (Modo Navegador)
Na escola você só consegue abrir **ChatGPT Web**, **Gemini Web (Gems)** ou **Claude Web (Projects)** pelo navegador? Sem problema:

1. No seu computador principal (ou de casa), diga:
   > **"Quero gerar meu caderno para navegador"**
2. O plugin roda `pacote_web_exportar` e cria o arquivo **`MEU-CADERNO-INCLUSAO.md`** pronto, já com seus **Baús, Turmas, Perfis e Registros de Mensuração** atualizados e verificados pela LGPD.
3. No computador da escola, abra o seu Projeto/Gem no navegador, **anexe o arquivo `MEU-CADERNO-INCLUSAO.md`** no começo da conversa e trabalhe normalmente.
4. No final do planejamento, peça à IA: *"Me entregue o bloco atualizado do MEU-CADERNO-INCLUSAO.md para eu salvar"*. Copie e salve no seu pendrive ou Drive pessoal.

---

## 5. Cuidados Obrigatórios de LGPD no Transporte

Mesmo usando apelidos fictícios (`Estudante-Sol`, `Unidade A`), seus registros são material pedagógico sigiloso protegido pela **LGPD (Lei nº 13.709/2018, art. 14)** e pelo **ECA (Lei nº 8.069/1990, art. 17)**.

- **Faça assim:**
  - Guarde o arquivo `.zip` e o `MEU-CADERNO-INCLUSAO.md` em um **pendrive de uso exclusivo seu (docente)**, com senha ou cuidado físico para não perder.
  - Se usar nuvem (como Google Drive ou OneDrive), use **apenas sua conta pessoal com senha forte** e **pasta privada** (sem compartilhamento aberto por link).
  - Ao terminar de usar um computador compartilhado da sala dos professores, apague cópias temporárias da pasta de Downloads e saia da sua conta.

- **Evite assim:**
  - **NUNCA** envie o arquivo de backup `.zip` nem o `MEU-CADERNO-INCLUSAO.md` em **grupos de WhatsApp**, Telegram, redes sociais ou e-mails compartilhados da secretaria.
  - **NUNCA** deixe o arquivo salvo aberto na Área de Trabalho de computador usado por várias pessoas.
  - **NUNCA** edite o arquivo manualmente colocando nome real do estudante, telefone da família ou laudo médico.
