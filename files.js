import { zipSync, unzipSync, strToU8, strFromU8 } from "./fflate.js";

const mime = "application/zip";
const types = [
  { description: "Pinboard board", accept: { [mime]: [".pinboard"] } },
];

async function pack({ items, blobs, x, y, z, name }) {
  const files = Object.create(null);
  const images = [];
  for (const [key, blob] of blobs) {
    const type = blob.type.split(";")[0];
    const ext =
      type === "image/svg+xml"
        ? "svg"
        : type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "img";
    const path = "images/" + images.length + "." + ext;
    images.push({ key, path, type });
    files[path] = new Uint8Array(await blob.arrayBuffer());
  }
  files["board.json"] = strToU8(
    JSON.stringify({ version: 1, name, x, y, z, items, images }),
  );
  return new Blob([zipSync(files, { level: 0 })], { type: mime });
}

function check(condition) {
  if (!condition) throw new Error("Invalid Pinboard file");
}
export async function unpack(file) {
  // Only accept the stored (uncompressed) entries written by pack.
  const paths = new Set();
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      check(
        entry.compression === 0 &&
          entry.size === entry.originalSize &&
          (entry.name === "board.json" ||
            /^images\/\d+\.[a-z0-9]+$/i.test(entry.name)) &&
          !paths.has(entry.name),
      );
      paths.add(entry.name);
      return true;
    },
  });
  check(files["board.json"]);
  const { version, items, images, x, y, z } = JSON.parse(
    strFromU8(files["board.json"]),
  );
  check(
    version === 1 &&
      Array.isArray(items) &&
      Array.isArray(images) &&
      [x, y, z].every(Number.isFinite) &&
      z >= 0.01 &&
      z <= 32,
  );
  const keys = new Map(),
    blobs = [];
  for (const { key, path, type } of images) {
    check(
      typeof key === "string" &&
        !keys.has(key) &&
        paths.has(path) &&
        /^image\/[a-z0-9.+-]+$/i.test(type),
    );
    const blob = new Blob([files[path]], { type });
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    try {
      await img.decode();
    } finally {
      URL.revokeObjectURL(img.src);
    }
    const id = crypto.randomUUID();
    keys.set(key, id);
    blobs.push([id, blob]);
  }
  const clean = items.map(({ key, x, y, w, h }) => {
    check(
      keys.has(key) && [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0,
    );
    return { id: crypto.randomUUID(), key: keys.get(key), x, y, w, h };
  });
  return {
    items: clean,
    blobs,
    x,
    y,
    z,
    name: file.name.replace(/\.pinboard$/i, "") || "Untitled",
  };
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function saveFile(board, handle) {
  const suggestedName = board.name + ".pinboard";
  if (!handle && window.showSaveFilePicker) {
    handle = await window.showSaveFilePicker({ suggestedName, types });
  }
  const blob = await pack(board);
  if (!handle) {
    download(blob, suggestedName);
    return;
  }
  const stream = await handle.createWritable();
  await stream.write(blob);
  await stream.close();
  return handle;
}

async function png(items) {
  const left = Math.min(...items.map((i) => i.x)),
    top = Math.min(...items.map((i) => i.y));
  const w = Math.max(...items.map((i) => i.x + i.w)) - left,
    h = Math.max(...items.map((i) => i.y + i.h)) - top;
  const scale = Math.min(1, 8192 / w, 8192 / h, Math.sqrt(32000000 / (w * h)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  const images = items.map((i) => document.getElementById(i.id));
  await Promise.all(images.map((img) => img.decode()));
  items.forEach((i, n) =>
    ctx.drawImage(images[n], i.x - left, i.y - top, i.w, i.h),
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new Error("PNG export failed")),
    ),
  );
}
export async function exportImage(items, name, copy) {
  const data = png(structuredClone(items));
  if (copy) {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": data })]);
  } else download(await data, name + ".png");
}
