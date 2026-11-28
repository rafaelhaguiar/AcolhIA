import type { AlertaLgpd, ResultadoLgpd } from "./types.js";

export interface LgpdCheckInput {
  camposIdentificadores?: Record<string, string | undefined>;
  camposLivres?: Record<string, string | undefined>;
  confirmarSemDadosPessoais?: boolean;
}

interface HardBlockRule {
  categoria: string;
  regex: RegExp;
  motivo: string;
}

const HARD_BLOCK_RULES: HardBlockRule[] = [
  {
    categoria: "cpf",
    regex: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
    motivo: "número de CPF",
  },
  {
    categoria: "rg",
    regex: /\bRG\s*[:.\-]?\s*\d[\d.\-]{5,}[0-9Xx]?\b/gi,
    motivo: "número de RG",
  },
  {
    categoria: "telefone",
    regex: /(?:\+55\s*)?(?:\(\d{2}\)\s*\d{4,5}[-.\s]?\d{4}|\b\d{2}\s+9\d{4}[-.\s]?\d{4})\b/g,
    motivo: "número de telefone",
  },
  {
    categoria: "email",
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    motivo: "endereço de e-mail",
  },
  {
    categoria: "data_nascimento",
    regex: /\b\d{2}[/-]\d{2}[/-](?:19|20)\d{2}\b/g,
    motivo: "data completa (como data de nascimento)",
  },
  {
    categoria: "cid",
    regex: /\b(?:cid(?:\s*-?\s*1[01])?\s*[:.\-]?\s*(?:[a-z]\d{2}(?:\.\d+)?|\d[a-z][0-9a-z]{2}(?:\.[0-9a-z]+)?)|f\d{2}(?:\.\d+)?|6a0\d(?:\.[0-9a-z]+)?)\b/gi,
    motivo: "código clínico CID-10/CID-11",
  },
  {
    categoria: "laudo_crm",
    regex: /\b(?:CRM(?:\s*[-/]\s*[A-Z]{2})?\s*[:.]?\s*\d{4,7}|laud[oa]s?\s+(?:m[eé]dic[oa]s?|cl[ií]nic[oa]s?|neurol[oó]gic[oa]s?|psiqui[aá]tric[oa]s?|psicol[oó]gic[oa]s?))\b/gi,
    motivo: "referência a laudo médico ou registro CRM",
  },
];

const SCHOOL_PREFIX_REGEXES = [
  /\b(?:E\.?\s*M\.?\s*E\.?\s*F\.?|E\.?\s*M\.?\s*E\.?\s*I\.?|C\.?\s*E\.?\s*M\.?\s*E\.?\s*I\.?|C\.?\s*M\.?\s*E\.?\s*I\.?|E\.\s*E\.?|E\.\s*M\.?|Col[eé]gio|Escola\s+(?:Municipal|Estadual|Particular|P[uú]blica|T[eé]cnica))(?=\s|$|[-.,;/])/gi,
  /\b(?:EE|EM)(?=\s|$|[-.,;/])/g,
];

const GENERIC_IDENTIFIER_TOKENS = new Set([
  "estudante",
  "aluno",
  "aluna",
  "unidade",
  "turma",
  "sala",
  "bau",
  "baú",
  "srm",
  "aee",
  "perfil",
  "grupo",
  "recursos",
  "comum",
]);

const PORTUGUESE_CONNECTORS = new Set(["da", "de", "do", "das", "dos", "e"]);

const CAPITALIZED_WORD_REGEX = /^\p{Lu}[\p{Ll}\p{M}]{1,}$/u;

function findHardBlocksInText(campo: string, texto: string): AlertaLgpd[] {
  const alertas: AlertaLgpd[] = [];
  for (const rule of HARD_BLOCK_RULES) {
    rule.regex.lastIndex = 0;
    const match = rule.regex.exec(texto);
    if (match) {
      alertas.push({
        campo,
        categoria: rule.categoria,
        nivel: "bloqueio",
        trecho: match[0].trim(),
        motivo: `Identificado ${rule.motivo}.`,
      });
    }
  }
  return alertas;
}

function hasFullPersonNameInPerfilId(valor: string): string | null {
  const tokens = valor
    .split(/[\s_-]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const nonGenericCapitalized = tokens.filter((token) => {
    const lower = token.toLowerCase();
    if (GENERIC_IDENTIFIER_TOKENS.has(lower) || PORTUGUESE_CONNECTORS.has(lower)) {
      return false;
    }
    return CAPITALIZED_WORD_REGEX.test(token);
  });

  if (nonGenericCapitalized.length >= 2) {
    return nonGenericCapitalized.join(" ");
  }
  return null;
}

function findSoftWarningsInFreeText(campo: string, texto: string): AlertaLgpd[] {
  const alertas: AlertaLgpd[] = [];
  // Detect sequences of 2+ capitalized words (optionally linked by da/de/do/das/dos/e)
  // that do not appear right at the beginning of a sentence or line.
  const capWord = "\\p{Lu}[\\p{Ll}\\p{M}]+";
  const seqRegex = new RegExp(
    `(${capWord}(?:\\s+(?:da|de|do|das|dos|e)\\s+|\\s+)${capWord}(?:(?:\\s+(?:da|de|do|das|dos|e)\\s+|\\s+)${capWord})*)`,
    "gu"
  );

  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = seqRegex.exec(texto)) !== null) {
    const idx = match.index;
    const before = texto.slice(0, idx);
    const atSentenceStart =
      idx === 0 || /(?:^|[.!?\n])\s*$/.test(before);
    if (atSentenceStart) {
      continue;
    }
    const trecho = match[1].trim();
    if (!seen.has(trecho)) {
      seen.add(trecho);
      alertas.push({
        campo,
        categoria: "nome_proprio_ambiguo",
        nivel: "confirmavel",
        trecho,
        motivo: `Possível nome próprio ou local identificado ("${trecho}").`,
      });
    }
  }

  return alertas;
}

function buildFriendlyMessage(
  bloqueios: AlertaLgpd[],
  alertasConfirmaveis: AlertaLgpd[],
  confirmado: boolean
): string {
  if (bloqueios.length > 0) {
    const motivos = Array.from(new Set(bloqueios.map((b) => b.motivo))).join(" ");
    return (
      `Para proteger a privacidade dos estudantes (LGPD e ECA), não podemos salvar informações pessoais, clínicas ou nomes oficiais de escola. ` +
      `Encontramos: ${motivos} ` +
      `Por favor, use apenas apelidos ou códigos fictícios (como "Estudante-7B-Sol" e "Unidade A - 7B") e descreva somente necessidades e potencialidades pedagógicas.`
    );
  }

  if (alertasConfirmaveis.length > 0 && !confirmado) {
    const trechos = alertasConfirmaveis.map((a) => `"${a.trecho}"`).join(", ");
    return (
      `Percebemos nomes próprios no texto (${trechos}). ` +
      `Se forem nomes de estudantes, familiares ou escolas reais, por favor substitua por um apelido fictício para manter a privacidade. ` +
      `Se forem apenas referências de conteúdo escolar (como autores, personagens ou lugares de aula), você pode confirmar que não há dados pessoais para continuar.`
    );
  }

  if (alertasConfirmaveis.length > 0 && confirmado) {
    return "Privacidade verificada com sua confirmação de que os nomes citados pertencem apenas ao conteúdo pedagógico, sem dados pessoais de estudantes.";
  }

  return "Tudo certo com a privacidade: nenhum dado pessoal sensível foi identificado.";
}

export function validarLgpd(input: LgpdCheckInput): ResultadoLgpd {
  const bloqueios: AlertaLgpd[] = [];
  const alertasConfirmaveis: AlertaLgpd[] = [];
  const confirmado = input.confirmarSemDadosPessoais === true;

  if (input.camposIdentificadores) {
    for (const [campo, valor] of Object.entries(input.camposIdentificadores)) {
      if (!valor || !valor.trim()) continue;

      bloqueios.push(...findHardBlocksInText(campo, valor));

      for (const schoolRegex of SCHOOL_PREFIX_REGEXES) {
        schoolRegex.lastIndex = 0;
        const schoolMatch = schoolRegex.exec(valor);
        if (schoolMatch) {
          bloqueios.push({
            campo,
            categoria: "escola_oficial",
            nivel: "bloqueio",
            trecho: schoolMatch[0].trim(),
            motivo: "nome oficial de escola ou instituição.",
          });
          break;
        }
      }

      if (campo === "id_perfil") {
        const personName = hasFullPersonNameInPerfilId(valor);
        if (personName) {
          bloqueios.push({
            campo,
            categoria: "nome_completo",
            nivel: "bloqueio",
            trecho: personName,
            motivo: "nome completo ou composto de estudante no identificador.",
          });
        }
      }
    }
  }

  if (input.camposLivres) {
    for (const [campo, valor] of Object.entries(input.camposLivres)) {
      if (!valor || !valor.trim()) continue;

      bloqueios.push(...findHardBlocksInText(campo, valor));
      alertasConfirmaveis.push(...findSoftWarningsInFreeText(campo, valor));
    }
  }

  const permitido =
    bloqueios.length === 0 &&
    (alertasConfirmaveis.length === 0 || confirmado);

  return {
    permitido,
    bloqueios,
    alertasConfirmaveis,
    mensagemAmigavel: buildFriendlyMessage(bloqueios, alertasConfirmaveis, confirmado),
  };
}
