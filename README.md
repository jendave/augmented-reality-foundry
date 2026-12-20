# Augmented Reality Cyberpunk City Kit for FoundryVTT

![GitHub all releases](https://img.shields.io/github/downloads/jendave/augmented-reality-foundry/total)
[![Latest Version](https://img.shields.io/github/v/release/jendave/augmented-reality-foundry?display_name=tag&sort=semver&label=Latest%20Version)](https://github.com/jendave/augmented-reality-foundry/releases/latest)
![Foundry Version](https://img.shields.io/endpoint?url=https://foundryshields.com/version?url=https%3A%2F%2Fraw.githubusercontent.com%2Fjendave%2Faugmented-reality-foundry%2Fmain%2Fmodule.json)
[![License](https://img.shields.io/github/license/jendave/augmented-reality-foundry)](LICENSE)

## About

A FoundryVTT compendium of rolltables and macros for [Augmented Reality: The Holistic City Kit For Cyberpunk Games](https://preview.drivethrurpg.com/en/product/202175/augmented-reality-the-holistic-city-kit-for-cyberpunk-games) by [Paul Gallagher](https://neuralarchive.blogspot.com/).

Augmented Reality: The Holistic City Kit For Cyberpunk Games can also be found at the following links:

* [itch.io](https://p-d-gallagher.itch.io/augmented-reality)
* [Dungeon Masters Guild](https://www.dmsguild.com/product/202175/Augmented-Reality-The-Holistic-City-Kit-For-Cyberpunk-Games?language=esFfiltersD)

## Features and Notes

* Enhance your games of the dark future, with the easy to use Augmented Reality Cyberpunk City Kit. Inside, you'll find over 50 tables designed to assist gamesmasters who need to improvise futuristic city details, or who have found that they are unprepared for where their players are heading.
* The FoundryVTT module includes roll tables and macros for the tables in the kit.
* The information provided in this city kit is presented stat-free and system agnostic, suitable for any dark future RPG.
* The module works with any game system.

## Module Installation

To install the module, click on `Install Module` and search for `augmented` in the `Add-On Modules` tab of the Foundry VTT game setup screen. Then click on `Install`.

Or use this URL and click on `Install`:

```bash
https://github.com/jendave/augmented-reality-foundry/releases/latest/download/module.json
```

### Macros

Macros for the kit can be found in the `Augmented Reality Macros` compendium. Drag and drop any you need into the macro toolbar. The macros roll the tables straight from the `Augmented Reality Roll Tables` compendium, so the tables do not need to be copied into the world first. Macros use the current `Roll Mode` when executed.

### Roll Tables

To roll the tables yourself, open the `Augmented Reality Roll Tables` compendium and roll them from there, or copy the folders you want into the `Rollable Tables` tab.

### System Tips

#### Ironsworn/Starforged - Use Custom Folders to add Character Sheet Oracles

* Use this method to add the Augmented Reality kit.
* If it does not already exist, create a `Custom Oracles` folder in `Rollable Tables` tab called:
  * `Custom Oracles` - EN
  * `Oráculos personalizados` - ES
  * `Oracles personnalisés` - FR
  * `Własne Wyrocznie` - PL
  * `Свои оракулы` - RU

Open the `Augmented Reality Roll Tables` compendium and copy the folders into the `Rollable Tables` `Custom Oracles` folder.

![Rollable Tables - Custom Oracles](https://github.com/jendave/augmented-reality-foundry/blob/main/docs/custom-oracles-rollable-tables.jpg?raw=true)

The Oracles will be available in the Character sheet under `Custom Oracles`.

![Character Sheet - Custom Oracles](https://github.com/jendave/augmented-reality-foundry/blob/main/docs/custom-oracles-character-sheet.jpg?raw=true)

## Development

The roll tables and macros live as JSON sources in `json-packs/`, compiled into compendium packs by the build:

```bash
npm install
npm run check   # the tests, then the build
npm run build   # validate, stage dist/ and compile the packs
npm run unpack  # bring changes made in Foundry back into json-packs/
```

`script/validate.mjs` runs before every build. It checks:

* the manifest, which must stay free of system relationships
* that every table's ranges cover its formula, allowing the paired "Roll twice" copies
* that every link and every table a macro rolls exists
* that the macros parse, show every result of a table that can roll again, and use no APIs deprecated in Foundry v13 or v14 (such as the V1 `Dialog`) and no undeclared globals
* that no exported user ids or system flags remain

After `npm run unpack`, reset `ownership` to `{"default": 0}` and `_stats.lastModifiedBy` to `null`, or the validator fails. One-off scripts that have already been applied are in `script/migrations/`.

## Contact

* [Ironsworn/Starforged Discord Server - FoundryVTT Channel](https://discord.com/channels/437120373436186625/867434336201605160) (jendave)
* [FoundryVTT Discord Server - Module Discussion Channel](https://discord.com/channels/170995199584108546/513918036919713802) (jendave)
* [VOID Affiliate Network Discord Server - Game Hacks Channel](https://discord.com/channels/1222986351272787990/1222986351792619687) (jendave)
* [GitHub Repository](https://github.com/jendave/augmented-reality-foundry)
* [Itch.io](https://jendave.itch.io/)

## Credits

[Augmented Reality: The Holistic City Kit For Cyberpunk Games](https://preview.drivethrurpg.com/en/product/202175/augmented-reality-the-holistic-city-kit-for-cyberpunk-games) by Paul Gallagher are used with permission from the author.

Module by David Hudson and licensed for use under the [MIT license](https://opensource.org/license/mit/).

Licenses and permissions for the macros are listed in the source code.

## Acknowledgements

### Modules

The following modules were used in the development process

* [foundryvtt-importer module](https://github.com/EthanJWright/foundryvtt-importer)
* [DF Manual Rolls](https://foundryvtt.com/packages/df-manual-rolls)

## FoundryVTT Modules and Other Resources

Please check out my other modules and resources for Ironsworn, Ironsworn: Starforged and other systems.

### [FoundryVTT](https://foundryvtt.com/community/david-hudson/packages) Modules

* [Starforged Custom Compendiums](https://foundryvtt.com/packages/starforged-custom-oracles)
* [Starsmith Compendiums for Ironsworn: Starforged](https://foundryvtt.com/packages/starsmith-expanded-oracles)
* [Ironsmith Expanded Oracles for Ironsworn](https://foundryvtt.com/packages/ironsmith-expanded-oracles)
* [Augmented Reality Cyberpunk City Kit](https://foundryvtt.com/packages/augmented-reality-foundry)
* [Token Note Hover](https://github.com/jendave/token-note-hover)
* [Token Action HUD Ironsworn](https://foundryvtt.com/packages/token-action-hud-ironsworn)
* [VOID 1680 AM for FoundryVTT](https://foundryvtt.com/packages/void-1680-am)
* [Ancient Wonders](https://foundryvtt.com/packages/ancient-wonders)
* [Starforged Adventures](https://foundryvtt.com/packages/rise-and-shining-star)
* [Roll Table Importer](https://foundryvtt.com/packages/roll-table-importer)
* [Ironsworn Impacts](https://foundryvtt.com/packages/ironsworn-impacts)

### [Itch.io](https://jendave.itch.io/) Resources

* [The City on the Breeze - Cyberpunk-inspired Oracle arrays](https://jendave.itch.io/the-city-on-the-breeze)
* [I'll Be Home for Life Day! - Star Wars Life Day Oracle](https://jendave.itch.io/ill-be-home-for-life-day)
* [Critical Success Oracles](https://jendave.itch.io/critical-success-oracles)
* [I Owe My Soul to the Company Planet Oracles](https://jendave.itch.io/i-owe-my-soul-to-the-company-planet)
* [Creature Rank Generator](https://jendave.itch.io/creature-rank-generator)
