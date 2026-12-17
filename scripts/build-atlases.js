// scripts/build-atlases.js
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { CONFIG } from "../js/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const ALLOWED_EXTS = new Set([".webp", ".png", ".jpg", ".jpeg"]);

const CELL_SIZE = 160; // Размер одной ячейки (160x160)
const COLS = 6;       // Колонок в листе
const ROWS = 6;       // Рядов в листе
const WEBP_QUALITY = 80;
const FIT_POSITION = "centre"; // Стабильное центрирование вместо "attention"

function formatDisplayName(filename) {
  const baseName = path.parse(filename).name;
  return baseName
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatId(filename) {
  const baseName = path.parse(filename).name;
  return baseName
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "");
}

async function loadOptionalOffsets(manifestOutPath) {
  const candidates = [
    path.join(path.dirname(manifestOutPath), "atlas-offsets.json"),
    path.resolve(ROOT_DIR, "scripts/atlas-offsets.json"),
    path.resolve(ROOT_DIR, "js/atlas-offsets.json")
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      try {
        const raw = await fsp.readFile(filePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return parsed;
        }
      } catch (err) {
        console.warn(`[WARN] Не удалось прочитать ${filePath}:`, err.message);
      }
    }
  }
  return {};
}

function scanCharactersFromFolder(imagesFolderRel, bubbleFolderRel) {
  const targetDir = path.resolve(ROOT_DIR, imagesFolderRel);
  if (!fs.existsSync(targetDir)) {
    throw new Error(`Папка с картинками не найдена: ${targetDir}`);
  }

  const files = fs
    .readdirSync(targetDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => ALLOWED_EXTS.has(path.extname(name).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

  const webFolder = imagesFolderRel.replace(/\\/g, "/").replace(/\/+$/, "");
  const webBubbleFolder = bubbleFolderRel
    ? bubbleFolderRel.replace(/\\/g, "/").replace(/\/+$/, "")
    : null;

  return files.map((file, idx) => {
    const id = formatId(file) || `hero_${idx + 1}`;
    const name = formatDisplayName(file);
    const splashPath = `${webFolder}/${file}`;

    let bubblePath = splashPath;
    if (webBubbleFolder) {
      const candidateBubble = path.resolve(ROOT_DIR, webBubbleFolder, file);
      if (fs.existsSync(candidateBubble)) {
        bubblePath = `${webBubbleFolder}/${file}`;
      }
    }

    return {
      id,
      name,
      image: splashPath,
      bubbleImage: bubblePath,
      _srcFilePath: path.join(targetDir, file)
    };
  });
}

async function buildCenteredTile(srcFilePath, cellSize, offsetX = 0, offsetY = 0) {
  const baseBuffer = await sharp(srcFilePath)
    .resize(cellSize, cellSize, {
      fit: "cover",
      position: FIT_POSITION
    })
    .toBuffer();

  const shiftX = Math.round(Number(offsetX) || 0);
  const shiftY = Math.round(Number(offsetY) || 0);

  if (shiftX === 0 && shiftY === 0) {
    return sharp(baseBuffer).webp({ quality: WEBP_QUALITY }).toBuffer();
  }

  // Если нужен точечный сдвиг персонажа внутри ячейки — кропаем со сдвигом и растягиваем обратно в cellSize
  const insetX = Math.min(Math.abs(shiftX), Math.floor(cellSize * 0.35));
  const insetY = Math.min(Math.abs(shiftY), Math.floor(cellSize * 0.35));
  const cropW = Math.max(1, cellSize - insetX);
  const cropH = Math.max(1, cellSize - insetY);

  const left = shiftX > 0 ? insetX : 0;
  const top = shiftY > 0 ? insetY : 0;

  return sharp(baseBuffer)
    .extract({ left, top, width: cropW, height: cropH })
    .resize(cellSize, cellSize, {
      fit: "fill"
    })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

async function main() {
  const imagesFolderRel = CONFIG.imagesFolder || "assets/images/splashGenshin/webp";
  const bubbleFolderRel = CONFIG.bubbleFolder || null;
  const manifestOutPath = path.resolve(ROOT_DIR, CONFIG.manifestPath || "data/characters.json");
  const offsetsMap = await loadOptionalOffsets(manifestOutPath);

  // Кладём атласы рядом с папкой imagesFolder: например assets/images/splashGenshin/atlases
  const parentOfImages = path.dirname(path.resolve(ROOT_DIR, imagesFolderRel));
  const outAtlasesAbsDir = path.join(parentOfImages, "atlases");
  const outAtlasesRelDir = path
    .relative(ROOT_DIR, outAtlasesAbsDir)
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");

  const scannedChars = scanCharactersFromFolder(imagesFolderRel, bubbleFolderRel);
  await fsp.mkdir(outAtlasesAbsDir, { recursive: true });

  // Удаляем старые atlas-*.webp перед сборкой, чтобы не оставались хвосты при уменьшении числа файлов
  const existingEntries = await fsp.readdir(outAtlasesAbsDir, { withFileTypes: true });
  for (const entry of existingEntries) {
    if (entry.isFile() && /^atlas-\d+\.webp$/i.test(entry.name)) {
      await fsp.unlink(path.join(outAtlasesAbsDir, entry.name));
    }
  }

  const perAtlas = COLS * ROWS;
  const totalAtlases = Math.ceil(scannedChars.length / perAtlas);
  const finalCharacters = [];

  for (let atlasIdx = 0; atlasIdx < totalAtlases; atlasIdx++) {
    const start = atlasIdx * perAtlas;
    const chunk = scannedChars.slice(start, start + perAtlas);

    const atlasFileName = `atlas-${atlasIdx}.webp`;
    const atlasFilePath = path.join(outAtlasesAbsDir, atlasFileName);
    const atlasPublicUrl = `${outAtlasesRelDir}/${atlasFileName}`;

    const composites = [];

    for (let i = 0; i < chunk.length; i++) {
      const charItem = chunk[i];
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const left = col * CELL_SIZE;
      const top = row * CELL_SIZE;

      const customOffset = offsetsMap[charItem.id] || offsetsMap[charItem.name] || {};
      const tileBuffer = await buildCenteredTile(
        charItem._srcFilePath,
        CELL_SIZE,
        customOffset.x ?? customOffset.offsetX ?? 0,
        customOffset.y ?? customOffset.offsetY ?? 0
      );

      composites.push({
        input: tileBuffer,
        left,
        top
      });

      const spriteData = {
        atlas: atlasPublicUrl,
        cols: COLS,
        rows: ROWS,
        col,
        row,
        index: i,
        cellSize: CELL_SIZE
      };

      finalCharacters.push({
        id: charItem.id,
        name: charItem.name,
        image: charItem.image,
        bubbleImage: charItem.bubbleImage,
        sprite: spriteData,
        atlas: spriteData
      });
    }

    await sharp({
      create: {
        width: COLS * CELL_SIZE,
        height: ROWS * CELL_SIZE,
        channels: 4,
        background: { r: 35, g: 48, b: 72, alpha: 1 }
      }
    })
      .composite(composites)
      .webp({ quality: WEBP_QUALITY })
      .toFile(atlasFilePath);

    console.log(`[OK] ${atlasFileName}: ${composites.length} персонажей`);
  }

  const webFolder = imagesFolderRel.replace(/\\/g, "/").replace(/\/+$/, "");
  const manifest = {
    fandom: path.basename(webFolder),
    generatedAt: new Date().toISOString(),
    count: finalCharacters.length,
    atlases: Array.from({ length: totalAtlases }, (_, idx) => `${outAtlasesRelDir}/atlas-${idx}.webp`),
    characters: finalCharacters
  };

  await fsp.mkdir(path.dirname(manifestOutPath), { recursive: true });
  await fsp.writeFile(manifestOutPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log(
    `[DONE] Персонажей: ${finalCharacters.length}, атласов: ${totalAtlases} -> ${CONFIG.manifestPath}`
  );
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});