import fs from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { ContentRegistry, type DocSlug } from "../content/registry.js";
import { validarLgpd } from "../domain/lgpd.js";
import type {
  AlertaLgpd,
  AnaliseAbordagens,
  AtividadeAdaptada,
  ParadigmaPedagogico,
  PerfilEstudante,
  PreferenciasAcessibilidade,
  ResultadoLgpd,
} from "../domain/types.js";
import type { InclusaoRepository } from "../storage/repository.js";

export type FormatoExportacao = "html_impressao" | "docx" | "ambos";

export interface ExportarAtividadesInput {
  atividades: AtividadeAdaptada[];
  perfisPorId: Record<string, PerfilEstudante>;
  camada_dua_turma?: string;
  formato: FormatoExportacao;
  nome_base?: string;
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}

export interface ExportarRelatorioAcompanhamentoInput {
  perfil: PerfilEstudante;
  analise: AnaliseAbordagens;
  periodo: string;
  observacoes_docente?: string;
  formato: FormatoExportacao;
  nome_base?: string;
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}

export interface ExportarGuiaMarkdownInput {
  titulo: string;
  conteudo_markdown: string;
  formato: FormatoExportacao;
  nome_base: string;
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}

export interface ExportarGuiaSistemaInput {
  slug: DocSlug;
  titulo: string;
  formato: FormatoExportacao;
  nome_base?: string;
  registry?: Pick<ContentRegistry, "getDoc">;
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}

export interface ExportarResultado {
  ok: boolean;
  arquivos?: string[];
  lgpd?: ResultadoLgpd;
}

const CABECALHO_VALIDACAO_DOCENTE =
  "Rascunho de apoio pedagógico — revisão e validação docente obrigatórias";

const AVISO_ETICO_PADRAO =
  "Em consonância com a Resolução CNE/CP nº 1/2026, estes indicadores avaliam exclusivamente a efetividade das mediações, recursos e abordagens pedagógicas — nunca constituem notas ou rótulos de estudantes.";

const DEFAULT_ACESSIBILIDADE: PreferenciasAcessibilidade = {
  tamanho_fonte: 14,
  entrelinha: 1.5,
  espaco_pictorico: false,
};

const PARADIGMA_LABELS: Record<ParadigmaPedagogico, string> = {
  dua: "DUA (Desenho Universal para a Aprendizagem)",
  historico_cultural_vygotsky: "Histórico-Cultural (Vygotsky)",
  socioconstrutivismo_piaget: "Socioconstrutivismo (Piaget)",
  ensino_estruturado_teacch: "Ensino Estruturado (TEACCH)",
  montessori: "Montessori",
  pedagogia_critica_freire: "Pedagogia Crítica (Freire)",
  pedagogia_projetos_abp: "Pedagogia de Projetos (ABP)",
  caa_tecnologia_assistiva: "CAA e Tecnologia Assistiva",
  comportamental_neuroafirmativa: "Comportamental Neuroafirmativa",
};

const TENDENCIA_LABELS: Record<string, string> = {
  subindo: "Subindo",
  estavel: "Estável",
  caindo: "Caindo",
  insuficiente: "Dados iniciais (menos de 3 registros)",
};

const CAA_LINE_REGEX = /\[Espa[cç]o\s+para\s+figura\s*:\s*([^\]]+)\]/i;
const STEP_LINE_REGEX =
  /^(?:Passo\s+\d+|Etapa\s+\d+|Quest[aã]o\s+\d+|Atividade\s+\d+|\d+[.)]\s+)/i;

interface InlineSpan {
  text: string;
  bold: boolean;
}

type DocBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "step"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "caa"; label: string };

function resolveConfirmacao(input: {
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}): boolean | undefined {
  return input.confirmarSemDadosPessoais ?? input.confirmar_sem_dados_pessoais;
}

function normalizeAcessibilidade(
  acess?: Partial<PreferenciasAcessibilidade>
): PreferenciasAcessibilidade {
  const rawSize = acess?.tamanho_fonte ?? DEFAULT_ACESSIBILIDADE.tamanho_fonte;
  const rawLine = acess?.entrelinha ?? DEFAULT_ACESSIBILIDADE.entrelinha;
  return {
    tamanho_fonte: Math.min(18, Math.max(14, rawSize)),
    entrelinha: Math.max(1.5, rawLine),
    espaco_pictorico: Boolean(acess?.espaco_pictorico),
  };
}

function toHalfPoints(pt: number): number {
  return Math.round(pt * 2);
}

function toDocxLineSpacing(entrelinha: number): number {
  return Math.max(360, Math.round(entrelinha * 240));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeNomeBase(raw: string | undefined, fallback: string): string {
  const normalized = (raw ?? "")
    .replace(/\0/g, "")
    .replace(/\\/g, "/");
  const baseSegment = normalized.split("/").filter(Boolean).pop() ?? "";
  const withoutExtension = baseSegment.replace(/\.(html?|docx)$/i, "");
  const cleaned = withoutExtension
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^\.+/, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return fallback;
  }
  return cleaned;
}

function collectListFields(
  target: Record<string, string | undefined>,
  prefix: string,
  values?: string[]
): void {
  values?.forEach((item, index) => {
    target[`${prefix}_${index}`] = item;
  });
}

function mergeLgpdFailures(results: ResultadoLgpd[]): ResultadoLgpd {
  const bloqueios: AlertaLgpd[] = [];
  const alertasConfirmaveis: AlertaLgpd[] = [];
  let hardBlockMsg: string | null = null;
  let softMsg: string | null = null;

  for (const res of results) {
    bloqueios.push(...res.bloqueios);
    alertasConfirmaveis.push(...res.alertasConfirmaveis);
    if (!res.permitido) {
      if (res.bloqueios.length > 0) {
        hardBlockMsg ??= res.mensagemAmigavel;
      } else {
        softMsg ??= res.mensagemAmigavel;
      }
    }
  }

  return {
    permitido: false,
    bloqueios,
    alertasConfirmaveis,
    mensagemAmigavel:
      hardBlockMsg ??
      softMsg ??
      "Conteúdo bloqueado pela verificação de privacidade.",
  };
}

function parseInlineSpans(text: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  const regex = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: text.slice(lastIndex, match.index), bold: false });
    }
    spans.push({ text: match[1], bold: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    spans.push({ text: text.slice(lastIndex), bold: false });
  }

  return spans.length > 0 ? spans : [{ text, bold: false }];
}

function renderInlineHtml(text: string): string {
  return parseInlineSpans(text)
    .map((span) => {
      const escaped = escapeHtml(span.text);
      return span.bold ? `<strong>${escaped}</strong>` : escaped;
    })
    .join("");
}

function parseContentBlocks(
  text: string,
  options: { parseMarkdownHeadings: boolean; highlightSteps: boolean }
): DocBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: DocBlock[] = [];
  let listBuffer: string[] = [];

  const flushList = (): void => {
    if (listBuffer.length > 0) {
      blocks.push({ kind: "list", items: listBuffer });
      listBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const caaMatch = CAA_LINE_REGEX.exec(line);
    if (caaMatch) {
      flushList();
      const before = line.slice(0, caaMatch.index).trim();
      const after = line.slice(caaMatch.index + caaMatch[0].length).trim();
      if (before) {
        blocks.push({
          kind: options.highlightSteps && STEP_LINE_REGEX.test(before) ? "step" : "paragraph",
          text: before,
        });
      }
      blocks.push({ kind: "caa", label: caaMatch[1].trim() });
      if (after) {
        blocks.push({ kind: "paragraph", text: after });
      }
      continue;
    }

    if (options.parseMarkdownHeadings) {
      const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
      if (headingMatch) {
        flushList();
        const level = headingMatch[1].length as 1 | 2 | 3;
        blocks.push({ kind: "heading", level, text: headingMatch[2].trim() });
        continue;
      }
    }

    const listMatch = /^[-*]\s+(.+)$/.exec(line);
    if (listMatch) {
      listBuffer.push(listMatch[1].trim());
      continue;
    }

    flushList();
    if (options.highlightSteps && STEP_LINE_REGEX.test(line)) {
      blocks.push({ kind: "step", text: line });
    } else {
      blocks.push({ kind: "paragraph", text: line });
    }
  }

  flushList();
  return blocks;
}

function renderCaaBoxHtml(label: string): string {
  const escapedLabel = escapeHtml(label);
  return [
    `<div class="caa-box" role="figure" aria-label="Espaço para figura: ${escapedLabel}">`,
    `  <svg class="caa-icon" width="44" height="44" viewBox="0 0 48 48" aria-hidden="true" focusable="false">`,
    `    <rect x="4" y="8" width="40" height="32" rx="3" fill="#FFFFFF" stroke="#000000" stroke-width="2.5" />`,
    `    <circle cx="16" cy="19" r="3.5" fill="none" stroke="#000000" stroke-width="2" />`,
    `    <polyline points="8,36 19,25 27,32 34,23 41,36" fill="none" stroke="#000000" stroke-width="2.2" stroke-linejoin="round" />`,
    `  </svg>`,
    `  <div class="caa-caption"><strong>Espaço para figura:</strong> ${escapedLabel}</div>`,
    `</div>`,
  ].join("\n");
}

function renderBlocksHtml(blocks: DocBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.kind) {
        case "heading": {
          const tag = `h${block.level}`;
          return `<${tag}>${renderInlineHtml(block.text)}</${tag}>`;
        }
        case "step":
          return `<div class="step-card"><p>${renderInlineHtml(block.text)}</p></div>`;
        case "list":
          return `<ul>${block.items.map((item) => `<li>${renderInlineHtml(item)}</li>`).join("")}</ul>`;
        case "caa":
          return renderCaaBoxHtml(block.label);
        case "paragraph":
        default:
          return `<p>${renderInlineHtml(block.text)}</p>`;
      }
    })
    .join("\n");
}

function wrapHtmlDocument(
  title: string,
  baseAcess: PreferenciasAcessibilidade,
  bodyContent: string
): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 20pt;
      background-color: #FFFFFF;
      color: #000000;
      font-family: Arial, Verdana, Tahoma, sans-serif;
      font-size: ${baseAcess.tamanho_fonte}pt;
      line-height: ${baseAcess.entrelinha};
      text-align: left;
    }
    h1, h2, h3, h4, p, li, div, section, article, td, th {
      text-align: left;
      color: #000000;
    }
    h1 {
      font-size: 1.35em;
      margin: 0 0 10pt 0;
      border-bottom: 2px solid #000000;
      padding-bottom: 6pt;
    }
    h2 {
      font-size: 1.2em;
      margin: 14pt 0 8pt 0;
    }
    h3 {
      font-size: 1.05em;
      margin: 12pt 0 6pt 0;
    }
    p {
      margin: 0 0 10pt 0;
    }
    ul {
      margin: 6pt 0 12pt 0;
      padding-left: 20pt;
    }
    li {
      margin-bottom: 6pt;
    }
    .page-break {
      break-before: page;
      page-break-before: always;
    }
    .card, .step-card, .report-block, .dua-layer {
      border: 1.5px solid #000000;
      background-color: #FFFFFF;
      padding: 10pt 12pt;
      margin: 10pt 0;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .mandatory-header {
      border: 2px solid #000000;
      background-color: #FFFFFF;
      color: #000000;
      padding: 10pt 12pt;
      margin-bottom: 14pt;
      font-weight: bold;
    }
    .caa-box {
      border: 2px solid #000000;
      background-color: #FFFFFF;
      padding: 12pt;
      margin: 12pt 0;
      display: flex;
      align-items: center;
      gap: 12pt;
      min-height: 64pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .caa-icon {
      flex-shrink: 0;
    }
    .caa-caption {
      font-size: 1em;
    }
    .meta-line {
      margin: 4pt 0;
    }
    table.report-table {
      width: 100%;
      border-collapse: collapse;
      margin: 10pt 0;
    }
    table.report-table th,
    table.report-table td {
      border: 1px solid #000000;
      padding: 6pt 8pt;
      text-align: left;
      background-color: #FFFFFF;
    }
    @media print {
      @page {
        margin: 1.5cm;
      }
      body {
        padding: 0;
        background-color: #FFFFFF;
        color: #000000;
      }
      .page-break {
        break-before: page;
        page-break-before: always;
      }
    }
  </style>
</head>
<body>
${bodyContent}
</body>
</html>
`;
}

function makeDocxRuns(
  text: string,
  fontPt: number,
  forceBold = false
): TextRun[] {
  const size = toHalfPoints(fontPt);
  return parseInlineSpans(text).map(
    (span) =>
      new TextRun({
        text: span.text,
        bold: forceBold || span.bold,
        font: "Arial",
        size,
        color: "000000",
      })
  );
}

function makeDocxParagraph(
  text: string,
  acess: PreferenciasAcessibilidade,
  options?: {
    bold?: boolean;
    sizePt?: number;
    heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
    pageBreakBefore?: boolean;
    bullet?: boolean;
    spaceAfter?: number;
  }
): Paragraph {
  const fontPt = options?.sizePt ?? acess.tamanho_fonte;
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    heading: options?.heading,
    pageBreakBefore: options?.pageBreakBefore,
    bullet: options?.bullet ? { level: 0 } : undefined,
    spacing: {
      line: toDocxLineSpacing(acess.entrelinha),
      after: options?.spaceAfter ?? 140,
    },
    children: makeDocxRuns(text, fontPt, options?.bold ?? false),
  });
}

function makeDocxBoxTable(
  children: Paragraph[]
): Table {
  const border = {
    style: BorderStyle.SINGLE,
    size: 12,
    color: "000000",
  };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: {
              fill: "FFFFFF",
              type: ShadingType.CLEAR,
            },
            borders: {
              top: border,
              bottom: border,
              left: border,
              right: border,
            },
            margins: {
              top: 160,
              bottom: 160,
              left: 200,
              right: 200,
            },
            children,
          }),
        ],
      }),
    ],
  });
}

function renderBlocksDocx(
  blocks: DocBlock[],
  acess: PreferenciasAcessibilidade
): Array<Paragraph | Table> {
  const elements: Array<Paragraph | Table> = [];

  for (const block of blocks) {
    switch (block.kind) {
      case "heading": {
        const headingMap = {
          1: { level: HeadingLevel.HEADING_1, sizePt: Math.min(22, acess.tamanho_fonte + 4) },
          2: { level: HeadingLevel.HEADING_2, sizePt: Math.min(20, acess.tamanho_fonte + 2) },
          3: { level: HeadingLevel.HEADING_3, sizePt: acess.tamanho_fonte + 1 },
        };
        const cfg = headingMap[block.level];
        elements.push(
          makeDocxParagraph(block.text, acess, {
            bold: true,
            sizePt: cfg.sizePt,
            heading: cfg.level,
            spaceAfter: 160,
          })
        );
        break;
      }
      case "step":
        elements.push(
          makeDocxBoxTable([
            makeDocxParagraph(block.text, acess, { spaceAfter: 40 }),
          ])
        );
        elements.push(makeDocxParagraph("", acess, { spaceAfter: 80 }));
        break;
      case "list":
        for (const item of block.items) {
          elements.push(makeDocxParagraph(item, acess, { bullet: true, spaceAfter: 100 }));
        }
        break;
      case "caa":
        elements.push(
          makeDocxBoxTable([
            makeDocxParagraph(`[Espaço para figura: ${block.label}]`, acess, {
              bold: true,
              spaceAfter: 40,
            }),
            makeDocxParagraph("Área reservada para apoio visual ou pictograma CAA.", acess, {
              spaceAfter: 20,
            }),
          ])
        );
        elements.push(makeDocxParagraph("", acess, { spaceAfter: 80 }));
        break;
      case "paragraph":
      default:
        elements.push(makeDocxParagraph(block.text, acess));
        break;
    }
  }

  return elements;
}

function createDocxDocument(
  title: string,
  baseAcess: PreferenciasAcessibilidade,
  children: Array<Paragraph | Table>
): Document {
  return new Document({
    title,
    styles: {
      default: {
        document: {
          run: {
            font: "Arial",
            size: toHalfPoints(baseAcess.tamanho_fonte),
            color: "000000",
          },
          paragraph: {
            alignment: AlignmentType.LEFT,
            spacing: {
              line: toDocxLineSpacing(baseAcess.entrelinha),
              after: 140,
            },
          },
        },
      },
    },
    sections: [
      {
        children,
      },
    ],
  });
}

function formatParadigmas(paradigmas: ParadigmaPedagogico[]): string {
  return paradigmas.map((p) => PARADIGMA_LABELS[p] ?? p).join(", ");
}

function validateAtividadeExportLgpd(
  atividade: AtividadeAdaptada,
  perfil: PerfilEstudante | undefined,
  confirmado: boolean | undefined
): ResultadoLgpd {
  const camposLivres: Record<string, string | undefined> = {
    titulo: atividade.titulo,
    objetivo_essencial: atividade.objetivo_essencial,
    conteudo_atividade: atividade.conteudo_atividade,
    camada_dua_turma: atividade.camada_dua_turma,
    roteiro_apresentacao: atividade.roteiro_aplicacao.apresentacao,
  };
  collectListFields(camposLivres, "recursos_validados", atividade.recursos_validados);
  collectListFields(
    camposLivres,
    "mediacao_gradual",
    atividade.roteiro_aplicacao.mediacao_gradual
  );
  collectListFields(
    camposLivres,
    "respostas_alternativas",
    atividade.roteiro_aplicacao.respostas_alternativas
  );
  collectListFields(
    camposLivres,
    "sinais_atencao",
    atividade.roteiro_aplicacao.sinais_atencao
  );
  collectListFields(
    camposLivres,
    "ajustes_rapidos",
    atividade.roteiro_aplicacao.ajustes_rapidos
  );

  if (perfil) {
    camposLivres.perfil_etapa = perfil.etapa;
  }

  return validarLgpd({
    camposIdentificadores: {
      id_perfil: atividade.id_perfil,
      id_turma: atividade.id_turma,
    },
    camposLivres,
    confirmarSemDadosPessoais: confirmado,
  });
}

function validateRelatorioLgpd(
  input: ExportarRelatorioAcompanhamentoInput,
  confirmado: boolean | undefined
): ResultadoLgpd {
  const camposLivres: Record<string, string | undefined> = {
    etapa: input.perfil.etapa,
    periodo: input.periodo,
    observacoes_docente: input.observacoes_docente,
    aviso_etico: input.analise.aviso_etico,
  };
  collectListFields(camposLivres, "potencialidades", input.perfil.potencialidades);
  collectListFields(camposLivres, "barreiras", input.perfil.barreiras);
  collectListFields(camposLivres, "comunicacao", input.perfil.comunicacao);
  collectListFields(camposLivres, "metas_pei", input.perfil.metas_pei);
  collectListFields(
    camposLivres,
    "analise_barreiras",
    input.analise.barreiras_recorrentes
  );
  collectListFields(
    camposLivres,
    "analise_recursos",
    input.analise.recursos_mais_efetivos
  );

  return validarLgpd({
    camposIdentificadores: {
      id_perfil: input.perfil.id_perfil,
      analise_id_perfil: input.analise.id_perfil,
    },
    camposLivres,
    confirmarSemDadosPessoais: confirmado,
  });
}

/**
 * Exports accessible print-ready HTML and editable DOCX files for adapted
 * activities (Caderno da Turma), PEI/PAEE monitoring drafts, and markdown guides.
 */
export class AccessibleDocExporter {
  constructor(private readonly repo: InclusaoRepository) {}

  private resolveSafeExportPath(nomeBase: string, ext: ".html" | ".docx"): string {
    const exportDir = path.resolve(this.repo.exportacoesDir);
    const target = path.resolve(exportDir, `${nomeBase}${ext}`);
    if (path.dirname(target) !== exportDir) {
      throw new Error(`Caminho de exportação inválido: "${nomeBase}"`);
    }
    return target;
  }

  private async writeFiles(
    nomeBase: string,
    formato: FormatoExportacao,
    buildHtml: () => string,
    buildDocx: () => Document
  ): Promise<string[]> {
    await this.repo.ensureDirs();
    const arquivos: string[] = [];

    if (formato === "html_impressao" || formato === "ambos") {
      const htmlPath = this.resolveSafeExportPath(nomeBase, ".html");
      await fs.writeFile(htmlPath, buildHtml(), "utf8");
      arquivos.push(htmlPath);
    }

    if (formato === "docx" || formato === "ambos") {
      const docxPath = this.resolveSafeExportPath(nomeBase, ".docx");
      const buffer = await Packer.toBuffer(buildDocx());
      await fs.writeFile(docxPath, buffer);
      arquivos.push(docxPath);
    }

    return arquivos;
  }

  async exportarAtividades(
    params: ExportarAtividadesInput
  ): Promise<ExportarResultado> {
    if (params.atividades.length === 0) {
      throw new Error("Informe ao menos uma atividade para exportar.");
    }

    const confirmado = resolveConfirmacao(params);
    const lgpdResults = params.atividades.map((atividade) =>
      validateAtividadeExportLgpd(
        atividade,
        params.perfisPorId[atividade.id_perfil],
        confirmado
      )
    );

    if (params.camada_dua_turma) {
      lgpdResults.push(
        validarLgpd({
          camposLivres: { camada_dua_turma: params.camada_dua_turma },
          confirmarSemDadosPessoais: confirmado,
        })
      );
    }

    if (lgpdResults.some((res) => !res.permitido)) {
      return {
        ok: false,
        lgpd: mergeLgpdFailures(lgpdResults),
      };
    }

    const nomeBase = sanitizeNomeBase(params.nome_base, "caderno-atividades");
    const defaultAcess = normalizeAcessibilidade(
      params.perfisPorId[params.atividades[0].id_perfil]?.acessibilidade
    );

    const arquivos = await this.writeFiles(
      nomeBase,
      params.formato,
      () => this.buildAtividadesHtml(params, defaultAcess),
      () => this.buildAtividadesDocx(params, defaultAcess)
    );

    return { ok: true, arquivos };
  }

  private buildAtividadesHtml(
    params: ExportarAtividadesInput,
    baseAcess: PreferenciasAcessibilidade
  ): string {
    const sections: string[] = [];

    if (params.camada_dua_turma?.trim()) {
      sections.push(
        [
          `<section class="dua-layer">`,
          `  <h1>Caderno da Turma — Camada DUA Coletiva</h1>`,
          renderBlocksHtml(
            parseContentBlocks(params.camada_dua_turma, {
              parseMarkdownHeadings: false,
              highlightSteps: false,
            })
          ),
          `</section>`,
        ].join("\n")
      );
    }

    params.atividades.forEach((atividade, index) => {
      const perfil = params.perfisPorId[atividade.id_perfil];
      const acess = normalizeAcessibilidade(perfil?.acessibilidade);
      const needsBreakBeforeActivity =
        Boolean(params.camada_dua_turma?.trim()) || index > 0;
      const activityClass = needsBreakBeforeActivity
        ? "student-activity page-break"
        : "student-activity";

      const contentBlocks = parseContentBlocks(atividade.conteudo_atividade, {
        parseMarkdownHeadings: true,
        highlightSteps: true,
      });

      const roteiro = atividade.roteiro_aplicacao;
      const recursos = atividade.recursos_validados ?? [];
      const studentSection = [
        `<section class="${activityClass}" style="font-size: ${acess.tamanho_fonte}pt; line-height: ${acess.entrelinha};">`,
        `  <h1>${escapeHtml(atividade.titulo)}</h1>`,
        `  <div class="card">`,
        `    <p class="meta-line"><strong>Estudante:</strong> ${escapeHtml(atividade.id_perfil)}</p>`,
        `    <p class="meta-line"><strong>Objetivo essencial:</strong> ${escapeHtml(atividade.objetivo_essencial)}</p>`,
        `    <p class="meta-line"><strong>Recursos previstos:</strong> ${escapeHtml(recursos.join(", ") || "Materiais da sala")}</p>`,
        `  </div>`,
        renderBlocksHtml(contentBlocks),
        `</section>`,
      ].join("\n");

      const roteiroParts: string[] = [
        `<section class="roteiro-aplicacao page-break" style="font-size: ${acess.tamanho_fonte}pt; line-height: ${acess.entrelinha};">`,
        `  <h2>Roteiro de Aplicação Docente — ${escapeHtml(atividade.id_perfil)}</h2>`,
        `  <p><strong>Atividade:</strong> ${escapeHtml(atividade.titulo)} (${escapeHtml(atividade.id_atividade)})</p>`,
        `  <p><strong>Abordagens:</strong> ${escapeHtml(formatParadigmas(atividade.paradigmas))}</p>`,
        `  <div class="card">`,
        `    <p><strong>Apresentação:</strong> ${renderInlineHtml(roteiro.apresentacao)}</p>`,
      ];

      const roteiroLists: Array<[string, string[] | undefined]> = [
        ["Mediação gradual", roteiro.mediacao_gradual],
        ["Respostas alternativas", roteiro.respostas_alternativas],
        ["Sinais de atenção", roteiro.sinais_atencao],
        ["Ajustes rápidos", roteiro.ajustes_rapidos],
      ];
      for (const [label, items] of roteiroLists) {
        if (!items || items.length === 0) continue;
        roteiroParts.push(
          `    <p><strong>${label}:</strong></p>`,
          `    <ul>${items.map((item) => `<li>${renderInlineHtml(item)}</li>`).join("")}</ul>`
        );
      }

      roteiroParts.push(`  </div>`, `</section>`);
      sections.push(studentSection, roteiroParts.join("\n"));
    });

    return wrapHtmlDocument("Caderno de Atividades Adaptadas", baseAcess, sections.join("\n"));
  }

  private buildAtividadesDocx(
    params: ExportarAtividadesInput,
    baseAcess: PreferenciasAcessibilidade
  ): Document {
    const children: Array<Paragraph | Table> = [];

    if (params.camada_dua_turma?.trim()) {
      children.push(
        makeDocxParagraph("Caderno da Turma — Camada DUA Coletiva", baseAcess, {
          bold: true,
          sizePt: Math.min(22, baseAcess.tamanho_fonte + 4),
          heading: HeadingLevel.HEADING_1,
        })
      );
      children.push(
        ...renderBlocksDocx(
          parseContentBlocks(params.camada_dua_turma, {
            parseMarkdownHeadings: false,
            highlightSteps: false,
          }),
          baseAcess
        )
      );
    }

    params.atividades.forEach((atividade, index) => {
      const perfil = params.perfisPorId[atividade.id_perfil];
      const acess = normalizeAcessibilidade(perfil?.acessibilidade);
      const needsBreakBeforeActivity =
        Boolean(params.camada_dua_turma?.trim()) || index > 0;

      children.push(
        makeDocxParagraph(atividade.titulo, acess, {
          bold: true,
          sizePt: Math.min(22, acess.tamanho_fonte + 4),
          heading: HeadingLevel.HEADING_1,
          pageBreakBefore: needsBreakBeforeActivity,
        })
      );
      children.push(
        makeDocxParagraph(`Estudante: ${atividade.id_perfil}`, acess, { bold: true })
      );
      children.push(
        makeDocxParagraph(`Objetivo essencial: ${atividade.objetivo_essencial}`, acess)
      );
      children.push(
        makeDocxParagraph(
          `Recursos previstos: ${(atividade.recursos_validados ?? []).join(", ") || "Materiais da sala"}`,
          acess
        )
      );

      const contentBlocks = parseContentBlocks(atividade.conteudo_atividade, {
        parseMarkdownHeadings: true,
        highlightSteps: true,
      });
      children.push(...renderBlocksDocx(contentBlocks, acess));

      // Teacher Roteiro de Aplicação on a dedicated page
      const roteiro = atividade.roteiro_aplicacao;
      children.push(
        makeDocxParagraph(
          `Roteiro de Aplicação Docente — ${atividade.id_perfil}`,
          acess,
          {
            bold: true,
            sizePt: Math.min(20, acess.tamanho_fonte + 2),
            heading: HeadingLevel.HEADING_2,
            pageBreakBefore: true,
          }
        )
      );
      children.push(
        makeDocxParagraph(
          `Atividade: ${atividade.titulo} (${atividade.id_atividade})`,
          acess
        )
      );
      children.push(
        makeDocxParagraph(
          `Abordagens: ${formatParadigmas(atividade.paradigmas)}`,
          acess
        )
      );
      children.push(
        makeDocxParagraph(`Apresentação: ${roteiro.apresentacao}`, acess)
      );

      const roteiroLists: Array<[string, string[] | undefined]> = [
        ["Mediação gradual", roteiro.mediacao_gradual],
        ["Respostas alternativas", roteiro.respostas_alternativas],
        ["Sinais de atenção", roteiro.sinais_atencao],
        ["Ajustes rápidos", roteiro.ajustes_rapidos],
      ];
      for (const [label, items] of roteiroLists) {
        if (!items || items.length === 0) continue;
        children.push(makeDocxParagraph(`${label}:`, acess, { bold: true, spaceAfter: 80 }));
        for (const item of items) {
          children.push(makeDocxParagraph(item, acess, { bullet: true, spaceAfter: 80 }));
        }
      }
    });

    return createDocxDocument("Caderno de Atividades Adaptadas", baseAcess, children);
  }

  async exportarRelatorioAcompanhamento(
    params: ExportarRelatorioAcompanhamentoInput
  ): Promise<ExportarResultado> {
    const confirmado = resolveConfirmacao(params);
    const lgpd = validateRelatorioLgpd(params, confirmado);

    if (!lgpd.permitido) {
      return { ok: false, lgpd };
    }

    const defaultName = sanitizeNomeBase(
      `relatorio-${params.perfil.id_perfil}-${params.periodo}`,
      "relatorio-acompanhamento"
    );
    const nomeBase = sanitizeNomeBase(params.nome_base, defaultName);
    const acess = normalizeAcessibilidade(params.perfil.acessibilidade);

    const arquivos = await this.writeFiles(
      nomeBase,
      params.formato,
      () => this.buildRelatorioHtml(params, acess),
      () => this.buildRelatorioDocx(params, acess)
    );

    return { ok: true, arquivos };
  }

  private buildRelatorioHtml(
    params: ExportarRelatorioAcompanhamentoInput,
    acess: PreferenciasAcessibilidade
  ): string {
    const { perfil, analise, periodo, observacoes_docente } = params;
    const avisoEtico = analise.aviso_etico || AVISO_ETICO_PADRAO;

    const paradigmas = analise.por_paradigma ?? [];
    const paradigmasRows = paradigmas
      .map(
        (p) => `<tr>
          <td>${escapeHtml(PARADIGMA_LABELS[p.paradigma] ?? p.paradigma)}</td>
          <td>${p.total_aplicacoes}${p.evidencia_inicial ? " (evidência inicial)" : ""}</td>
          <td>${p.media_autonomia}</td>
          <td>${p.media_engajamento}</td>
          <td>${p.media_alcance}</td>
          <td>${escapeHtml(TENDENCIA_LABELS[p.tendencia_autonomia] ?? p.tendencia_autonomia)}</td>
        </tr>`
      )
      .join("\n");

    const parts: string[] = [
      `<div class="mandatory-header">${escapeHtml(CABECALHO_VALIDACAO_DOCENTE)}</div>`,
      `<h1>Rascunho de Acompanhamento Pedagógico (PEI / PAEE)</h1>`,
      `<div class="report-block">`,
      `  <p class="meta-line"><strong>Identificador do perfil:</strong> ${escapeHtml(perfil.id_perfil)}</p>`,
      `  <p class="meta-line"><strong>Etapa:</strong> ${escapeHtml(perfil.etapa)}</p>`,
      `  <p class="meta-line"><strong>Período:</strong> ${escapeHtml(periodo)}</p>`,
      `  <p class="meta-line"><strong>Total de registros analisados:</strong> ${analise.total_registros}</p>`,
      `</div>`,
      `<div class="report-block">`,
      `  <h2>Síntese do Perfil Pedagógico</h2>`,
      `  <p><strong>Potencialidades:</strong> ${escapeHtml((perfil.potencialidades ?? []).join(", ") || "Não informado")}</p>`,
      `  <p><strong>Barreiras identificadas:</strong> ${escapeHtml((perfil.barreiras ?? []).join(", ") || "Não informado")}</p>`,
      `  <p><strong>Comunicação:</strong> ${escapeHtml((perfil.comunicacao ?? []).join(", ") || "Não informado")}</p>`,
      `  <p><strong>Metas do PEI:</strong> ${escapeHtml((perfil.metas_pei ?? []).join("; ") || "Não informado")}</p>`,
      `</div>`,
      `<div class="report-block">`,
      `  <h2>Efetividade das Abordagens e Mediações</h2>`,
      paradigmas.length > 0
        ? `<table class="report-table">
            <thead>
              <tr>
                <th>Abordagem</th>
                <th>Aplicações</th>
                <th>Autonomia</th>
                <th>Engajamento</th>
                <th>Alcance</th>
                <th>Tendência</th>
              </tr>
            </thead>
            <tbody>${paradigmasRows}</tbody>
          </table>`
        : `<p>Ainda não há registros consolidados por abordagem pedagógica neste período.</p>`,
      `  <p><strong>Barreiras recorrentes:</strong> ${escapeHtml((analise.barreiras_recorrentes ?? []).join(", ") || "Nenhuma recorrente")}</p>`,
      `  <p><strong>Recursos mais efetivos:</strong> ${escapeHtml((analise.recursos_mais_efetivos ?? []).join(", ") || "Em observação")}</p>`,
      `</div>`,
    ];

    if (observacoes_docente?.trim()) {
      parts.push(
        `<div class="report-block">`,
        `  <h2>Observações Docentes</h2>`,
        renderBlocksHtml(
          parseContentBlocks(observacoes_docente, {
            parseMarkdownHeadings: false,
            highlightSteps: false,
          })
        ),
        `</div>`
      );
    }

    parts.push(
      `<div class="report-block">`,
      `  <p><strong>Nota ética e normativa:</strong> ${escapeHtml(avisoEtico)}</p>`,
      `</div>`
    );

    return wrapHtmlDocument(
      `Relatório de Acompanhamento — ${perfil.id_perfil}`,
      acess,
      parts.join("\n")
    );
  }

  private buildRelatorioDocx(
    params: ExportarRelatorioAcompanhamentoInput,
    acess: PreferenciasAcessibilidade
  ): Document {
    const { perfil, analise, periodo, observacoes_docente } = params;
    const avisoEtico = analise.aviso_etico || AVISO_ETICO_PADRAO;

    const children: Array<Paragraph | Table> = [
      makeDocxBoxTable([
        makeDocxParagraph(CABECALHO_VALIDACAO_DOCENTE, acess, {
          bold: true,
          spaceAfter: 20,
        }),
      ]),
      makeDocxParagraph("", acess, { spaceAfter: 80 }),
      makeDocxParagraph("Rascunho de Acompanhamento Pedagógico (PEI / PAEE)", acess, {
        bold: true,
        sizePt: Math.min(22, acess.tamanho_fonte + 4),
        heading: HeadingLevel.HEADING_1,
      }),
      makeDocxParagraph(`Identificador do perfil: ${perfil.id_perfil}`, acess, {
        bold: true,
      }),
      makeDocxParagraph(`Etapa: ${perfil.etapa}`, acess),
      makeDocxParagraph(`Período: ${periodo}`, acess),
      makeDocxParagraph(
        `Total de registros analisados: ${analise.total_registros}`,
        acess
      ),
      makeDocxParagraph("Síntese do Perfil Pedagógico", acess, {
        bold: true,
        sizePt: Math.min(20, acess.tamanho_fonte + 2),
        heading: HeadingLevel.HEADING_2,
      }),
      makeDocxParagraph(
        `Potencialidades: ${(perfil.potencialidades ?? []).join(", ") || "Não informado"}`,
        acess
      ),
      makeDocxParagraph(
        `Barreiras identificadas: ${(perfil.barreiras ?? []).join(", ") || "Não informado"}`,
        acess
      ),
      makeDocxParagraph(
        `Comunicação: ${(perfil.comunicacao ?? []).join(", ") || "Não informado"}`,
        acess
      ),
      makeDocxParagraph(
        `Metas do PEI: ${(perfil.metas_pei ?? []).join("; ") || "Não informado"}`,
        acess
      ),
      makeDocxParagraph("Efetividade das Abordagens e Mediações", acess, {
        bold: true,
        sizePt: Math.min(20, acess.tamanho_fonte + 2),
        heading: HeadingLevel.HEADING_2,
      }),
    ];

    const paradigmas = analise.por_paradigma ?? [];
    if (paradigmas.length > 0) {
      for (const p of paradigmas) {
        const label = PARADIGMA_LABELS[p.paradigma] ?? p.paradigma;
        const tendencia =
          TENDENCIA_LABELS[p.tendencia_autonomia] ?? p.tendencia_autonomia;
        const inicial = p.evidencia_inicial ? " (evidência inicial)" : "";
        children.push(
          makeDocxParagraph(
            `${label} — Aplicações: ${p.total_aplicacoes}${inicial} | Autonomia: ${p.media_autonomia} | Engajamento: ${p.media_engajamento} | Alcance: ${p.media_alcance} | Tendência: ${tendencia}`,
            acess,
            { bullet: true }
          )
        );
      }
    } else {
      children.push(
        makeDocxParagraph(
          "Ainda não há registros consolidados por abordagem pedagógica neste período.",
          acess
        )
      );
    }

    children.push(
      makeDocxParagraph(
        `Barreiras recorrentes: ${(analise.barreiras_recorrentes ?? []).join(", ") || "Nenhuma recorrente"}`,
        acess
      ),
      makeDocxParagraph(
        `Recursos mais efetivos: ${(analise.recursos_mais_efetivos ?? []).join(", ") || "Em observação"}`,
        acess
      )
    );

    if (observacoes_docente?.trim()) {
      children.push(
        makeDocxParagraph("Observações Docentes", acess, {
          bold: true,
          sizePt: Math.min(20, acess.tamanho_fonte + 2),
          heading: HeadingLevel.HEADING_2,
        })
      );
      children.push(
        ...renderBlocksDocx(
          parseContentBlocks(observacoes_docente, {
            parseMarkdownHeadings: false,
            highlightSteps: false,
          }),
          acess
        )
      );
    }

    children.push(
      makeDocxParagraph(`Nota ética e normativa: ${avisoEtico}`, acess, {
        bold: true,
      })
    );

    return createDocxDocument(
      `Relatório de Acompanhamento — ${perfil.id_perfil}`,
      acess,
      children
    );
  }

  private async writeGuiaMarkdownFiles(
    titulo: string,
    conteudoMarkdown: string,
    formato: FormatoExportacao,
    nomeBaseInput: string | undefined,
    fallbackName: string
  ): Promise<string[]> {
    const nomeBase = sanitizeNomeBase(nomeBaseInput, fallbackName);
    const acess = DEFAULT_ACESSIBILIDADE;
    const blocks = parseContentBlocks(conteudoMarkdown, {
      parseMarkdownHeadings: true,
      highlightSteps: false,
    });

    return this.writeFiles(
      nomeBase,
      formato,
      () =>
        wrapHtmlDocument(
          titulo,
          acess,
          `<h1>${escapeHtml(titulo)}</h1>\n${renderBlocksHtml(blocks)}`
        ),
      () =>
        createDocxDocument(titulo, acess, [
          makeDocxParagraph(titulo, acess, {
            bold: true,
            sizePt: Math.min(22, acess.tamanho_fonte + 4),
            heading: HeadingLevel.HEADING_1,
          }),
          ...renderBlocksDocx(blocks, acess),
        ])
    );
  }

  async exportarGuiaMarkdown(
    params: ExportarGuiaMarkdownInput
  ): Promise<ExportarResultado> {
    const lgpd = validarLgpd({
      camposIdentificadores: {
        nome_base: params.nome_base,
      },
      camposLivres: {
        titulo: params.titulo,
        conteudo_markdown: params.conteudo_markdown,
      },
      confirmarSemDadosPessoais:
        params.confirmar_sem_dados_pessoais ??
        params.confirmarSemDadosPessoais ??
        true,
    });

    if (!lgpd.permitido) {
      return { ok: false, lgpd };
    }

    const arquivos = await this.writeGuiaMarkdownFiles(
      params.titulo,
      params.conteudo_markdown,
      params.formato,
      params.nome_base,
      "guia-pedagogico"
    );

    return { ok: true, arquivos };
  }

  /**
   * Exports a verified built-in guide loaded directly from ContentRegistry,
   * avoiding caller-supplied markdown bypass while validating nome_base via LGPD.
   */
  async exportarGuiaSistema(
    params: ExportarGuiaSistemaInput
  ): Promise<ExportarResultado> {
    const nomeCheck = validarLgpd({
      camposIdentificadores: {
        nome_base: params.nome_base,
      },
      camposLivres: params.nome_base
        ? { nome_base: params.nome_base }
        : undefined,
      confirmarSemDadosPessoais: resolveConfirmacao(params) ?? false,
    });
    const tituloCheck = validarLgpd({
      camposLivres: {
        titulo: params.titulo,
      },
      confirmarSemDadosPessoais: true,
    });

    if (!nomeCheck.permitido || !tituloCheck.permitido) {
      const failures = [nomeCheck, tituloCheck].filter((r) => !r.permitido);
      return {
        ok: false,
        lgpd: failures.length === 1 ? failures[0] : mergeLgpdFailures(failures),
      };
    }

    const contentRegistry = params.registry ?? new ContentRegistry();
    const conteudoMarkdown = contentRegistry.getDoc(params.slug);

    const arquivos = await this.writeGuiaMarkdownFiles(
      params.titulo,
      conteudoMarkdown,
      params.formato,
      params.nome_base ?? params.slug,
      params.slug
    );

    return { ok: true, arquivos };
  }
}
