<p align="center">
  <img src="assets/banner.svg" alt="Bambu Print Sync" width="100%">
</p>

<p align="center">
  <a href="https://github.com/grissspy/obsidian-bambu-print-sync/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/grissspy/obsidian-bambu-print-sync?style=flat-square&color=00ae42"></a>
  <a href="https://github.com/grissspy/obsidian-bambu-print-sync/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/grissspy/obsidian-bambu-print-sync/total?style=flat-square&color=00ae42"></a>
  <img alt="Obsidian 1.9+" src="https://img.shields.io/badge/Obsidian-1.9%2B-7c3aed?style=flat-square">
  <img alt="Desktop and mobile" src="https://img.shields.io/badge/desktop%20%26%20mobile-yes-555?style=flat-square">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/github/license/grissspy/obsidian-bambu-print-sync?style=flat-square&color=555"></a>
  <a href="https://boosty.to/grispy/donate"><img alt="Support on Boosty" src="https://img.shields.io/badge/support-Boosty-f15f2c?style=flat-square"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.ru.md">Русский</a>
</p>

---

Keep your 3D printing log where the rest of your notes live. **Bambu Print Sync** turns every print into a note, pulls the real time, filament and result from the Bambu Lab cloud, links each print to its spool and works out what it cost, so the print dashboard can show what is queued, what is printing and what you have spent, with [Bases](https://help.obsidian.md/bases) tables for the history by month and the cost breakdown.

## Features

| | |
|---|---|
| 🗂 **Print queue** | Plan prints as notes and see them on a board: tabs Planned → Printing → Done / Failed, compact rows with the picture, usage, cost and spools, search by name and sorting by cost, time and weight. With several printers on the account, each row shows which one printed it. Tap a spool to change it. The tables open from the “Tables” button above the board. |
| 🧊 **Queue from a .3mf** | Drop a sliced project from Bambu Studio or OrcaSlicer on the dashboard: each plate joins the queue with its weight, time, colours and picture, spools are matched by colour and the cost is worked out. |
| 📎 **Queue from a link** | Click **Add model** above the board, paste a MakerWorld, Printables, Thingiverse or Cults3D link, and a planned print with the model's picture appears in the queue. |
| 💰 **Spending at a glance** | The print dashboard opens with tiles: spent in total, this month, last month and on failed prints, with print count, kilograms and hours. It always uses the full width of the pane, even with *Readable line length* on (a dashboard made before 0.9.5 needs `cssclasses: bambu-dashboard` in its properties). |
| 🎨 **Spools by colour** | *New spool* shows the material and colour pairs your printer actually used, as colour tiles; pick one, or choose a material from the list and a colour with the colour picker. When adding a model you can pick the spool by colour too. |
| 🖼 **Model pictures** | Cards show the model's picture from its page, or the plate preview from the Bambu cloud after printing. |
| ☁️ **Cloud history** | Imports jobs from your Bambu Lab account: name, status, printer time, grams per filament, plate, printer. |
| 🔗 **Plan ↔ fact** | A job is linked to the planned note by MakerWorld model ID or by name instead of creating a duplicate. |
| 🧵 **Spools** | Finds the spool by material and AMS colour (a colour picked by hand matches when it is close to the AMS colour: two reds do, red and orange do not), and splits multi-colour prints across spools (one per colour). A spool can be tied to one printer. How much is left on a spool is up to you: the plugin does not track it. |
| 💸 **Full print cost** | Filament + electricity + printer depreciation + maintenance, written into every print. Pick your Bambu Lab printer model for its typical power draw. A MakerWorld model added to the plan gets the weight and print time from its page, so its cost is known before printing (shown with ≈ until the real job replaces it). |
| ❌ **Failed prints** | The cloud reports the full sliced weight for a cancelled job. The plugin scales it by how long the job ran against the slicer estimate, counts only the time it really ran, and marks the grams as an estimate (`grams_estimated`). A job cancelled before it started costs nothing; without a slicer estimate the full weight is kept as an upper bound. Warm-up and calibration count as printing, so very early failures are slightly overestimated; fix the grams by hand if you know them, the sync will not overwrite them. |
| 🖨 **Several printers** | Every printer on your Bambu account is learnt during the sync. Each can have its own model (power draw), price and lifetime, and a spool can be tied to one printer. |
| 🌍 **English and Russian** | Follows Obsidian's language. Status words are configurable. |

## Screenshots

<p align="center"><img src="assets/screenshots/dashboard.png" alt="Print dashboard: spending tiles, buttons and the queue board with model pictures" width="100%"></p>

<p align="center"><img src="assets/screenshots/cost.png" alt="Cost breakdown: filament, electricity and wear per print" width="100%"></p>

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/month.png" alt="Grams, hours and cost by month"><br><sub><b>By month</b>: grams, hours and cost per month.</sub></td>
    <td width="50%"><img src="assets/screenshots/spool.png" alt="Spool note with the prints made from it"><br><sub><b>Spool note</b>: every print made from it.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="assets/screenshots/spools.png" alt="Spools table"><br><sub><b>Spools</b>: material, colour, state, price per kg.</sub></td>
    <td width="50%"><img src="assets/screenshots/add-model.png" alt="Add model window with a MakerWorld link and spool choice"><br><sub><b>Add model</b>: paste a link and pick the spool by colour.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="assets/screenshots/phone-dashboard.png" alt="Print dashboard on Android" width="32%">
  <img src="assets/screenshots/phone-add.png" alt="Add model on Android" width="32%">
  <img src="assets/screenshots/phone-spool.png" alt="New spool window with colours from the cloud on Android" width="32%">
</p>
<p align="center"><sub>On Android: the dashboard, adding a model, and a new spool with the colours your printer used.</sub></p>

<sub>Screenshots use a demo vault with made-up prints and prices.</sub>

## How it works

```mermaid
flowchart LR
    A[Bambu Studio / Handy<br/>sends a job] --> B[(Bambu Lab cloud<br/>print history)]
    B -- sync --> C{Note with this job ID?}
    C -- yes --> D[Update status, time, grams]
    C -- no --> E{Planned note<br/>with the same name?}
    E -- yes --> D
    E -- no --> F[Create a print note]
    D --> G[Match spool by<br/>material + colour]
    F --> G
    G --> H[Work out<br/>the cost]
    H --> I[[Bases: queue, totals,<br/>failures, spools]]
```

Your notes stay plain Markdown with properties. The plugin only reads and writes the properties listed below, and never touches a finished print you have edited.

## Quick start

1. Install the plugin (Community plugins → Browse → *Bambu Print Sync*), or put `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/grissspy/obsidian-bambu-print-sync/releases/latest) into `.obsidian/plugins/bambu-print-sync/`.
2. Open the plugin settings, click **Log in** and enter your Bambu Lab email and password. If Bambu sends a code by email, the plugin asks for it.
3. On first start the plugin offers to create the prints and spools folders, the tracker base (`Print tracker.base`) and the **Print dashboard** note: spending tiles and buttons on top, the board below. Skipped it? Run **Create print dashboard** later.
4. Set **Import prints since** to today if you do not want your whole history, and fill in the **Print cost** section (see below).
5. Queue a model with the **Add model** button on the dashboard (or the ➕ icon in the ribbon) and paste its link.
6. Add your spools with the **New spool** button: pick a colour your printer has used (or a material and any colour), then fill in the brand, weight and price.
7. Click the printer icon in the ribbon, or wait for the automatic sync. The status bar shows when the last sync ran (on a secondary device: when the main one last synced, and its name).

### Commands

| Command | What it does |
|---|---|
| Sync prints from Bambu cloud | Imports new jobs, updates running ones, links spools and works out costs. |
| Add model to queue by link | Creates a planned print from a MakerWorld, Printables, Thingiverse or Cults3D link. |
| New print note | Creates a print note with the right properties in the configured folder. |
| New spool note | Opens the spool window: colour tiles from your prints, material list, colour picker, brand, weight and price. |
| Choose the spool for this print | Pick a spool by colour for the open print note. Also a spool button at the top of the note and an item in its ⋮ menu. |
| Link spools to prints without one | Sets the spool on prints that have none. A new spool and every sync do this by themselves. For running prints without a spool it says why none was found. |
| Create print dashboard | Creates a note with spending tiles and the **Add model**, **Refresh**, **Tables** and **New spool** buttons above the print board. |
| Create tracker base | Writes the Bases file with Queue, All prints, By month, Failed, Cost breakdown and Spools views. |
| Recalculate cost of all prints | Rewrites the cost of every print with the current rates. |
| Make this device the main one (on/off) | Switches which device imports from the cloud (see *Using it with a vault sync*). |
| Log in to Bambu account | Opens the login window. |

## Note properties

<details open>
<summary><b>Print note</b> (<code>type: print</code>)</summary>

| Property | Example | Set by |
|---|---|---|
| `status` | `Planned`, `Printing`, `Done`, `Failed` | you or sync |
| `spool` | `"[[PLA Basic Black]]"` | you, or sync when it finds one match |
| `grams` | `42.4` | you or sync |
| `time_h`, `time_m` | `2`, `40` | you or sync (real runtime once a job ends) |
| `printed` | `2026-11-26` | sync |
| `plate` | `1` | you or sync |
| `filaments` | `PLA #000000 — 42.4 g` | sync |
| `spools` | `["[[PETG White]]", "[[PETG Grey]]"]` | the plugin: every spool of the print, shown on the board |
| `usage` | `"[[PLA Basic Black]]: 30"` | sync: grams per spool |
| `spool_auto` | `"[[PLA Basic Black]]"` | sync: the plugin chose the spool; change `spool` by hand and it is left alone |
| `spool_late` | `true` | the spool was added after the print; the link is kept as it is |
| `grams_estimated` | `true` | sync, for failed prints |
| `estimate` | `true` | Add model: grams and time come from the MakerWorld page; the real job replaces them |
| `model_file` | `[[Gauge.3mf]]` | A .3mf dropped on the dashboard, saved in the `Models` folder |
| `model_url`, `model_site`, `makerworld_id` | `https://makerworld.com/…` | Add model, or the cloud sync |
| `cover` | `[[bambu-123.png]]` | model page or Bambu cloud |
| `bambu_task_id`, `bambu_title`, `printer`, `time_est_min`, `source` | | sync |
| `price_kg` | `1990` | you, optional override of the spool price |
| `cost_filament`, `cost_power`, `cost_wear`, `cost` | `1.06`, `0.06`, `0.67`, `1.79` | plugin |

</details>

<details open>
<summary><b>Spool note</b> (<code>type: spool</code>)</summary>

| Property | Example | Notes |
|---|---|---|
| `material` | `PLA Basic` | The first word is matched against the AMS filament type. |
| `color` | `Black` | Colour name, shown in pickers. |
| `color_hex` | `000000` | AMS colour without `#`. Leave empty to match by material only. |
| `brand` | `Bambu Lab` | For you; not used for matching. |
| `printer` | `Workshop P1S` | Optional: use this spool only on that printer. |
| `weight_g` | `1000` | Filament weight on a full spool. |
| `price` | `1990` | Price of the spool in your currency. |
| `spool_status` | `In use`, `Empty` | Empty spools are never matched. |

</details>

### Matching a job to a planned note

A planned or printing note created from a MakerWorld link is linked by the model ID, which is exact. Otherwise a note is linked when its name matches the job name after both are normalised: lower case, without `.3mf`, `plate N`, underscores and dashes. `Shelf_bracket.3mf` matches a note called `Shelf bracket`. If your note has another name, put the cloud name in `bambu_title`.

### Print cost

Set the rates once in the settings:

| Setting | Example | Used for |
|---|---|---|
| Printer model | Bambu Lab P2S · ~130 W | fills in the average power; edit the watts if you measured yours |
| Filament price per kg | `22` | when a print has no spool or its spool has no price |
| Electricity price per kWh | `0.18` | `hours × W ÷ 1000 × price` |
| Printer price, lifetime hours | `800`, `4000` | depreciation: `hours × price ÷ lifetime` |
| Maintenance per hour | `0.05` | nozzles, plates, belts, lubricant |
| Currency symbol | `$` | shown on the queue cards |

```
cost = grams × price per kg ÷ 1000            (filament, per spool for multi-colour prints)
     + hours × watts ÷ 1000 × price per kWh   (electricity)
     + hours × (printer price ÷ lifetime hours + maintenance per hour)   (wear)
```

The plugin writes `cost_filament`, `cost_power`, `cost_wear` and `cost` into a print whenever its grams, time or spool change. Once a print is done or failed, its cost stays as it was, so changing your electricity tariff does not rewrite history; run **Recalculate cost of all prints** when you want that. The settings show your machine cost per printing hour. Power values for printer models are typical averages, not measurements.

**Several printers.** The *Printers* section of the settings lists every printer found in your account. Give each one its own model, price and lifetime; empty fields use the values above.

### Queue from a link

Click **Add model** on the print dashboard (or the ➕ ribbon icon, or the *Add model to queue by link* command) and paste the link. The plugin recognises MakerWorld, Printables, Thingiverse and Cults3D pages, takes the model name from the URL (or from the page, if the link has none, like `/models/12703`) and creates a planned print with the link. Adding the same model again does not create a second card while the first is still queued.

You can put the buttons into any note yourself:

````markdown
```bambu-print-sync
```
````

### From a .3mf file

Sliced the model already? Drag the `.3mf` from Bambu Studio or OrcaSlicer onto the print dashboard (on a phone: **Add model → Choose a .3mf file**). Every sliced plate becomes a planned print with the slicer's weight and time, the filaments by colour and the plate picture; spools are matched by colour, the spool picker opens so you can check them, and the cost follows. The file is kept in the `Models` folder next to the notes and linked from the print (turn off *Keep .3mf files* to skip that). A project that was never sliced is queued without weight and time. When the job runs, the sync links it to the planned print by name or MakerWorld model and replaces the estimate with the real numbers. Only the small metadata inside the file is read, not the meshes.

Prefer pasting links straight into notes? Turn on *Queue models from pasted links* in the settings: then a model link pasted into any note creates a card too.

**Pictures.** The plugin saves the picture the model page offers for link previews into an `Images` folder next to your notes and shows it on the queue card. Some sites block automated requests; then the card stays without a picture until you print, when the plate preview from the Bambu cloud is used. Turn off *Model images* if you do not want this. Imported prints also get a link to their MakerWorld model when the cloud knows it. **Weight and time before printing.** For a MakerWorld model the plugin also reads the weight and print time of the profile in your link (or the first one) from the same page, so the card shows an estimated cost (marked ≈) while it is still planned. Once you print, the real numbers from the cloud replace it. For other sites, fill in grams and time after slicing.

## Using it with a vault sync

Obsidian Sync, Seafile, iCloud, Syncthing and similar tools copy your notes between devices. The plugin is built to work alongside them:

- **One device writes.** Only the **main device** imports from the Bambu cloud and writes costs. The switch is the first item in the plugin settings, and there is also a command, *Make this device the main one*. Desktops are main by default, phones are not. The switch is stored on the device itself, so it stays put even if your plugin settings are synced. Make exactly one device the main one; a phone works too, but it only syncs while Obsidian is open.
- **Two main devices cannot happen.** Each device keeps a small service note in a `Devices` folder next to your notes, and only ever writes its own note, so the vault sync has nothing to merge. Turning the switch on while another device is actively the main one asks first; the other device then steps down by itself the next time it would import, before touching anything. The settings show which device is the main one and when it last synced.
- **No main device is noticed.** If no device is the main one, or the main device has not synced for two days, the other devices show a warning (once a day) with a *Make this the main device* button. A main device that is not logged in warns too.
- **It waits for your sync.** The first Bambu sync after Obsidian starts is delayed (30 seconds by default) so notes made on other devices arrive first.
- **Duplicates clean themselves up.** If two copies of the same cloud job ever show up, the plugin keeps the oldest, and moves the other to the trash.
- **Edits are small.** The plugin only changes properties in the note header, and only when a value actually changes, so the sync tool has little to merge and no edit loops between devices.

Adding models works on every device, since it is something you do by hand.

## Privacy and network use

This plugin needs a **Bambu Lab account** and talks to the **Bambu Lab cloud** over the internet:

- `api.bambulab.com` (or `api.bambulab.cn` for China accounts) to log in, list your printers and read your print history;
- `bambulab.com/api/sign-in/tfa` only if your account uses two-factor authentication;
- the Bambu CDN, to download plate preview images of your prints (if *Model images* is on).

When you add a model by link, the plugin opens **that model page** (MakerWorld, Printables, Thingiverse or Cults3D) once to read its name, its preview picture and, on MakerWorld, its weight and print time, and downloads the picture. Nothing is sent to those sites except the normal page request. With *Model images* off, the picture is skipped; the page is still read for the weight and time of MakerWorld models.

Your password is sent to Bambu Lab once to get a token and is **never stored**. The token (valid about three months) is saved in `.obsidian/plugins/bambu-print-sync/data.json` inside your vault, so it travels with your vault sync. No other data goes anywhere: no telemetry, no analytics, no third-party servers.

> [!WARNING]
> The Bambu Lab cloud API is not public or documented by Bambu Lab. It may change or stop working at any time. If login fails, you can paste a token manually in the settings.

## FAQ

**Does it work without the cloud?**
Yes. Create print and spool notes yourself; the base and the costs work the same. LAN-only printers are not synced.

**Will it import my whole history?**
It requests the last 50 jobs by default. Use *Import prints since* to start from a date.

**Does it change my notes after a print is done?**
No. Once a job is final in the note, the plugin leaves it alone, so your corrections stay.

**Can I use my own status words?**
Yes, under *Status names* in the settings. The generated base uses them too.

## Development

The plugin is plain JavaScript. The source is `src/main.ts` (plain JavaScript, no types); `npm run build` turns it into `main.js` with esbuild, the file Obsidian loads.

```bash
npm install
npm test
```

The test runs the sync, spool and cost logic against a fake vault and a fake cloud. To release, bump `version` in `manifest.json`, `package.json`, `package-lock.json` and `versions.json`, then push a tag with the same number; the workflow runs the tests and attaches `main.js`, `manifest.json` and `styles.css` to a GitHub release.

## Support

If the plugin saves you time, you can support its development on [Boosty](https://boosty.to/grispy/donate). The **Support** button on the plugin page in Obsidian leads there too.

## Disclaimer

Not affiliated with, endorsed by or supported by Bambu Lab. "Bambu Lab" is a trademark of its owner.

## License

[MIT](LICENSE)
