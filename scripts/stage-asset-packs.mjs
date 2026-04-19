import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const manifestPath = path.join(repoRoot, "assets", "packs.manifest.json");
const args = new Set(process.argv.slice(2));
const shouldClean = args.has("--clean");
const hiddenNames = new Set([".DS_Store", "Thumbs.db"]);
const ignoredDirectories = new Set([".git", "__MACOSX"]);

function toPosixPath(value) {
  return value.split(path.sep).join("/");
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureDirectory(targetPath) {
  await fs.mkdir(targetPath, { recursive: true });
}

async function removeChildren(targetPath) {
  if (!(await pathExists(targetPath))) {
    return;
  }

  const entries = await fs.readdir(targetPath);
  await Promise.all(entries.map((entry) => fs.rm(path.join(targetPath, entry), { recursive: true, force: true })));
}

async function readManifest() {
  const raw = await fs.readFile(manifestPath, "utf8");
  return JSON.parse(raw);
}

async function collectRuntimeFiles(rootDir, allowedExtensions) {
  const files = [];

  async function walk(currentDir) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (hiddenNames.has(entry.name)) {
        continue;
      }

      const absolutePath = path.join(currentDir, entry.name);
      const relativePath = path.relative(rootDir, absolutePath);
      if (entry.isDirectory()) {
        if (ignoredDirectories.has(entry.name)) {
          continue;
        }
        await walk(absolutePath);
        continue;
      }

      const extension = path.extname(entry.name).toLowerCase();
      if (!allowedExtensions.has(extension)) {
        continue;
      }

      files.push(toPosixPath(relativePath));
    }
  }

  if (await pathExists(rootDir)) {
    await walk(rootDir);
  }

  files.sort();
  return files;
}

async function copyRuntimeFiles(rawDir, outputDir, relativeFiles) {
  for (const relativeFile of relativeFiles) {
    const sourcePath = path.join(rawDir, relativeFile);
    const targetPath = path.join(outputDir, relativeFile);
    await ensureDirectory(path.dirname(targetPath));
    await fs.copyFile(sourcePath, targetPath);
  }
}

function buildSourcesText(pack, stagedFiles) {
  const lines = [
    `Pack: ${pack.name}`,
    `ID: ${pack.id}`,
    `Provider: ${pack.provider}`,
    `License: ${pack.license}`,
    `Preferred runtime format: ${pack.preferredRuntimeFormat}`,
    `Raw source directory: ${pack.rawDir}`,
    `Staged runtime files: ${stagedFiles.length}`,
    ""
  ];

  for (const source of pack.sources) {
    lines.push(`${source.kind}: ${source.url}`);
  }

  if (pack.notes) {
    lines.push("");
    lines.push(`Notes: ${pack.notes}`);
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  const manifest = await readManifest();
  const publicRoot = path.join(repoRoot, manifest.publicRoot);
  const defaultExtensions = new Set(manifest.defaultRuntimeExtensions.map((value) => value.toLowerCase()));

  await ensureDirectory(publicRoot);
  if (shouldClean) {
    await removeChildren(publicRoot);
  }

  const stagedPacks = [];

  for (const pack of manifest.packs) {
    const rawDir = path.join(repoRoot, pack.rawDir);
    const outputDir = path.join(publicRoot, pack.publishDir);
    const allowedExtensions = new Set((pack.runtimeExtensions ?? manifest.defaultRuntimeExtensions).map((value) => value.toLowerCase()));

    await ensureDirectory(outputDir);
    if (shouldClean) {
      await removeChildren(outputDir);
    }

    const rawExists = await pathExists(rawDir);
    const runtimeFiles = rawExists ? await collectRuntimeFiles(rawDir, allowedExtensions) : [];

    if (runtimeFiles.length > 0) {
      await copyRuntimeFiles(rawDir, outputDir, runtimeFiles);
    }

    const packMetadata = {
      id: pack.id,
      name: pack.name,
      category: pack.category,
      provider: pack.provider,
      license: pack.license,
      preferredRuntimeFormat: pack.preferredRuntimeFormat,
      rawDir: pack.rawDir,
      publicDir: toPosixPath(path.relative(repoRoot, outputDir)),
      starterUse: pack.starterUse,
      notes: pack.notes,
      sources: pack.sources,
      status: !rawExists ? "missing-source" : runtimeFiles.length === 0 ? "no-runtime-files" : "staged",
      runtimeFileCount: runtimeFiles.length,
      runtimeFiles,
      stagedAt: new Date().toISOString()
    };

    await fs.writeFile(path.join(outputDir, "pack.json"), `${JSON.stringify(packMetadata, null, 2)}\n`, "utf8");
    await fs.writeFile(path.join(outputDir, "SOURCES.txt"), buildSourcesText(pack, runtimeFiles), "utf8");

    stagedPacks.push({
      ...packMetadata,
      rawExists
    });
  }

  const index = {
    version: manifest.version,
    generatedAt: new Date().toISOString(),
    packs: stagedPacks.map((pack) => ({
      id: pack.id,
      name: pack.name,
      category: pack.category,
      provider: pack.provider,
      license: pack.license,
      publicDir: pack.publicDir,
      status: pack.status,
      runtimeFileCount: pack.runtimeFileCount,
      starterUse: pack.starterUse,
      sources: pack.sources
    }))
  };

  await fs.writeFile(path.join(publicRoot, "index.json"), `${JSON.stringify(index, null, 2)}\n`, "utf8");

  const stagedCount = stagedPacks.filter((pack) => pack.status === "staged").length;
  console.log(`Staged ${stagedCount}/${stagedPacks.length} asset packs into ${toPosixPath(path.relative(repoRoot, publicRoot))}.`);
}

main().catch((error) => {
  console.error("Failed to stage asset packs.");
  console.error(error);
  process.exitCode = 1;
});
