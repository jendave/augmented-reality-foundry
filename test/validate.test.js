import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
	checkFlags,
	checkMacro,
	checkPersonalIds,
	checkTable,
	filePaths,
	formatRanges,
	formulaBounds,
	linkTargets,
	rollsAgain,
	TABLE_PREFIX,
	validate
} from "../script/validate.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const text = (low, high) => ({ _id: `t${low}`, type: "text", range: [low, high], description: "x" });
const again = (low, high, id = "self") => ({
	_id: `d${low}${Math.random()}`,
	type: "document",
	range: [low, high],
	documentUuid: `${TABLE_PREFIX}${id}`
});
const macro = (body) => `try {\n    let rollTablesUUIDPrefix = "${TABLE_PREFIX}";\n${body}\n} catch (e) {}`;

describe("formatRanges and formulaBounds", () => {
	it("collapses runs", () => {
		expect(formatRanges([7, 1, 2, 3, 9, 10])).toBe("1-3,7,9-10");
	});

	it("reads NdM and NdM+K formulas", () => {
		expect(formulaBounds("1d100")).toEqual({ low: 1, high: 100 });
		expect(formulaBounds("2d6 - 1")).toEqual({ low: 1, high: 11 });
		expect(formulaBounds("")).toBeNull();
	});
});

describe("checkTable", () => {
	it("accepts Roll twice and Roll three times copies linking back to the table", () => {
		const twice = { _id: "self", formula: "1d3", results: [text(1, 1), text(2, 2), again(3, 3), again(3, 3)] };
		expect(checkTable(twice)).toEqual([]);
		const thrice = { ...twice, results: [text(1, 1), text(2, 2), again(3, 3), again(3, 3), again(3, 3)] };
		expect(checkTable(thrice)).toEqual([]);
		expect(rollsAgain(twice)).toBe(true);
		expect(rollsAgain({ _id: "self", results: [text(1, 1)] })).toBe(false);
	});

	it("reports overlapping results that are not copies linking back, gaps and results outside the formula", () => {
		const table = { _id: "self", formula: "1d4", results: [again(1, 1, "other"), again(1, 1, "other"), text(3, 6)] };
		expect(checkTable(table)).toEqual([
			"no result for 2",
			"more than one result for 1",
			"results outside 1d4: 5-6"
		]);
	});

	it("reports pre-v13 results, a bad formula and an empty table", () => {
		const table = { formula: "d", results: [{ _id: "a", type: 0, text: "x", range: [1, 1] }] };
		expect(checkTable(table)).toEqual([
			'formula "d" is not NdM or NdM+K',
			"result a has type 0",
			"result a uses pre-v13 fields"
		]);
		expect(checkTable({ formula: "1d6", results: [] })).toEqual(["has no results"]);
	});
});

describe("checkMacro", () => {
	const tables = new Map([
		["AAAAAAAAAAAAAAAA", { _id: "AAAAAAAAAAAAAAAA", name: "Plain", results: [text(1, 1)] }],
		[
			"BBBBBBBBBBBBBBBB",
			{ _id: "BBBBBBBBBBBBBBBB", name: "Sounds", results: [again(1, 1, "BBBBBBBBBBBBBBBB")] }
		]
	]);
	const roll = (name, id, read) =>
		`    const ${name}Table = await fromUuid(rollTablesUUIDPrefix + "${id}");\n` +
		`    let ${name}Roll = await ${name}Table.roll();\n    let ${name} = ${read};`;

	it("accepts a macro rolling existing tables", () => {
		const body = roll("plain", "AAAAAAAAAAAAAAAA", "plainRoll.results[0].description");
		expect(checkMacro(macro(body), tables)).toEqual([]);
	});

	it("reports a table that can roll again shown by its first result only, and accepts it shown in full", () => {
		const first = roll("sounds", "BBBBBBBBBBBBBBBB", "soundsRoll.results[0].description");
		expect(checkMacro(macro(first), tables)).toEqual([
			"shows only the first result of Sounds, which can roll again; show them all"
		]);
		const all = roll("sounds", "BBBBBBBBBBBBBBBB", 'soundsRoll.results.map((r) => r.description).join("")');
		expect(checkMacro(macro(all), tables)).toEqual([]);
	});

	it("reports a missing table and a wrong prefix", () => {
		const body = roll("gone", "CCCCCCCCCCCCCCCC", "goneRoll.results[0].description");
		expect(checkMacro(macro(body).replace(TABLE_PREFIX, "Compendium.x.y.RollTable."), tables)).toEqual([
			`rollTablesUUIDPrefix is Compendium.x.y.RollTable., expected ${TABLE_PREFIX}`,
			"rolls table CCCCCCCCCCCCCCCC, which is not in the roll tables pack"
		]);
	});

	it("reports the V1 dialog, jQuery and undeclared globals, and accepts DialogV2", () => {
		const v1 = `let n = await Dialog.prompt({ callback: (html) => html.find('input').val() });\ntotal = 1;`;
		expect(checkMacro(v1)).toEqual([
			"uses a deprecated API; use foundry.applications.api.DialogV2",
			"uses a deprecated API; use the DOM API; DialogV2 callbacks get no jQuery object",
			"assigns total without declaring it, which creates a global"
		]);
		const v2 =
			"let n = await foundry.applications.api.DialogV2.prompt({\n" +
			"    ok: { callback: (event, button) => button.form.elements.input.value }\n});\nlet total = 0;\ntotal = 1;";
		expect(checkMacro(v2)).toEqual([]);
	});

	it("accepts the guarded applyRollMode fallback but not a bare call, and reports a parse error", () => {
		const guarded =
			"if (ChatMessage.applyMode) ChatMessage.applyMode(d);\n" +
			'else ChatMessage.applyRollMode(d, game.settings.get("core", "rollMode"));';
		expect(checkMacro(guarded)).toEqual([]);
		expect(checkMacro("ChatMessage.applyRollMode(d, mode);")).toHaveLength(1);
		expect(checkMacro("let = ;")[0]).toMatch(/^does not parse/);
	});
});

describe("checkPersonalIds and checkFlags", () => {
	it("reports user ids in ownership and _stats, including in results", () => {
		const doc = {
			ownership: { default: 0, abc: 3 },
			_stats: { lastModifiedBy: "abc" },
			results: [{ _id: "r1", _stats: { lastModifiedBy: "def" } }]
		};
		expect(checkPersonalIds(doc)).toEqual([
			'document ownership names user abc; keep only "default"',
			"document _stats.lastModifiedBy is abc",
			"results[r1] _stats.lastModifiedBy is def"
		]);
		expect(checkPersonalIds({ ownership: { default: 0 }, _stats: { lastModifiedBy: null } })).toEqual([]);
	});

	it("reports system or module flags, anywhere, but allows core", () => {
		const doc = { flags: { core: {}, "foundry-ironsworn": {} }, results: [{ _id: "r1", flags: { other: {} } }] };
		expect(checkFlags(doc)).toEqual([
			"document has foundry-ironsworn flags; the module is system-agnostic",
			"results[r1] has other flags; the module is system-agnostic"
		]);
	});
});

describe("linkTargets and filePaths", () => {
	it("finds enricher links and document result UUIDs", () => {
		const doc = { description: "@UUID[Compendium.a.b.RollTable.x]", results: [again(1, 1, "y")] };
		expect(linkTargets(doc)).toEqual(["Compendium.a.b.RollTable.x", `${TABLE_PREFIX}y`]);
	});

	it("finds img fields and <img> sources, but not URLs", () => {
		const doc = { img: "icons/svg/d20.svg", results: [{ description: '<img src="modules/x/a.png">' }] };
		expect(filePaths(doc)).toEqual(["icons/svg/d20.svg", "modules/x/a.png"]);
		expect(filePaths({ img: "https://example.com/a.png" })).toEqual([]);
	});
});

describe("validate", () => {
	const copies = [];
	afterEach(() => copies.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

	/** Copy the module's manifest, README, docs and pack sources into a scratch directory. */
	const copy = () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-validate-"));
		copies.push(dir);
		for (const item of ["module.json", "README.md", "docs", "json-packs"]) {
			fs.cpSync(path.join(ROOT, item), path.join(dir, item), { recursive: true });
		}
		return dir;
	};

	it("passes on the module", () => {
		const { errors, summary } = validate(ROOT);
		expect(errors).toEqual([]);
		expect(summary).toMatch(/^\d+ tables, \d+ macros, \d+ links checked$/);
	});

	it("reports a system relationship, an unlisted pack directory and an unused docs file", () => {
		const dir = copy();
		const manifestFile = path.join(dir, "module.json");
		const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
		manifest.relationships = { systems: [{ id: "cyberpunk-red-core" }] };
		fs.writeFileSync(manifestFile, JSON.stringify(manifest));
		fs.mkdirSync(path.join(dir, "json-packs", "stray"));
		fs.writeFileSync(path.join(dir, "docs", "unused.png"), "");
		expect(validate(dir).errors).toEqual([
			"module.json: the kit works in any system, so relationships.systems must stay empty",
			"json-packs/stray is not a pack in module.json",
			"docs/unused.png is not used in README.md; remove it"
		]);
	});

	it("reports a broken Roll twice link", () => {
		const dir = copy();
		const tablesDir = path.join(dir, "json-packs", "augmented-reality-rolltables");
		const name = fs.readdirSync(tablesDir).find((file) => {
			const doc = JSON.parse(fs.readFileSync(path.join(tablesDir, file), "utf8"));
			return rollsAgain(doc);
		});
		const file = path.join(tablesDir, name);
		const doc = JSON.parse(fs.readFileSync(file, "utf8"));
		const result = doc.results.find((r) => r.type === "document");
		result.documentUuid = `${TABLE_PREFIX}missing`;
		fs.writeFileSync(file, JSON.stringify(doc));
		const errors = validate(dir).errors.filter((error) => error.includes("missing"));
		expect(errors).toEqual([
			`json-packs/augmented-reality-rolltables/${name}: links to ${TABLE_PREFIX}missing, which does not exist`
		]);
	});
});
