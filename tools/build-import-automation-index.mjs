import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CPR, GPS, builtInAutomation, hasExternalAutomation } from "../dnd5e_classpack/scripts/integrations/imported-automation-policy.mjs";

import { reviewGambitsImport } from "./review-gambits-imports.mjs";

const [cprRoot, gpsRoot, cprVersion, reportFile] = process.argv.slice(2);
if (!cprRoot || !gpsRoot || !cprVersion || !reportFile) {
  throw new Error("Usage: node tools/build-import-automation-index.mjs <CPR checkout> <Gambits packData root> <CPR version> <review JSON>");
}

const moduleRoot = fileURLToPath(new URL("../dnd5e_classpack/", import.meta.url));
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const manifest = root => read(path.join(root, fs.existsSync(path.join(root, "module.json")) ? "module.json" : "module-dev.json"));
const docs = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(file => file.isFile() && file.name.endsWith(".json"))
  .map(file => read(path.join(file.parentPath, file.name))).filter(doc => doc._id && doc.type && doc.system);

const supportedRules = new Set(["2014", "2024"]);
const byIdentifier = new Map();
const stats = { [CPR]: 0, [GPS]: 0 };
const ignoredCPR = new Set(["CPREmbeddedMacroSampleItems", "CPRAutomationItems"]);
function registerSource(root, source) {
  for (const pack of manifest(root).packs) {
    if (pack.type !== "Item" || (source === CPR && ignoredCPR.has(pack.name))) continue;
    const dir = path.join(root, "packData", path.basename(pack.path));
    for (const doc of docs(dir)) {
      const info = doc.flags?.cat?.automation;
      const rules = doc.system.source?.rules;
      if (!doc.system.identifier || (!supportedRules.has(rules) && rules !== "all") || (source === GPS && !info?.version)) continue;
      const match = {
        source, uuid: "Compendium." + source + "." + pack.name + ".Item." + doc._id,
        name: doc.name, type: doc.type, rules, identifier: doc.system.identifier,
        featType: doc.type === "feat" ? doc.system.type?.value || null : null,
        sourceType: source === CPR ? info?.sourceType ?? null : null,
        monsterIdentifier: (source === CPR ? info?.monsterIdentifier : doc.flags?.[GPS]?.monsterIdentifier) ?? null
      };
      const identifiers = [match.identifier, ...(source === CPR ? info?.aliases ?? [] : [])];
      for (const identifier of new Set(identifiers)) {
        if (!byIdentifier.has(identifier)) byIdentifier.set(identifier, []);
        byIdentifier.get(identifier).push(match);
      }
      stats[source]++;
    }
  }
}
registerSource(cprRoot, CPR);
registerSource(gpsRoot, GPS);

const records = [];
const index = [];
function scan(doc, pack, actor) {
  const identifier = doc.system?.identifier ?? "";
  const rules = doc.system?.source?.rules ?? "";
  const uuid = pack.name + (actor ? ".Actor." + actor._id : "") + ".Item." + doc._id;
  const featType = doc.type === "feat" ? doc.system?.type?.value : null;
  const sourceType = doc.system?.sourceItem ?? doc.flags?.cat?.automation?.sourceType;
  const sameType = (byIdentifier.get(identifier) ?? []).filter(match => match.type === doc.type);
  const matches = sameType.filter(match =>
    supportedRules.has(rules) && (match.rules === rules || match.rules === "all")
    && (!featType || !match.featType || match.featType === featType)
    && (!sourceType || !match.sourceType || match.sourceType === sourceType)
    && (!match.monsterIdentifier || !actor || (actor.type === "npc" && actor.system?.identifier === match.monsterIdentifier)));
  const native = builtInAutomation(doc);
  const gambitsReview = native.length && matches.some(match => match.source === GPS)
    ? reviewGambitsImport(identifier, rules, pack.name, uuid) : undefined;
  const gambitsReplacesNative = gambitsReview?.preferGambits === true;
  const skip = doc.type === "feat" && identifier === "portent" ? "portent-excluded"
    : hasExternalAutomation(doc) ? "existing-external" : doc.flags?.cat?.ignoreItem ? "ignored" : "";
  const sources = skip ? [] : [CPR, GPS].filter(source =>
    matches.some(match => match.source === source) && (source === CPR || !native.length || gambitsReplacesNative));
  const reason = skip || (sources.length ? "eligible"
    : matches.length && native.length ? "preserve-classpack"
    : !identifier ? "missing-identifier"
    : !supportedRules.has(rules) ? "unknown-rules"
    : sameType.length ? "edition-or-context" : "no-match");
  records.push({ pack: pack.name, uuid, name: doc.name, actor: actor?.name,
    type: doc.type, identifier, rules, native, matches, sources, reason, gambitsReview });
  if (sources.length) index.push([uuid, {
    identifier, rules, sources, ...(gambitsReplacesNative && { gambitsReplacesNative }),
    ...(gambitsReview?.setting && { gambitsSetting: gambitsReview.setting })
  }]);
}
for (const pack of manifest(moduleRoot).packs) {
  if (pack.type !== "Item" && pack.type !== "Actor") continue;
  for (const doc of docs(path.join(moduleRoot, pack.path))) {
    if (pack.type === "Item") scan(doc, pack);
    else for (const item of doc.items ?? []) scan(item, pack, doc);
  }
}

index.sort(([a], [b]) => a.localeCompare(b, "en"));
records.sort((a, b) => a.pack.localeCompare(b.pack, "en") || a.name.localeCompare(b.name, "zh") || a.uuid.localeCompare(b.uuid, "en"));
const providerVersions = { [CPR]: cprVersion, [GPS]: manifest(gpsRoot).version };
const header = "// Generated by tools/build-import-automation-index.mjs. CPR " + cprVersion
  + ", Gambits " + providerVersions[GPS] + ".\n";
fs.writeFileSync(path.join(moduleRoot, "scripts/integrations/imported-automation-index.mjs"),
  header + "export const importAutomationIndex = new Map([\n"
  + index.map(row => "  " + JSON.stringify(row)).join(",\n") + "\n]);\n");
fs.writeFileSync(reportFile, JSON.stringify({ providerVersions, stats, records }));
console.log(JSON.stringify({ providerVersions, stats, scanned: records.length, indexed: index.length,
  cpr: index.filter(([, row]) => row.sources.includes(CPR)).length,
  gps: index.filter(([, row]) => row.sources.includes(GPS)).length,
  embedded: records.filter(row => row.actor).length }));
