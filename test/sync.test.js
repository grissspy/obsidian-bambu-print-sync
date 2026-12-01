/* End-to-end test of the sync, spool and cost logic against a fake Obsidian
 * vault and a fake Bambu cloud. Run with `npm test`. No dependencies. */
"use strict";

const assert = require("assert");
const Module = require("module");
const path = require("path");

/* ---------- fake obsidian ---------- */

const notices = [];
let fixture = {};

class TFile {
  constructor(p) {
    this.path = p;
    this.basename = p.split("/").pop().replace(/\.md$/, "");
  }
  get extension() {
    return this.path.split(".").pop();
  }
}

const modals = [];
let lastNoticeObj = null;
// Minimal DOM for notices with buttons.
function el(text = "") {
  const e = { text, kids: [] };
  e.createDiv = (o = {}) => { const c = el(o.text); c.cls = o.cls; e.kids.push(c); return c; };
  e.createEl = (tag, o = {}) => { const c = el(o.text); c.tag = tag; c.cls = o.cls; c.attr = o.attr; c.href = o.href; e.kids.push(c); return c; };
  e.createSpan = (o = {}) => e.createEl("span", o);
  e.empty = () => { e.kids = []; };
  e.appendText = (x) => { e.text += x; };
  e.style = {};
  e.setAttr = () => {};
  e.addEventListener = (ev, fn) => { e.click = fn; };
  e.all = () => [e.text, ...e.kids.map((k) => k.all())].filter(Boolean).join(" ");
  e.buttons = () => [...(e.tag === "button" ? [e] : []), ...e.kids.flatMap((k) => k.buttons())];
  return e;
}
global.document = { createDocumentFragment: () => el() };

const fakeObsidian = {
  TFile,
  Notice: class {
    constructor(m) {
      notices.push(typeof m === "string" ? m : m.all());
      this.frag = m;
      lastNoticeObj = this;
    }
    hide() {}
  },
  Plugin: class {
    constructor(app) {
      this.app = app;
    }
    addStatusBarItem() {
      return { setText() {} };
    }
    addRibbonIcon() {}
    registerMarkdownCodeBlockProcessor() {}
    addCommand() {}
    addSettingTab() {}
    registerInterval() {}
    registerEvent() {}
    async loadData() {
      return {};
    }
    async saveData() {}
  },
  PluginSettingTab: class {},
  Setting: class {},
  Modal: class {
    constructor(app) {
      this.app = app;
      this.contentEl = { empty() {} };
    }
    open() {
      modals.push(this);
    }
    close() {
      this.onClose();
    }
  },
  moment: { locale: () => "en" },
  Platform: { isMobile: false },
  normalizePath: (p) => p.replace(/\/+$/, ""),
  requestUrl: async (o) => {
    const r = fixture[o.url.split("?")[0]];
    if (r && r.__raw) return r.__raw;
    return { status: r ? 200 : 404, json: r, headers: {} };
  },
};

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "obsidian") return "obsidian";
  return origResolve.call(this, request, ...rest);
};
require.cache.obsidian = { id: "obsidian", filename: "obsidian", loaded: true, exports: fakeObsidian };
global.window = { setInterval: () => 1, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} };

const Plugin = require(path.join(__dirname, "..", "main.js"));
const { mainDevice, shouldYield, pageImage, imageExt, LOCALE_DEFAULTS, normalizeName, parseUsage, buildBase, parseModelUrl, computeCost } = Plugin._test;

/* ---------- fake vault ---------- */

const files = new Map(); // path -> { file, fm }
function add(p, fm) {
  const file = new TFile(p);
  files.set(p, { file, fm });
  return file;
}
const isFolder = (p) => !p.endsWith(".md") && [...files.keys()].some((k) => k.startsWith(p + "/"));
const local = {};
const app = {
  loadLocalStorage: (k) => (k in local ? local[k] : null),
  saveLocalStorage: (k, v) => { local[k] = v; },
  vault: {
    getMarkdownFiles: () => { throw new Error("plugin must not list the whole vault"); },
    getFiles: () => { throw new Error("plugin must not list the whole vault"); },
    getAbstractFileByPath: (p) =>
      files.get(p) ? files.get(p).file : isFolder(p) ? { children: [...files.keys()].filter((k) => k.startsWith(p + "/")).map((k) => files.get(k).file) } : null,
    createFolder: async () => {},
    read: async (f) => files.get(f.path).text || "",
    modify: async (f, text) => { files.get(f.path).text = text; },
    createBinary: async (p, data) => {
      const file = add(p, {});
      files.get(p).binary = data;
      return file;
    },
    create: async (p, content) => {
      const fm = {};
      const m = String(content).match(/^---\n([\s\S]*?)\n---/);
      let list = null;
      if (m) for (const line of m[1].split("\n")) {
        const item = line.match(/^\s+-\s+(.*)$/);
        if (item && list) {
          fm[list].push(item[1].replace(/^"(.*)"$/, "$1"));
          continue;
        }
        const kv = line.match(/^([a-z_0-9]+):\s*(.*)$/);
        list = kv && kv[2] === "" ? kv[1] : null;
        if (list) fm[list] = [];
        if (kv && kv[2] !== "") fm[kv[1]] = kv[2].replace(/^"(.*)"$/, "$1");
      }
      for (const k of Object.keys(fm)) if (Array.isArray(fm[k]) && !fm[k].length) delete fm[k];
      const file = add(p, fm);
      files.get(p).text = String(content);
      return file;
    },
  },
  metadataCache: {
    on: () => ({}),
    getFileCache: (f) => ({ frontmatter: files.get(f.path).fm }),
    getFirstLinkpathDest: (name) => {
      const hit = [...files.values()].find((x) => x.file.basename === name);
      return hit ? hit.file : null;
    },
  },
  fileManager: {
    processFrontMatter: async (f, fn) => fn(files.get(f.path).fm),
    generateMarkdownLink: (f) => `[[${f.basename}]]`,
    trashFile: async (f) => { files.delete(f.path); },
    renameFile: async (f, to) => {
      const entry = files.get(f.path);
      files.delete(f.path);
      f.path = to;
      f.basename = to.split("/").pop().replace(/\.md$/, "");
      files.set(to, entry);
    },
  },
  workspace: { on: () => ({}), onLayoutReady() {}, getLeaf: () => ({ openFile: async () => {} }) },
};

/* ---------- data ---------- */

const ru = LOCALE_DEFAULTS.ru;
const S = "3D/Spools/";
const P = "3D/Prints/";
add(S + "PLA Black.md", { type: "spool", material: "PLA Basic", color_hex: "000000", weight_g: 1000, remaining_g: 870, spool_status: ru.spoolOpen });
add(S + "PETG White.md", { type: "spool", material: "PETG", color_hex: "FFFFFF", weight_g: 1000, remaining_g: 500, spool_status: ru.spoolOpen });
add(S + "PLA Old.md", { type: "spool", material: "PLA", color_hex: "000000", weight_g: 1000, remaining_g: 0, spool_status: ru.spoolEmpty });
add(P + "Shelf bracket.md", { type: "print", status: ru.statusPlanned, grams: 42 });
add(P + "Manual.md", { type: "print", status: ru.statusDone, grams: 10, spool: "[[PETG White]]" });
// The same cloud job delivered twice by a vault sync from two devices.
add(P + "Old box copy A.md", { type: "print", status: ru.statusDone, bambu_task_id: "99", grams: 5, spool_deducted: true });
add(P + "Old box copy B.md", { type: "print", status: ru.statusDone, bambu_task_id: "99", grams: 5 });

const now = Date.now();
fixture = {
  "https://api.bambulab.com/v1/iot-service/api/user/bind": {
    devices: [
      { dev_id: "01P", name: "Workshop P1S", dev_product_name: "P1S" },
      { dev_id: "03A", name: "Desk A1 mini", dev_product_name: "A1 mini" },
    ],
  },
  "https://api.bambulab.com/v1/user-service/my/tasks": {
    total: 3,
    hits: [
      { id: 1, title: "Live", status: 4, startTime: new Date(now - 30000).toISOString(), endTime: new Date(now - 30000).toISOString(), costTime: 3600, weight: 5, amsDetailMapping: [] },
      { id: 2, title: "Box", status: 3, startTime: "2026-11-25T10:00:00Z", endTime: "2026-11-25T11:00:00Z", costTime: 7200, weight: 100,
        amsDetailMapping: [
          { filamentType: "PLA", sourceColor: "000000FF", weight: 60 },
          { filamentType: "PETG", sourceColor: "FFFFFFFF", weight: 40 },
        ] },
      { id: 4, cover: "https://cdn.example/plate4.png", title: "Untitled", designId: 777001, designTitle: "Cable clip (remix)", status: 2, startTime: "2026-11-26T14:00:00Z", endTime: "2026-11-26T14:30:00Z", costTime: 1800, weight: 6, amsDetailMapping: [] },
      { id: 3, cover: "https://cdn.example/plate3.png", title: "Untitled", designTitle: "Shelf_bracket.3mf", status: 2, startTime: "2026-11-26T10:00:00Z", endTime: "2026-11-26T12:40:00Z", costTime: 9300, weight: 42.4, plateIndex: 1,
        amsDetailMapping: [{ filamentType: "PLA", sourceColor: "000000FF", weight: 42.4 }] },
    ],
  },
  "https://cdn.example/plate3.png": { __raw: { status: 200, arrayBuffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer, headers: { "content-type": "binary/octet-stream" } } },
  "https://cdn.example/plate4.png": { __raw: { status: 200, arrayBuffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer, headers: { "content-type": "image/png" } } },
  "https://cdn.example/notimage": { __raw: { status: 200, arrayBuffer: new TextEncoder().encode("<html>").buffer, headers: { "content-type": "binary/octet-stream" } } },
  "https://makerworld.com/en/models/777001-cable-clip-for-desk": {
    __raw: { status: 200, text: '<html><head><meta content="/img/clip.jpg?x=1&amp;y=2" property="og:image"></head></html>', headers: { "content-type": "text/html" } },
  },
  "https://makerworld.com/models/555": {
    __raw: { status: 200, text: '<meta property="og:title" content="Desk Hook - Free 3D Print Model - MakerWorld"><script id="__NEXT_DATA__" type="application/json">' +
      JSON.stringify({ props: { pageProps: { design: { id: 555, instances: [{ id: 1, profileId: 11, weight: 12.34, prediction: 5400 }, { id: 2, profileId: 22, weight: 40, prediction: 9000 }] } } } }) +
      "</script>", headers: {} },
  },
  "https://makerworld.com/en/models/888-phone-stand": {
    __raw: { status: 200, text: '<meta property="og:image" content="https://makerworld.com/img/clip.jpg">', headers: {} },
  },
  "https://makerworld.com/img/clip.jpg": { __raw: { status: 200, arrayBuffer: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]).buffer, headers: { "content-type": "image/jpeg" } } },
};

/* ---------- run ---------- */

(async () => {
  assert.equal(normalizeName("Shelf_bracket plate 2.3mf"), "shelf bracket");
  assert.deepEqual(parseUsage(["[[A|x]]: 1,5", "junk"]), [{ link: "A", grams: 1.5 }]);
  assert.ok(buildBase("3D", ru, "ru").includes('- "Провал"'));

  // Cost: 50 g at 25/kg, 2 h at 130 W and 0.20/kWh, printer 800 over 4000 h plus 0.05/h maintenance.
  const rates = { powerW: 130, kwhPrice: 0.2, printerPrice: 800, lifetimeH: 4000, maintPerHour: 0.05 };
  const c = computeCost({ grams: 50, time_h: 2, time_m: 0, spool: "[[S]]" }, () => 25, rates);
  assert.deepEqual(c, { cost_filament: 1.25, cost_power: 0.05, cost_wear: 0.5, cost: 1.8 });
  const multi = computeCost({ grams: 10, time_h: 0, time_m: 30, usage: ["[[A]]: 6", "[[B]]: 4"] }, (l) => (l === "A" ? 20 : 30), rates);
  assert.equal(multi.cost_filament, 0.24);
  assert.equal(computeCost({ status: "Planned" }, () => 0, rates), null);
  assert.equal(computeCost({ grams: 20, time_h: 1 }, () => 0, {}), null, "no prices, no zero cost");

  const mw = parseModelUrl("https://makerworld.com/en/models/777001-cable-clip-for-desk#profileId-55");
  assert.deepEqual([mw.site, mw.id, mw.title, mw.profileId], ["MakerWorld", "777001", "Cable clip for desk", "55"]);
  assert.equal(parseModelUrl("https://www.printables.com/model/123456-shelf-bracket/files").title, "Shelf bracket");
  assert.equal(parseModelUrl("https://www.thingiverse.com/thing:42").title, "Thingiverse 42");
  assert.equal(parseModelUrl("https://cults3d.com/en/3d-model/home/desk-hook").title, "Desk hook");
  assert.equal(parseModelUrl("https://example.com/models/1"), null);
  assert.equal(parseModelUrl("see https://makerworld.com/en/models/1-a"), null);

  const plugin = new Plugin(app);
  await plugin.onload();
  Object.assign(plugin.settings, ru, { token: "x", printsFolder: "3D/Prints", spoolsFolder: "3D/Spools" });

  // A secondary device does not touch the cloud or the notes.
  plugin.setPrimary(false);
  await plugin.sync(true);
  assert.equal(files.get(P + "Shelf bracket.md").fm.bambu_task_id, undefined, "secondary device does not sync");
  plugin.setPrimary(true);

  assert.equal(parseModelUrl("Https://makerworld.com/en/models/5-x").url, "https://makerworld.com/en/models/5-x", "scheme is lower-cased");

  // Link previews.
  assert.equal(pageImage('<meta property="og:image" content="https://a.b/c.png">', "https://a.b/x"), "https://a.b/c.png");
  assert.equal(pageImage("<meta content='/p.webp' name='twitter:image'>", "https://site.io/m/1"), "https://site.io/p.webp");
  assert.equal(pageImage("<meta property='og:title' content='x'>", "https://a.b"), "", "no image → empty");
  const { pageTitle } = Plugin._test;
  assert.equal(pageTitle('<meta property="og:title" content="Bambu Bed Scraper - Free 3D Print Model - MakerWorld">'), "Bambu Bed Scraper");
  assert.equal(pageTitle("<title>Cable Clip by joe | Download free STL model | Printables.com</title>"), "Cable Clip by joe");
  assert.equal(pageTitle("<title>Mini - Fan Duct - MakerWorld</title>"), "Mini - Fan Duct");
  assert.equal(pageTitle("<title>Tom &amp; Jerry 3D</title>"), "Tom & Jerry 3D", "a single part is kept");
  assert.equal(pageTitle("<p>no title</p>"), "");
  assert.equal(parseModelUrl("https://makerworld.com/models/12703").titleFromUrl, false);
  assert.equal(imageExt("image/webp", "x"), "webp");
  assert.equal(imageExt("", "https://a/b.JPEG?x"), "jpg");
  assert.equal(Plugin._test.taskToRecord({ id: 9, cover: "javascript:x" }).cover, "", "only http(s) covers");

  // An existing base under the old name is reused, not duplicated.
  add("3D/3D printing.base", {});

  // The queue note holds the block (buttons and the board); creating it twice is harmless.
  const dash = await plugin.createDashboard(false);
  assert.ok(files.get(dash).text.includes("```bambu-print-sync") && !files.get(dash).text.includes(".base]]"), "queue note has the block, the board is drawn by the plugin");
  assert.equal(await plugin.createDashboard(false), dash);
  // A dashboard from an older version loses the embedded base once.
  files.get(dash).text = "---\ncssclasses:\n  - bambu-dashboard\n---\n```bambu-print-sync\n```\n\n![[3D printing.base]]\n\nmy notes\n";
  await plugin.upgradeDashboard();
  assert.equal(files.get(dash).text, "---\ncssclasses:\n  - bambu-dashboard\n---\n```bambu-print-sync\n```\nmy notes\n".replace("```\nmy", "```\n\nmy"), "embedded base removed, the rest kept");
  assert.ok(files.get(dash).text.includes("bambu-dashboard"), "dashboard is marked for full width");
  assert.ok(!files.get(dash).text.includes("#Spools]]"), "spools stay a view of the base, not a second table");
  assert.ok(!files.has("3D/Print tracker.base"), "no second base");
  assert.equal(plugin.settings.pasteToQueue, false, "paste-to-queue is off by default");

  // A base made by an older version shows one spool: it is switched to the list of all spools.
  const fresh = buildBase("3D", ru, "ru");
  assert.ok(fresh.includes("note.spools:") && !/^\s+- spool$/m.test(fresh), "new base shows every spool");
  const oldBase = fresh.replace(/  note\.spools:\n    displayName: [^\n]*\n/, "").replace(/^(\s+)- spools$/gm, "$1- spool");
  files.get("3D/3D printing.base").text = oldBase;
  await plugin.upgradeBase();
  const upgraded = files.get("3D/3D printing.base").text;
  assert.ok(upgraded.includes("note.spools:") && /^\s+- spools$/m.test(upgraded) && !/^\s+- spool$/m.test(upgraded), "old base upgraded");
  await plugin.upgradeBase();
  assert.equal(files.get("3D/3D printing.base").text, upgraded, "upgrade runs once");

  // Pasting a model link into any note queues it (when enabled); pasting it again does not duplicate.
  plugin.settings.pasteToQueue = true;
  const paste = (text) => {
    let prevented = false;
    const evt = { defaultPrevented: false, clipboardData: { getData: () => text }, preventDefault() { prevented = true; } };
    plugin.onPaste(evt, { replaceSelection() {} });
    return prevented;
  };
  assert.equal(paste("https://makerworld.com/en/models/777001-cable-clip-for-desk"), false, "URL stays in the note");
  await new Promise((r) => setTimeout(r, 10));
  paste("https://makerworld.com/en/models/777001-cable-clip-for-desk#profileId-9");
  await new Promise((r) => setTimeout(r, 10));
  paste("just some text");
  const queued = [...files.keys()].filter((k) => k.startsWith(P + "Cable clip"));
  assert.equal(queued.length, 1, "one card per model");
  assert.equal(files.get(queued[0]).fm.status, ru.statusPlanned);
  assert.equal(files.get(queued[0]).fm.makerworld_id, "777001");

  await plugin.sync();
  const get = (n) => [...files.values()].find((x) => x.file.basename.startsWith(n)).fm;

  assert.ok(files.has(P + "Old box copy A.md") && !files.has(P + "Old box copy B.md"), "duplicate removed, frozen copy kept");

  const plan = get("Shelf bracket");
  assert.equal(plan.bambu_task_id, "3", "planned note is linked to the cloud job");
  assert.equal(plan.status, ru.statusDone);
  assert.equal(plan.spool, "[[PLA Black]]", "spool matched by material + colour, empty spool skipped");
  assert.equal(plan.time_h, 2);
  assert.equal(plan.time_m, 40);

  const box = get("Box");
  assert.equal(box.status, ru.statusFailed);
  assert.equal(box.grams, 50, "failed print scaled by runtime / estimate");
  assert.equal(box.grams_estimated, true);
  assert.deepEqual(box.usage, ["[[PLA Black]]: 30", "[[PETG White]]: 20"]);

  const live = get("Live");
  assert.equal(live.status, ru.statusPrinting);
  assert.equal(get("PLA Black").remaining_g, 870, "spools are not deducted: what is left is tracked by hand");

  const clip = get("Cable clip");
  assert.equal(clip.bambu_task_id, "4", "linked by MakerWorld model ID although the names differ");
  assert.equal(clip.status, ru.statusDone);
  assert.equal(get("Shelf bracket").model_url, undefined, "no model link without a MakerWorld ID");

  // Cost is written into prints and frozen once final.
  Object.assign(plugin.settings, rates);
  files.get(S + "PLA Black.md").fm.price = 20;
  assert.equal(await plugin.updateCost(files.get(P + "Shelf bracket.md").file, false), true);
  assert.equal(get("Shelf bracket").cost_filament, 0.85);
  plugin.settings.kwhPrice = 1;
  assert.equal(await plugin.updateCost(files.get(P + "Shelf bracket.md").file, false), false, "final print keeps its cost");
  assert.ok((await plugin.recalcAll(false)) >= 1, "recalculate all updates final prints");

  await plugin.sync();
  assert.equal([...files.keys()].filter((k) => k.startsWith(P)).length, 6, "no duplicate notes");

  // Pictures: from the model page when queued, from the cloud plate preview otherwise.
  await new Promise((r) => setTimeout(r, 20));
  const clipCover = get("Cable clip").cover;
  assert.ok(/^\[\[(MakerWorld-777001\.jpg|bambu-4\.png)\]\]$/.test(clipCover), "queued model got a picture: " + clipCover);
  assert.equal(get("Shelf bracket").cover, "[[bambu-3.png]]", "imported print got the plate preview");
  assert.ok(files.get("3D/Images/bambu-3.png").binary, "image saved in the Images folder");
  const bare = add(P + "No picture.md", { type: "print" });
  assert.equal(await plugin.saveCover(bare, "https://cdn.example/notimage", "y"), false, "non-images are rejected");
  assert.equal(await plugin.saveCover(bare, "https://cdn.example/plate3.png", "x"), true, "octet-stream PNG is accepted");
  assert.equal(files.get(P + "No picture.md").fm.cover, "[[x.png]]");
  assert.equal(Plugin._test.sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]).buffer), "jpg");
  plugin.settings.images = false;
  assert.equal(await plugin.saveCover(files.get(P + "Shelf bracket.md").file, "https://cdn.example/plate3.png", "z"), false, "images can be turned off");

  // A model queued on another device that never got its picture: the main device fetches it.
  plugin.settings.images = true;
  add(P + "Phone stand.md", { type: "print", status: ru.statusPlanned, model_url: "https://makerworld.com/en/models/888-phone-stand" });
  assert.equal(await plugin.fillEstimates(), 1, "missing picture fetched by the sync");
  assert.equal(get("Phone stand").cover, "[[MakerWorld-888.jpg]]");
  assert.equal(await plugin.fillEstimates(), 0, "the page is read once per session");
  files.delete(P + "Phone stand.md");
  plugin.settings.images = false;

  // A link with no name in it gets the page title.
  plugin.settings.images = true;
  const hook = await plugin.addModel(parseModelUrl("https://makerworld.com/models/555"));
  await new Promise((r) => setTimeout(r, 20));
  await plugin.fetchModelImage(hook, parseModelUrl("https://makerworld.com/models/555"));
  assert.ok(!files.has(P + "Desk Hook (2).md"), "running twice does not rename again");
  assert.ok(files.has(P + "Desk Hook.md"), "card renamed after the page title");
  assert.equal(files.get(P + "Desk Hook.md").fm.bambu_title, "Desk Hook");
  const hookFm = files.get(P + "Desk Hook.md").fm;
  assert.deepEqual([hookFm.grams, hookFm.time_h, hookFm.time_m, hookFm.estimate], [12.3, 1, 30, true], "plan gets weight and time from the model page");
  assert.ok(Plugin._test.num(hookFm.cost) > 0, "and a preliminary cost: " + hookFm.cost);

  const { modelEstimate } = Plugin._test;
  const nd = (o) => '<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify(o) + "</script>";
  const two = nd({ d: { instances: [{ id: 1, profileId: 11, weight: 10, prediction: 600 }, { id: 2, profileId: 22, weight: 40, prediction: 7260 }] } });
  assert.deepEqual(modelEstimate(two, "22"), { grams: 40, time_h: 2, time_m: 1 }, "the profile from the link");
  assert.deepEqual(modelEstimate(two, ""), { grams: 10, time_h: 0, time_m: 10 }, "else the first profile");
  assert.equal(modelEstimate("<html>no data</html>"), null);
  assert.equal(modelEstimate(nd({ x: [{ weight: 0, prediction: 0 }] })), null, "zeros are not an estimate");
  assert.deepEqual(modelEstimate('{"profileId":5,"prediction":3600,"weight":20.5}', ""), { grams: 20.5, time_h: 1, time_m: 0 }, "inline JSON without a script block");

  // The real job replaces the estimate and its cost.
  const hookFile = files.get(P + "Desk Hook.md").file;
  await plugin.writeRecord(hookFile, { id: "77", status: ru.statusDone, title: "Desk Hook", grams: 15, time_h: 2, time_m: 0, printed: "2026-11-20", plate: 1, filaments: [] }, [], false);
  assert.equal(hookFm.estimate, undefined, "estimate flag dropped");
  assert.equal(hookFm.cost, undefined, "estimated cost dropped, to be worked out again");
  assert.equal(hookFm.grams, 15);

  /* ---------- failed prints ---------- */
  const tr = Plugin._test.taskToRecord;
  const failed = (extra) => tr(Object.assign({ id: 1, status: 3, weight: 100, costTime: 3600, amsDetailMapping: [{ filamentType: "PLA", sourceColor: "000000FF", weight: 100 }] }, extra), ru);
  let r = failed({ startTime: "2026-11-01T10:00:00Z", endTime: "2026-11-01T10:15:00Z" });
  assert.equal(r.grams, 25, "a quarter of the way: a quarter of the weight");
  assert.equal(r.filaments[0].grams, 25);
  assert.equal(r.time_m, 15, "runtime, not the estimate");
  assert.equal(r.gramsEstimated, true);
  r = failed({ startTime: "2026-11-01T10:00:00Z" });
  assert.equal(r.grams, 0, "cancelled before it started: nothing spent");
  assert.equal(r.time_h + r.time_m, 0, "and no printer time");
  assert.equal(r.gramsEstimated, true);
  r = failed({ startTime: "2026-11-01T10:00:00Z", endTime: "2026-11-01T10:15:00Z", costTime: 0 });
  assert.equal(r.grams, 100, "no slicer estimate: full weight as an upper bound");
  assert.equal(r.gramsEstimated, true);
  r = failed({ startTime: "2026-11-01T10:00:00Z", endTime: "2026-11-01T13:00:00Z" });
  assert.equal(r.grams, 100, "never more than the full weight");
  r = tr({ id: 3, status: 2, weight: 68.6, amsDetailMapping: [{ filamentType: "PETG", sourceColor: "D3B7A7FF", targetFilamentType: "PETG", targetColor: "FFFFFFFF", weight: 68.6 }] }, ru);
  assert.equal(r.filaments[0].color, "FFFFFF", "the colour of the AMS slot, not of the model file");
  r = tr({ id: 2, status: 2, weight: 50, costTime: 3600, startTime: "2026-11-01T10:00:00Z" }, ru);
  assert.equal(r.time_h, 1, "a finished job without an end time still uses the estimate");
  assert.equal(r.gramsEstimated, false);

  /* ---------- spool colours ---------- */
  const { cloudColors, colorName } = Plugin._test;
  const cc = cloudColors([
    { type: "print", filaments: ["PETG #000000 — 170.8 g", "PETG #FFFFFF — 2,2 g"] },
    { type: "print", filaments: ["PETG #000000 — 4.8 g"] },
    { type: "print", filaments: "PLA #68724d — 10 g" },
    { type: "spool", filaments: ["PLA #FF0000 — 999 g"] },
    { type: "print", filaments: ["garbage"] },
  ]);
  assert.deepEqual(cc.map((c) => `${c.material} ${c.hex} ${c.grams} ${c.prints}`), ["PETG 000000 176 2", "PLA 68724D 10 1", "PETG FFFFFF 2 1"], "most used first");
  assert.equal(colorName("000000", "ru"), "Чёрный");
  assert.equal(colorName("FFFFFF", "en"), "White");
  assert.equal(colorName("68724D", "ru"), "Оливковый");
  assert.equal(colorName("898989", "ru"), "Серый");
  assert.equal(colorName("9B9EA0", "en"), "Silver");
  assert.equal(colorName("nope", "en"), "");
  assert.equal(colorName("D3B7A7", "ru"), "Пудровый", "a warm light tone is not silver");

  /* ---------- matching hand-made spools ---------- */
  const { matchSpool, parseFilaments } = Plugin._test;
  const black = { name: "PETG Black", material: "PETG", colorHex: "111111", status: ru.spoolOpen };
  const grey = { name: "PETG Grey", material: "PETG", colorHex: "808080", status: ru.spoolOpen };
  assert.equal(matchSpool({ type: "PETG HF", color: "000000" }, [black, grey], ru), black, "near colour (same name) matches");
  assert.equal(matchSpool({ type: "PETG", color: "808080" }, [black, grey], ru), grey, "exact colour wins");
  assert.equal(matchSpool({ type: "PETG", color: "E53935" }, [black, grey], ru), null, "different colour does not match");
  const red = { name: "PETG Red", material: "PETG", colorHex: "E53935", status: ru.spoolOpen };
  const orange = { name: "PETG Orange", material: "PETG", colorHex: "FF8C00", status: ru.spoolOpen };
  assert.equal(matchSpool({ type: "PETG", color: "D6001C" }, [red, orange], ru), red, "Bambu red and a picked red are one colour");
  assert.equal(matchSpool({ type: "PETG", color: "FF8C00" }, [red], ru), null, "orange is not red");
  assert.equal(matchSpool({ type: "PETG", color: "FFFFFF" }, [{ name: "B", material: "PETG", colorHex: "D3B7A7", status: ru.spoolOpen }], ru), null, "white is not beige");
  const grey2 = { name: "PETG Grey 2", material: "PETG", colorHex: "808080", status: ru.spoolOpen };
  assert.equal(matchSpool({ type: "PETG", color: "808080" }, [grey2, grey], ru), grey, "two spools of one colour: by name");
  /* multi-colour, printers, manual choice */
  const { autoSpools } = Plugin._test;
  const white = { name: "PETG White", material: "PETG", colorHex: "FFFFFF", status: ru.spoolOpen };
  const twoColours = { filaments: ["PETG #FFFFFF — 50 g", "PETG #808080 — 20 g"], grams: 70 };
  let pt = autoSpools(Object.assign({}, twoColours), [white], ru, false);
  assert.deepEqual(pt.usage, ["[[PETG White]]: 50"], "only the matched colour is counted, not all 70 g");
  const onlyWhite = Object.assign({}, twoColours, pt);
  pt = autoSpools(onlyWhite, [white, grey], ru, false);
  assert.deepEqual(pt.usage, ["[[PETG White]]: 50", "[[PETG Grey]]: 20"], "a spool added later joins an automatic choice");
  assert.deepEqual(pt.spools, ["[[PETG White]]", "[[PETG Grey]]"], "the board lists every spool of a multi-colour print");
  assert.equal(autoSpools(Object.assign({}, twoColours, { spool: "[[Mine]]" }), [white, grey], ru, false), null, "a spool chosen by hand is kept");
  assert.equal(autoSpools(Object.assign({}, onlyWhite, { spool: "[[Mine]]" }), [white, grey], ru, false), null, "changed by hand after the sync");
  pt = autoSpools({ filaments: ["PETG #FFFFFF — 5 g"] }, [white], ru, true);
  assert.equal(pt.spool_late, true);
  assert.equal(pt.spool_deducted, true, "a finished print linked late keeps that link");
  // A finished print keeps its spools when one is deleted, emptied or a new one of that colour appears.
  const done = { status: ru.statusDone, filaments: ["PETG #FFFFFF — 50 g"], spool: "[[PETG White]]", spool_auto: "[[PETG White]]", usage: ["[[PETG White]]: 50"], spools: ["[[PETG White]]"] };
  assert.equal(autoSpools(Object.assign({}, done), [], ru, false), null, "spool deleted: history kept");
  assert.equal(autoSpools(Object.assign({}, done), [Object.assign({}, white, { name: "PETG White 2" })], ru, false), null, "new spool of that colour: history kept");
  assert.equal(autoSpools(Object.assign({}, done), [Object.assign({}, white, { status: ru.spoolEmpty })], ru, false), null, "spool emptied: history kept");
  assert.ok(autoSpools({ status: ru.statusDone, filaments: ["PETG #FFFFFF — 50 g"] }, [white], ru, true), "a finished print without a spool can still get one");
  const running = Object.assign({}, done, { status: ru.statusPrinting });
  assert.equal(autoSpools(running, [], ru, false).spool, "", "a running print follows the spools there are");

  const whiteA = Object.assign({}, white, { name: "White on A", printer: "A" });
  const whiteB = Object.assign({}, white, { name: "White on B", printer: "B" });
  assert.equal(matchSpool({ type: "PETG", color: "FFFFFF" }, [whiteA, whiteB], ru, "B"), whiteB, "the spool of that printer");
  assert.equal(matchSpool({ type: "PETG", color: "FFFFFF" }, [whiteA], ru, "B"), null, "a spool of another printer is not used");
  assert.equal(matchSpool({ type: "PETG", color: "FFFFFF" }, [whiteA, white], ru, "A"), whiteA, "printer's own spool first");
  assert.equal(matchSpool({ type: "PETG", color: "FFFFFF" }, [whiteA, white], ru, "C"), white, "a spool for any printer");

  const { whyNoSpool } = Plugin._test;
  assert.ok(/external|внешняя/.test(whyNoSpool([], [grey], ru)), "no filament data");
  assert.ok(/(no spool of|нет катушки) PLA/.test(whyNoSpool([{ type: "PLA", color: "000000", grams: 5 }], [grey], ru)), "no material");
  assert.ok(/PETG Grey/.test(whyNoSpool([{ type: "PETG", color: "E53935", grams: 5 }], [grey], ru)), "lists spools of that material");
  assert.equal(whyNoSpool([{ type: "PETG", color: "808080", grams: 5 }], [grey], ru), "");
  assert.deepEqual(parseFilaments(["PETG #000000 — 4,8 g", "junk"]), [{ type: "PETG", color: "000000", grams: 4.8 }]);

  add("3D/Prints/Running gear.md", { type: "print", status: ru.statusPrinting, filaments: ["PETG #68724D — 12 g"] });
  add("3D/Prints/Running own.md", { type: "print", status: ru.statusPrinting, spool: "[[Other]]", filaments: ["PETG #68724D — 3 g"] });
  add("3D/Prints/Old olive.md", { type: "print", status: ru.statusDone, filaments: ["PETG #68724D — 5 g"] });

  const sp = await plugin.createSpool({ material: "PETG", hex: "68724d", brand: "Bambu Lab", weight: "1000", price: "1590" });
  const spFm = files.get(sp.path).fm;
  assert.equal(sp.basename, "PETG Olive", "named after material and colour");
  assert.equal(spFm.material, "PETG");
  assert.equal(spFm.color_hex, "68724D");
  assert.equal(spFm.price, "1590");
  assert.equal(spFm.remaining_g, undefined, "spools do not track what is left");
  assert.ok(plugin.openSpools().some((x) => x.name === "PETG Olive"), "new spool can be picked");
  assert.equal(files.get("3D/Prints/Running gear.md").fm.spool, "[[PETG Olive]]", "new spool goes onto a running print");
  assert.equal(files.get("3D/Prints/Running own.md").fm.spool, "[[Other]]", "a chosen spool is kept");
  assert.equal(files.get("3D/Prints/Old olive.md").fm.spool, "[[PETG Olive]]", "finished prints get the link too");
  assert.equal(await plugin.attachToPrints(), 0, "nothing left to link");

  const vase = await plugin.addModel(parseModelUrl("https://makerworld.com/en/models/424242-olive-vase"), "PETG Olive");
  assert.equal(files.get(vase.path).fm.spool, "[[PETG Olive]]", "spool chosen while planning");
  await plugin.setSpool(vase, "");
  assert.equal(files.get(vase.path).fm.spool, "");
  await plugin.setSpool(vase, "PETG Olive");
  assert.equal(files.get(vase.path).fm.spool, "[[PETG Olive]]");

  /* ---------- filament price ---------- */
  const base = { powerW: 0, kwhPrice: 0, printerPrice: 0, lifetimeH: 0, maintPerHour: 0 };
  const noPrice = () => 0;
  assert.equal(computeCost({ grams: 126.9, time_h: 4, spool: "[[S]]" }, noPrice, base), null, "nothing priced: nothing written");
  assert.equal(computeCost({ grams: 126.9, time_h: 4, spool: "[[S]]" }, noPrice, Object.assign({}, base, { defaultPriceKg: 1000 })).cost_filament, 126.9, "spool without price: default price");
  assert.equal(computeCost({ grams: 100, time_h: 1, usage: ["[[A]]: 60"] }, (l) => (l === "A" ? 2000 : 0), Object.assign({}, base, { defaultPriceKg: 1000 })).cost_filament, 160, "colour without spool at the default price");
  assert.equal(computeCost({ grams: 100, time_h: 1, spool: "[[A]]" }, () => 1000, base).cost_filament, 100);
  assert.equal(Plugin._test.num("1 990 ₽"), 1990);

  /* ---------- cost follows grams and time ---------- */
  Object.assign(plugin.settings, { defaultPriceKg: 1000, powerW: 0, kwhPrice: 0, printerPrice: 0, lifetimeH: 0, maintPerHour: 0 });
  const openerFile = add("3D/Prints/Opener.md", { type: "print", status: ru.statusPrinting, grams: 273.4, time_h: 11, time_m: 45 });
  await plugin.updateCost(openerFile, false);
  assert.equal(files.get("3D/Prints/Opener.md").fm.cost, 273.4);
  Object.assign(files.get("3D/Prints/Opener.md").fm, { status: ru.statusFailed, grams: 5.3, time_h: 0, time_m: 13 });
  await plugin.updateCost(openerFile, false);
  assert.equal(files.get("3D/Prints/Opener.md").fm.cost, 5.3, "a failed print is priced by what it really used, not the plan");
  plugin.settings.defaultPriceKg = 2000;
  await plugin.updateCost(openerFile, false);
  assert.equal(files.get("3D/Prints/Opener.md").fm.cost, 5.3, "a finished print keeps its cost when prices change");
  plugin.settings.defaultPriceKg = 1000;

  // A deleted spool: a finished print keeps its cost, even on a forced recalculation.
  const kept = add("3D/Prints/Kept.md", { type: "print", status: ru.statusDone, grams: 100, time_h: 1, spool: "[[Gone spool]]", spools: ["[[Gone spool]]"], cost: 150, cost_filament: 150 });
  assert.equal(await plugin.updateCost(kept, true), false);
  assert.equal(files.get("3D/Prints/Kept.md").fm.cost, 150, "cost kept when the spool note is gone");

  // A spool per colour chosen by hand.
  const multiFile = add("3D/Prints/Multi.md", { type: "print", status: ru.statusDone, grams: 70, spool_auto: "[[X]]", spool: "[[X]]" });
  await plugin.setUsage(multiFile, [{ name: "PETG White", grams: 50 }, { name: "", grams: 5 }, { name: "PETG Grey", grams: 15 }, { name: "PETG White", grams: 1 }]);
  const mfm = files.get("3D/Prints/Multi.md").fm;
  assert.equal(mfm.spool, "[[PETG White]]");
  assert.deepEqual(mfm.usage, ["[[PETG White]]: 51", "[[PETG Grey]]: 15"], "grams per spool, a colour without a spool left out");
  assert.deepEqual(mfm.spools, ["[[PETG White]]", "[[PETG Grey]]"]);
  assert.equal(mfm.spool_auto, undefined, "chosen by hand: the sync leaves it");

  /* ---------- board ---------- */
  add("3D/Spools/PETG Grey.md", { type: "spool", material: "PETG", color: "Серый", color_hex: "8E9089", spool_status: ru.spoolOpen });
  add("3D/Spools/PETG White.md", { type: "spool", material: "PETG", color: "Белый", color_hex: "FFFFFF", spool_status: ru.spoolOpen });
  Object.assign(files.get("3D/Prints/Opener.md").fm, { status: ru.statusPrinting, model_url: "https://makerworld.com/models/1", model_site: "MakerWorld",
    spool: "[[PETG Grey]]", usage: ["[[PETG Grey]]: 180", "[[PETG White]]: 70"] });
  const dashEl = el();
  plugin.boardTab = undefined;
  plugin.renderButtons(dashEl);
  const board = dashEl.kids.find((k) => k.cls === "bambu-board");
  const tabsText = board.kids[0].all();
  assert.ok(tabsText.includes(ru.statusPrinting) && tabsText.includes(ru.statusPlanned), "a tab per status");
  const boardText = board.all();
  assert.ok(boardText.includes("Opener"), "running print shown first");
  assert.ok(/Серый · 180 [гg]/.test(boardText) && /Белый · 70 [гg]/.test(boardText), "a chip per spool with grams");
  assert.ok(boardText.includes("MakerWorld ↗"), "short model link");
  assert.ok(/(^|[^0-9])13 [мm]/.test(boardText) && !/11 [чh] 45/.test(boardText), "time");
  // The printer is shown when the account has more than one.
  files.get("3D/Prints/Opener.md").fm.printer = "Workshop P1S";
  const printersBefore = plugin.settings.printers;
  plugin.settings.printers = { "Workshop P1S": { model: "P1S" }, "Desk A1 mini": { model: "A1 mini" } };
  const dash2 = el();
  plugin.renderButtons(dash2);
  assert.ok(dash2.all().includes("P1S · Workshop P1S"), "printer chip with its model");
  plugin.settings.printers = printersBefore;
  const knownBefore = plugin.knownPrinters;
  plugin.knownPrinters = () => ["Workshop P1S"];
  const dash3 = el();
  plugin.renderButtons(dash3);
  assert.ok(!dash3.all().includes("Workshop P1S"), "one printer: no chip");
  plugin.knownPrinters = knownBefore;

  // Search and sort
  const { filterBoard, sortBoard } = Plugin._test;
  const rows = [
    { file: { basename: "a" }, fm: { bambu_title: "Cable clip", cost: 5, time_m: 40, grams: 10 } },
    { file: { basename: "b" }, fm: { bambu_title: "Wave vase", cost: 190, time_h: 4, grams: 127 } },
    { file: { basename: "c" }, fm: { bambu_title: "Desk hook" } },
  ];
  assert.deepEqual(filterBoard(rows, "vase").map((r) => r.file.basename), ["b"]);
  assert.deepEqual(filterBoard(rows, "  ").length, 3);
  assert.deepEqual(sortBoard(rows, "cost-").map((r) => r.file.basename), ["b", "a", "c"], "most expensive first, unpriced last");
  assert.deepEqual(sortBoard(rows, "cost+").map((r) => r.file.basename), ["a", "b", "c"], "cheapest first, unpriced still last");
  assert.deepEqual(sortBoard(rows, "time+").map((r) => r.file.basename), ["a", "b", "c"]);
  assert.equal(sortBoard(rows, "date"), rows, "by date keeps the tab order");

  // Switching tabs
  board.kids[0].kids[2].click({ preventDefault() {} });
  assert.ok(!board.all().includes("Opener"), "another tab, other prints");

  /* ---------- several printers ---------- */
  assert.equal(plugin.settings.printers["Desk A1 mini"].model, "A1 mini", "printers and models learnt during the sync");
  assert.deepEqual(plugin.knownPrinters().slice(0, 2), ["Desk A1 mini", "Workshop P1S"]);
  Object.assign(plugin.settings, { powerW: 120, printerPrice: 50000, lifetimeH: 5000 });
  plugin.settings.printers["Desk A1 mini"].price = 20000;
  const mini = plugin.costSettings("Desk A1 mini");
  assert.equal(mini.powerW, 80, "watts from that printer's model");
  assert.equal(mini.printerPrice, 20000);
  assert.equal(mini.lifetimeH, 5000, "empty field uses the common value");
  assert.equal(plugin.costSettings("Unknown").powerW, 120);

  /* ---------- spending ---------- */
  const { printStats } = Plugin._test;
  const nowD = new Date(2026, 10, 27);
  const st = printStats([
    { type: "print", status: ru.statusDone, cost: 100, grams: 50, time_h: 1, time_m: 30, printed: "2026-11-02" },
    { type: "print", status: ru.statusFailed, cost: 20.5, grams: 10, printed: "2026-11-20" },
    { type: "print", status: ru.statusDone, cost: "7,5", grams: 5, printed: "2026-10-31" },
    { type: "print", status: ru.statusPlanned, cost: 999, printed: "2026-11-27" },
    { type: "spool", cost: 1000 },
    { type: "print", status: ru.statusDone, printed: "2025-01-01", grams: 1 },
  ], ru, nowD);
  assert.equal(st.total.cost, 128, "planned prints and spools are not spending");
  assert.equal(st.total.count, 4);
  assert.equal(st.month.cost, 120.5);
  assert.equal(st.month.hours, 1.5);
  assert.equal(st.prev.cost, 7.5, "last month, with a comma decimal");
  assert.equal(st.failed.cost, 20.5);
  assert.equal(st.failed.count, 1);
  assert.equal(st.priced, 3);
  assert.equal(printStats([], ru, nowD).total.cost, 0);
  const tiles = el();
  tiles.empty = () => { tiles.kids = []; };
  plugin.fillStats(tiles);
  assert.equal(tiles.kids.length >= 4, true, "four spending tiles");
  assert.ok(tiles.all().includes("Spent on printing") && tiles.all().includes("This month"), tiles.all());
  plugin.fillStats(tiles);
  assert.ok(tiles.kids.length <= 5, "refresh replaces the tiles instead of adding more");

  /* ---------- two devices sharing one vault ---------- */
  assert.equal(mainDevice([{ id: "a", main: true, since: 1 }, { id: "b", main: true, since: 2 }]).id, "b", "latest claim wins");
  assert.equal(shouldYield([{ id: "a", main: true, since: 1 }, { id: "b", main: true, since: 2 }], "a"), true);
  assert.equal(shouldYield([{ id: "a", main: true, since: 1 }, { id: "b", main: true, since: 2 }], "b"), false);
  assert.equal(shouldYield([{ id: "a", main: true, since: 1 }], "a"), false);
  assert.equal(mainDevice([{ id: "a", main: false }]), null);

  const lastNotice = () => notices[notices.length - 1];
  const D = "3D/Devices/";
  const devNotes = () => [...files.keys()].filter((k) => k.startsWith(D));
  const devFm = (p) => files.get(p).fm;

  // Device A (the plugin above) synced as the main one, so it has its own device note.
  plugin.local("bambu-print-sync-device-name", "Mac");
  await plugin.sync(true);
  assert.equal(devNotes().length, 1, "one note per device");
  const aNote = devNotes()[0];
  assert.equal(devFm(aNote).type, "bambu-device");
  assert.equal(devFm(aNote).main, true);
  assert.ok(devFm(aNote).last_sync, "main device records its last sync");

  // Device B: same vault, its own local storage. A phone is secondary by default.
  const localB = { "bambu-print-sync-device-name": "Pixel", "bambu-print-sync-primary": "0" };
  const appB = Object.assign({}, app, {
    loadLocalStorage: (k) => (k in localB ? localB[k] : null),
    saveLocalStorage: (k, v) => { localB[k] = v; },
  });
  const phone = new Plugin(appB);
  await phone.onload();
  Object.assign(phone.settings, plugin.settings, { token: "y" });
  assert.notEqual(phone.deviceId(), plugin.deviceId(), "each device has its own id");

  // A healthy setup: B sees A syncing and says nothing.
  let before = notices.length;
  await phone.checkDevices();
  assert.equal(notices.length, before, "no warning while the main device syncs");
  assert.equal(devNotes().length, 2, "B wrote its own note");

  // The secondary device's status bar shows when the main device last synced, not its own old time.
  phone.settings.lastSync = Date.parse("2026-11-01T10:00:00Z");
  phone.statusEl = { setText(x) { this.text = x; } };
  phone.updateStatusBar();
  assert.ok(/Mac$/.test(phone.statusEl.text), "names the main device: " + phone.statusEl.text);
  const mainAt = new Date(Date.parse(devFm(aNote).last_sync));
  assert.ok(phone.statusEl.text.includes(String(mainAt.getDate()).padStart(2, "0") + "." + String(mainAt.getMonth() + 1).padStart(2, "0")), phone.statusEl.text);
  phone.settings.lastSync = 0;

  // Taking over while A is active asks first; cancelling changes nothing.
  let claim = phone.claimMain(true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(modals.length, 1, "asks before taking over from an active main device");
  modals.pop().close();
  assert.equal(await claim, false);
  assert.equal(phone.isPrimary(), false);

  // Confirming makes B the main device …
  claim = phone.claimMain(true);
  await new Promise((r) => setTimeout(r, 0));
  const m = modals.pop();
  m.answer = true;
  m.close();
  assert.equal(await claim, true);
  assert.equal(phone.isPrimary(), true);

  // … and A, still switched on, steps down the next time it would import: both-main cannot persist.
  const aSync = devFm(aNote).last_sync;
  await new Promise((r) => setTimeout(r, 5));
  await plugin.sync(true);
  assert.equal(plugin.isPrimary(), false, "older main device steps down");
  assert.ok(lastNotice().includes("Pixel"), "and says who took over: " + lastNotice());
  assert.equal(devFm(aNote).main, false);
  assert.equal(devFm(aNote).last_sync, aSync, "the device that stepped down did not import");
  assert.equal(shouldYield(phone.readDevices(), phone.deviceId()), false, "B stays main");

  // Nobody main: the remaining device warns, with a button to fix it, once a day.
  await phone.releaseMain();
  before = notices.length;
  await plugin.checkDevices();
  assert.equal(notices.length, before + 1, "warns when no device imports");
  assert.ok(lastNotice().includes("основного устройства нет") || lastNotice().includes("no device is the main one"), lastNotice());
  await plugin.checkDevices();
  assert.equal(notices.length, before + 1, "the warning is not repeated within a day");

  // Main device gone quiet for days: warn with its name.
  plugin.local("bambu-print-sync-warned", "0");
  const bNote = devNotes().find((p) => p !== aNote);
  const old = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  Object.assign(devFm(bNote), { main: true, main_since: old, last_sync: old });
  await plugin.checkDevices();
  assert.ok(lastNotice().includes("Pixel"), "names the silent main device: " + lastNotice());

  // The warning's button makes this device the main one (no question: the other one is silent).
  const buttons = lastNoticeObj.frag.buttons();
  assert.deepEqual(buttons.map((b) => b.text), ["Make this the main device", "Open settings"]);
  buttons[0].click();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(modals.length, 0, "no question when the other main device is silent");
  assert.equal(plugin.isPrimary(), true, "button made this device the main one");
  assert.equal(shouldYield(plugin.readDevices(), plugin.deviceId()), false, "A is the main device again");

  // A main device without a login also warns.
  plugin.local("bambu-print-sync-warned", "0");
  plugin.settings.token = "";
  await plugin.checkDevices();
  assert.ok(lastNotice().includes("not logged in"), lastNotice());
  plugin.settings.token = "x";

  // A sliced .3mf dropped on the dashboard: one planned print per sliced plate, with weight, time,
  // colours, the plate picture and the spool matched by colour. The mesh is never unpacked.
  {
    const zlib = require("zlib");
    const makeZip = (entries) => {
      const parts = [];
      const central = [];
      let off = 0;
      for (const e of entries) {
        const name = Buffer.from(e.name);
        const data = Buffer.from(e.data);
        const comp = e.store ? data : zlib.deflateRawSync(data);
        const method = e.store ? 0 : 8;
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(method, 8);
        lh.writeUInt32LE(comp.length, 18);
        lh.writeUInt32LE(data.length, 22);
        lh.writeUInt16LE(name.length, 26);
        parts.push(lh, name, comp);
        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0);
        ch.writeUInt16LE(20, 4);
        ch.writeUInt16LE(20, 6);
        ch.writeUInt16LE(method, 10);
        ch.writeUInt32LE(comp.length, 20);
        ch.writeUInt32LE(e.size || data.length, 24);
        ch.writeUInt16LE(name.length, 28);
        ch.writeUInt32LE(off, 42);
        central.push(ch, name);
        off += 30 + name.length + comp.length;
      }
      const cd = Buffer.concat(central);
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(entries.length, 8);
      end.writeUInt16LE(entries.length, 10);
      end.writeUInt32LE(cd.length, 12);
      end.writeUInt32LE(off, 16);
      const buf = Buffer.concat([...parts, cd, end]);
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
    };
    const slice = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="02.02.00.85"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="printer_model_id" value="N7"/>
    <metadata key="prediction" value="2105"/>
    <metadata key="weight" value="16.04"/>
    <metadata key="outside" value="false"/>
    <object identify_id="155" name="gauge.stl" skipped="false" />
    <filament id="1" tray_info_idx="GFG99" type="PETG" color="#FFFFFFFF" used_m="5.12" used_g="15.30" used_for_object="true"/>
    <filament id="2" tray_info_idx="GFG99" type="PETG" color="#8E9089" used_m="0.24" used_g="0.74" used_for_object="true"/>
    <filament id="3" tray_info_idx="GFL99" type="PLA" color="#FF0000" used_m="0" used_g="0"/>
  </plate>
  <plate>
    <metadata key="index" value="3"/>
    <metadata key="prediction" value="5400"/>
    <metadata key="weight" value="40"/>
    <filament id="1" type="PETG" color="#FFFFFF" used_m="13" used_g="40.00"/>
  </plate>
</config>`;
    const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Application">BambuStudio-02.02.00.85</metadata>
 <metadata name="DesignModelId">1234567</metadata>
 <metadata name="Title">Filament spool gauge &amp; clip</metadata>
 <resources/>
</model>`;
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const buf = makeZip([
      { name: "3D/3dmodel.model", data: model },
      { name: "3D/Objects/object_1.model", data: "mesh", size: 300 * 1024 * 1024 },
      { name: "Metadata/slice_info.config", data: slice },
      { name: "Metadata/plate_1.png", data: png, store: true },
      { name: "Metadata/project_settings.config", data: JSON.stringify({ filament_colour: ["#FFFFFF", "#8E9089"], filament_type: ["PETG", "PETG"] }) },
    ]);

    const { zipEntries, read3mf } = Plugin._test;
    assert.equal(zipEntries(buf).size, 5);
    assert.equal(zipEntries(new ArrayBuffer(10)), null, "not a zip");
    const info = await read3mf(buf);
    assert.equal(info.title, "Filament spool gauge & clip");
    assert.equal(info.designId, "1234567");
    assert.deepEqual(info.plates.map((p) => [p.index, p.seconds, p.grams]), [[1, 2105, 16.04], [3, 5400, 40]]);
    assert.deepEqual(info.plates[0].filaments, [
      { type: "PETG", color: "FFFFFF", grams: 15.3 },
      { type: "PETG", color: "8E9089", grams: 0.74 },
    ], "unused filaments are left out, the alpha is dropped");
    assert.deepEqual([...(await info.image(1))], [...png]);
    assert.equal(await info.image(2), null);

    const before = new Set(files.keys());
    const notes = await plugin.add3mf("gauge.gcode.3mf", buf, false);
    assert.equal(notes.length, 2, "one note per sliced plate");
    const fm1 = files.get(notes[0].path).fm;
    assert.ok(notes[0].path.startsWith(plugin.settings.printsFolder + "/"), notes[0].path);
    assert.ok(notes[0].basename.startsWith("Filament spool gauge"), notes[0].basename);
    assert.equal(fm1.status, plugin.settings.statusPlanned);
    assert.equal(fm1.bambu_title, "Filament spool gauge & clip");
    assert.equal(fm1.makerworld_id, "1234567");
    assert.equal(Number(fm1.grams), 16.04);
    assert.equal(Number(fm1.time_h), 0);
    assert.equal(Number(fm1.time_m), 35);
    assert.equal(fm1.estimate, "true");
    assert.equal(Number(fm1.plate), 1);
    assert.deepEqual(fm1.filaments, ["PETG #FFFFFF — 15.3 g", "PETG #8E9089 — 0.74 g"]);
    assert.ok(/\[\[gauge\.3mf\]\]/.test(fm1.model_file), "links the saved project: " + fm1.model_file);
    assert.ok([...files.keys()].some((k) => k.endsWith("/gauge.3mf") && !before.has(k)), "project saved in the vault");
    assert.ok(/gauge-1\.png/.test(fm1.cover || ""), "plate picture as the cover: " + fm1.cover);
    assert.ok(Array.isArray(fm1.usage) && fm1.usage.some((u) => u.includes("PETG White")), "white spool matched: " + JSON.stringify(fm1.usage));
    assert.equal(Number(files.get(notes[1].path).fm.plate), 3);

    // Dropping it again adds nothing.
    const again = await plugin.add3mf("gauge.gcode.3mf", buf, false);
    assert.deepEqual(again.map((f) => f.path), notes.map((f) => f.path));
    assert.ok(lastNotice().includes("already in the queue"), lastNotice());

    // A project that was never sliced: queued without weight, and the user is told why.
    const raw = makeZip([{ name: "3D/3dmodel.model", data: "<model/>" }]);
    const [plain] = await plugin.add3mf("Hook.3mf", raw, false);
    assert.equal(plain.basename, "Hook");
    assert.ok(!files.get(plain.path).fm.grams, "no weight");
    assert.ok(lastNotice().includes("not sliced"), lastNotice());

    // Not a .3mf at all.
    assert.deepEqual(await plugin.add3mf("broken.3mf", new ArrayBuffer(100), false), []);
    assert.ok(lastNotice().includes("is not a .3mf"), lastNotice());

    for (const k of [...files.keys()]) if (!before.has(k)) files.delete(k);
  }

  // A new device starts with the default folders while the synced vault keeps its prints elsewhere:
  // the plugin follows the vault. Templates (with {{date}}) do not count.
  {
    const realPrints = plugin.settings.printsFolder;
    const realSpools = plugin.settings.spoolsFolder;
    add("Templates/Print.md", { type: "print", created: "{{date:YYYY-MM-DD}}" });
    add("Templates/More/Print 2.md", { type: "print", created: "{{date}}" });
    const listAll = app.vault.getMarkdownFiles;
    app.vault.getMarkdownFiles = () => [...files.values()].map((v) => v.file).filter((f) => f.path.endsWith(".md"));
    assert.equal(await plugin.findFolders(), false, "nothing moves while the set folders have notes");
    plugin.settings.printsFolder = "3D printing/Prints";
    plugin.settings.spoolsFolder = "3D printing/Spools";
    assert.equal(await plugin.findFolders(), true, "empty default folders follow the vault");
    assert.equal(plugin.settings.printsFolder, realPrints);
    assert.equal(plugin.settings.spoolsFolder, realSpools);
    assert.ok(lastNotice().includes(realPrints), lastNotice());
    app.vault.getMarkdownFiles = listAll;
    files.delete("Templates/Print.md");
    files.delete("Templates/More/Print 2.md");
  }

  console.log("notices:", notices.join(" | "));
  console.log("All tests passed.");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
