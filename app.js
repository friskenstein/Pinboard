import { saveFile, unpack, exportImage } from "./files.js";
const $ = (selector) => document.querySelector(selector);
const canvas = $("#canvas"),
  world = $("#world"),
  selection = $("#selection");
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
$(".mod").textContent = mod;
const icons = {
  select: ["Select (V)", "M4 3l16 8-7 2-3 7Z", true],
  hand: [
    "Pan (H or hold Space)",
    "M7 12V5a1.7 1.7 0 013.4 0v6-8a1.7 1.7 0 013.4 0v8-6a1.7 1.7 0 013.4 0v7-4a1.7 1.7 0 013.4 0v6a8 8 0 01-14 5l-4-6q-1-3 2-2l3 3",
  ],
  add: [
    "Add images",
    "M13 4H5Q3 4 3 6V18Q3 20 5 20H19Q21 20 21 18V11M3 16L8 11L13 16L16 13L21 18M11 8h.1M19 2v6m-3-3h6",
  ],
  undo: ["Undo", "M9 5l-6 6 6 6M3 11h11q7 0 7 8"],
  redo: ["Redo", "M15 5l6 6-6 6M21 11H10q-7 0-7 8"],
  appearance: [
    "Appearance",
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 2a10 10 0 0 0 0 20Z",
    true,
  ],
  light: [
    "Light",
    "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  ],
  dark: ["Dark", "M21 13A9 9 0 1 1 11 3a8 8 0 0 0 10 10Z"],
  system: [
    "System",
    "M4 3h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V5q0-2 2-2ZM12 17v4M8 21h8",
  ],
  help: [
    "Shortcuts (?)",
    "M22 12a10 10 0 11-20 0 10 10 0 1120 0M9 9a3 3 0 115 2q-2 1-2 3m0 3h.01",
  ],
  out: ["Zoom out", "M5 12h14"],
  in: ["Zoom in", "M5 12h14M12 5v14"],
  reset: ["Reset zoom (0)"],
  fit: [
    "Zoom to fit (Shift + 1)",
    "M4 9V5Q4 4 5 4H9M15 4H19Q20 4 20 5V9M20 15V19Q20 20 19 20H15M9 20H5Q4 20 4 19V15",
  ],
  top: ["Bring to front (Shift + ])", "M5 4h14M6 14l6-6 6 6M12 8v13"],
  up: ["Move forward (])", "M6 10l6-6 6 6M12 4v16"],
  down: ["Move backward ([)", "M6 14l6 6 6-6M12 20V4"],
  bottom: ["Send to back (Shift + [)", "M5 20h14M6 10l6 6 6-6M12 16V3"],
  duplicate: ["Duplicate", "M9 9h12v12H9zM5 15H3V3h12v2"],
  remove: ["Delete", "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"],
  stack: ["Images", "M2 8l10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5"],
};
function icon(name) {
  const [, path, fill] = icons[name];
  return path
    ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="${fill ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
    : "";
}
for (const [id, names] of Object.entries({
  tools: "select hand | add",
  history: "undo redo | appearance help",
  zoom: "out reset in | fit",
  layers: "top up down bottom | duplicate remove",
})) {
  $("#" + id).innerHTML = names
    .split(" ")
    .map((n) =>
      n === "|"
        ? "<b></b>"
        : `<button data-action="${n}" title="${icons[n][0]}" aria-label="${icons[n][0]}">${icon(n)}</button>`,
    )
    .join("");
}
const appearance = $("#appearance");
const toggle = $('[data-action="appearance"]');
toggle.removeAttribute("data-action");
toggle.popoverTargetElement = appearance;
const scheme = document.documentElement.style;
const choices = appearance.querySelectorAll("button");
function reflectTheme() {
  for (const choice of choices)
    choice.setAttribute(
      "aria-pressed",
      choice.value === (scheme.colorScheme || "system"),
    );
}
for (const choice of choices) {
  choice.insertAdjacentHTML("afterbegin", icon(choice.value));
  choice.onclick = () => {
    scheme.colorScheme = choice.value === "system" ? "" : choice.value;
    reflectTheme();
    appearance.hidePopover();
    try {
      localStorage.setItem("pinboard.theme", choice.value);
    } catch {
      notice("Appearance changed for this session only");
    }
  };
}
reflectTheme();
$("dl").innerHTML = Object.entries({
  Paste: mod + " V",
  Select: "V",
  Pan: "Scroll, Space + drag, or H",
  Zoom: "Pinch or " + mod + " + scroll",
  "Fit images": "Shift + 1",
  "Reset zoom": "0",
  "Move forward / back": "] / [",
  "Front / back": "Shift + ] / [",
  Duplicate: mod + " D",
  Delete: "Backspace",
  Undo: mod + " Z",
  Redo: mod + " Shift Z",
})
  .map(([label, key]) => `<dt>${label}</dt><dd>${key}</dd>`)
  .join("");
const button = (n) => $(`button[data-action="${n}"]`);
let items = [],
  selected,
  hand = false,
  space = false,
  drag,
  x = 0,
  y = 0,
  z = 1;
const assets = new Map(),
  past = [],
  future = [];
const current = () => items.find((i) => i.id === selected);
const point = (a, b) => ({ x: (a - x) / z, y: (b - y) / z });
const clamp = (n) => Math.min(32, Math.max(0.01, n));
let noticeTimer;
function notice(msg) {
  $("#toast").textContent = msg;
  $("#toast").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("#toast").hidden = true), 3200);
}
function render(moving = false) {
  world.style.transform = `translate(${x}px,${y}px) scale(${z})`;
  const step = (24 * z) / 2 ** Math.round(Math.log2(z));
  canvas.style.backgroundSize = step + "px " + step + "px";
  canvas.style.backgroundPosition = x + "px " + y + "px";
  canvas.classList.toggle("hand", hand || space || drag?.type === "pan");
  canvas.classList.toggle("dragging", drag?.type === "pan");
  if (!moving)
    for (const node of [...world.children])
      if (!items.some((i) => i.id === node.id)) node.remove();
  items.forEach((i, index) => {
    if (moving && i.id !== selected) return;
    let node = document.getElementById(i.id);
    if (!node) {
      node = new Image();
      node.src = assets.get(i.key).url;
      node.draggable = false;
      node.id = i.id;
      world.append(node);
    }
    node.style.cssText = `left:${i.x}px;top:${i.y}px;width:${i.w}px;height:${i.h}px;z-index:${index}`;
  });
  const i = current(),
    index = items.indexOf(i);
  selection.hidden = $("#layers").hidden = !i || hand;
  if (i)
    selection.style.cssText = `left:${x + i.x * z}px;top:${y + i.y * z}px;width:${i.w * z}px;height:${i.h * z}px`;
  button("reset").textContent = Math.round(z * 100) + "%";
  if (moving) return;
  $("#empty").hidden = !!items.length;
  $("#count").innerHTML =
    icon("stack") + items.length + (items.length === 1 ? " image" : " images");
  button("select").setAttribute("aria-pressed", !hand);
  button("hand").setAttribute("aria-pressed", hand);
  button("undo").disabled = !past.length;
  button("redo").disabled = !future.length;
  button("up").disabled = button("top").disabled = index === items.length - 1;
  button("down").disabled = button("bottom").disabled = index === 0;
}
let db,
  saveTimer,
  boardId = "current",
  boardName = "Untitled",
  switching = false;
const handles = new Map();
const menu = $("#file-menu"),
  nameField = $("#board-name"),
  boards = $("#boards");
function snapshot() {
  const used = new Set(items.map((i) => i.key));
  const blobs = [...used].map((key) => [key, assets.get(key).blob]);
  return { items, blobs, x, y, z, name: boardName };
}
function writeBoard(store, id, board) {
  store.put(board, id);
  store.put({ id, name: board.name }, "name:" + id);
}
function save() {
  clearTimeout(saveTimer);
  if (!db || switching) return;
  const tx = db.transaction("board", "readwrite");
  tx.onabort = () => notice("Could not save this board locally");
  writeBoard(tx.objectStore("board"), boardId, snapshot());
}
function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function read(key) {
  return request(db.transaction("board").objectStore("board").get(key));
}
function title(name) {
  boardName = name;
  document.title = name + " · Pinboard";
  nameField.value = name;
  const option = [...boards.options].find((o) => o.value === boardId);
  if (option) option.textContent = name;
  else boards.add(new Option(name, boardId));
  boards.value = boardId;
}
function loadBoard(id, board) {
  for (const a of assets.values()) URL.revokeObjectURL(a.url);
  assets.clear();
  world.replaceChildren();
  selected = null;
  past.length = future.length = 0;
  hand = space = false;
  boardId = id;
  ({ items, x, y, z } = board);
  for (const [key, blob] of board.blobs)
    assets.set(key, { blob, url: URL.createObjectURL(blob) });
  title(board.name || "Untitled");
  render();
}
async function restore() {
  const req = indexedDB.open("pinboard", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("board");
  db = await request(req);
  const names = await request(
    db
      .transaction("board")
      .objectStore("board")
      .getAll(IDBKeyRange.bound("name:", "name;")),
  );
  for (const { id, name } of names) boards.add(new Option(name, id));
  // Older versions saved the single autosave under "current".
  const id = (await read("active")) || "current";
  loadBoard(id, (await read(id)) || snapshot());
}
async function switchBoard(id, board) {
  if (switching || drag) return;
  if (!db) return notice("Local saving unavailable. Save a file first.");
  switching = true;
  clearTimeout(saveTimer);
  try {
    board ??= await read(id);
    if (!board) throw new Error();
    // Commit both boards before releasing the current images.
    const tx = db.transaction("board", "readwrite");
    const store = tx.objectStore("board");
    writeBoard(store, boardId, snapshot());
    writeBoard(store, id, board);
    store.put(id, "active");
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    loadBoard(id, board);
  } catch {
    boards.value = boardId;
    notice("Could not switch boards. Save a file first.");
  } finally {
    switching = false;
  }
}
render();
try {
  await restore();
} catch {
  db = null;
  title("Untitled");
  notice("Local saving is unavailable");
}
nameField.onchange = () => {
  title(nameField.value.trim() || boardName);
  save();
};
nameField.onkeydown = (e) => {
  if (e.key === "Enter") nameField.blur();
  if (e.key === "Escape") nameField.value = boardName;
};
boards.onchange = () => {
  menu.hidePopover();
  switchBoard(boards.value);
};
menu.ontoggle = () => {
  if (!menu.matches(":popover-open")) return;
  for (const btn of menu.querySelectorAll(
    '[data-file="png"],[data-file="copy"]',
  ))
    btn.disabled = !items.length;
};
async function openFile(file) {
  if (!file) return;
  try {
    const board = await unpack(file);
    await switchBoard(crypto.randomUUID(), board);
  } catch {
    notice("Could not open this Pinboard file");
  }
}
$("#open-board").onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = "";
};
async function fileAction(action) {
  if (drag || switching) return;
  menu.hidePopover();
  const id = boardId;
  try {
    if (action === "new") {
      let n = 2;
      const names = new Set([...boards.options].map((o) => o.text));
      while (names.has("Untitled " + n)) n++;
      return switchBoard(crypto.randomUUID(), {
        items: [],
        blobs: [],
        x: 0,
        y: 0,
        z: 1,
        name: "Untitled " + n,
      });
    }
    if (action === "open") return $("#open-board").click();
    if (action === "png" || action === "copy") {
      if (!items.length) return;
      await exportImage(items, boardName, action === "copy");
      if (action === "copy") notice("Board copied");
      return;
    }
    const handle = await saveFile(
      structuredClone(snapshot()),
      action === "save" ? handles.get(id) : undefined,
    );
    if (handle) {
      handles.set(id, handle);
      if (id === boardId) {
        title(handle.name.replace(/\.pinboard$/i, "") || boardName);
        save();
        notice("Board saved");
      }
    }
  } catch (error) {
    if (error.name !== "AbortError")
      notice(
        action === "copy"
          ? "Could not copy image. Try Export PNG."
          : "Could not save file",
      );
  }
}
for (const btn of menu.querySelectorAll("[data-file]")) {
  const action = btn.dataset.file;
  const key = { save: "S", as: "⇧ S", open: "O" }[action];
  if (key) btn.insertAdjacentHTML("beforeend", `<span>${mod} ${key}</span>`);
  btn.onclick = () => fileAction(action);
}
function commit(before) {
  if (!past.length && items.length)
    navigator.storage?.persist?.().catch(() => {});
  past.push(before);
  if (past.length > 80) past.shift();
  future.length = 0;
  const used = new Set([items, ...past].flat().map((i) => i.key));
  for (const [key, a] of assets)
    if (!used.has(key)) {
      URL.revokeObjectURL(a.url);
      assets.delete(key);
    }
  save();
  render();
}
async function add(files, a = innerWidth / 2, b = innerHeight / 2) {
  if (switching) return;
  const idAtStart = boardId;
  if (files.length === 1 && /\.pinboard$/i.test(files[0].name))
    return openFile(files[0]);
  const images = [...files].filter((f) => f.type.startsWith("image/"));
  if (!images.length) return notice("Choose an image file");
  const loaded = await Promise.all(
    images.map(async (blob) => {
      const url = URL.createObjectURL(blob),
        img = new Image();
      img.src = url;
      try {
        await img.decode();
      } catch {
        URL.revokeObjectURL(url);
        notice("Could not open image");
        return;
      }
      return {
        blob,
        url,
        w: img.naturalWidth || 300,
        h: img.naturalHeight || 150,
      };
    }),
  );
  if (idAtStart !== boardId || switching) {
    for (const a of loaded.filter(Boolean)) URL.revokeObjectURL(a.url);
    return;
  }
  const before = structuredClone(items);
  const center = point(a, b);
  for (const asset of loaded.filter(Boolean)) {
    const { w, h } = asset,
      scale =
        Math.min(1, (innerWidth * 0.68) / w, (innerHeight * 0.62) / h) / z;
    const id = crypto.randomUUID();
    assets.set(id, asset);
    let left = center.x - (w * scale) / 2,
      top = center.y - (h * scale) / 2;
    while (
      items.some(
        (i) => Math.abs(i.x - left) * z < 2 && Math.abs(i.y - top) * z < 2,
      )
    ) {
      left += 24 / z;
      top += 24 / z;
    }
    items.push({ id, key: id, x: left, y: top, w: w * scale, h: h * scale });
    selected = id;
    hand = false;
  }
  if (items.length > before.length) commit(before);
}
document.onpaste = (e) => {
  if (e.target === nameField) return;
  if (e.clipboardData.files.length) {
    e.preventDefault();
    add(e.clipboardData.files);
  }
};
$("#files").onchange = (e) => {
  add(e.target.files);
  e.target.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  canvas.classList.add("over");
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) canvas.classList.remove("over");
};
window.ondrop = (e) => {
  e.preventDefault();
  canvas.classList.remove("over");
  add(e.dataTransfer.files, e.clientX, e.clientY);
};
function zoom(n, a = innerWidth / 2, b = innerHeight / 2) {
  const p = point(a, b);
  z = clamp(n);
  x = a - p.x * z;
  y = b - p.y * z;
}
function fit() {
  if (!items.length) {
    x = y = 0;
    z = 1;
    return;
  }
  const l = Math.min(...items.map((i) => i.x)),
    r = Math.max(...items.map((i) => i.x + i.w));
  const t = Math.min(...items.map((i) => i.y)),
    b = Math.max(...items.map((i) => i.y + i.h));
  z = clamp(
    Math.min(
      (innerWidth - 80) / (r - l),
      Math.max(100, innerHeight - 270) / (b - t),
    ),
  );
  x = (innerWidth - (l + r) * z) / 2;
  y = (innerHeight + 50 - (t + b) * z) / 2;
}
function action(name) {
  if (drag || switching) return;
  const i = current(),
    index = items.indexOf(i);
  switch (name) {
    case "select":
    case "hand":
      hand = name === "hand";
      break;
    case "help":
      return $("dialog").showModal();
    case "add":
      return $("#files").click();
    case "undo":
    case "redo": {
      const [from, to] = name === "undo" ? [past, future] : [future, past];
      if (!from.length) return;
      to.push(items);
      items = from.pop();
      if (!current()) selected = null;
      break;
    }
    case "fit":
      fit();
      break;
    case "reset":
      zoom(1);
      break;
    case "in":
      zoom(z * 1.25);
      break;
    case "out":
      zoom(z / 1.25);
      break;
    case "escape":
      hand = false;
      selected = null;
      break;
    default: {
      if (!i || hand) return;
      const before = structuredClone(items);
      if (name === "duplicate") {
        selected = crypto.randomUUID();
        items.push({ ...i, id: selected, x: i.x + 24 / z, y: i.y + 24 / z });
      } else if (name === "remove") {
        items.splice(index, 1);
        selected = null;
      } else {
        const pos = {
          top: items.length - 1,
          up: index + 1,
          down: index - 1,
          bottom: 0,
        }[name];
        if (pos == null || pos === index || pos < 0 || pos >= items.length)
          return;
        items.splice(index, 1);
        items.splice(pos, 0, i);
      }
      return commit(before);
    }
  }
  render();
  save();
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (btn) {
    btn.blur();
    action(btn.dataset.action);
  }
});
window.onkeydown = (e) => {
  if (switching || $("dialog").open) return;
  const cmd = e.metaKey || e.ctrlKey;
  if (cmd && ["s", "o"].includes(e.key.toLowerCase())) {
    e.preventDefault();
    if (e.target === nameField) nameField.blur();
    if (!e.repeat)
      fileAction(
        e.key.toLowerCase() === "o" ? "open" : e.shiftKey ? "as" : "save",
      );
    return;
  }
  if (e.target === nameField || e.target === boards) return;
  if (e.key === "Escape" && $(":popover-open")) return;
  if (e.code === "Space" && !e.target.closest("button")) {
    e.preventDefault();
    space = true;
    render();
    return;
  }
  let name = {
    "[": "down",
    "]": "up",
    "{": "bottom",
    "}": "top",
    "+": "in",
    "=": "in",
    "-": "out",
    0: "reset",
  }[e.key];
  if (cmd)
    name =
      { z: e.shiftKey ? "redo" : "undo", y: "redo", d: "duplicate" }[
        e.key.toLowerCase()
      ] || name;
  else
    name =
      {
        v: "select",
        h: "hand",
        Delete: "remove",
        Backspace: "remove",
        Escape: "escape",
        "?": "help",
        "!": "fit",
      }[e.key] || name;
  if (e.shiftKey && e.code === "Digit1") name = "fit";
  if (name) {
    e.preventDefault();
    action(name);
  }
};
window.onkeyup = (e) => {
  if (e.code === "Space") {
    space = false;
    render();
  }
};
window.onblur = () => {
  space = false;
  render();
};
function viewChanged() {
  render(true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 250);
}
window.onpagehide = () => {
  if (saveTimer) save();
};
window.addEventListener(
  "wheel",
  (e) => {
    if ($("dialog").open) return;
    e.preventDefault();
    if (drag || switching) return;
    const unit = e.deltaMode ? 16 : 1;
    if (e.ctrlKey || e.metaKey)
      zoom(z * Math.exp(-e.deltaY * unit * 0.009), e.clientX, e.clientY);
    else if (e.shiftKey && !e.deltaX) x -= e.deltaY * unit;
    else {
      x -= e.deltaX * unit;
      y -= e.deltaY * unit;
    }
    viewChanged();
  },
  { passive: false },
);
let gestureZ;
canvas.addEventListener("gesturestart", (e) => {
  e.preventDefault();
  gestureZ = z;
});
canvas.addEventListener("gesturechange", (e) => {
  e.preventDefault();
  if (!drag) {
    zoom(gestureZ * e.scale, e.clientX, e.clientY);
    viewChanged();
  }
});
const pointers = new Map();
function pair() {
  const [a, b] = pointers.values();
  return {
    a: (a.x + b.x) / 2,
    b: (a.y + b.y) / 2,
    d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
  };
}
canvas.onpointerdown = (e) => {
  if (switching) return;
  if (e.button > 1 || pointers.size >= 2) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    if (drag?.changed) commit(drag.before);
    const { a, b, d } = pair();
    drag = { type: "pinch", origin: point(a, b), d, z };
    return;
  }
  const corner = e.target.dataset.corner;
  const pan = space || hand || e.button === 1;
  if (!pan && !corner) selected = e.target.closest("img")?.id;
  const type = pan || !current() ? "pan" : corner ? "resize" : "move";
  drag = {
    type,
    corner,
    a: e.clientX,
    b: e.clientY,
    x,
    y,
    start: { ...current() },
    before: structuredClone(items),
  };
  render();
};
canvas.onpointermove = (e) => {
  if (!drag || !pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const dx = e.clientX - drag.a,
    dy = e.clientY - drag.b;
  if (drag.type === "pinch") {
    const { a, b, d } = pair();
    z = clamp((drag.z * d) / drag.d);
    x = a - drag.origin.x * z;
    y = b - drag.origin.y * z;
  } else if (drag.type === "pan") {
    x = drag.x + dx;
    y = drag.y + dy;
  } else {
    const i = current(),
      s = drag.start;
    if (!dx && !dy && !drag.changed) return;
    drag.changed = true;
    if (drag.type === "move") {
      i.x = s.x + dx / z;
      i.y = s.y + dy / z;
    } else {
      const west = drag.corner.endsWith("w"),
        north = drag.corner.startsWith("n");
      const scale = Math.max(
        16 / z / Math.max(s.w, s.h),
        1 +
          ((west ? -dx : dx) * s.w + (north ? -dy : dy) * s.h) /
            z /
            (s.w * s.w + s.h * s.h),
      );
      i.w = s.w * scale;
      i.h = s.h * scale;
      i.x = s.x + (west ? s.w - i.w : 0);
      i.y = s.y + (north ? s.h - i.h : 0);
    }
  }
  render(true);
};
canvas.onlostpointercapture = (e) => {
  if (!pointers.delete(e.pointerId) || !drag) return;
  const done = drag;
  drag = null;
  if (done.changed) commit(done.before);
  else {
    save();
    render();
  }
};
