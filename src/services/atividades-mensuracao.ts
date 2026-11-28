import { validarLgpd } from "../domain/lgpd.js";
import {
  AnaliseAbordagensSchema,
  AtividadeAdaptadaSchema,
  PARADIGMAS_PEDAGOGICOS,
  RegistroAplicacaoSchema,
  SCHEMA_VERSION,
  type AlertaLgpd,
  type AnaliseAbordagens,
  type AnaliseParadigma,
  type AtividadeAdaptada,
  type ParadigmaPedagogico,
  type RegistroAplicacao,
  type ResultadoLgpd,
  type TendenciaAutonomia,
} from "../domain/types.js";
import {
  isSafeStorageId,
  type InclusaoRepository,
} from "../storage/repository.js";

export interface RegistrarAtividadeItemInput {
  id_atividade?: string;
  id_perfil: string;
  id_turma?: string;
  titulo: string;
  objetivo_essencial: string;
  paradigmas: ParadigmaPedagogico[];
  recursos_validados?: string[];
  conteudo_atividade: string;
  roteiro_aplicacao: {
    apresentacao: string;
    mediacao_gradual?: string[];
    respostas_alternativas?: string[];
    sinais_atencao?: string[];
    ajustes_rapidos?: string[];
  };
  camada_dua_turma?: string;
}

export type RegistrarAtividadesInput =
  | {
      itens: RegistrarAtividadeItemInput[];
      confirmar_sem_dados_pessoais?: boolean;
      confirmarSemDadosPessoais?: boolean;
    }
  | (RegistrarAtividadeItemInput & {
      itens?: never;
      confirmar_sem_dados_pessoais?: boolean;
      confirmarSemDadosPessoais?: boolean;
    });

export interface RegistrarAtividadesResult {
  ok: boolean;
  atividades?: AtividadeAdaptada[];
  lgpd?: ResultadoLgpd;
  erro?: string;
}

export interface RegistrarRetornoInput {
  id_perfil: string;
  id_atividade: string;
  autonomia: number;
  engajamento: number;
  alcance_objetivo: number;
  barreiras_observadas?: string[];
  observacao?: string;
  paradigmas?: ParadigmaPedagogico[];
  recursos_utilizados?: string[];
  data_registro?: string;
  confirmar_sem_dados_pessoais?: boolean;
  confirmarSemDadosPessoais?: boolean;
}

const AVISO_ETICO_PADRAO =
  "Em consonância com a Resolução CNE/CP nº 1/2026, estes indicadores avaliam exclusivamente a efetividade das mediações, recursos e abordagens pedagógicas para eliminar barreiras à participação e aprendizagem — não constituem notas, rótulos ou comparações entre estudantes.";

const MAX_DESTAQUES = 5;
const TENDENCIA_LIMIAR = 0.2;

function extractAtividadeItens(
  params: RegistrarAtividadesInput
): RegistrarAtividadeItemInput[] {
  if ("itens" in params && Array.isArray(params.itens)) {
    return params.itens;
  }
  return [params as RegistrarAtividadeItemInput];
}

function resolveConfirmacao(input: {
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}): boolean | undefined {
  return input.confirmarSemDadosPessoais ?? input.confirmar_sem_dados_pessoais;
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

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  const total = values.reduce((acc, n) => acc + n, 0);
  return round2(total / values.length);
}

function formatDateCompact(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

function nextSequentialId(
  prefix: string,
  dateStr: string,
  usedIds: Set<string>
): string {
  const stem = `${prefix}-${dateStr}-`;
  let maxSeq = 0;
  for (const id of usedIds) {
    if (!id.startsWith(stem)) continue;
    const suffix = id.slice(stem.length);
    if (/^\d+$/.test(suffix)) {
      maxSeq = Math.max(maxSeq, Number.parseInt(suffix, 10));
    }
  }
  let next = maxSeq + 1;
  let candidate = `${stem}${String(next).padStart(2, "0")}`;
  while (usedIds.has(candidate)) {
    next += 1;
    candidate = `${stem}${String(next).padStart(2, "0")}`;
  }
  usedIds.add(candidate);
  return candidate;
}

function assertEscala1a5(campo: string, valor: number): void {
  if (!Number.isInteger(valor) || valor < 1 || valor > 5) {
    throw new Error(
      `O indicador "${campo}" deve ser um número inteiro entre 1 e 5.`
    );
  }
}

function dedupeTrimmed(items?: string[]): string[] {
  if (!items) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function computeTendenciaAutonomia(valores: number[]): TendenciaAutonomia {
  const n = valores.length;
  if (n < 3) return "insuficiente";

  const firstHalf = valores.slice(0, Math.floor(n / 2));
  const secondHalf = valores.slice(Math.ceil(n / 2));
  const diff = average(secondHalf) - average(firstHalf);

  if (diff > TENDENCIA_LIMIAR) return "subindo";
  if (diff < -TENDENCIA_LIMIAR) return "caindo";
  return "estavel";
}

function topBarreiras(registros: RegistroAplicacao[]): string[] {
  const counts = new Map<string, { label: string; count: number }>();

  for (const reg of registros) {
    const seenInRecord = new Set<string>();
    for (const raw of reg.barreiras_observadas) {
      const label = raw.trim();
      const key = normalizeKey(label);
      if (!key || seenInRecord.has(key)) continue;
      seenInRecord.add(key);

      const entry = counts.get(key);
      if (entry) {
        entry.count += 1;
      } else {
        counts.set(key, { label, count: 1 });
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, MAX_DESTAQUES)
    .map((entry) => entry.label);
}

function topRecursosEfetivos(
  registros: RegistroAplicacao[],
  resolveRecursos: (reg: RegistroAplicacao) => string[]
): string[] {
  const stats = new Map<
    string,
    { label: string; count: number; totalAlcance: number }
  >();

  for (const reg of registros) {
    if (reg.alcance_objetivo < 4) continue;
    const seenInRecord = new Set<string>();
    for (const raw of resolveRecursos(reg)) {
      const label = raw.trim();
      const key = normalizeKey(label);
      if (!key || seenInRecord.has(key)) continue;
      seenInRecord.add(key);

      const entry = stats.get(key);
      if (entry) {
        entry.count += 1;
        entry.totalAlcance += reg.alcance_objetivo;
      } else {
        stats.set(key, {
          label,
          count: 1,
          totalAlcance: reg.alcance_objetivo,
        });
      }
    }
  }

  return Array.from(stats.values())
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.totalAlcance / b.count - a.totalAlcance / a.count ||
        a.label.localeCompare(b.label)
    )
    .slice(0, MAX_DESTAQUES)
    .map((entry) => entry.label);
}

function validateAtividadeItemLgpd(
  item: RegistrarAtividadeItemInput,
  confirmarSemDadosPessoais?: boolean
): ResultadoLgpd {
  const camposLivres: Record<string, string | undefined> = {
    titulo: item.titulo,
    objetivo_essencial: item.objetivo_essencial,
    conteudo_atividade: item.conteudo_atividade,
    camada_dua_turma: item.camada_dua_turma,
    roteiro_apresentacao: item.roteiro_aplicacao.apresentacao,
  };
  collectListFields(camposLivres, "recursos_validados", item.recursos_validados);
  collectListFields(
    camposLivres,
    "mediacao_gradual",
    item.roteiro_aplicacao.mediacao_gradual
  );
  collectListFields(
    camposLivres,
    "respostas_alternativas",
    item.roteiro_aplicacao.respostas_alternativas
  );
  collectListFields(
    camposLivres,
    "sinais_atencao",
    item.roteiro_aplicacao.sinais_atencao
  );
  collectListFields(
    camposLivres,
    "ajustes_rapidos",
    item.roteiro_aplicacao.ajustes_rapidos
  );

  return validarLgpd({
    camposIdentificadores: {
      id_atividade: item.id_atividade,
      id_perfil: item.id_perfil,
      id_turma: item.id_turma,
    },
    camposLivres,
    confirmarSemDadosPessoais,
  });
}

function mergeBatchLgpdFailures(results: ResultadoLgpd[]): ResultadoLgpd {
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

/**
 * Persists full adapted activities (individual and Modo Turma batches) and
 * computes ethical, non-grading multi-paradigm pedagogical analytics.
 */
export class AtividadesMensuracaoService {
  constructor(private readonly repo: InclusaoRepository) {}

  private async resolveCanonicalPerfilId(rawId: string): Promise<string> {
    const trimmed = rawId.trim();
    if (!trimmed) return trimmed;
    const perfis = await this.repo.listPerfis();
    const exact = perfis.find((p) => p.id_perfil === trimmed);
    if (exact) return exact.id_perfil;
    const lowered = trimmed.toLowerCase();
    const ci = perfis.find((p) => p.id_perfil.toLowerCase() === lowered);
    return ci ? ci.id_perfil : trimmed;
  }

  async registrarAtividades(
    params: RegistrarAtividadesInput
  ): Promise<RegistrarAtividadesResult> {
    const itens = extractAtividadeItens(params);
    if (itens.length === 0) {
      throw new Error("Informe ao menos uma atividade para registrar.");
    }

    const confirmado = resolveConfirmacao(params);
    const lgpdResults = itens.map((item) =>
      validateAtividadeItemLgpd(item, confirmado)
    );

    if (lgpdResults.some((res) => !res.permitido)) {
      return {
        ok: false,
        lgpd: mergeBatchLgpdFailures(lgpdResults),
      };
    }

    const existing = await this.repo.listAtividades();
    const usedIds = new Set(existing.map((a) => a.id_atividade));
    const batchCustomIds = new Set<string>();

    for (const item of itens) {
      const customId = item.id_atividade?.trim();
      if (!customId) continue;
      if (!isSafeStorageId(customId)) {
        throw new Error(`Identificador inválido para atividade: "${customId}"`);
      }
      if (usedIds.has(customId)) {
        return {
          ok: false,
          erro: `Já existe uma atividade registrada com o identificador "${customId}". Informe outro id_atividade ou omita-o para gerar automaticamente.`,
        };
      }
      if (batchCustomIds.has(customId)) {
        return {
          ok: false,
          erro: `O identificador de atividade "${customId}" está duplicado no mesmo lote. Cada atividade precisa de um id_atividade único.`,
        };
      }
      batchCustomIds.add(customId);
    }

    for (const customId of batchCustomIds) {
      usedIds.add(customId);
    }

    const now = new Date();
    const dateStr = formatDateCompact(now);
    const createdIso = now.toISOString();

    const perfis = await this.repo.listPerfis();
    const resolvePerfilSync = (rawId: string): string => {
      const trimmed = rawId.trim();
      const exact = perfis.find((p) => p.id_perfil === trimmed);
      if (exact) return exact.id_perfil;
      const lowered = trimmed.toLowerCase();
      const ci = perfis.find((p) => p.id_perfil.toLowerCase() === lowered);
      return ci ? ci.id_perfil : trimmed;
    };

    const atividades = itens.map((item) => {
      const customId = item.id_atividade?.trim();
      const idAtividade = customId
        ? customId
        : nextSequentialId("AT", dateStr, usedIds);
      usedIds.add(idAtividade);

      return AtividadeAdaptadaSchema.parse({
        schema_version: SCHEMA_VERSION,
        id_atividade: idAtividade,
        id_perfil: resolvePerfilSync(item.id_perfil),
        ...(item.id_turma?.trim() ? { id_turma: item.id_turma.trim() } : {}),
        criado_em: createdIso,
        titulo: item.titulo.trim(),
        objetivo_essencial: item.objetivo_essencial.trim(),
        paradigmas: Array.from(new Set(item.paradigmas)),
        recursos_validados: dedupeTrimmed(item.recursos_validados),
        conteudo_atividade: item.conteudo_atividade.trim(),
        roteiro_aplicacao: {
          apresentacao: item.roteiro_aplicacao.apresentacao.trim(),
          mediacao_gradual: dedupeTrimmed(
            item.roteiro_aplicacao.mediacao_gradual
          ),
          respostas_alternativas: dedupeTrimmed(
            item.roteiro_aplicacao.respostas_alternativas
          ),
          sinais_atencao: dedupeTrimmed(item.roteiro_aplicacao.sinais_atencao),
          ...(item.roteiro_aplicacao.ajustes_rapidos
            ? {
                ajustes_rapidos: dedupeTrimmed(
                  item.roteiro_aplicacao.ajustes_rapidos
                ),
              }
            : {}),
        },
        ...(item.camada_dua_turma?.trim()
          ? { camada_dua_turma: item.camada_dua_turma.trim() }
          : {}),
      });
    });

    for (const atividade of atividades) {
      await this.repo.saveAtividade(atividade);
    }

    return {
      ok: true,
      atividades,
      lgpd: lgpdResults[0],
    };
  }

  async obterAtividade(
    id_perfil: string,
    id_atividade: string
  ): Promise<AtividadeAdaptada | null> {
    const trimmedPerfil = await this.resolveCanonicalPerfilId(id_perfil);
    const trimmedAtividade = id_atividade.trim();
    if (!trimmedPerfil || !trimmedAtividade) return null;

    const atividade = await this.repo.getAtividade(trimmedAtividade);
    if (
      !atividade ||
      atividade.id_perfil.toLowerCase() !== trimmedPerfil.toLowerCase()
    ) {
      return null;
    }
    return atividade;
  }

  async registrarRetorno(
    params: RegistrarRetornoInput
  ): Promise<{
    ok: boolean;
    registro?: RegistroAplicacao;
    lgpd?: ResultadoLgpd;
  }> {
    assertEscala1a5("autonomia", params.autonomia);
    assertEscala1a5("engajamento", params.engajamento);
    assertEscala1a5("alcance_objetivo", params.alcance_objetivo);

    const camposLivres: Record<string, string | undefined> = {
      observacao: params.observacao,
    };
    collectListFields(
      camposLivres,
      "barreiras_observadas",
      params.barreiras_observadas
    );

    const lgpd = validarLgpd({
      camposIdentificadores: {
        id_perfil: params.id_perfil,
        id_atividade: params.id_atividade,
      },
      camposLivres,
      confirmarSemDadosPessoais: resolveConfirmacao(params),
    });

    if (!lgpd.permitido) {
      return { ok: false, lgpd };
    }

    const idPerfil = await this.resolveCanonicalPerfilId(params.id_perfil);
    const idAtividade = params.id_atividade.trim();
    const atividade = await this.repo.getAtividade(idAtividade);
    const linkedAtividade =
      atividade && atividade.id_perfil.toLowerCase() === idPerfil.toLowerCase()
        ? atividade
        : null;

    const paradigmasUtilizados = Array.from(
      new Set(
        params.paradigmas && params.paradigmas.length > 0
          ? params.paradigmas
          : (linkedAtividade?.paradigmas ?? [])
      )
    );
    const recursosUtilizados = dedupeTrimmed(
      params.recursos_utilizados ?? linkedAtividade?.recursos_validados ?? []
    );

    const existing = await this.repo.listRegistros();
    const usedIds = new Set(existing.map((r) => r.id_registro));
    const now = new Date();
    const idRegistro = nextSequentialId("REG", formatDateCompact(now), usedIds);

    const registro = RegistroAplicacaoSchema.parse({
      schema_version: SCHEMA_VERSION,
      id_registro: idRegistro,
      id_perfil: idPerfil,
      id_atividade: idAtividade,
      data_registro: params.data_registro ?? now.toISOString(),
      paradigmas_utilizados: paradigmasUtilizados,
      recursos_utilizados: recursosUtilizados,
      autonomia: params.autonomia,
      engajamento: params.engajamento,
      alcance_objetivo: params.alcance_objetivo,
      barreiras_observadas: dedupeTrimmed(params.barreiras_observadas),
      ...(params.observacao?.trim()
        ? { observacao: params.observacao.trim() }
        : {}),
    });

    await this.repo.saveRegistro(registro);
    return { ok: true, registro, lgpd };
  }

  async analisarAbordagens(id_perfil: string): Promise<AnaliseAbordagens> {
    const idPerfil = await this.resolveCanonicalPerfilId(id_perfil);
    const [allRegistros, allAtividades] = await Promise.all([
      this.repo.listRegistros(),
      this.repo.listAtividades(),
    ]);
    const lowered = idPerfil.toLowerCase();
    const registrosRaw = allRegistros.filter(
      (r) => r.id_perfil.toLowerCase() === lowered
    );
    const atividades = allAtividades.filter(
      (a) => a.id_perfil.toLowerCase() === lowered
    );

    const atividadeMap = new Map(atividades.map((a) => [a.id_atividade, a]));

    const registros = [...registrosRaw].sort((a, b) => {
      const timeDiff =
        Date.parse(a.data_registro) - Date.parse(b.data_registro);
      if (Number.isFinite(timeDiff) && timeDiff !== 0) {
        return timeDiff;
      }
      return a.id_registro.localeCompare(b.id_registro);
    });

    const resolveParadigmas = (
      reg: RegistroAplicacao
    ): ParadigmaPedagogico[] => {
      if (reg.paradigmas_utilizados.length > 0) {
        return Array.from(new Set(reg.paradigmas_utilizados));
      }
      const linked = atividadeMap.get(reg.id_atividade);
      return linked ? Array.from(new Set(linked.paradigmas)) : [];
    };

    const resolveRecursos = (reg: RegistroAplicacao): string[] => {
      if (reg.recursos_utilizados.length > 0) {
        return reg.recursos_utilizados;
      }
      return atividadeMap.get(reg.id_atividade)?.recursos_validados ?? [];
    };

    const grouped = new Map<ParadigmaPedagogico, RegistroAplicacao[]>();
    for (const reg of registros) {
      for (const paradigma of resolveParadigmas(reg)) {
        const list = grouped.get(paradigma);
        if (list) {
          list.push(reg);
        } else {
          grouped.set(paradigma, [reg]);
        }
      }
    }

    const porParadigma: AnaliseParadigma[] = [];
    for (const paradigma of PARADIGMAS_PEDAGOGICOS) {
      const grupo = grouped.get(paradigma);
      if (!grupo || grupo.length === 0) continue;

      const totalAplicacoes = grupo.length;
      const autonomias = grupo.map((r) => r.autonomia);
      const engajamentos = grupo.map((r) => r.engajamento);
      const alcances = grupo.map((r) => r.alcance_objetivo);

      porParadigma.push({
        paradigma,
        total_aplicacoes: totalAplicacoes,
        evidencia_inicial: totalAplicacoes < 3,
        media_autonomia: average(autonomias),
        media_engajamento: average(engajamentos),
        media_alcance: average(alcances),
        tendencia_autonomia: computeTendenciaAutonomia(autonomias),
        barreiras_recorrentes: topBarreiras(grupo),
        recursos_mais_efetivos: topRecursosEfetivos(grupo, resolveRecursos),
      });
    }

    return AnaliseAbordagensSchema.parse({
      id_perfil: idPerfil,
      total_registros: registros.length,
      por_paradigma: porParadigma,
      barreiras_recorrentes: topBarreiras(registros),
      recursos_mais_efetivos: topRecursosEfetivos(registros, resolveRecursos),
      aviso_etico: AVISO_ETICO_PADRAO,
    });
  }
}
