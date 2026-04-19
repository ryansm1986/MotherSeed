import { createWriteStream } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { pipeline } from "node:stream/promises";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const manifestPath = path.join(repoRoot, "assets", "packs.manifest.json");
const googleFolderMime = "application/vnd.google-apps.folder";
const requestedPackIds = new Set(parseRequestedPackIds(process.argv.slice(2)));

function parseRequestedPackIds(args) {
  const ids = [];
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === "--pack" && index + 1 < args.length) {
      ids.push(args[index + 1]);
      index += 1;
      continue;
    }
    if (token.startsWith("--")) {
      continue;
    }
    ids.push(token);
  }
  return ids;
}

function toPosixPath(value) {
  return value.split(path.sep).join("/");
}

function sanitizePathSegment(value) {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "unnamed";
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

async function readManifest() {
  const raw = await fs.readFile(manifestPath, "utf8");
  return JSON.parse(raw);
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "MotherSeed Asset Sync/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`Request failed for ${url} with status ${response.status}.`);
  }

  return response.text();
}

function extractGoogleDriveIvdLiteral(html) {
  const match = html.match(/window\['_DRIVE_ivd'\]\s*=\s*('(?:\\.|[^'])*')/s);
  if (!match) {
    throw new Error("Google Drive folder payload was not found.");
  }
  return match[1];
}

function decodeGoogleDriveEntries(html, folderId) {
  const literal = extractGoogleDriveIvdLiteral(html);
  const payloadText = vm.runInNewContext(literal);
  const payload = vm.runInNewContext(payloadText);
  const seen = new Map();

  const visit = (node) => {
    if (!Array.isArray(node)) {
      return;
    }

    if (
      typeof node[0] === "string" &&
      Array.isArray(node[1]) &&
      typeof node[2] === "string" &&
      typeof node[3] === "string"
    ) {
      const parentIds = node[1].filter((value) => typeof value === "string");
      if (parentIds.includes(folderId) && !seen.has(node[0])) {
        seen.set(node[0], {
          id: node[0],
          parentIds,
          name: node[2],
          mimeType: node[3]
        });
      }
    }

    for (const value of node) {
      visit(value);
    }
  };

  visit(payload);
  return [...seen.values()].sort((left, right) => left.name.localeCompare(right.name));
}

async function listGoogleDriveFolder(folderId) {
  const html = await fetchText(`https://drive.google.com/drive/folders/${folderId}?usp=sharing`);
  return decodeGoogleDriveEntries(html, folderId);
}

async function downloadGoogleDriveFile(entry, targetPath) {
  const response = await fetch(`https://drive.google.com/uc?export=download&id=${entry.id}`, {
    redirect: "follow",
    headers: {
      "user-agent": "MotherSeed Asset Sync/1.0"
    }
  });

  if (!response.ok || !response.body) {
    throw new Error(`Download failed for ${entry.name} (${entry.id}) with status ${response.status}.`);
  }

  await ensureDirectory(path.dirname(targetPath));
  await pipeline(response.body, createWriteStream(targetPath));
}

async function syncGoogleDriveFolder(folderId, destinationDir, relativePrefix = "", visitedFolders = new Set()) {
  if (visitedFolders.has(folderId)) {
    return [];
  }
  visitedFolders.add(folderId);

  const entries = await listGoogleDriveFolder(folderId);
  const downloaded = [];

  for (const entry of entries) {
    const safeName = sanitizePathSegment(entry.name);
    const relativePath = relativePrefix ? path.posix.join(relativePrefix, safeName) : safeName;
    const targetPath = path.join(destinationDir, relativePath);

    if (entry.mimeType === googleFolderMime) {
      const nested = await syncGoogleDriveFolder(entry.id, destinationDir, relativePath, visitedFolders);
      downloaded.push(...nested);
      continue;
    }

    if (!(await pathExists(targetPath))) {
      console.log(`Downloading ${relativePath}`);
      await downloadGoogleDriveFile(entry, targetPath);
    }
    downloaded.push(relativePath);
  }

  return downloaded;
}

async function fetchPack(pack) {
  const rawDir = path.join(repoRoot, pack.rawDir);
  await ensureDirectory(rawDir);

  if (pack.provider === "google-drive-folder") {
    const folderId = pack.providerConfig?.folderId;
    if (!folderId) {
      throw new Error(`Pack ${pack.id} is missing providerConfig.folderId.`);
    }

    const downloadedFiles = await syncGoogleDriveFolder(folderId, rawDir);
    return {
      id: pack.id,
      downloadedCount: downloadedFiles.length,
      rawDir: pack.rawDir
    };
  }

  throw new Error(`Unsupported provider: ${pack.provider}`);
}

async function main() {
  const manifest = await readManifest();
  const packs = requestedPackIds.size > 0 ? manifest.packs.filter((pack) => requestedPackIds.has(pack.id)) : manifest.packs;

  if (packs.length === 0) {
    throw new Error("No matching asset packs were selected.");
  }

  const results = [];
  for (const pack of packs) {
    console.log(`Fetching ${pack.name}...`);
    const result = await fetchPack(pack);
    results.push(result);
    console.log(`Fetched ${pack.name}: ${result.downloadedCount} files into ${toPosixPath(result.rawDir)}.`);
  }

  console.log(`Fetched ${results.length} asset pack(s).`);
}

main().catch((error) => {
  console.error("Failed to fetch asset packs.");
  console.error(error);
  process.exitCode = 1;
});
