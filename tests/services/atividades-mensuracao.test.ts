import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FileSystemRepository } from "../../src/storage/repository.js";
import { AtividadesMensuracaoService } from "../../src/services/atividades-mensuracao.js";

describe("AtividadesMensuracaoService", () => {
  let dir: string;
  let repo: FileSystemRepository;
  let service: AtividadesMensuracaoService;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-am-"));
    repo = new FileSystemRepository(dir);
    service = new AtividadesMensuracaoService(repo);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("persists full adapted activity and application guide for later retrieval", async () => {
    const saved = await service.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-7B-Sol",
          titulo: "Fracoes com tampinhas",
          objetivo_essencial: "Compreender metade e quarto",
          paradigmas: ["dua", "montessori"],
          recursos_validados: ["tampinhas", "caderno"],
          conteudo_atividade:
            "Passo 1: Separe 4 tampinhas em 2 grupos iguais.",
          roteiro_aplicacao: {
            apresentacao: "Mostre um exemplo concreto antes.",
            mediacao_gradual: ["Dica visual", "Dica verbal"],
            respostas_alternativas: ["Apontar"],
            sinais_atencao: ["Fadiga visual"],
          },
        },
      ],
    });
    expect(saved.ok).toBe(true);
    expect(saved.atividades).toHaveLength(1);
    const id = saved.atividades![0].id_atividade;
    expect(id).toMatch(/^AT-\d{8}-\d{2}$/);

    const loaded = await service.obterAtividade("Estudante-7B-Sol", id);
    expect(loaded?.conteudo_atividade).toContain("4 tampinhas");
    expect(loaded?.roteiro_aplicacao.mediacao_gradual).toHaveLength(2);

    // Must return null if id_perfil does not match or activity does not exist
    expect(await service.obterAtividade("Estudante-Outro", id)).toBeNull();
    expect(
      await service.obterAtividade("Estudante-7B-Sol", "AT-99999999-99")
    ).toBeNull();

    // Also supports single-activity input directly without the `itens` wrapper
    const single = await service.registrarAtividades({
      id_perfil: "Estudante-7B-Sol",
      titulo: "Leitura compartilhada",
      objetivo_essencial: "Identificar ideia central",
      paradigmas: ["dua"],
      conteudo_atividade: "Leia o parágrafo com apoio visual.",
      roteiro_aplicacao: {
        apresentacao: "Apresente o vocabulário antes.",
      },
    });
    expect(single.ok).toBe(true);
    expect(single.atividades![0].id_atividade).toMatch(/^AT-\d{8}-02$/);
  });

  it("computes deterministic per-paradigm averages, marks n < 3 as evidencia_inicial, and never emits grades", async () => {
    const reg = await service.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-Sol",
          titulo: "A1",
          objetivo_essencial: "Obj",
          paradigmas: ["dua", "ensino_estruturado_teacch"],
          recursos_validados: ["quadro"],
          conteudo_atividade: "P1",
          roteiro_aplicacao: {
            apresentacao: "A",
            mediacao_gradual: ["M"],
            respostas_alternativas: ["R"],
            sinais_atencao: ["S"],
          },
        },
        {
          id_perfil: "Estudante-Sol",
          titulo: "A2",
          objetivo_essencial: "Obj",
          paradigmas: ["dua", "pedagogia_projetos_abp"],
          recursos_validados: ["caderno"],
          conteudo_atividade: "P2",
          roteiro_aplicacao: {
            apresentacao: "A",
            mediacao_gradual: ["M"],
            respostas_alternativas: ["R"],
            sinais_atencao: ["S"],
          },
        },
      ],
    });
    expect(reg.ok).toBe(true);
    const [a1, a2] = reg.atividades!;
    for (const [aut, eng, alc] of [
      [3, 4, 4],
      [4, 5, 4],
      [5, 5, 5],
    ] as const) {
      await service.registrarRetorno({
        id_perfil: "Estudante-Sol",
        id_atividade: a1.id_atividade,
        autonomia: aut,
        engajamento: eng,
        alcance_objetivo: alc,
        barreiras_observadas: ["texto longo"],
      });
    }
    await service.registrarRetorno({
      id_perfil: "Estudante-Sol",
      id_atividade: a2.id_atividade,
      autonomia: 2,
      engajamento: 3,
      alcance_objetivo: 2,
      barreiras_observadas: ["ruido"],
    });

    const analise = await service.analisarAbordagens("Estudante-Sol");
    const teacch = analise.por_paradigma.find(
      (p) => p.paradigma === "ensino_estruturado_teacch"
    )!;
    const abp = analise.por_paradigma.find(
      (p) => p.paradigma === "pedagogia_projetos_abp"
    )!;
    const dua = analise.por_paradigma.find((p) => p.paradigma === "dua")!;

    expect(teacch.media_autonomia).toBe(4);
    expect(teacch.media_engajamento).toBe(4.67);
    expect(teacch.media_alcance).toBe(4.33);
    expect(teacch.evidencia_inicial).toBe(false);
    expect(teacch.tendencia_autonomia).toBe("subindo");

    expect(abp.evidencia_inicial).toBe(true);
    expect(abp.tendencia_autonomia).toBe("insuficiente");

    expect(dua.total_aplicacoes).toBe(4);
    expect(dua.evidencia_inicial).toBe(false);

    expect(analise.barreiras_recorrentes[0]).toBe("texto longo");
    expect(analise.recursos_mais_efetivos).toContain("quadro");
    expect(analise.recursos_mais_efetivos).not.toContain("caderno");
    expect(analise.aviso_etico).toMatch(/CNE\/CP\s*n[ºo]\s*1\/2026/i);
    expect(JSON.stringify(analise)).not.toMatch(/\bnota_final\b|\branking\b/i);
  });

  it("validates entire Modo Turma batch via LGPD atomically before writing any activity", async () => {
    const blockedBatch = await service.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-7B-Sol",
          id_turma: "unidade-b-7b",
          titulo: "Leitura guiada",
          objetivo_essencial: "Identificar ideia central",
          paradigmas: ["dua"],
          recursos_validados: ["quadro"],
          conteudo_atividade: "Leia o texto curto em voz baixa.",
          roteiro_aplicacao: {
            apresentacao: "Mostre a palavra-chave no quadro.",
            mediacao_gradual: [],
            respostas_alternativas: [],
            sinais_atencao: [],
          },
          camada_dua_turma: "Opções visuais e orais para toda a turma.",
        },
        {
          id_perfil: "Estudante-7B-Lua",
          id_turma: "unidade-b-7b",
          titulo: "Atividade com dado sensível",
          objetivo_essencial: "Compreender texto",
          paradigmas: ["dua"],
          recursos_validados: ["caderno"],
          conteudo_atividade: "Estudante possui laudo médico F84.0.",
          roteiro_aplicacao: {
            apresentacao: "Apoio visual.",
            mediacao_gradual: [],
            respostas_alternativas: [],
            sinais_atencao: [],
          },
        },
      ],
    });

    expect(blockedBatch.ok).toBe(false);
    expect(blockedBatch.lgpd?.bloqueios.length).toBeGreaterThan(0);
    // Atomic guarantee: first valid item must NOT have been persisted
    expect(await repo.listAtividades()).toHaveLength(0);

    // Soft warning in Modo Turma batch also blocks atomically until confirmed
    const softBatch = await service.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-7B-Sol",
          titulo: "Texto 1",
          objetivo_essencial: "Interpretar poema",
          paradigmas: ["dua"],
          recursos_validados: ["caderno"],
          conteudo_atividade: "Leia o poema de Cecília Meireles.",
          roteiro_aplicacao: {
            apresentacao: "Contextualize a leitura.",
          },
        },
        {
          id_perfil: "Estudante-7B-Lua",
          titulo: "Texto 2",
          objetivo_essencial: "Interpretar poema",
          paradigmas: ["dua"],
          recursos_validados: ["caderno"],
          conteudo_atividade: "Escolha uma estrofe.",
          roteiro_aplicacao: {
            apresentacao: "Contextualize a leitura.",
          },
        },
      ],
    });
    expect(softBatch.ok).toBe(false);
    expect(softBatch.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);
    expect(await repo.listAtividades()).toHaveLength(0);

    const confirmedBatch = await service.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-7B-Sol",
          titulo: "Texto 1",
          objetivo_essencial: "Interpretar poema",
          paradigmas: ["dua"],
          recursos_validados: ["caderno"],
          conteudo_atividade: "Leia o poema de Cecília Meireles.",
          roteiro_aplicacao: {
            apresentacao: "Contextualize a leitura.",
          },
        },
        {
          id_perfil: "Estudante-7B-Lua",
          titulo: "Texto 2",
          objetivo_essencial: "Interpretar poema",
          paradigmas: ["dua"],
          recursos_validados: ["caderno"],
          conteudo_atividade: "Escolha uma estrofe.",
          roteiro_aplicacao: {
            apresentacao: "Contextualize a leitura.",
          },
        },
      ],
      confirmar_sem_dados_pessoais: true,
    });
    expect(confirmedBatch.ok).toBe(true);
    expect(confirmedBatch.atividades).toHaveLength(2);
    expect(confirmedBatch.atividades![0].id_atividade).not.toBe(
      confirmedBatch.atividades![1].id_atividade
    );
    expect(await repo.listAtividades()).toHaveLength(2);
  });

  it("validates registrarRetorno scales (1..5 integer), LGPD, and paradigm linking", async () => {
    await expect(
      service.registrarRetorno({
        id_perfil: "Estudante-8A-Rio",
        id_atividade: "AT-EXTERNA-01",
        paradigmas: ["montessori"],
        autonomia: 3.5,
        engajamento: 4,
        alcance_objetivo: 4,
        barreiras_observadas: [],
      })
    ).rejects.toThrow(/1 e 5|inteiro/i);

    await expect(
      service.registrarRetorno({
        id_perfil: "Estudante-8A-Rio",
        id_atividade: "AT-EXTERNA-01",
        paradigmas: ["montessori"],
        autonomia: 6,
        engajamento: 4,
        alcance_objetivo: 0,
        barreiras_observadas: [],
      })
    ).rejects.toThrow(/1 e 5|inteiro/i);

    const lgpdBlocked = await service.registrarRetorno({
      id_perfil: "Estudante-8A-Rio",
      id_atividade: "AT-EXTERNA-01",
      paradigmas: ["montessori"],
      autonomia: 4,
      engajamento: 4,
      alcance_objetivo: 4,
      barreiras_observadas: ["texto pequeno"],
      observacao: "Encaminhar para avaliação CID F90.0",
    });
    expect(lgpdBlocked.ok).toBe(false);
    expect(lgpdBlocked.lgpd?.bloqueios.length).toBeGreaterThan(0);
    expect(await repo.listRegistros()).toHaveLength(0);

    const softRetorno = await service.registrarRetorno({
      id_perfil: "Estudante-8A-Rio",
      id_atividade: "AT-EXTERNA-01",
      paradigmas: ["montessori"],
      autonomia: 4,
      engajamento: 5,
      alcance_objetivo: 5,
      barreiras_observadas: [],
      observacao: "Participou bem da leitura sobre Paulo Freire.",
    });
    expect(softRetorno.ok).toBe(false);
    expect(softRetorno.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);

    const confirmedRetorno = await service.registrarRetorno({
      id_perfil: "Estudante-8A-Rio",
      id_atividade: "AT-EXTERNA-01",
      paradigmas: ["montessori"],
      recursos_utilizados: ["material dourado"],
      autonomia: 4,
      engajamento: 5,
      alcance_objetivo: 5,
      barreiras_observadas: [],
      observacao: "Participou bem da leitura sobre Paulo Freire.",
      confirmarSemDadosPessoais: true,
    });
    expect(confirmedRetorno.ok).toBe(true);
    expect(confirmedRetorno.registro?.paradigmas_utilizados).toEqual([
      "montessori",
    ]);
    expect(confirmedRetorno.registro?.recursos_utilizados).toEqual([
      "material dourado",
    ]);
  });

  it("handles descending and stable autonomy trends and empty profile analysis", async () => {
    const empty = await service.analisarAbordagens("Estudante-Sem-Registros");
    expect(empty.total_registros).toBe(0);
    expect(empty.por_paradigma).toEqual([]);
    expect(empty.aviso_etico).toMatch(/CNE\/CP\s*n[ºo]\s*1\/2026/i);

    for (const aut of [5, 4, 3]) {
      await service.registrarRetorno({
        id_perfil: "Estudante-Tendencia",
        id_atividade: "AT-C-01",
        paradigmas: ["historico_cultural_vygotsky"],
        autonomia: aut,
        engajamento: 4,
        alcance_objetivo: 4,
        barreiras_observadas: [],
      });
    }
    for (const aut of [4, 4, 4]) {
      await service.registrarRetorno({
        id_perfil: "Estudante-Tendencia",
        id_atividade: "AT-E-01",
        paradigmas: ["socioconstrutivismo_piaget"],
        autonomia: aut,
        engajamento: 4,
        alcance_objetivo: 4,
        barreiras_observadas: [],
      });
    }

    const analise = await service.analisarAbordagens("Estudante-Tendencia");
    const vygotsky = analise.por_paradigma.find(
      (p) => p.paradigma === "historico_cultural_vygotsky"
    )!;
    const piaget = analise.por_paradigma.find(
      (p) => p.paradigma === "socioconstrutivismo_piaget"
    )!;

    expect(vygotsky.tendencia_autonomia).toBe("caindo");
    expect(piaget.tendencia_autonomia).toBe("estavel");
  });

  it("blocks PII in custom id_atividade and rejects duplicate custom id_atividade cleanly without partial writes", async () => {
    const piiCustomId = await service.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-7B-Sol",
          titulo: "Item limpo",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          conteudo_atividade: "Conteúdo limpo",
          roteiro_aplicacao: { apresentacao: "Apres" },
        },
        {
          id_atividade: "AT-123.456.789-00",
          id_perfil: "Estudante-7B-Lua",
          titulo: "Item com PII no id",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          conteudo_atividade: "Conteúdo limpo",
          roteiro_aplicacao: { apresentacao: "Apres" },
        },
      ],
    });
    expect(piiCustomId.ok).toBe(false);
    expect(piiCustomId.lgpd?.bloqueios.length).toBeGreaterThan(0);
    expect(await repo.listAtividades()).toHaveLength(0);

    const piiCidCustomId = await service.registrarAtividades({
      id_atividade: "AT-6a02",
      id_perfil: "Estudante-7B-Sol",
      titulo: "Item com CID no id",
      objetivo_essencial: "Obj",
      paradigmas: ["dua"],
      conteudo_atividade: "Conteúdo limpo",
      roteiro_aplicacao: { apresentacao: "Apres" },
    });
    expect(piiCidCustomId.ok).toBe(false);
    expect(piiCidCustomId.lgpd?.bloqueios.length).toBeGreaterThan(0);
    expect(await repo.listAtividades()).toHaveLength(0);

    // Duplicate custom id_atividade within the same batch
    const dupInBatch = await service.registrarAtividades({
      itens: [
        {
          id_atividade: "AT-CUSTOM-01",
          id_perfil: "Estudante-7B-Sol",
          titulo: "Atividade 1",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          conteudo_atividade: "Conteúdo 1",
          roteiro_aplicacao: { apresentacao: "Apres 1" },
        },
        {
          id_atividade: "AT-CUSTOM-01",
          id_perfil: "Estudante-7B-Lua",
          titulo: "Atividade 2",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          conteudo_atividade: "Conteúdo 2",
          roteiro_aplicacao: { apresentacao: "Apres 2" },
        },
      ],
    });
    expect(dupInBatch.ok).toBe(false);
    expect(dupInBatch.erro).toMatch(/AT-CUSTOM-01/);
    expect(await repo.listAtividades()).toHaveLength(0);

    // Save AT-CUSTOM-01 cleanly once
    const first = await service.registrarAtividades({
      id_atividade: "AT-CUSTOM-01",
      id_perfil: "Estudante-7B-Sol",
      titulo: "Atividade Original",
      objetivo_essencial: "Obj",
      paradigmas: ["dua"],
      conteudo_atividade: "Conteúdo original",
      roteiro_aplicacao: { apresentacao: "Apres original" },
    });
    expect(first.ok).toBe(true);

    // Duplicate custom id_atividade against disk (even in a multi-item batch)
    const dupOnDisk = await service.registrarAtividades({
      itens: [
        {
          id_atividade: "AT-CUSTOM-02",
          id_perfil: "Estudante-7B-Sol",
          titulo: "Atividade Nova",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          conteudo_atividade: "Conteúdo novo",
          roteiro_aplicacao: { apresentacao: "Apres nova" },
        },
        {
          id_atividade: "AT-CUSTOM-01",
          id_perfil: "Estudante-7B-Sol",
          titulo: "Tentativa Duplicada",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          conteudo_atividade: "Conteúdo duplicado",
          roteiro_aplicacao: { apresentacao: "Apres dup" },
        },
      ],
    });
    expect(dupOnDisk.ok).toBe(false);
    expect(dupOnDisk.erro).toMatch(/AT-CUSTOM-01/);
    const allSaved = await repo.listAtividades();
    expect(allSaved).toHaveLength(1);
    expect(allSaved[0].titulo).toBe("Atividade Original");
  });
});
