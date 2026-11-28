import { describe, it, expect } from "vitest";
import { validarLgpd } from "../../src/domain/lgpd.js";

describe("validarLgpd", () => {
  it("hard-blocks CPF, RG, phone, email, DOB, CID-10/11 and CRM/laudo even with confirmation", () => {
    const cases = [
      "CPF 123.456.789-00",
      "RG: 12.345.678-9",
      "contato joao@escola.gov.br",
      "tel (11) 98765-4321",
      "nascido em 14/05/2014",
      "diagnostico CID F84.0",
      "codigo 6A02 no relatorio",
      "laudo medico assinado CRM 12345"
    ];
    for (const texto of cases) {
      const res = validarLgpd({ camposLivres: { observacao: texto }, confirmarSemDadosPessoais: true });
      expect(res.permitido).toBe(false);
      expect(res.bloqueios.length).toBeGreaterThan(0);
      expect(res.mensagemAmigavel.length).toBeGreaterThan(0);
    }
  });

  it("hard-blocks full student names and official school prefixes in identifier fields", () => {
    const r1 = validarLgpd({ camposIdentificadores: { id_perfil: "Maria Clara Silva" } });
    expect(r1.permitido).toBe(false);
    expect(r1.bloqueios.length).toBeGreaterThan(0);

    const r2 = validarLgpd({ camposIdentificadores: { nome_turma: "EMEF Prof. Joao Batista 7B" } });
    expect(r2.permitido).toBe(false);
    expect(r2.bloqueios.length).toBeGreaterThan(0);

    const r3 = validarLgpd({ camposIdentificadores: { id_perfil: "Estudante-7B-Sol", nome_turma: "Unidade A - 7B" } });
    expect(r3.permitido).toBe(true);
    expect(r3.bloqueios).toHaveLength(0);
  });

  it("issues confirmable soft-warning for curricular proper nouns in free text and allows on confirmation", () => {
    const input = { camposLivres: { objetivo: "Ler texto de Paulo Freire sobre historia de Minas Gerais" } };
    const r1 = validarLgpd(input);
    expect(r1.permitido).toBe(false);
    expect(r1.bloqueios).toHaveLength(0);
    expect(r1.alertasConfirmaveis.length).toBeGreaterThan(0);
    expect(r1.mensagemAmigavel).toMatch(/apelido|confirmar|dados pessoais/i);

    const r2 = validarLgpd({ ...input, confirmarSemDadosPessoais: true });
    expect(r2.permitido).toBe(true);
  });

  it("allows clean pedagogical free text without proper-noun sequences and rejects other school prefixes", () => {
    const clean = validarLgpd({
      camposIdentificadores: {
        id_perfil: "Turma-6A-Estrela",
        nome_bau: "Unidade B - Sala de Recursos",
        nome_turma: "Turma 7B em Unidade A",
      },
      camposLivres: { objetivo: "Compreender frações simples com material manipulável no caderno." }
    });
    expect(clean.permitido).toBe(true);
    expect(clean.bloqueios).toHaveLength(0);
    expect(clean.alertasConfirmaveis).toHaveLength(0);

    for (const nomeEscola of [
      "Colégio Estadual Tiradentes",
      "Escola Municipal Arco-Íris",
      "CEMEI Pequeno Príncipe",
      "E.M. Vila Nova",
      "EM Vila Nova"
    ]) {
      const blocked = validarLgpd({ camposIdentificadores: { nome_bau: nomeEscola } });
      expect(blocked.permitido).toBe(false);
      expect(blocked.bloqueios.length).toBeGreaterThan(0);
    }
  });

  it("blocks lowercase CID-11 6a02 and CID-10 f84.0 variants without false positives on Portuguese text", () => {
    for (const texto of [
      "6a02",
      "CID 6a02",
      "CID-11 6a02",
      "f84.0",
      "F84.0",
      "cid f84.0",
      "cid-10 F90.0",
    ]) {
      const blocked = validarLgpd({
        camposLivres: { observacao: `Registro com ${texto}` },
        confirmarSemDadosPessoais: true,
      });
      expect(blocked.permitido).toBe(false);
      expect(blocked.bloqueios.some((b) => b.categoria === "cid")).toBe(true);
    }

    for (const textoLimpo of [
      "Atividade para Turma 6A na 6a aula da semana.",
      "Usar 10 fichas na sala 1A02 do bloco B.",
      "Leitura sobre a cidade e o cidadão brasileiro.",
      "Material de apoio sobre CID-10 e direitos educacionais.",
    ]) {
      const clean = validarLgpd({ camposLivres: { observacao: textoLimpo } });
      expect(clean.bloqueios).toHaveLength(0);
      expect(clean.permitido).toBe(true);
    }
  });
});
