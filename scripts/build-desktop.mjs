import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const binary = process.platform === "win32" ? "electron-builder.cmd" : "electron-builder";
const builder = path.join(root, "node_modules", ".bin", binary);
const env = {
  ...process.env,
  ELECTRON_BUILDER_BINARIES_MIRROR:
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||
    "https://npmmirror.com/mirrors/electron-builder-binaries/",
};

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function findFile(directory, name) {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch {
    return "";
  }
  for (const entry of entries) {
    const candidate = path.join(directory, entry.name);
    if (entry.isFile() && entry.name === name) return candidate;
    if (entry.isDirectory()) {
      const found = await findFile(candidate, name);
      if (found) return found;
    }
  }
  return "";
}

function expandArchive(archive, destination) {
  if (process.platform === "win32") {
    const script = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; Add-Type -AssemblyName System.IO.Compression.FileSystem; if (Test-Path -LiteralPath '${destination.replaceAll("'", "''")}') { Get-ChildItem -LiteralPath '${destination.replaceAll("'", "''")}' -Force | Remove-Item -Recurse -Force }; New-Item -ItemType Directory -Path '${destination.replaceAll("'", "''")}' -Force | Out-Null; [IO.Compression.ZipFile]::ExtractToDirectory('${archive.replaceAll("'", "''")}', '${destination.replaceAll("'", "''")}')`;
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const result = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error("无法解压 Electron Windows 运行时");
    return;
  }
  const result = spawnSync("unzip", ["-q", archive, "-d", destination], { stdio: "inherit" });
  if (result.status !== 0) throw new Error("无法解压 Electron Windows 运行时");
}

async function ensureElectronDistribution() {
  const electronDir = path.join(root, "node_modules", "electron");
  const electronDist = path.join(electronDir, "dist");
  const executable = path.join(electronDist, "electron.exe");
  if (await fileExists(executable)) return;

  const electronPackage = JSON.parse(
    await fs.readFile(path.join(electronDir, "package.json"), "utf8"),
  );
  console.log("Electron runtime is missing, restoring the cached Windows runtime…");
  const cacheRoot = process.env.electron_config_cache || path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
    "electron",
    "Cache",
  );
  const archiveName = `electron-v${electronPackage.version}-win32-x64.zip`;
  let archive = await findFile(cacheRoot, archiveName);
  if (!archive) {
    const installer = spawnSync(process.execPath, [path.join(electronDir, "install.js")], {
      cwd: electronDir,
      stdio: "inherit",
      env: { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: undefined },
    });
    if (installer.status !== 0) throw new Error("Electron Windows 运行时下载失败");
    archive = await findFile(cacheRoot, archiveName);
  }
  if (!archive) throw new Error(`找不到 Electron 运行时压缩包：${archiveName}`);
  await fs.mkdir(electronDist, { recursive: true });
  expandArchive(archive, electronDist);
  await fs.writeFile(path.join(electronDir, "path.txt"), "electron.exe", "utf8");
  if (!(await fileExists(executable))) {
    throw new Error(`Electron runtime was not restored at ${executable}`);
  }
}

await ensureElectronDistribution();

const obfuscation = spawnSync(
  process.execPath,
  [path.join(process.cwd(), "scripts", "obfuscate-release.mjs")],
  {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
  },
);

if (obfuscation.error) throw obfuscation.error;
if (obfuscation.status !== 0) process.exit(obfuscation.status ?? 1);

const result = spawnSync(
  builder,
  [
    "--win",
    "nsis",
    "--publish",
    "never",
    "--config.electronDist=node_modules/electron/dist",
  ],
  {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  },
);

if (result.error) throw result.error;
process.exit(result.status ?? 1);
