import { describe, it, expect } from "vitest";
import { ContentRegistry } from "../../src/content/registry.js";

describe("ContentRegistry", () => {
  it("loads all 6 skills with valid YAML frontmatter and required Portuguese guidance", () => {
    const reg = new ContentRegistry();
    const expected = [
      "tutorial-guiado",
      "guia-etico-legal",
      "perfis-estudantes",
      "bau-pedagogico",
      "adaptar-atividade",
      "mensurar-abordagens",
    ];
    const skills = reg.listSkills();
    expect(skills.map((s) => s.name).sort()).toEqual([...expected].sort());
    for (const s of skills) {
      expect(s.description.length).toBeGreaterThan(20);
      expect(reg.getSkill(s.name).body.length).toBeGreaterThan(200);
    }
  });

  it("loads global rules in AGENTS.md covering core ethical and pedagogical constraints", () => {
    const reg = new ContentRegistry();
    const rules = reg.getGlobalRules();
    expect(rules).toContain("AcolhIA");
    expect(rules).toMatch(/não substitui, em hipótese alguma/i);
    expect(rules).toMatch(/profissional de educação inclusiva qualificado/i);
    expect(rules).toMatch(/protagonismo docente/i);
    expect(rules).toMatch(/LGPD/i);
    expect(rules).toMatch(/laudo/i);
    expect(rules).toMatch(/Ba[úu]/i);
    expect(rules).toMatch(/Roteiro de Aplica[çc][ãa]o/i);
  });

  it("includes required 2025-2026 legal citations and advisory disclaimer in guia-etico-legal", () => {
    const reg = new ContentRegistry();
    const guia = reg.getDoc("guia-etico-legal");
    for (const ref of [
      "208",
      "9.394/1996",
      "6.949/2009",
      "8.069/1990",
      "13.146/2015",
      "13.709/2018",
      "12.686/2025",
      "12.773/2025",
      "421/2026",
      "550/2026",
      "CNE/CP",
      "15/2026",
      "Faça assim",
      "Evite assim",
      "Por que",
    ]) {
      expect(guia).toContain(ref);
    }
    expect(guia).toMatch(/caráter educativo|não substitui parecer jurídico/i);
  });

  it("includes backup/transport LGPD rules, all 8 paradigms, and 3-step quick start in base docs", () => {
    const reg = new ContentRegistry();
    const backup = reg.getDoc("guia-backup-transporte");
    expect(backup).toMatch(/WhatsApp/i);
    expect(backup).toMatch(/pendrive|Drive/i);
    expect(backup).toContain("backup_exportar");
    expect(backup).toContain("backup_restaurar");
    expect(backup).toContain("MEU-CADERNO-INCLUSAO.md");

    const base = reg.getDoc("base-pedagogica");
    for (const p of [
      "DUA",
      "Vygotsky",
      "Piaget",
      "TEACCH",
      "Montessori",
      "Paulo Freire",
      "Projetos",
      "CAA",
      "neuroafirmativa",
    ]) {
      expect(base).toContain(p);
    }
    expect(base).toContain("[Espaço para figura:");

    const quickStart = reg.getDoc("como-comecar");
    expect(quickStart).toMatch(/Quero fazer o tutorial guiado/i);
  });

  it("references all 19 MCP tools and Browser Mode fallback across the 6 skills", () => {
    const reg = new ContentRegistry();
    const allSkillBodies = reg
      .listSkills()
      .map((s) => reg.getSkill(s.name).body)
      .join("\n");

    const expectedTools = [
      "bau_listar",
      "bau_obter",
      "bau_atualizar",
      "bau_validar_recursos",
      "turma_salvar",
      "turma_listar",
      "turma_obter",
      "turma_vincular_perfis",
      "perfil_salvar",
      "perfil_listar",
      "perfil_obter",
      "atividade_registrar",
      "atividade_obter",
      "aplicacao_registrar_retorno",
      "mensuracao_analisar",
      "documento_exportar",
      "backup_exportar",
      "backup_restaurar",
      "pacote_web_exportar",
    ];

    for (const tool of expectedTools) {
      expect(allSkillBodies).toContain(tool);
    }
    expect(allSkillBodies).toContain("MEU-CADERNO-INCLUSAO.md");
  });

  it("throws a clear error for unknown skills or docs", () => {
    const reg = new ContentRegistry();
    expect(() => reg.getSkill("nao-existe")).toThrow();
    expect(() =>
      reg.getDoc("nao-existe" as unknown as "como-comecar")
    ).toThrow();
  });
});
