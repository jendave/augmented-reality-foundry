#!/usr/bin/env node
/**
 * Validate the module before it is packed: the manifest, every JSON source document, the roll table ranges and
 * links, and the macros.
 *
 * Run by `npm run build` before anything is staged, so a release cannot ship a table that rolls nothing, a link or
 * macro pointing at a table that no longer exists, a macro that fails to parse or calls a deprecated API, an
 * exported user id, or data that ties the module to one game system.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const MODULE_ID = "augmented-reality-foundry";

/** The compendium the macros roll from, as their `rollTablesUUIDPrefix` names it. */
export const TABLE_PREFIX = `Compendium.${MODULE_ID}.augmentedrealityrolltables.RollTable.`;

/** Calls Foundry v13 or v14 has deprecated, each of which logs a compatibility warning when it runs. */
export const DEPRECATED_APIS = [
	{ pattern: /\.results\[\d+\]\.text\b|\bitems\[\d+\]\.text\b/, use: "TableResult#description" },
	{ pattern: /\.getChatText\(\)/, use: "TableResult#description (getChatText is deprecated in v13)" },
	{ pattern: /\.documentId\b|\.documentCollection\b/, use: "TableResult#documentUuid (deprecated in v13)" },
	{ pattern: /(?<![.\w])Dialog\.(prompt|confirm|wait)\(|\bnew Dialog\(/, use: "foundry.applications.api.DialogV2" },
	{ pattern: /\bhtml\.find\(|\.val\(\)/, use: "the DOM API; DialogV2 callbacks get no jQuery object" },
	{ pattern: /(?<![.\w])renderTemplate\(/, use: "foundry.applications.handlebars.renderTemplate" },
	{ pattern: /(?<![.\w])TextEditor\./, use: "foundry.applications.ux.TextEditor" },
	{ pattern: /\brollMode:/, use: "no rollMode option; draws use the user's mode (deprecated in v14)" },
	{
		// The v13 fallback, guarded by a check for the v14 API, is the one acceptable use.
		pattern: /^(?!.*\belse\b).*ChatMessage\.applyRollMode\(/m,
		use: "ChatMessage.applyMode where it exists (applyRollMode is deprecated in v14)"
	}
];

/** The `_key` collection prefix for each pack type. */
const KEY_PREFIX = { RollTable: "tables", Macro: "macros" };

/** The only flag scope the documents may carry: anything else belongs to a system or another module. */
const ALLOWED_FLAGS = ["core"];

const LINK = /@(?:UUID|Compendium)\[([^\]]+)\]/g;
const TABLE_ID = /"([A-Za-z0-9]{16})"/g;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

/**
 * Collapse sorted numbers into "1-3,7" for messages.
 * @param {number[]} numbers
 * @returns {string}
 */
export function formatRanges(numbers) {
	const parts = [];
	let start = null;
	let previous = null;
	for (const n of [...numbers].sort((a, b) => a - b)) {
		if (start !== null && n === previous + 1) {
			previous = n;
			continue;
		}
		if (start !== null) parts.push(start === previous ? `${start}` : `${start}-${previous}`);
		start = previous = n;
	}
	if (start !== null) parts.push(start === previous ? `${start}` : `${start}-${previous}`);
	return parts.join(",");
}

/**
 * The lowest and highest totals of an `NdM` or `NdM+K` formula, or null for any other formula.
 * @param {string} formula
 * @returns {{low: number, high: number}|null}
 */
export function formulaBounds(formula) {
	const match = /^\s*(\d*)d(\d+)\s*(?:([+-])\s*(\d+))?\s*$/.exec(formula ?? "");
	if (!match) return null;
	const count = Number(match[1] || 1);
	const modifier = match[3] ? Number(`${match[3]}${match[4]}`) : 0;
	return { low: count + modifier, high: count * Number(match[2]) + modifier };
}

/**
 * Whether a table has a "Roll twice" or "Roll three times" result: document results linking back to the table.
 * @param {object} table   The RollTable source.
 * @returns {boolean}
 */
export function rollsAgain(table) {
	return (table.results ?? []).some((r) => r.type === "document" && r.documentUuid?.endsWith(`.${table._id}`));
}

/**
 * Check a roll table's formula and ranges, and that its results are in the v13 format.
 *
 * Every total of the formula has to be covered exactly once, with one exception: "Roll twice" and "Roll three
 * times" are two or three document results at the same range, all linking back to the table. Foundry draws every
 * result whose range holds the roll, so the table is rolled again once per copy.
 * @param {object} table   The RollTable source.
 * @returns {string[]} Problems found, empty if none.
 */
export function checkTable(table) {
	const problems = [];
	const results = table.results ?? [];
	if (!results.length) return ["has no results"];

	const bounds = formulaBounds(table.formula);
	if (!bounds) problems.push(`formula ${JSON.stringify(table.formula ?? "")} is not NdM or NdM+K`);

	const byRange = new Map();
	for (const result of results) {
		if (!["text", "document"].includes(result.type)) problems.push(`result ${result._id} has type ${result.type}`);
		if ("text" in result || "documentId" in result || "documentCollection" in result) {
			problems.push(`result ${result._id} uses pre-v13 fields`);
		}
		if (result.type === "document" && !result.documentUuid) {
			problems.push(`document result ${result._id} has no documentUuid`);
		}
		const [low, high] = result.range ?? [];
		if (!Number.isInteger(low) || !Number.isInteger(high) || low > high) {
			problems.push(`result ${result._id} has range ${JSON.stringify(result.range)}`);
			continue;
		}
		const key = `${low}-${high}`;
		byRange.set(key, [...(byRange.get(key) ?? []), result]);
	}

	const self = (r) => r.type === "document" && r.documentUuid === `${TABLE_PREFIX}${table._id}`;
	const coverage = new Map();
	for (const group of byRange.values()) {
		const rollAgain = group.length > 1 && group.every(self);
		for (const result of rollAgain ? group.slice(0, 1) : group) {
			for (let n = result.range[0]; n <= result.range[1]; n++) coverage.set(n, (coverage.get(n) ?? 0) + 1);
		}
	}

	if (bounds) {
		const missing = [];
		const doubled = [];
		for (let n = bounds.low; n <= bounds.high; n++) {
			const hits = coverage.get(n) ?? 0;
			if (hits === 0) missing.push(n);
			if (hits > 1) doubled.push(n);
		}
		const outside = [...coverage.keys()].filter((n) => n < bounds.low || n > bounds.high);
		if (missing.length) problems.push(`no result for ${formatRanges(missing)}`);
		if (doubled.length) problems.push(`more than one result for ${formatRanges(doubled)}`);
		if (outside.length) problems.push(`results outside ${table.formula}: ${formatRanges(outside)}`);
	}
	return problems;
}

/**
 * Check a script macro: it parses, avoids deprecated APIs and implicit globals, rolls tables that exist, and shows
 * every result of a table that can roll again rather than only the first.
 * @param {string} command                  The macro's code.
 * @param {Map<string, object>} [tables]    The pack's tables by id; without it, table ids are not checked.
 * @returns {string[]}
 */
export function checkMacro(command, tables) {
	const problems = [];
	try {
		// Foundry runs a script macro as the body of an async function, so it is parsed the same way.
		new AsyncFunction(command);
	} catch (error) {
		problems.push(`does not parse: ${error.message}`);
	}
	for (const { pattern, use } of DEPRECATED_APIS) {
		if (pattern.test(command)) problems.push(`uses a deprecated API; use ${use}`);
	}

	const declared = new Set(
		Array.from(command.matchAll(/\b(?:let|const|var|function)\s+([A-Za-z_$][\w$]*)/g), ([, name]) => name)
	);
	const assigned = Array.from(command.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*[-+]?=(?![=>])/gm), ([, name]) => name);
	for (const name of new Set(assigned)) {
		if (!declared.has(name)) problems.push(`assigns ${name} without declaring it, which creates a global`);
	}
	if (/[(,]\s*[A-Za-z_$][\w$]*\s*=(?![=>])/.test(command)) {
		problems.push("assigns a variable inside a call's arguments, which creates a global");
	}

	if (!tables) return problems;
	const prefix = /\brollTablesUUIDPrefix = "([^"]*)"/.exec(command)?.[1];
	if (prefix !== undefined && prefix !== TABLE_PREFIX) {
		problems.push(`rollTablesUUIDPrefix is ${prefix}, expected ${TABLE_PREFIX}`);
	}
	for (const [, id] of command.matchAll(TABLE_ID)) {
		if (!tables.has(id)) problems.push(`rolls table ${id}, which is not in the roll tables pack`);
	}
	// The macros name a table's variables after it: `fooTable` is rolled into `fooRoll`.
	const lookup = /\b(\w+)Table = await fromUuid\(rollTablesUUIDPrefix \+ "([A-Za-z0-9]{16})"\)/g;
	for (const [, name, id] of command.matchAll(lookup)) {
		const table = tables.get(id);
		if (table && rollsAgain(table) && command.includes(`${name}Roll.results[0]`)) {
			problems.push(`shows only the first result of ${table.name}, which can roll again; show them all`);
		}
	}
	return problems;
}

/**
 * Check a document carries no user ids from the world it was exported from, anywhere in it: `ownership` may only
 * hold `default`, and `_stats.lastModifiedBy` must be empty. A macro's `author` is required, and Foundry replaces it
 * with the importing user, so it is not checked.
 * @param {object} doc
 * @returns {string[]}
 */
export function checkPersonalIds(doc) {
	const problems = [];
	const visit = (node, where) => {
		if (Array.isArray(node)) return node.forEach((child, i) => visit(child, `${where}[${child?._id ?? i}]`));
		if (!node || typeof node !== "object") return;
		if (node.ownership && typeof node.ownership === "object") {
			const users = Object.keys(node.ownership).filter((key) => key !== "default");
			if (users.length) problems.push(`${where} ownership names user ${users.join(", ")}; keep only "default"`);
		}
		const editor = node._stats?.lastModifiedBy;
		if (editor) problems.push(`${where} _stats.lastModifiedBy is ${editor}`);
		for (const [key, value] of Object.entries(node)) {
			if (key !== "ownership" && key !== "_stats") visit(value, where ? `${where}.${key}` : key);
		}
	};
	visit(doc, "document");
	return problems.map((problem) => problem.replace(/^document\./, ""));
}

/**
 * Check a document carries no flags of a system or another module, anywhere in it. The module works in any system.
 * @param {object} doc
 * @returns {string[]}
 */
export function checkFlags(doc) {
	const problems = [];
	const visit = (node, where) => {
		if (Array.isArray(node)) return node.forEach((child, i) => visit(child, `${where}[${child?._id ?? i}]`));
		if (!node || typeof node !== "object") return;
		for (const scope of Object.keys(node.flags ?? {})) {
			if (!ALLOWED_FLAGS.includes(scope)) {
				problems.push(`${where || "document"} has ${scope} flags; the module is system-agnostic`);
			}
		}
		for (const [key, value] of Object.entries(node)) {
			if (key !== "flags" && key !== "_stats") visit(value, where ? `${where}.${key}` : key);
		}
	};
	visit(doc, "");
	return problems;
}

/**
 * Every link target in a document: enricher links in its text and the UUIDs of document results.
 * @param {object} doc
 * @returns {string[]}
 */
export function linkTargets(doc) {
	const targets = Array.from(JSON.stringify(doc).matchAll(LINK), ([, target]) => target);
	const visit = (node) => {
		if (!node || typeof node !== "object") return;
		if (node.type === "document" && typeof node.documentUuid === "string") targets.push(node.documentUuid);
		Object.values(node).forEach(visit);
	};
	visit(doc);
	return targets;
}

/**
 * Every file path a document points at: `img` and `src` fields, and `<img src>` in its HTML.
 * @param {object} doc
 * @returns {string[]}
 */
export function filePaths(doc) {
	const paths = new Set();
	const visit = (node) => {
		if (!node || typeof node !== "object") return;
		for (const [key, value] of Object.entries(node)) {
			if (typeof value !== "string") visit(value);
			else {
				if (["img", "src"].includes(key) && value) paths.add(value);
				for (const [, src] of value.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)) paths.add(src);
			}
		}
	};
	visit(doc);
	return [...paths].filter((p) => !/^(https?:|data:)/.test(p));
}

/**
 * Read every JSON document in a pack source directory.
 * @param {string} dir
 * @returns {{file: string, doc: object}[]}
 */
export function readPack(dir) {
	return fs
		.readdirSync(dir)
		.filter((name) => name.endsWith(".json"))
		.sort()
		.map((name) => {
			const file = path.join(dir, name);
			return { file, doc: JSON.parse(fs.readFileSync(file, "utf8")) };
		});
}

/**
 * Validate the whole module.
 * @param {string} [root]   The project directory.
 * @returns {{errors: string[], summary: string}}
 */
export function validate(root = ROOT) {
	const errors = [];
	const relative = (file) => path.relative(root, file);

	const manifest = JSON.parse(fs.readFileSync(path.join(root, "module.json"), "utf8"));
	if (manifest.id !== MODULE_ID) errors.push(`module.json: id is ${manifest.id}, expected ${MODULE_ID}`);
	if (manifest.version !== "#{VERSION}#") errors.push("module.json: version must stay the #{VERSION}# placeholder");
	if (manifest.relationships?.systems?.length) {
		errors.push("module.json: the kit works in any system, so relationships.systems must stay empty");
	}

	const packs = new Map();
	for (const pack of manifest.packs ?? []) {
		if (pack.system) errors.push(`module.json: pack ${pack.name} is tied to the ${pack.system} system`);
		if (!KEY_PREFIX[pack.type]) errors.push(`module.json: pack ${pack.name} has unexpected type ${pack.type}`);
		const dir = path.join(root, "json-packs", path.basename(pack.path));
		if (!fs.existsSync(dir)) errors.push(`module.json: pack ${pack.name} has no source in ${relative(dir)}`);
		else packs.set(pack.name, { type: pack.type, entries: readPack(dir) });
	}
	for (const entry of fs.readdirSync(path.join(root, "json-packs"), { withFileTypes: true })) {
		const listed = (manifest.packs ?? []).some((pack) => path.basename(pack.path) === entry.name);
		if (entry.isDirectory() && !listed) errors.push(`json-packs/${entry.name} is not a pack in module.json`);
	}
	for (const folder of manifest.packFolders ?? []) {
		for (const name of folder.packs ?? []) {
			if (!packs.has(name)) errors.push(`module.json: pack folder ${folder.name} lists unknown pack ${name}`);
		}
	}

	const ids = new Map();
	const tables = new Map();
	for (const [name, { type, entries }] of packs) {
		ids.set(name, new Set(entries.map(({ doc }) => doc._id)));
		if (type !== "RollTable") continue;
		for (const { doc } of entries) if (!doc._key?.startsWith("!folders!")) tables.set(doc._id, doc);
	}

	let tableCount = 0;
	let macros = 0;
	let links = 0;
	for (const [packName, { type, entries }] of packs) {
		const seen = new Set();
		const folders = new Map(
			entries.filter(({ doc }) => doc._key?.startsWith("!folders!")).map(({ doc }) => [doc._id, doc])
		);
		for (const { file, doc } of entries) {
			const where = relative(file);
			const report = (problems) => problems.forEach((problem) => errors.push(`${where}: ${problem}`));
			const isFolder = doc._key?.startsWith("!folders!");
			if (seen.has(doc._id)) report([`_id ${doc._id} is used twice in ${packName}`]);
			seen.add(doc._id);
			const expectedKey = isFolder ? `!folders!${doc._id}` : `!${KEY_PREFIX[type]}!${doc._id}`;
			if (doc._key !== expectedKey) report([`_key is ${doc._key}, expected ${expectedKey}`]);
			report(checkPersonalIds(doc));
			report(checkFlags(doc));
			if (doc.folder && folders.get(doc.folder)?.type !== (isFolder ? doc.type : type)) {
				report([`is in folder ${doc.folder}, which is not a ${type} folder in ${packName}`]);
			}
			if (isFolder) continue;

			if (type === "RollTable") {
				tableCount++;
				report(checkTable(doc));
			}
			if (type === "Macro") {
				macros++;
				if (doc.type !== "script") report(["is not a script macro"]);
				report(checkMacro(doc.command ?? "", tables));
			}

			for (const target of linkTargets(doc)) {
				const [packageId, linkPack] = target.replace(/^Compendium\./, "").split(".");
				links++;
				if (packageId !== MODULE_ID) report([`links to ${target}, outside this module`]);
				else if (!ids.get(linkPack)?.has(target.split(".").at(-1))) {
					report([`links to ${target}, which does not exist`]);
				}
			}
			for (const src of filePaths(doc)) {
				if (!src.startsWith("icons/")) report([`${src} is not a core icon; the module ships no images`]);
			}
		}
	}

	// Everything in docs/ ships in every release, so the README has to use it.
	const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
	const docs = path.join(root, "docs");
	for (const name of fs.existsSync(docs) ? fs.readdirSync(docs) : []) {
		if (!name.startsWith(".") && !readme.includes(`docs/${name}`)) {
			errors.push(`docs/${name} is not used in README.md; remove it`);
		}
	}

	const summary = `${tableCount} tables, ${macros} macros, ${links} links checked`;
	return { errors, summary };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const { errors, summary } = validate();
	if (errors.length) {
		for (const line of errors) console.error(`error: ${line}`);
		console.error(`Validation failed with ${errors.length} error(s) (${summary}).`);
		process.exit(1);
	}
	console.log(`Validation passed (${summary}).`);
}
