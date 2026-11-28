import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_SERVER_KEY = "acolhia";

function pad2(n) {
  return String(n).padStart(2, "0");
}

function makeBackupTimestamp(date = new Date()) {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
  );
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEnoent(error) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

async function writeTextAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const tmpPath = `${filePath}.${suffix}.tmp`;
  try {
    await fs.writeFile(tmpPath, content, "utf8");
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

async function copyDirectoryRecursive(srcDir, destDir) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirectoryRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

/**
 * Safely merges a single MCP server entry into an existing (or new) JSON config
 * file without clobbering existing top-level keys or sibling MCP servers.
 * Aborts cleanly on malformed JSON before creating any backup or modifying disk.
 */
export async function mergeMcpConfig(
  configPath,
  serverEntry,
  serverKey = DEFAULT_SERVER_KEY,
  containerKey = "mcpServers"
) {
  let existingRaw = null;
  try {
    existingRaw = await fs.readFile(configPath, "utf8");
  } catch (error) {
    if (!isEnoent(error)) {
      throw error;
    }
  }

  let parsed = {};
  let backupPath;

  if (existingRaw !== null) {
    let rawJson;
    if (existingRaw.trim() === "") {
      rawJson = {};
    } else {
      try {
        rawJson = JSON.parse(existingRaw);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        throw new Error(
          `JSON inválido em "${configPath}" (${msg}). O arquivo não foi alterado.`
        );
      }
    }

    if (!isPlainObject(rawJson)) {
      throw new Error(
        `JSON inválido em "${configPath}": esperado objeto JSON na raiz. O arquivo não foi alterado.`
      );
    }

    const existingContainer = rawJson[containerKey];
    if (existingContainer !== undefined && !isPlainObject(existingContainer)) {
      throw new Error(
        `JSON inválido em "${configPath}": o campo "${containerKey}" precisa ser um objeto. O arquivo não foi alterado.`
      );
    }

    parsed = rawJson;
    backupPath = `${configPath}.${makeBackupTimestamp()}.bak`;
    await fs.writeFile(backupPath, existingRaw, "utf8");
  }

  const nextContainer = {
    ...(isPlainObject(parsed[containerKey]) ? parsed[containerKey] : {}),
    [serverKey]: serverEntry,
  };

  const nextConfig = {
    ...parsed,
    [containerKey]: nextContainer,
  };

  await writeTextAtomic(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`);

  return backupPath ? { changed: true, backupPath } : { changed: true };
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Detects installed AI players and their local configuration locations across
 * Windows, macOS, and Linux without modifying anything.
 */
export async function detectInstalledPlayers({
  homeDir = os.homedir(),
  env = process.env,
  platform = process.platform,
} = {}) {
  const xdgConfig = env.XDG_CONFIG_HOME || path.join(homeDir, ".config");
  const appData = env.APPDATA || path.join(homeDir, "AppData", "Roaming");

  const claudeDesktopConfigPath =
    platform === "win32"
      ? path.join(appData, "Claude", "claude_desktop_config.json")
      : platform === "darwin"
        ? path.join(
            homeDir,
            "Library",
            "Application Support",
            "Claude",
            "claude_desktop_config.json"
          )
        : path.join(xdgConfig, "Claude", "claude_desktop_config.json");

  const vscodeUserDir =
    platform === "win32"
      ? path.join(appData, "Code", "User")
      : platform === "darwin"
        ? path.join(homeDir, "Library", "Application Support", "Code", "User")
        : path.join(xdgConfig, "Code", "User");

  const agyConfigDir = path.join(homeDir, ".gemini", "config");
  const claudeCodeJson = path.join(homeDir, ".claude.json");
  const claudeCodeDir = path.join(homeDir, ".claude");
  const geminiCliDir = path.join(homeDir, ".gemini");
  const geminiSettingsPath = path.join(geminiCliDir, "settings.json");

  const [agyExists, claudeDesktopDirExists, claudeCodeExists, vscodeExists, geminiExists] =
    await Promise.all([
      pathExists(agyConfigDir),
      pathExists(path.dirname(claudeDesktopConfigPath)),
      Promise.all([pathExists(claudeCodeJson), pathExists(claudeCodeDir)]).then(
        ([a, b]) => a || b
      ),
      pathExists(vscodeUserDir),
      pathExists(geminiSettingsPath),
    ]);

  return [
    {
      id: "antigravity",
      name: "Antigravity",
      detected: agyExists,
      configPath: path.join(agyConfigDir, "mcp_config.json"),
      containerKey: "mcpServers",
      extraNote: "Conecta o AcolhIA automaticamente no Antigravity com todas as habilidades e regras.",
    },
    {
      id: "claude-desktop",
      name: "Claude Desktop",
      detected: claudeDesktopDirExists,
      configPath: claudeDesktopConfigPath,
      containerKey: "mcpServers",
      extraNote: "Conecta o AcolhIA no Claude Desktop com tutorial, guias e salvamento automático.",
    },
    {
      id: "claude-code",
      name: "Claude Code",
      detected: claudeCodeExists,
      configPath: claudeCodeJson,
      containerKey: "mcpServers",
      extraNote: "Conecta o AcolhIA e instala as 6 habilidades no Claude Code.",
    },
    {
      id: "copilot",
      name: "GitHub Copilot / VS Code",
      detected: vscodeExists,
      configPath: path.join(vscodeUserDir, "mcp.json"),
      containerKey: "servers",
      extraNote: "Conecta o AcolhIA automaticamente no VS Code / Copilot.",
    },
    {
      id: "gemini-cli",
      name: "Gemini CLI",
      detected: geminiExists,
      configPath: geminiSettingsPath,
      containerKey: "mcpServers",
      extraNote: "Conecta o AcolhIA e instala as habilidades no Gemini CLI.",
    },
  ];
}

/**
 * Installs MCP server configuration and player-specific skills/rules using the
 * current Node executable path for GUI host PATH portability.
 */
export async function installForPlayer(
  player,
  rootDir,
  homeDir,
  nodeExecPath = process.execPath
) {
  const stdioPath = path.resolve(rootDir, "dist", "mcp", "stdio.js");
  const serverEntry =
    player.containerKey === "servers"
      ? { type: "stdio", command: nodeExecPath, args: [stdioPath] }
      : { command: nodeExecPath, args: [stdioPath] };

  const mergeRes = await mergeMcpConfig(
    player.configPath,
    serverEntry,
    DEFAULT_SERVER_KEY,
    player.containerKey
  );

  if (player.id === "antigravity") {
    const agySrc = path.join(rootDir, "dist", "players", "antigravity");
    const agyDest = path.join(
      homeDir,
      ".gemini",
      "config",
      "plugins",
      "acolhia"
    );
    await fs.mkdir(agyDest, { recursive: true });
    await fs.copyFile(path.join(agySrc, "plugin.json"), path.join(agyDest, "plugin.json"));
    await copyDirectoryRecursive(path.join(agySrc, "skills"), path.join(agyDest, "skills"));
    await copyDirectoryRecursive(path.join(agySrc, "rules"), path.join(agyDest, "rules"));
    if (await pathExists(path.join(agySrc, "assets"))) {
      await copyDirectoryRecursive(path.join(agySrc, "assets"), path.join(agyDest, "assets"));
    }
    await fs.copyFile(path.join(agySrc, "README.md"), path.join(agyDest, "README.md"));
  } else if (player.id === "claude-code") {
    const skillsSrc = path.join(rootDir, "dist", "players", "claude", "skills");
    const skillsDest = path.join(homeDir, ".claude", "skills");
    await copyDirectoryRecursive(skillsSrc, skillsDest);
  } else if (player.id === "gemini-cli") {
    const skillsSrc = path.join(rootDir, "dist", "players", "gemini", "skills");
    const skillsDest = path.join(homeDir, ".gemini", "skills");
    await copyDirectoryRecursive(skillsSrc, skillsDest);
  }

  return mergeRes;
}

function printPacoteWebInstructions(rootDir) {
  const zipPath = path.join(rootDir, "dist", "pacote-web.zip");
  const folderPath = path.join(rootDir, "dist", "pacote-web");
  output.write("\n============================================================\n");
  output.write("  MODO NAVEGADOR (Para computador da escola ou uso na web)\n");
  output.write("============================================================\n");
  output.write(
    "Se o computador da escola for bloqueado ou se você usa ChatGPT Web, Gemini Gems ou Claude Web:\n\n"
  );
  output.write(`  1. Pegue o arquivo pronto: ${zipPath}\n`);
  output.write(`     (ou a pasta descompactada: ${folderPath})\n`);
  output.write("  2. Abra INSTRUCOES-PARA-COLAR.md e cole no seu Projeto/Gem.\n");
  output.write("  3. Anexe MEU-CADERNO-INCLUSAO.md no início das conversas.\n");
  output.write("  4. Leia COMO-COMECAR-EM-3-PASSOS.md sempre que precisar.\n\n");
  output.write(
    "Lembrete LGPD: guarde seu caderno em pendrive ou Drive pessoal com senha.\n"
  );
  output.write("Nunca envie em grupos de WhatsApp ou e-mails compartilhados.\n\n");
}

/**
 * Ensures compiled MCP entrypoint and packaged Web bundle exist before running
 * player installation, invoking `npm.cmd` with `shell: true` on Windows.
 */
export async function ensureBuilt(
  rootDir,
  { execFileSyncFn, platform = process.platform, buildAllPackagesFn } = {}
) {
  const stdioPath = path.join(rootDir, "dist", "mcp", "stdio.js");
  if (!(await pathExists(stdioPath))) {
    output.write(
      'Aviso: o servidor ainda não foi compilado. Gerando build e pacotes antes de continuar...\n'
    );
    const execFn =
      execFileSyncFn ?? (await import("node:child_process")).execFileSync;
    const npmCmd = platform === "win32" ? "npm.cmd" : "npm";
    const execOpts = {
      cwd: rootDir,
      stdio: "inherit",
      shell: platform === "win32",
    };
    execFn(npmCmd, ["run", "build"], execOpts);
    execFn(npmCmd, ["run", "pack:all"], execOpts);
  } else if (!(await pathExists(path.join(rootDir, "dist", "pacote-web.zip")))) {
    const buildFn =
      buildAllPackagesFn ?? (await import("./build-packages.mjs")).buildAllPackages;
    await buildFn(rootDir);
  }
}

async function runInstallerWizard() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(__dirname, "..");
  const homeDir = os.homedir();

  output.write("\n============================================================\n");
  output.write("  Instalador Guiado — AcolhIA (Educação Especial Inclusiva)\n");
  output.write("============================================================\n\n");
  output.write(
    "Lembrete essencial: o AcolhIA é uma ferramenta de auxílio e não substitui,\n"
  );
  output.write(
    "em hipótese alguma, a revisão por um profissional de educação inclusiva qualificado.\n\n"
  );
  output.write(
    "Este assistente prepara o AcolhIA nos seus aplicativos de IA sozinho —\n"
  );
  output.write(
    "você não precisa saber programação nem mexer em arquivos técnicos.\n"
  );
  output.write(
    "Antes de qualquer mudança, guardamos uma cópia de segurança automática.\n\n"
  );

  await ensureBuilt(rootDir);

  const players = await detectInstalledPlayers({ homeDir });
  const detected = players.filter((p) => p.detected);

  output.write("Aplicativos verificados neste computador:\n");
  players.forEach((p, idx) => {
    const status = p.detected ? "[ENCONTRADO]" : "[não detectado]";
    output.write(`  ${idx + 1}. ${p.name} ${status}\n`);
  });
  output.write("\n");

  const rl = createInterface({ input, output });
  try {
    output.write("Como você prefere continuar?\n");
    if (detected.length > 0) {
      output.write(
        `  [1] Configurar automaticamente todos os encontrados (${detected.map((p) => p.name).join(", ")})\n`
      );
    } else {
      output.write(
        "  [1] Configurar manualmente escolhendo da lista acima\n"
      );
    }
    output.write("  [2] Escolher aplicativos específicos pelo número\n");
    output.write(
      "  [3] Só quero o Pacote Web (ChatGPT/Gemini/Claude no navegador ou PC bloqueado)\n"
    );
    output.write("  [0] Sair\n\n");

    const choice = (await rl.question("Digite sua escolha (ex.: 1): ")).trim();

    if (choice === "0") {
      output.write("\nTudo bem! Você pode rodar o instalador novamente quando quiser.\n");
      return;
    }

    if (choice === "3") {
      printPacoteWebInstructions(rootDir);
      return;
    }

    let targets = [];
    if (choice === "1" && detected.length > 0) {
      targets = detected;
    } else {
      const nums = (
        await rl.question(
          "Digite os números separados por vírgula (ex.: 1,2): "
        )
      )
        .split(",")
        .map((n) => Number.parseInt(n.trim(), 10) - 1)
        .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < players.length);
      targets = Array.from(new Set(nums)).map((idx) => players[idx]);
    }

    if (targets.length === 0) {
      output.write(
        "\nNenhum aplicativo selecionado. Veja abaixo o caminho do Pacote Web para navegador:\n"
      );
      printPacoteWebInstructions(rootDir);
      return;
    }

    output.write("\nConfigurando com segurança...\n");
    for (const target of targets) {
      try {
        const res = await installForPlayer(target, rootDir, homeDir);
        output.write(`  ✓ ${target.name} configurado em: ${target.configPath}\n`);
        if (res.backupPath) {
          output.write(`    Cópia de segurança criada: ${res.backupPath}\n`);
        }
        output.write(`    (${target.extraNote})\n`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        output.write(`  ✗ Não foi possível configurar ${target.name}: ${msg}\n`);
      }
    }

    printPacoteWebInstructions(rootDir);
    output.write("Pronto! Abra seu aplicativo de IA e digite:\n");
    output.write('  "Quero fazer o tutorial guiado"\n\n');
  } finally {
    rl.close();
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  runInstallerWizard().catch((error) => {
    const msg = error instanceof Error ? error.message : String(error);
    process.stderr.write(`\n[instalador] Erro: ${msg}\n`);
    process.exit(1);
  });
}
