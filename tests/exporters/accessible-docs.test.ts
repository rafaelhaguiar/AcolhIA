import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { FileSystemRepository } from "../../src/storage/repository.js";
import { AccessibleDocExporter } from "../../src/exporters/accessible-docs.js";
import { ContentRegistry } from "../../src/content/registry.js";

describe("AccessibleDocExporter", () => {
  let baseDir: string;
  let repo: FileSystemRepository;
  let exporter: AccessibleDocExporter;

  beforeEach(async () => {
    baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-doc-"));
    repo = new FileSystemRepository(baseDir);
    exporter = new AccessibleDocExporter(repo);
  });

  it("exports Caderno da Turma in accessible print HTML and valid DOCX with CAA placeholders and page breaks", async () => {
    const atividadeBase = {
      schema_version: "1.0.0" as const,
      id_atividade: "AT-20261127-01",
      id_perfil: "Estudante-Sol",
      criado_em: "2026-11-27T20:00:00Z",
      titulo: "Fracoes no cotidiano",
      objetivo_essencial: "Identificar metade",
      paradigmas: ["dua" as const, "montessori" as const],
      recursos_validados: ["tampinhas"],
      conteudo_atividade:
        "Passo 1: Conte 4 tampinhas.\n[Espaço para figura: 4 tampinhas divididas ao meio]",
      roteiro_aplicacao: {
        apresentacao: "Mostre concreto.",
        mediacao_gradual: ["Visual", "Verbal"],
        respostas_alternativas: ["Apontar"],
        sinais_atencao: ["Fadiga"],
      },
    };
    const res = await exporter.exportarAtividades({
      atividades: [
        atividadeBase,
        {
          ...atividadeBase,
          id_atividade: "AT-20261127-02",
          id_perfil: "Estudante-Lua",
        },
      ],
      perfisPorId: {
        "Estudante-Sol": {
          schema_version: "1.0.0",
          id_perfil: "Estudante-Sol",
          etapa: "6º ano",
          potencialidades: [],
          barreiras: [],
          comunicacao: [],
          metas_pei: [],
          acessibilidade: {
            tamanho_fonte: 18,
            entrelinha: 1.6,
            espaco_pictorico: true,
          },
        },
        "Estudante-Lua": {
          schema_version: "1.0.0",
          id_perfil: "Estudante-Lua",
          etapa: "6º ano",
          potencialidades: [],
          barreiras: [],
          comunicacao: [],
          metas_pei: [],
          acessibilidade: {
            tamanho_fonte: 14,
            entrelinha: 1.5,
            espaco_pictorico: false,
          },
        },
      },
      camada_dua_turma: "Usar exemplos concretos no quadro para toda a sala.",
      formato: "ambos",
      nome_base: "caderno-turma-6b",
    });
    expect(res.ok).toBe(true);
    expect(res.arquivos).toHaveLength(2);

    const htmlPath = res.arquivos!.find((f) => f.endsWith(".html"))!;
    const docxPath = res.arquivos!.find((f) => f.endsWith(".docx"))!;
    expect(path.dirname(htmlPath)).toBe(repo.exportacoesDir);
    expect(path.dirname(docxPath)).toBe(repo.exportacoesDir);

    const html = await fs.readFile(htmlPath, "utf-8");
    expect(html).toContain("font-family: Arial, Verdana, Tahoma, sans-serif");
    expect(html).toContain("font-size: 18pt");
    expect(html).toContain("font-size: 14pt");
    expect(html).toContain("line-height: 1.6");
    expect(html).toContain("line-height: 1.5");
    expect(html).toContain("text-align: left");
    expect(html).not.toContain("text-align: justify");
    expect(html).toContain("@media print");
    expect(html).toContain("#000000");
    expect(html).toContain("#FFFFFF");
    expect(html).toContain("break-before: page");
    expect(html).toContain("caa-box");
    expect(html).toContain("<svg");
    expect(html).toContain("Espaço para figura: 4 tampinhas");
    expect(html).toContain("Usar exemplos concretos no quadro para toda a sala.");
    expect(html).toContain("Roteiro de Aplicação");

    const zip = await JSZip.loadAsync(await fs.readFile(docxPath));
    const docFile = zip.file("word/document.xml");
    expect(docFile).not.toBeNull();
    const docXml = await docFile!.async("text");
    expect(docXml).toContain("Arial");
    expect(docXml).toContain('w:val="36"'); // 18pt in half-points
    expect(docXml).toContain('w:val="28"'); // 14pt in half-points
    expect(docXml).toContain('w:line="384"'); // 1.6 * 240
    expect(docXml).toContain('w:line="360"'); // 1.5 * 240
    expect(docXml).toContain("w:pageBreakBefore");
    expect(docXml).toContain("w:tbl");
    expect(docXml).toContain("Espaço para figura: 4 tampinhas divididas ao meio");
  });

  it("includes mandatory human-validation header in PEI/PAEE draft report and supports DOCX", async () => {
    const res = await exporter.exportarRelatorioAcompanhamento({
      perfil: {
        schema_version: "1.0.0",
        id_perfil: "Estudante-Sol",
        etapa: "6º ano",
        potencialidades: ["musica"],
        barreiras: ["texto longo"],
        comunicacao: ["oral"],
        metas_pei: ["Ler frases curtas"],
        acessibilidade: {
          tamanho_fonte: 16,
          entrelinha: 1.6,
          espaco_pictorico: false,
        },
      },
      analise: {
        id_perfil: "Estudante-Sol",
        total_registros: 3,
        por_paradigma: [
          {
            paradigma: "dua",
            total_aplicacoes: 3,
            evidencia_inicial: false,
            media_autonomia: 4,
            media_engajamento: 4.5,
            media_alcance: 4.2,
            tendencia_autonomia: "subindo",
            barreiras_recorrentes: ["texto longo"],
            recursos_mais_efetivos: ["tampinhas"],
          },
        ],
        barreiras_recorrentes: ["texto longo"],
        recursos_mais_efetivos: ["tampinhas"],
        aviso_etico: "Resolução CNE/CP nº 1/2026",
      },
      periodo: "1º Bimestre",
      observacoes_docente: "Responde muito bem com apoio visual.",
      formato: "ambos",
    });

    expect(res.ok).toBe(true);
    expect(res.arquivos).toHaveLength(2);
    const html = await fs.readFile(
      res.arquivos!.find((f) => f.endsWith(".html"))!,
      "utf-8"
    );
    expect(html).toContain(
      "Rascunho de apoio pedagógico — revisão e validação docente obrigatórias"
    );
    expect(html).toContain("1º Bimestre");
    expect(html).toContain("Resolução CNE/CP nº 1/2026");
    expect(html).toContain("font-size: 16pt");
    expect(html).toContain("line-height: 1.6");

    const zip = await JSZip.loadAsync(
      await fs.readFile(res.arquivos!.find((f) => f.endsWith(".docx"))!)
    );
    const docXml = await zip.file("word/document.xml")!.async("text");
    expect(docXml).toContain(
      "Rascunho de apoio pedagógico — revisão e validação docente obrigatórias"
    );
  });

  it("blocks PII via validarLgpd before writing any file in exportarAtividades and exportarRelatorioAcompanhamento", async () => {
    const resAtiv = await exporter.exportarAtividades({
      atividades: [
        {
          schema_version: "1.0.0",
          id_atividade: "AT-1",
          id_perfil: "Maria Oliveira",
          criado_em: "2026-11-27T20:00:00Z",
          titulo: "Leitura",
          objetivo_essencial: "Ler",
          paradigmas: ["dua"],
          recursos_validados: [],
          conteudo_atividade: "Atividade CPF 123.456.789-00",
          roteiro_aplicacao: { apresentacao: "Iniciar." },
        },
      ],
      perfisPorId: {},
      formato: "ambos",
      nome_base: "bloqueado",
    });
    expect(resAtiv.ok).toBe(false);
    expect(resAtiv.arquivos).toBeUndefined();
    expect(resAtiv.lgpd?.permitido).toBe(false);
    expect(resAtiv.lgpd?.bloqueios.length).toBeGreaterThan(0);

    const resRel = await exporter.exportarRelatorioAcompanhamento({
      perfil: {
        schema_version: "1.0.0",
        id_perfil: "Estudante-Sol",
        etapa: "6º ano",
        potencialidades: [],
        barreiras: [],
        comunicacao: [],
        metas_pei: [],
        acessibilidade: {
          tamanho_fonte: 14,
          entrelinha: 1.5,
          espaco_pictorico: false,
        },
      },
      analise: {
        id_perfil: "Estudante-Sol",
        total_registros: 0,
        por_paradigma: [],
        barreiras_recorrentes: [],
        recursos_mais_efetivos: [],
        aviso_etico: "Aviso",
      },
      periodo: "1º Bimestre",
      observacoes_docente: "Laudo CID F84.0 enviado.",
      formato: "html_impressao",
    });
    expect(resRel.ok).toBe(false);
    expect(resRel.arquivos).toBeUndefined();
    expect(resRel.lgpd?.permitido).toBe(false);

    // Ensure no files were written to exportacoesDir
    await repo.ensureDirs();
    const files = await fs.readdir(repo.exportacoesDir);
    expect(files).toHaveLength(0);
  });

  it("supports confirmar_sem_dados_pessoais and confirmarSemDadosPessoais consistently for ambiguous proper names", async () => {
    const baseInput = {
      atividades: [
        {
          schema_version: "1.0.0" as const,
          id_atividade: "AT-2",
          id_perfil: "Estudante-Sol",
          criado_em: "2026-11-27T20:00:00Z",
          titulo: "História da Arte",
          objetivo_essencial: "Identificar obra",
          paradigmas: ["dua" as const],
          recursos_validados: [],
          conteudo_atividade: "Analise a obra de Tarsila do Amaral.",
          roteiro_aplicacao: { apresentacao: "Mostre a imagem." },
        },
      ],
      perfisPorId: {},
      formato: "html_impressao" as const,
      nome_base: "arte-tarsila",
    };

    const blockedSoft = await exporter.exportarAtividades(baseInput);
    expect(blockedSoft.ok).toBe(false);
    expect(blockedSoft.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);

    const allowedSnake = await exporter.exportarAtividades({
      ...baseInput,
      confirmar_sem_dados_pessoais: true,
    });
    expect(allowedSnake.ok).toBe(true);
    expect(allowedSnake.arquivos).toHaveLength(1);

    const allowedCamel = await exporter.exportarAtividades({
      ...baseInput,
      nome_base: "arte-tarsila-camel",
      confirmarSemDadosPessoais: true,
    });
    expect(allowedCamel.ok).toBe(true);
    expect(allowedCamel.arquivos).toHaveLength(1);
  });

  it("sanitizes nome_base against path traversal and escapes HTML entities", async () => {
    const res = await exporter.exportarGuiaMarkdown({
      titulo: 'Guia <script>alert("xss")</script> & Acessibilidade',
      conteudo_markdown: [
        "# Seção <Principal>",
        "",
        "Texto com **destaque** e caractere <perigoso> & \"aspas\".",
        "",
        "- Item 1",
        "- Item 2",
        "",
        "[Espaço para figura: Cartão de apoio <visual>]",
      ].join("\n"),
      formato: "ambos",
      nome_base: "../../../etc/passwd",
    });

    expect(res.ok).toBe(true);
    expect(res.arquivos).toHaveLength(2);
    for (const filePath of res.arquivos!) {
      expect(path.dirname(filePath)).toBe(repo.exportacoesDir);
      expect(path.basename(filePath)).not.toContain("..");
    }

    const html = await fs.readFile(
      res.arquivos!.find((f) => f.endsWith(".html"))!,
      "utf-8"
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;Principal&gt;");
    expect(html).toContain("<strong>destaque</strong>");
    expect(html).toContain("caa-box");
    expect(html).toContain("Espaço para figura: Cartão de apoio &lt;visual&gt;");

    const zip = await JSZip.loadAsync(
      await fs.readFile(res.arquivos!.find((f) => f.endsWith(".docx"))!)
    );
    const docXml = await zip.file("word/document.xml")!.async("text");
    expect(docXml).toContain("Seção");
    expect(docXml).toContain("Cartão de apoio");
  });

  it("hard-blocks CPF/CID in exportarGuiaMarkdown before writing files, while allowing curricular names like Paulo Freire by default", async () => {
    const blockedCpf = await exporter.exportarGuiaMarkdown({
      titulo: "Guia com dado sensível",
      conteudo_markdown: "Contato do estudante CPF 123.456.789-00 e CID F84.0.",
      formato: "ambos",
      nome_base: "guia-bloqueado",
    });
    expect(blockedCpf.ok).toBe(false);
    expect(blockedCpf.arquivos).toBeUndefined();
    expect(blockedCpf.lgpd?.permitido).toBe(false);
    expect(blockedCpf.lgpd?.bloqueios.length).toBeGreaterThan(0);

    await repo.ensureDirs();
    expect(await fs.readdir(repo.exportacoesDir)).toHaveLength(0);

    const allowedGuide = await exporter.exportarGuiaMarkdown({
      titulo: "Referências Pedagógicas",
      conteudo_markdown:
        "A abordagem dialoga com a pedagogia crítica de Paulo Freire no ensino inclusivo.",
      formato: "html_impressao",
      nome_base: "guia-paulo-freire",
    });
    expect(allowedGuide.ok).toBe(true);
    expect(allowedGuide.arquivos).toHaveLength(1);

    const blockedExplicitFalse = await exporter.exportarGuiaMarkdown({
      titulo: "Referências Pedagógicas",
      conteudo_markdown:
        "A abordagem dialoga com a pedagogia crítica de Paulo Freire no ensino inclusivo.",
      formato: "html_impressao",
      nome_base: "guia-paulo-freire-estrito",
      confirmarSemDadosPessoais: false,
    });
    expect(blockedExplicitFalse.ok).toBe(false);
    expect(blockedExplicitFalse.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);
  });

  it("exports built-in verified guides via exportarGuiaSistema and enforces LGPD on nome_base", async () => {
    const registry = new ContentRegistry();
    const okRes = await exporter.exportarGuiaSistema({
      slug: "guia-etico-legal",
      titulo: "Guia Ético-Legal de Educação Especial Inclusiva (Brasil — 2026)",
      formato: "html_impressao",
      nome_base: "guia-etico-legal",
      registry,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.arquivos).toHaveLength(1);
    const html = await fs.readFile(okRes.arquivos![0], "utf-8");
    expect(html).toContain("13.146/2015");

    const blockedName = await exporter.exportarGuiaSistema({
      slug: "guia-etico-legal",
      titulo: "Guia Ético-Legal de Educação Especial Inclusiva (Brasil — 2026)",
      formato: "html_impressao",
      nome_base: "EMEF-Centro-CPF-123.456.789-00",
      registry,
    });
    expect(blockedName.ok).toBe(false);
    expect(blockedName.arquivos).toBeUndefined();
    expect(blockedName.lgpd?.bloqueios.length).toBeGreaterThan(0);
  });
});
