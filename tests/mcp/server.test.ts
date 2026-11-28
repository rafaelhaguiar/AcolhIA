import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createInclusaoMcpServer } from "../../src/mcp/server.js";

function extractAllText(
  result: Awaited<ReturnType<Client["callTool"]>>
): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return content
    .filter((item): item is { type: "text"; text: string } => item.type === "text" && typeof item.text === "string")
    .map((item) => item.text)
    .join("\n");
}

function parseJsonPayload<T>(
  result: Awaited<ReturnType<Client["callTool"]>>
): T {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  for (let i = content.length - 1; i >= 0; i -= 1) {
    const item = content[i];
    if (item.type === "text" && typeof item.text === "string") {
      try {
        return JSON.parse(item.text) as T;
      } catch {
        // Not raw JSON block, try next
      }
    }
  }
  throw new Error(`No JSON payload found in tool result: ${extractAllText(result)}`);
}

describe("Inclusao MCP Server", () => {
  it("exposes all 19 tools, 6 prompts, 5 resources, global instructions, and executes an end-to-end Turma flow", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-mcp-a-"));
    const dataDirB = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-mcp-b-"));

    const server = createInclusaoMcpServer({ dataDir });
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const instructions = client.getInstructions();
    expect(instructions).toContain("LGPD");
    expect(instructions).toContain("Baú Pedagógico");

    const { tools } = await client.listTools();
    expect(tools).toHaveLength(19);
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "aplicacao_registrar_retorno",
        "atividade_obter",
        "atividade_registrar",
        "backup_exportar",
        "backup_restaurar",
        "bau_atualizar",
        "bau_listar",
        "bau_obter",
        "bau_validar_recursos",
        "documento_exportar",
        "mensuracao_analisar",
        "pacote_web_exportar",
        "perfil_listar",
        "perfil_obter",
        "perfil_salvar",
        "turma_listar",
        "turma_obter",
        "turma_salvar",
        "turma_vincular_perfis",
      ].sort()
    );

    const { prompts } = await client.listPrompts();
    expect(prompts).toHaveLength(6);
    expect(prompts.map((p) => p.name).sort()).toEqual(
      [
        "adaptar_atividade_individual",
        "adaptar_atividade_turma",
        "consultar_guia_legal",
        "fazer_backup_ou_restaurar",
        "registrar_retorno",
        "tutorial_guiado",
      ].sort()
    );

    const tutorialPrompt = await client.getPrompt({ name: "tutorial_guiado" });
    expect(tutorialPrompt.messages.length).toBeGreaterThan(0);

    for (const promptName of [
      "adaptar_atividade_individual",
      "adaptar_atividade_turma",
      "registrar_retorno",
      "consultar_guia_legal",
      "fazer_backup_ou_restaurar",
    ]) {
      const promptRes = await client.getPrompt({ name: promptName });
      expect(promptRes.messages.length).toBeGreaterThan(0);
    }

    const { resources } = await client.listResources();
    expect(resources).toHaveLength(5);
    expect(resources.map((r) => r.uri).sort()).toEqual(
      [
        "inclusao://base-pedagogica",
        "inclusao://baus",
        "inclusao://guia-backup-transporte",
        "inclusao://guia-etico-legal",
        "inclusao://turmas",
      ].sort()
    );

    const resDoc = await client.readResource({ uri: "inclusao://guia-etico-legal" });
    const firstContent = resDoc.contents[0];
    expect("text" in firstContent).toBe(true);
    if ("text" in firstContent) {
      expect(firstContent.text).toContain("13.146/2015");
    }

    // 1. Baú flow
    const bauRes = await client.callTool({
      name: "bau_atualizar",
      arguments: {
        nome: "Unidade A",
        adicionar_materiais: ["tampinhas", "caderno"],
        impressao: "apenas_pb",
        definir_como_padrao: true,
      },
    });
    expect(bauRes.isError).not.toBe(true);
    const bauPayload = parseJsonPayload<{ ok: boolean; bau: { id_bau: string } }>(bauRes);
    const idBau = bauPayload.bau.id_bau;

    const bauListRes = await client.callTool({ name: "bau_listar", arguments: {} });
    expect(bauListRes.isError).not.toBe(true);

    const bauGetRes = await client.callTool({ name: "bau_obter", arguments: { id_bau: idBau } });
    expect(bauGetRes.isError).not.toBe(true);

    const valRes = await client.callTool({
      name: "bau_validar_recursos",
      arguments: {
        id_bau: idBau,
        recursos: ["tampinhas", "impressão colorida"],
      },
    });
    expect(valRes.isError).not.toBe(true);
    const valPayload = parseJsonPayload<{
      disponiveis: string[];
      faltantes: string[];
    }>(valRes);
    expect(valPayload.disponiveis).toContain("tampinhas");
    expect(valPayload.faltantes).toContain("impressão colorida");

    // 2. Perfil & Turma flow
    const perfilRes = await client.callTool({
      name: "perfil_salvar",
      arguments: {
        id_perfil: "Estudante-7B-Sol",
        etapa: "7º ano",
        potencialidades: ["música", "cálculo mental"],
        barreiras: ["textos longos"],
        comunicacao: ["oral", "cartões visuais"],
        acessibilidade: { tamanho_fonte: 16, entrelinha: 1.5, espaco_pictorico: true },
      },
    });
    expect(perfilRes.isError).not.toBe(true);

    const perfilListRes = await client.callTool({ name: "perfil_listar", arguments: {} });
    expect(perfilListRes.isError).not.toBe(true);

    const perfilObterRes = await client.callTool({
      name: "perfil_obter",
      arguments: { id_perfil: "Estudante-7B-Sol" },
    });
    expect(perfilObterRes.isError).not.toBe(true);

    const turmaSaveRes = await client.callTool({
      name: "turma_salvar",
      arguments: {
        nome: "Unidade A - 7B",
        etapa: "7º ano",
        id_bau: idBau,
      },
    });
    expect(turmaSaveRes.isError).not.toBe(true);
    const turmaPayload = parseJsonPayload<{ ok: boolean; turma: { id_turma: string } }>(
      turmaSaveRes
    );
    const idTurma = turmaPayload.turma.id_turma;

    const vincRes = await client.callTool({
      name: "turma_vincular_perfis",
      arguments: {
        id_turma: idTurma,
        adicionar_perfis: ["Estudante-7B-Sol"],
      },
    });
    expect(vincRes.isError).not.toBe(true);

    const turmaListRes = await client.callTool({ name: "turma_listar", arguments: {} });
    expect(turmaListRes.isError).not.toBe(true);

    const turmaObterRes = await client.callTool({
      name: "turma_obter",
      arguments: { id_turma: idTurma },
    });
    expect(turmaObterRes.isError).not.toBe(true);
    const turmaCompleta = parseJsonPayload<{
      perfis: Array<{ id_perfil: string }>;
      bau: { id_bau: string };
    }>(turmaObterRes);
    expect(turmaCompleta.perfis.map((p) => p.id_perfil)).toContain("Estudante-7B-Sol");
    expect(turmaCompleta.bau.id_bau).toBe(idBau);

    // 3. Registrar atividade + obter + retorno + análise
    const ativRes = await client.callTool({
      name: "atividade_registrar",
      arguments: {
        itens: [
          {
            id_perfil: "Estudante-7B-Sol",
            id_turma: idTurma,
            titulo: "Frações com tampinhas",
            objetivo_essencial: "Compreender frações equivalentes",
            paradigmas: ["dua", "montessori"],
            recursos_validados: ["tampinhas", "caderno"],
            conteudo_atividade:
              "Passo 1: Separe 4 tampinhas.\n[Espaço para figura: 4 tampinhas divididas em 2 grupos]",
            roteiro_aplicacao: {
              apresentacao: "Apresentar as tampinhas na mesa.",
              mediacao_gradual: ["Pista visual", "Mediação oral"],
              respostas_alternativas: ["Agrupar tampinhas", "Apontar resposta"],
              sinais_atencao: ["Fadiga visual"],
            },
            camada_dua_turma: "Exploração concreta em duplas no início da aula.",
          },
        ],
      },
    });
    expect(ativRes.isError).not.toBe(true);
    const ativPayload = parseJsonPayload<{
      ok: boolean;
      atividades: Array<{ id_atividade: string }>;
    }>(ativRes);
    const idAtividade = ativPayload.atividades[0].id_atividade;

    const ativObterRes = await client.callTool({
      name: "atividade_obter",
      arguments: { id_perfil: "Estudante-7B-Sol", id_atividade: idAtividade },
    });
    expect(ativObterRes.isError).not.toBe(true);

    const retornoRes = await client.callTool({
      name: "aplicacao_registrar_retorno",
      arguments: {
        id_perfil: "Estudante-7B-Sol",
        id_atividade: idAtividade,
        autonomia: 4,
        engajamento: 5,
        alcance_objetivo: 4,
        barreiras_observadas: ["enunciado longo"],
      },
    });
    expect(retornoRes.isError).not.toBe(true);

    const analiseRes = await client.callTool({
      name: "mensuracao_analisar",
      arguments: { id_perfil: "Estudante-7B-Sol" },
    });
    expect(analiseRes.isError).not.toBe(true);
    const analisePayload = parseJsonPayload<{
      total_registros: number;
      por_paradigma: Array<{ evidencia_inicial: boolean }>;
      aviso_etico: string;
    }>(analiseRes);
    expect(analisePayload.total_registros).toBe(1);
    expect(analisePayload.por_paradigma[0].evidencia_inicial).toBe(true);
    expect(analisePayload.aviso_etico).toContain("CNE/CP");

    // 4. Documento exportar (3 modos)
    const docAtivRes = await client.callTool({
      name: "documento_exportar",
      arguments: {
        tipo: "atividade",
        ids_atividades: [idAtividade],
        camada_dua_turma: "Camada DUA compartilhada",
        formato: "ambos",
      },
    });
    expect(docAtivRes.isError).not.toBe(true);
    const docAtivPayload = parseJsonPayload<{ ok: boolean; arquivos: string[] }>(docAtivRes);
    expect(docAtivPayload.arquivos).toHaveLength(2);

    const docRelRes = await client.callTool({
      name: "documento_exportar",
      arguments: {
        tipo: "relatorio_pei",
        id_perfil: "Estudante-7B-Sol",
        periodo: "1º Bimestre",
        formato: "html_impressao",
      },
    });
    expect(docRelRes.isError).not.toBe(true);
    const docRelPayload = parseJsonPayload<{ ok: boolean; arquivos: string[] }>(docRelRes);
    const relHtml = await fs.readFile(docRelPayload.arquivos[0], "utf-8");
    expect(relHtml).toContain("revisão e validação docente obrigatórias");

    const docGuiaRes = await client.callTool({
      name: "documento_exportar",
      arguments: {
        tipo: "guia",
        guia: "guia-etico-legal",
        formato: "html_impressao",
      },
    });
    expect(docGuiaRes.isError).not.toBe(true);
    const docGuiaPayload = parseJsonPayload<{ ok: boolean; arquivos: string[] }>(docGuiaRes);
    const guiaHtml = await fs.readFile(docGuiaPayload.arquivos[0], "utf-8");
    expect(guiaHtml).toContain("13.146/2015");

    // 5. Pacote web + Backup export + Restore em nova máquina
    const webRes = await client.callTool({ name: "pacote_web_exportar", arguments: {} });
    expect(webRes.isError).not.toBe(true);
    const webPayload = parseJsonPayload<{ ok: boolean; arquivo_md: string }>(webRes);
    const mdText = await fs.readFile(webPayload.arquivo_md, "utf-8");
    expect(mdText).toContain("Estudante-7B-Sol");

    const bkRes = await client.callTool({ name: "backup_exportar", arguments: {} });
    expect(bkRes.isError).not.toBe(true);
    const bkPayload = parseJsonPayload<{ ok: boolean; arquivo_zip: string }>(bkRes);

    // Live resources reflect state
    const bausResource = await client.readResource({ uri: "inclusao://baus" });
    const bausResContent = bausResource.contents[0];
    expect("text" in bausResContent).toBe(true);
    if ("text" in bausResContent) {
      expect(bausResContent.text).toContain("Unidade A");
    }

    const turmasResource = await client.readResource({ uri: "inclusao://turmas" });
    const turmasResContent = turmasResource.contents[0];
    expect("text" in turmasResContent).toBe(true);
    if ("text" in turmasResContent) {
      expect(turmasResContent.text).toContain("Unidade A - 7B");
    }

    // Restore on second MCP server
    const serverB = createInclusaoMcpServer({ dataDir: dataDirB });
    const clientB = new Client({ name: "test-client-b", version: "1.0.0" });
    const [ctB, stB] = InMemoryTransport.createLinkedPair();
    await Promise.all([serverB.connect(stB), clientB.connect(ctB)]);

    const restRes = await clientB.callTool({
      name: "backup_restaurar",
      arguments: { caminho_zip: bkPayload.arquivo_zip },
    });
    expect(restRes.isError).not.toBe(true);
    const restoredPerfis = await clientB.callTool({ name: "perfil_listar", arguments: {} });
    const restoredPayload = parseJsonPayload<{ perfis: Array<{ id_perfil: string }> }>(
      restoredPerfis
    );
    expect(restoredPayload.perfis.map((p) => p.id_perfil)).toContain("Estudante-7B-Sol");

    await Promise.all([client.close(), server.close(), clientB.close(), serverB.close()]);
  });

  it("blocks hard LGPD PII and handles confirmable soft warnings via confirmar_sem_dados_pessoais", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-mcp-lgpd-"));
    const server = createInclusaoMcpServer({ dataDir });
    const client = new Client({ name: "test-lgpd", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);

    // Hard block: full name or CPF
    const piiPerfil = await client.callTool({
      name: "perfil_salvar",
      arguments: {
        id_perfil: "Maria Aparecida Silva",
        etapa: "5º ano",
      },
    });
    expect(piiPerfil.isError).toBe(true);
    expect(extractAllText(piiPerfil)).toContain("LGPD");

    // Soft warning in bau_atualizar -> requires confirmar_sem_dados_pessoais
    const softBau = await client.callTool({
      name: "bau_atualizar",
      arguments: {
        nome: "Unidade A",
        adicionar_materiais: ["livro de Paulo Freire"],
      },
    });
    expect(softBau.isError).toBe(true);

    const confirmedBau = await client.callTool({
      name: "bau_atualizar",
      arguments: {
        nome: "Unidade A",
        adicionar_materiais: ["livro de Paulo Freire"],
        confirmar_sem_dados_pessoais: true,
      },
    });
    expect(confirmedBau.isError).not.toBe(true);

    // Single-item atividade_registrar + soft warning confirmation
    const softAtiv = await client.callTool({
      name: "atividade_registrar",
      arguments: {
        id_perfil: "Estudante-7B-Sol",
        titulo: "Leitura de conto",
        objetivo_essencial: "Interpretar texto",
        paradigmas: ["dua"],
        conteudo_atividade: "Leia o trecho de Clarice Lispector.",
        roteiro_aplicacao: { apresentacao: "Ler em voz alta." },
      },
    });
    expect(softAtiv.isError).toBe(true);

    const confirmedAtiv = await client.callTool({
      name: "atividade_registrar",
      arguments: {
        id_perfil: "Estudante-7B-Sol",
        titulo: "Leitura de conto",
        objetivo_essencial: "Interpretar texto",
        paradigmas: ["dua"],
        conteudo_atividade: "Leia o trecho de Clarice Lispector.",
        roteiro_aplicacao: { apresentacao: "Ler em voz alta." },
        confirmar_sem_dados_pessoais: true,
      },
    });
    expect(confirmedAtiv.isError).not.toBe(true);

    // LGPD hard-block on nome_base when exporting built-in guide
    const blockedGuiaNome = await client.callTool({
      name: "documento_exportar",
      arguments: {
        tipo: "guia",
        guia: "guia-etico-legal",
        nome_base: "EMEF-Centro-123.456.789-00",
        formato: "html_impressao",
      },
    });
    expect(blockedGuiaNome.isError).toBe(true);
    expect(extractAllText(blockedGuiaNome)).toContain("LGPD");

    // Duplicate custom id_atividade through MCP returns isError: true
    const firstAtiv = await client.callTool({
      name: "atividade_registrar",
      arguments: {
        id_atividade: "AT-MCP-DUP-01",
        id_perfil: "Estudante-7B-Sol",
        titulo: "Atividade MCP 1",
        objetivo_essencial: "Objetivo",
        paradigmas: ["dua"],
        conteudo_atividade: "Conteúdo",
        roteiro_aplicacao: { apresentacao: "Apresentação" },
      },
    });
    expect(firstAtiv.isError).not.toBe(true);

    const dupAtiv = await client.callTool({
      name: "atividade_registrar",
      arguments: {
        id_atividade: "AT-MCP-DUP-01",
        id_perfil: "Estudante-7B-Sol",
        titulo: "Atividade MCP Duplicada",
        objetivo_essencial: "Objetivo",
        paradigmas: ["dua"],
        conteudo_atividade: "Conteúdo",
        roteiro_aplicacao: { apresentacao: "Apresentação" },
      },
    });
    expect(dupAtiv.isError).toBe(true);
    expect(extractAllText(dupAtiv)).toContain("AT-MCP-DUP-01");

    await Promise.all([client.close(), server.close()]);
  });
});
