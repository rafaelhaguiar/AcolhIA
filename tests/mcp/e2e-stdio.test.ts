import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const STDIO_BIN = path.resolve(process.cwd(), "dist", "mcp", "stdio.js");

function parseToolJson(res: Awaited<ReturnType<Client["callTool"]>>): Record<string, unknown> {
  const content = (res as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  const jsonBlock = [...content]
    .reverse()
    .find((c) => c.type === "text" && typeof c.text === "string" && c.text.trim().startsWith("{"));
  if (!jsonBlock?.text) {
    throw new Error(`Resposta MCP sem bloco JSON: ${JSON.stringify(res)}`);
  }
  return JSON.parse(jsonBlock.text) as Record<string, unknown>;
}

async function connectRealStdioClient(dataDir: string) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [STDIO_BIN],
    env: {
      ...process.env,
      INCLUSAO_DATA_DIR: dataDir,
    },
  });
  const client = new Client({ name: "e2e-teacher-harness", version: "1.0.0" });
  await client.connect(transport);
  return { client, transport };
}

describe("Practical E2E over real compiled dist/mcp/stdio.js", () => {
  beforeAll(async () => {
    await fs.access(STDIO_BIN);
  });

  it("runs complete multi-school teacher workflow, enforces scope/LGPD, exports HTML+DOCX, and restores backup on a fresh machine", async () => {
    const dirA = await fs.mkdtemp(path.join(os.tmpdir(), "acolhia-e2e-pc-a-"));
    const dirB = await fs.mkdtemp(path.join(os.tmpdir(), "acolhia-e2e-pc-b-"));

    const sessionA = await connectRealStdioClient(dirA);
    try {
      // 1. Server identity, capabilities, and scope/ethical instructions
      expect(sessionA.client.getServerVersion()?.name).toBe("acolhia");
      const instructions = sessionA.client.getInstructions() ?? "";
      expect(instructions).toContain("AcolhIA");
      expect(instructions).toMatch(/não substitui, em hipótese alguma/i);
      expect(instructions).toMatch(/profissional de educação inclusiva qualificado/i);
      expect(instructions).toMatch(/laudo/i);
      expect(instructions).toMatch(/CNE\/CP/);

      const { tools } = await sessionA.client.listTools();
      const { prompts } = await sessionA.client.listPrompts();
      const { resources } = await sessionA.client.listResources();
      expect(tools).toHaveLength(19);
      expect(prompts).toHaveLength(6);
      expect(resources).toHaveLength(5);

      // Every MCP tool declares explicit safety annotations
      for (const tool of tools) {
        expect(tool.annotations).toBeDefined();
        expect(tool.annotations?.openWorldHint).toBe(false);
      }
      const toolByName = new Map(tools.map((t) => [t.name, t]));
      for (const roName of [
        "bau_listar",
        "bau_obter",
        "bau_validar_recursos",
        "turma_listar",
        "turma_obter",
        "perfil_listar",
        "perfil_obter",
        "atividade_obter",
        "mensuracao_analisar",
      ]) {
        expect(toolByName.get(roName)?.annotations?.readOnlyHint).toBe(true);
        expect(toolByName.get(roName)?.annotations?.destructiveHint).toBe(false);
      }
      expect(toolByName.get("backup_restaurar")?.annotations?.destructiveHint).toBe(true);
      expect(toolByName.get("backup_restaurar")?.annotations?.readOnlyHint).toBe(false);

      // 2. Scope & LGPD guardrails: hard-blocks refuse persistence (0 files written)
      const blockedProfile = await sessionA.client.callTool({
        name: "perfil_salvar",
        arguments: {
          id_perfil: "Maria Clara Silva",
          etapa: "6º ano",
          barreiras: ["CPF 123.456.789-00", "cid 6a02"],
          confirmar_sem_dados_pessoais: true,
        },
      });
      expect(blockedProfile.isError).toBe(true);
      const blockedBau = await sessionA.client.callTool({
        name: "bau_atualizar",
        arguments: { nome: "EMEF Paulo Machado", adicionar_materiais: ["giz"] },
      });
      expect(blockedBau.isError).toBe(true);

      // Curricular proper nouns trigger soft-warning, then succeed once confirmed
      const softProfile = await sessionA.client.callTool({
        name: "perfil_salvar",
        arguments: {
          id_perfil: "Estudante-6B-Sol",
          etapa: "6º ano",
          potencialidades: ["História de Minas Gerais e leitura de Paulo Freire"],
          barreiras: ["textos longos"],
          comunicacao: ["oral", "cartoes"],
          acessibilidade: { tamanho_fonte: 18, entrelinha: 1.6, espaco_pictorico: true },
        },
      });
      expect(softProfile.isError).toBe(true);
      const softPayload = parseToolJson(softProfile);
      expect((softPayload.lgpd as { bloqueios: unknown[] }).bloqueios).toHaveLength(0);

      const confirmedProfile = await sessionA.client.callTool({
        name: "perfil_salvar",
        arguments: {
          id_perfil: "Estudante-6B-Sol",
          etapa: "6º ano",
          potencialidades: ["História de Minas Gerais e leitura de Paulo Freire"],
          barreiras: ["textos longos"],
          comunicacao: ["oral", "cartoes"],
          acessibilidade: { tamanho_fonte: 18, entrelinha: 1.6, espaco_pictorico: true },
          confirmar_sem_dados_pessoais: true,
        },
      });
      expect(confirmedProfile.isError).not.toBe(true);

      const p2 = await sessionA.client.callTool({
        name: "perfil_salvar",
        arguments: {
          id_perfil: "Estudante-6B-Lua",
          etapa: "6º ano",
          potencialidades: ["música"],
          barreiras: ["escrita extensa"],
          comunicacao: ["oral", "apontar"],
        },
      });
      expect(p2.isError).not.toBe(true);

      // 3. Multi-school Baús + Turmas + Resource Validation (including un-slugified Turma lookup)
      const bauA = parseToolJson(
        await sessionA.client.callTool({
          name: "bau_atualizar",
          arguments: {
            nome: "Unidade A - Sala Comum",
            impressao: "apenas_pb",
            adicionar_materiais: ["caderno", "tesoura", "tampinhas"],
          },
        })
      );
      const idBauA = (bauA.bau as { id_bau: string }).id_bau;

      await sessionA.client.callTool({
        name: "bau_atualizar",
        arguments: {
          nome: "Unidade B - Sala de Recursos",
          impressao: "colorida_limitada",
          adicionar_ta_srm: ["sorobã", "lupa", "letras móveis"],
        },
      });

      const turmaRes = parseToolJson(
        await sessionA.client.callTool({
          name: "turma_salvar",
          arguments: {
            nome: "Turma 6B - Unidade A",
            etapa: "6º ano",
            id_bau: idBauA,
          },
        })
      );
      const idTurma = (turmaRes.turma as { id_turma: string }).id_turma;

      await sessionA.client.callTool({
        name: "turma_vincular_perfis",
        arguments: {
          id_turma: idTurma,
          adicionar_perfis: ["Estudante-6B-Sol", "Estudante-6B-Lua"],
        },
      });

      // Empty turma degrades cleanly
      const emptyTurma = parseToolJson(
        await sessionA.client.callTool({
          name: "turma_salvar",
          arguments: { nome: "Turma Vazia 7A", etapa: "7º ano", id_bau: "bau-deletado" },
        })
      );
      const emptyCtx = parseToolJson(
        await sessionA.client.callTool({
          name: "turma_obter",
          arguments: { id_turma: (emptyTurma.turma as { id_turma: string }).id_turma },
        })
      );
      expect(emptyCtx.perfis).toEqual([]);
      expect(String(emptyCtx.aviso)).toMatch(/nenhum perfil/i);

      // Validate resources via un-slugified Turma name
      const val = parseToolJson(
        await sessionA.client.callTool({
          name: "bau_validar_recursos",
          arguments: {
            id_turma: "Turma 6B - Unidade A",
            recursos: ["Tampinhas", "impressão colorida", "massinha"],
          },
        })
      );
      expect(val.disponiveis).toContain("Tampinhas");
      expect(val.faltantes).toEqual(expect.arrayContaining(["impressão colorida", "massinha"]));
      expect((val.restricoes as string[]).some((r) => /preto e branco/i.test(r))).toBe(true);

      // 4. Modo Turma batch activity persistence + duplicate custom ID rejection + HTML/DOCX export
      const batchReg = parseToolJson(
        await sessionA.client.callTool({
          name: "atividade_registrar",
          arguments: {
            itens: [
              {
                id_atividade: "AT-E2E-SOL-01",
                id_perfil: "Estudante-6B-Sol",
                id_turma: idTurma,
                titulo: "Frações com tampinhas",
                objetivo_essencial: "Compreender metade e quarto",
                paradigmas: ["dua", "ensino_estruturado_teacch"],
                recursos_validados: ["tampinhas", "caderno"],
                conteudo_atividade:
                  "Passo 1: Separe 4 tampinhas em 2 grupos iguais.\n[Espaço para figura: 4 tampinhas divididas ao meio]",
                roteiro_aplicacao: {
                  apresentacao: "Mostre um exemplo concreto primeiro.",
                  mediacao_gradual: ["Dica visual", "Dica verbal"],
                  respostas_alternativas: ["Apontar", "Agrupar tampinhas"],
                  sinais_atencao: ["Fadiga visual"],
                },
              },
              {
                id_atividade: "AT-E2E-LUA-01",
                id_perfil: "Estudante-6B-Lua",
                id_turma: idTurma,
                titulo: "Frações com ritmo",
                objetivo_essencial: "Compreender metade e quarto",
                paradigmas: ["dua", "pedagogia_projetos_abp"],
                recursos_validados: ["tampinhas"],
                conteudo_atividade: "Passo 1: Divida 4 palmas em 2 tempos iguais.",
                roteiro_aplicacao: {
                  apresentacao: "Demonstre marcando o pulso na mesa.",
                  mediacao_gradual: ["Ritmo conjunto", "Pausa guiada"],
                  respostas_alternativas: ["Oral", "Apontar cartões"],
                  sinais_atencao: ["Sobrecarga sonora"],
                },
              },
            ],
          },
        })
      );
      expect((batchReg.atividades as unknown[]).length).toBe(2);

      // Duplicate custom ID must fail cleanly
      const dupReg = await sessionA.client.callTool({
        name: "atividade_registrar",
        arguments: {
          itens: [
            {
              id_atividade: "AT-E2E-SOL-01",
              id_perfil: "Estudante-6B-Sol",
              titulo: "Duplicada",
              objetivo_essencial: "Obj",
              paradigmas: ["dua"],
              recursos_validados: ["caderno"],
              conteudo_atividade: "P1",
              roteiro_aplicacao: {
                apresentacao: "A",
                mediacao_gradual: ["M"],
                respostas_alternativas: ["R"],
                sinais_atencao: ["S"],
              },
            },
          ],
        },
      });
      expect(dupReg.isError).toBe(true);

      // Export Caderno da Turma in both HTML + DOCX (also verifying case-insensitive id_perfil lookup preserves 18pt)
      const exportTurma = parseToolJson(
        await sessionA.client.callTool({
          name: "documento_exportar",
          arguments: {
            tipo: "atividade",
            formato: "ambos",
            nome_base: "caderno-turma-6b",
            camada_dua_turma: "Demonstração coletiva com tampinhas no quadro.",
            itens: [
              { id_perfil: "estudante-6b-sol", id_atividade: "AT-E2E-SOL-01" },
              { id_perfil: "Estudante-6B-Lua", id_atividade: "AT-E2E-LUA-01" },
            ],
          },
        })
      );
      const arquivos = exportTurma.arquivos as string[];
      expect(arquivos).toHaveLength(2);
      const htmlContent = await fs.readFile(arquivos.find((f) => f.endsWith(".html"))!, "utf8");
      expect(htmlContent).toContain("font-size: 18pt");
      expect(htmlContent).toContain("text-align: left");
      expect(htmlContent).toContain("break-before: page");
      expect(htmlContent).toContain("Espaço para figura: 4 tampinhas divididas ao meio");
      const docxZip = await JSZip.loadAsync(
        await fs.readFile(arquivos.find((f) => f.endsWith(".docx"))!)
      );
      const docXml = await docxZip.file("word/document.xml")!.async("string");
      expect(docXml).toContain("Frações com tampinhas");

      // 5. 1-minute feedback + Multi-paradigm measurement (no grades!) + PEI draft + Legal guide export
      for (const [aut, eng, alc] of [
        [3, 4, 4],
        [4, 5, 4],
        [5, 5, 5],
      ] as const) {
        const fb = await sessionA.client.callTool({
          name: "aplicacao_registrar_retorno",
          arguments: {
            id_perfil: "Estudante-6B-Sol",
            id_atividade: "AT-E2E-SOL-01",
            autonomia: aut,
            engajamento: eng,
            alcance_objetivo: alc,
            barreiras_observadas: ["texto longo"],
          },
        });
        expect(fb.isError).not.toBe(true);
      }

      const analiseA = parseToolJson(
        await sessionA.client.callTool({
          name: "mensuracao_analisar",
          arguments: { id_perfil: "estudante-6b-sol" },
        })
      );
      expect(analiseA.id_perfil).toBe("Estudante-6B-Sol");
      const teacchA = (
        analiseA.por_paradigma as Array<Record<string, unknown>>
      ).find((p) => p.paradigma === "ensino_estruturado_teacch")!;
      expect(teacchA.media_autonomia).toBe(4);
      expect(teacchA.evidencia_inicial).toBe(false);
      expect(teacchA.tendencia_autonomia).toBe("subindo");
      expect(String(analiseA.aviso_etico)).toMatch(/CNE\/CP/);
      expect(JSON.stringify(analiseA)).not.toMatch(/\bnota_final\b|\branking\b/i);

      const relatorioRes = parseToolJson(
        await sessionA.client.callTool({
          name: "documento_exportar",
          arguments: {
            tipo: "relatorio_pei",
            id_perfil: "Estudante-6B-Sol",
            periodo: "1º Bimestre",
            formato: "html_impressao",
            confirmar_sem_dados_pessoais: true,
          },
        })
      );
      const relHtml = await fs.readFile((relatorioRes.arquivos as string[])[0], "utf8");
      expect(relHtml).toContain(
        "Rascunho de apoio pedagógico — revisão e validação docente obrigatórias"
      );

      const guiaRes = parseToolJson(
        await sessionA.client.callTool({
          name: "documento_exportar",
          arguments: { tipo: "guia", guia: "guia-etico-legal", formato: "html_impressao" },
        })
      );
      const guiaHtml = await fs.readFile((guiaRes.arquivos as string[])[0], "utf8");
      expect(guiaHtml).toContain("13.146/2015");
      expect(guiaHtml).toContain("AcolhIA");

      // 6. Export Browser Notebook + Full Backup ZIP
      const webRes = parseToolJson(
        await sessionA.client.callTool({ name: "pacote_web_exportar", arguments: {} })
      );
      const webMd = await fs.readFile(String(webRes.arquivo_md), "utf8");
      expect(webMd).toContain("Unidade A - Sala Comum");
      expect(webMd).toContain("Estudante-6B-Sol");
      expect(webMd).toContain("Autonomia: 5/5");

      const backupRes = parseToolJson(
        await sessionA.client.callTool({ name: "backup_exportar", arguments: {} })
      );
      const backupZipPath = String(backupRes.arquivo_zip);
      expect(backupZipPath).toMatch(/backup-inclusao-.*\.zip$/);
      expect(String(backupRes.aviso_lgpd)).toMatch(/WhatsApp/i);

      // 7. Simulate second computer (fresh dirB, second real stdio server process)
      const sessionB = await connectRealStdioClient(dirB);
      try {
        // Seed local data on PC B to ensure failed restores do not touch it
        await sessionB.client.callTool({
          name: "bau_atualizar",
          arguments: { nome: "Unidade Local PC B", adicionar_materiais: ["giz"] },
        });

        // Corrupted ZIP rejected safely
        const badZip = path.join(dirB, "corrompido.zip");
        await fs.writeFile(badZip, "lixo-nao-zip");
        const badRestore = await sessionB.client.callTool({
          name: "backup_restaurar",
          arguments: { caminho_zip: badZip },
        });
        expect(badRestore.isError).toBe(true);

        // PII-tainted ZIP rejected safely without wiping PC B's existing data
        const badPiiZip = new JSZip();
        badPiiZip.file(
          "manifest.json",
          JSON.stringify({ schema_version: "1.0.0", app: "inclusao-pedagogica" })
        );
        badPiiZip.file(
          "perfis/p1.json",
          JSON.stringify({
            schema_version: "1.0.0",
            id_perfil: "Estudante-1",
            etapa: "5º ano",
            potencialidades: [],
            barreiras: ["CPF 111.222.333-44"],
            comunicacao: [],
            metas_pei: [],
            acessibilidade: { tamanho_fonte: 14, entrelinha: 1.5, espaco_pictorico: false },
          })
        );
        const badPiiPath = path.join(dirB, "pii.zip");
        await fs.writeFile(badPiiPath, await badPiiZip.generateAsync({ type: "nodebuffer" }));
        const piiRestore = await sessionB.client.callTool({
          name: "backup_restaurar",
          arguments: { caminho_zip: badPiiPath },
        });
        expect(piiRestore.isError).toBe(true);

        const bausBefore = parseToolJson(
          await sessionB.client.callTool({ name: "bau_listar", arguments: {} })
        );
        expect((bausBefore.baus as Array<{ nome: string }>)[0].nome).toBe("Unidade Local PC B");

        // Now restore the valid backup from PC A -> creates preventive backup + restores everything
        const goodRestore = parseToolJson(
          await sessionB.client.callTool({
            name: "backup_restaurar",
            arguments: { caminho_zip: backupZipPath },
          })
        );
        expect(goodRestore.backup_preventivo).toBeTruthy();
        expect(goodRestore.restaurado).toEqual({
          baus: 2,
          turmas: 2,
          perfis: 2,
          atividades: 2,
          registros: 3,
        });

        // Verify restored analytics on PC B match PC A identically
        const analiseB = parseToolJson(
          await sessionB.client.callTool({
            name: "mensuracao_analisar",
            arguments: { id_perfil: "Estudante-6B-Sol" },
          })
        );
        expect(analiseB.por_paradigma).toEqual(analiseA.por_paradigma);
      } finally {
        await sessionB.client.close();
      }
    } finally {
      await sessionA.client.close();
      await fs.rm(dirA, { recursive: true, force: true });
      await fs.rm(dirB, { recursive: true, force: true });
    }
  }, 30000);
});
