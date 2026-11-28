import { validarLgpd } from "../domain/lgpd.js";
import {
  SCHEMA_VERSION,
  type BauPedagogico,
  type ResultadoLgpd,
  type TipoImpressao,
} from "../domain/types.js";
import {
  isSafeStorageId,
  type InclusaoRepository,
} from "../storage/repository.js";

export const KIT_MINIMO_PADRAO: BauPedagogico = {
  schema_version: SCHEMA_VERSION,
  id_bau: "kit-minimo-padrao",
  nome: "Kit Mínimo Padrão",
  materiais: ["quadro", "giz/pincel", "caderno", "lápis grafite", "borracha"],
  impressao: "sem_impressora",
  tecnologia: [],
  ta_srm: [],
  historico: [],
};

export interface AtualizarBauInput {
  id_bau?: string;
  nome?: string;
  impressao?: TipoImpressao;
  adicionar_materiais?: string[];
  remover_materiais?: string[];
  adicionar_tecnologia?: string[];
  remover_tecnologia?: string[];
  adicionar_ta_srm?: string[];
  remover_ta_srm?: string[];
  definir_como_padrao?: boolean;
  confirmarSemDadosPessoais?: boolean;
}

export interface ListaBausResumo {
  bau_padrao_id: string | null;
  baus: Array<{
    id_bau: string;
    nome: string;
    padrao: boolean;
    total_itens: number;
    impressao: TipoImpressao;
  }>;
}

export interface BauObtido {
  bau: BauPedagogico;
  origem: "cadastrado" | "padrao" | "kit_minimo";
  aviso?: string;
}

export interface ResultadoAtualizarBau {
  ok: boolean;
  bau?: BauPedagogico;
  lgpd?: ResultadoLgpd;
}

export interface ValidacaoRecursosResultado {
  bau_utilizado: string;
  disponiveis: string[];
  faltantes: string[];
  restricoes: string[];
  sugestoes_substituicao: string[];
}

interface TechRule {
  aliases: string[];
  restricao: string;
  sugestao: string;
}

const TECH_RULES: TechRule[] = [
  {
    aliases: ["internet", "wifi", "wi-fi", "acesso a internet", "conexao"],
    restricao:
      "Sem acesso à internet cadastrado no baú; atividades online não estão disponíveis.",
    sugestao:
      "Substitua atividades dependentes de internet por materiais offline, cartazes ou manipuláveis do baú.",
  },
  {
    aliases: ["tablet", "ipad"],
    restricao:
      "Tablet não disponível no baú; recursos digitais móveis estão indisponíveis.",
    sugestao:
      "Substitua atividades em tablet por cartões visuais, pranchas físicas de CAA ou sequências manipuláveis.",
  },
  {
    aliases: ["computador", "notebook", "pc", "chromebook"],
    restricao:
      "Computador não disponível no baú; atividades digitais em estação estão indisponíveis.",
    sugestao:
      "Substitua atividades em computador por produções no caderno, quadro ou dinâmica guiada com apoio visual.",
  },
];

function cloneKitMinimo(): BauPedagogico {
  return {
    ...KIT_MINIMO_PADRAO,
    materiais: [...KIT_MINIMO_PADRAO.materiais],
    tecnologia: [...KIT_MINIMO_PADRAO.tecnologia],
    ta_srm: [...KIT_MINIMO_PADRAO.ta_srm],
    historico: [...KIT_MINIMO_PADRAO.historico],
  };
}

function slugifyId(nome: string, fallback = "bau-pedagogico"): string {
  const slug = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

function singularizarPalavraPt(palavra: string): string {
  if (palavra.length <= 3) return palavra;
  if (palavra === "lapis" || palavra === "onibus" || palavra === "atlas") {
    return palavra;
  }
  if (
    palavra.endsWith("oes") ||
    palavra.endsWith("aes") ||
    palavra.endsWith("aos")
  ) {
    return `${palavra.slice(0, -3)}ao`;
  }
  if (palavra.endsWith("ns") && palavra.length > 4) {
    return `${palavra.slice(0, -2)}m`;
  }
  if (/(?:res|zes|ses)$/.test(palavra) && palavra.length > 4) {
    return palavra.slice(0, -2);
  }
  if (palavra.endsWith("eis") && palavra.length > 4) {
    return `${palavra.slice(0, -3)}el`;
  }
  if (palavra.endsWith("is") && palavra.length > 4) {
    return `${palavra.slice(0, -2)}l`;
  }
  if (palavra.endsWith("s") && !palavra.endsWith("ss")) {
    return palavra.slice(0, -1);
  }
  return palavra;
}

/**
 * Normalizes accents, casing, whitespace, and basic Portuguese singular/plural
 * forms for consistent resource matching across Baú inventories.
 */
export function normalizarTermo(termo: string): string {
  const cleaned = termo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((token) => singularizarPalavraPt(token))
    .join(" ");
}

function applyItemUpdates(
  current: string[],
  toAdd?: string[],
  toRemove?: string[]
): string[] {
  const removeSet = new Set(
    (toRemove ?? []).map((item) => normalizarTermo(item)).filter(Boolean)
  );
  const result: string[] = [];
  const seen = new Set<string>();

  for (const item of current) {
    const trimmed = item.trim();
    const norm = normalizarTermo(trimmed);
    if (!norm || removeSet.has(norm) || seen.has(norm)) continue;
    seen.add(norm);
    result.push(trimmed);
  }

  for (const item of toAdd ?? []) {
    const trimmed = item.trim();
    const norm = normalizarTermo(trimmed);
    if (!norm || removeSet.has(norm) || seen.has(norm)) continue;
    seen.add(norm);
    result.push(trimmed);
  }

  return result;
}

function buildInventorySet(bau: BauPedagogico): Set<string> {
  const set = new Set<string>();
  const allItems = [...bau.materiais, ...bau.tecnologia, ...bau.ta_srm];
  for (const item of allItems) {
    const full = normalizarTermo(item);
    if (full) set.add(full);
    if (item.includes("/")) {
      for (const part of item.split("/")) {
        const normPart = normalizarTermo(part);
        if (normPart) set.add(normPart);
      }
    }
  }
  return set;
}

function classifyPrintRequest(
  norm: string
): "colorida" | "geral" | null {
  const mentionsPrint =
    /\b(?:impress\w*|imprimir|impressora|xerox|copia\s+impressa|folha\s+impressa|ficha\s+impressa)\b/.test(
      norm
    );
  if (!mentionsPrint) return null;

  const mentionsColor = /\bcolorid\w*\b|\bem\s+cor(?:es)?\b/.test(norm);
  return mentionsColor ? "colorida" : "geral";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesBoundary(haystackNorm: string, needleNorm: string): boolean {
  if (!haystackNorm || !needleNorm) return false;
  if (haystackNorm === needleNorm) return true;
  const pattern = new RegExp(
    `(?:^|[\\s,;/+])${escapeRegExp(needleNorm)}(?=$|[\\s,;/+])`
  );
  return pattern.test(haystackNorm);
}

function pushUnique(target: string[], message: string): void {
  if (!target.includes(message)) {
    target.push(message);
  }
}

/**
 * Manages multiple pedagogical resource chests (Baús), school/class resolution,
 * LGPD identifier checks, and resource availability validation.
 */
export class BausService {
  constructor(private readonly repo: InclusaoRepository) {}

  async listarBaus(): Promise<ListaBausResumo> {
    const [config, baus] = await Promise.all([
      this.repo.getConfig(),
      this.repo.listBaus(),
    ]);

    return {
      bau_padrao_id: config.bau_padrao_id,
      baus: baus.map((bau) => ({
        id_bau: bau.id_bau,
        nome: bau.nome,
        padrao: bau.id_bau === config.bau_padrao_id,
        total_itens:
          bau.materiais.length + bau.tecnologia.length + bau.ta_srm.length,
        impressao: bau.impressao,
      })),
    };
  }

  private async fallbackToDefaultOrKit(aviso?: string): Promise<BauObtido> {
    const config = await this.repo.getConfig();
    if (config.bau_padrao_id) {
      const padrao = await this.repo.getBau(config.bau_padrao_id);
      if (padrao) {
        return {
          bau: padrao,
          origem: "padrao",
          ...(aviso ? { aviso } : {}),
        };
      }
    }
    return {
      bau: cloneKitMinimo(),
      origem: "kit_minimo",
      ...(aviso ? { aviso } : {}),
    };
  }

  private async findByIdOrSlug<T>(
    rawId: string,
    fallbackSlug: string,
    getter: (id: string) => Promise<T | null>
  ): Promise<T | null> {
    const trimmed = rawId.trim();
    if (!trimmed) return null;

    const slug = slugifyId(trimmed, fallbackSlug);
    if (slug !== trimmed && isSafeStorageId(slug)) {
      const bySlug = await getter(slug);
      if (bySlug) return bySlug;
    }
    if (isSafeStorageId(trimmed)) {
      return getter(trimmed);
    }
    return null;
  }

  private findBauByIdOrSlug(idBau: string): Promise<BauPedagogico | null> {
    return this.findByIdOrSlug(idBau, "bau-pedagogico", (id) =>
      this.repo.getBau(id)
    );
  }

  private findTurmaByIdOrSlug(idTurma: string) {
    return this.findByIdOrSlug(idTurma, "turma", (id) =>
      this.repo.getTurma(id)
    );
  }

  async obterBau(params?: {
    id_bau?: string;
    id_turma?: string;
  }): Promise<BauObtido> {
    if (params?.id_bau) {
      const bau = await this.findBauByIdOrSlug(params.id_bau);
      if (bau) {
        return { bau, origem: "cadastrado" };
      }
      return this.fallbackToDefaultOrKit(
        `Baú "${params.id_bau}" não encontrado; utilizando alternativa disponível.`
      );
    }

    if (params?.id_turma) {
      const turma = await this.findTurmaByIdOrSlug(params.id_turma);
      if (!turma) {
        return this.fallbackToDefaultOrKit(
          `Turma "${params.id_turma}" não encontrada; utilizando baú padrão ou kit mínimo.`
        );
      }
      if (turma.id_bau) {
        const bauTurma = await this.findBauByIdOrSlug(turma.id_bau);
        if (bauTurma) {
          return { bau: bauTurma, origem: "cadastrado" };
        }
        return this.fallbackToDefaultOrKit(
          `Baú "${turma.id_bau}" vinculado à turma "${turma.nome}" não encontrado; utilizando alternativa disponível.`
        );
      }
    }

    return this.fallbackToDefaultOrKit();
  }

  private async resolveUniqueBauId(nome: string): Promise<string> {
    const base = slugifyId(nome);
    let candidate = base;
    let suffix = 2;
    while (await this.repo.getBau(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  async atualizarBau(params: AtualizarBauInput): Promise<ResultadoAtualizarBau> {
    const camposLivres: Record<string, string | undefined> = {};
    const addedLists = [
      ...(params.adicionar_materiais ?? []),
      ...(params.adicionar_tecnologia ?? []),
      ...(params.adicionar_ta_srm ?? []),
    ];
    addedLists.forEach((item, index) => {
      camposLivres[`item_${index}`] = item;
    });

    const lgpd = validarLgpd({
      camposIdentificadores: {
        id_bau: params.id_bau,
        nome: params.nome,
      },
      camposLivres,
      confirmarSemDadosPessoais: params.confirmarSemDadosPessoais,
    });

    if (!lgpd.permitido) {
      return { ok: false, lgpd };
    }

    const existing = params.id_bau
      ? await this.findBauByIdOrSlug(params.id_bau)
      : null;

    if (!existing && !params.nome?.trim()) {
      throw new Error(
        params.id_bau
          ? `Baú "${params.id_bau}" não encontrado e nenhum nome foi informado para criá-lo.`
          : "Informe um nome para criar um novo baú pedagógico."
      );
    }

    const idBau =
      existing?.id_bau ??
      (params.id_bau
        ? slugifyId(params.id_bau)
        : await this.resolveUniqueBauId(params.nome!));

    const now = new Date().toISOString();
    const acaoHistorico = existing
      ? `${now}: atualização de recursos/configuração`
      : `${now}: criação do baú`;

    const bauAtualizado: BauPedagogico = {
      schema_version: SCHEMA_VERSION,
      id_bau: idBau,
      nome: params.nome?.trim() || existing!.nome,
      materiais: applyItemUpdates(
        existing?.materiais ?? [],
        params.adicionar_materiais,
        params.remover_materiais
      ),
      impressao: params.impressao ?? existing?.impressao ?? "sem_impressora",
      tecnologia: applyItemUpdates(
        existing?.tecnologia ?? [],
        params.adicionar_tecnologia,
        params.remover_tecnologia
      ),
      ta_srm: applyItemUpdates(
        existing?.ta_srm ?? [],
        params.adicionar_ta_srm,
        params.remover_ta_srm
      ),
      historico: [...(existing?.historico ?? []), acaoHistorico],
      atualizado_em: now,
    };

    await this.repo.saveBau(bauAtualizado);

    const config = await this.repo.getConfig();
    if (config.bau_padrao_id === null || params.definir_como_padrao === true) {
      config.bau_padrao_id = bauAtualizado.id_bau;
      await this.repo.saveConfig(config);
    }

    return { ok: true, bau: bauAtualizado, lgpd };
  }

  async validarRecursos(params: {
    recursos: string[];
    id_bau?: string;
    id_turma?: string;
  }): Promise<ValidacaoRecursosResultado> {
    const { bau } = await this.obterBau({
      id_bau: params.id_bau,
      id_turma: params.id_turma,
    });

    const inventory = buildInventorySet(bau);
    const disponiveis: string[] = [];
    const faltantes: string[] = [];
    const restricoes: string[] = [];
    const sugestoes_substituicao: string[] = [];

    for (const recurso of params.recursos) {
      const trimmed = recurso.trim();
      if (!trimmed) continue;

      const norm = normalizarTermo(trimmed);
      const printType = classifyPrintRequest(norm);

      if (printType === "colorida") {
        if (bau.impressao === "sem_impressora") {
          faltantes.push(recurso);
          pushUnique(
            restricoes,
            "O baú selecionado não possui impressora (sem_impressora); impressão colorida indisponível."
          );
          pushUnique(
            sugestoes_substituicao,
            "Substitua impressão colorida por uso do quadro, cartazes manuscritos ou desenho manual com materiais disponíveis."
          );
        } else if (bau.impressao === "apenas_pb") {
          faltantes.push(recurso);
          pushUnique(
            restricoes,
            "O baú possui impressão apenas em preto e branco (apenas_pb); impressão colorida indisponível."
          );
          pushUnique(
            sugestoes_substituicao,
            "Adapte materiais coloridos para impressão em preto e branco com alto contraste, hachuras ou pintura manual."
          );
        } else if (bau.impressao === "colorida_limitada") {
          disponiveis.push(recurso);
          pushUnique(
            restricoes,
            "Impressão colorida limitada (colorida_limitada): reserve cores apenas para pistas visuais essenciais e use P&B no restante."
          );
        } else {
          disponiveis.push(recurso);
        }
        continue;
      }

      if (printType === "geral") {
        if (bau.impressao === "sem_impressora") {
          faltantes.push(recurso);
          pushUnique(
            restricoes,
            "O baú selecionado não possui impressora (sem_impressora); materiais impressos estão indisponíveis."
          );
          pushUnique(
            sugestoes_substituicao,
            "Substitua materiais impressos por registro no caderno, quadro ou cartões elaborados manualmente."
          );
        } else {
          disponiveis.push(recurso);
        }
        continue;
      }

      const matchingTechRules = TECH_RULES.filter((rule) =>
        rule.aliases.some((alias) =>
          matchesBoundary(norm, normalizarTermo(alias))
        )
      );

      if (matchingTechRules.length > 0) {
        const inventoryItems = Array.from(inventory);
        const missingRules = matchingTechRules.filter(
          (rule) =>
            !rule.aliases.some((alias) => {
              const normAlias = normalizarTermo(alias);
              return inventoryItems.some((inv) =>
                matchesBoundary(inv, normAlias)
              );
            })
        );

        if (missingRules.length === 0) {
          disponiveis.push(recurso);
        } else {
          faltantes.push(recurso);
          for (const rule of missingRules) {
            pushUnique(restricoes, rule.restricao);
            pushUnique(sugestoes_substituicao, rule.sugestao);
          }
        }
        continue;
      }

      if (inventory.has(norm)) {
        disponiveis.push(recurso);
      } else {
        faltantes.push(recurso);
        const exemplosDisponiveis = bau.materiais.slice(0, 4).join(", ");
        pushUnique(
          sugestoes_substituicao,
          exemplosDisponiveis
            ? `Recurso "${recurso}" ausente no baú; considere adaptar usando itens disponíveis (${exemplosDisponiveis}).`
            : `Recurso "${recurso}" ausente no baú; adapte a atividade para usar apenas o Kit Mínimo ou registro oral/visual.`
        );
      }
    }

    return {
      bau_utilizado: bau.id_bau,
      disponiveis,
      faltantes,
      restricoes,
      sugestoes_substituicao,
    };
  }
}
