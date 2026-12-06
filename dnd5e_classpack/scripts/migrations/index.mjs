import {astralArmsMigrationPending, kenseiMigrationPending, mergedFeatureMigrationPending, registerMergedFeatureMigration, unwaveringMarkMigrationPending} from "./merged-features.mjs";
import {registerBarbarianMigrationSetting, barbarianMigrationPending} from "./barbarian-features.mjs";
import {catalog} from "./catalog.mjs";
import {migrateCompendiumReferences, placementOperations} from "./compendium-placement.mjs";
import {registerClassFeatureMigrationSetting, classFeatureMigrationPending} from "./class-features.mjs";
import {source} from "./feature-variants.mjs";
import {registerMercyActivities, mercyMigrationPending} from "./way-of-mercy.mjs";
import {registerPsiWarriorMigrationSetting, psiWarriorMigrationPending} from "./psi-warrior.mjs";
import {soulknifeEnergyOperations} from "./soulknife-energy.mjs";
import {equal, fieldState, renameReferences, provenance, evaluateTargets} from "./patches.mjs";

const MODULE_ID = "dnd5e_classpack";
const VERSION = "migrationVersion";
const LEGACY = "newIconToSpellMigrated";
const STARTUP_VERSION = "startupMigrationVersion";
const ROOTS = ["actors", "items", "journal", "macros", "tables", "scenes", "playlists", "folders"];
export const registry = Object.freeze([
  {version: 1, id: "new-icon-to-spell"},
  {version: 2, id: "fvtt14-dnd6-reviewed-fields"},
  {version: 3, id: "compendium-feature-placement"},
  {version: 4, id: "soulknife-psionic-energy"},
  {version: 5, id: "stalkers-flurry-uses"}
]);
const bySource = new Map(catalog.entries.map(entry => [entry.source, entry]));
for (const entry of catalog.entries) {
  const current = migrateCompendiumReferences(entry.source);
  if (!bySource.has(current)) bySource.set(current, entry);
}
let running = false;

export function registerMigrationSettings() {
  registerMergedFeatureMigration();
  registerBarbarianMigrationSetting();
  registerPsiWarriorMigrationSetting();
  registerMercyActivities();
  registerClassFeatureMigrationSetting();
  game.settings.register(MODULE_ID, LEGACY, {name: "new-icon → spell 迁移标记", scope: "world", config: false, type: Boolean, default: false});
  game.settings.register(MODULE_ID, STARTUP_VERSION, {scope: "world", config: false, type: Number, default: 0});
  game.settings.register(MODULE_ID, VERSION, {name: "ClassPack 世界迁移版本", scope: "world", config: false, type: Number, default: 0});
}
function currentVersion() {
  const value = game.settings.get(MODULE_ID, VERSION);
  if (!Number.isInteger(value) || value < 0 || value > registry.at(-1).version) throw new Error("无法识别世界迁移版本，请保留原设置并检查模块版本。");
  return value;
}
function supportsWorldMigrations() {
  return Number(game.release?.generation) === 14 && game.system?.id === "dnd5e" && /^6\.[01]\./.test(game.system.version);
}
function requireEnvironment() {
  if (!game.user?.isGM) throw new Error("只有 GM 可以检查或迁移世界。");
  if (!supportsWorldMigrations()) throw new Error("世界迁移需要 FVTT 14 和 dnd5e 6.0.x 或 6.1.x。");
}
function isActiveGM() {
  if (!game.user?.isGM || !game.users) return false;
  const activeGM = game.users.activeGM ?? [...game.users].filter(user => user.isGM && user.active)
    .sort((a, b) => a.id.localeCompare(b.id))[0];
  return activeGM?.id === game.user.id;
}
function requireWriter() {
  if (!isActiveGM()) throw new Error("请由当前 active GM 执行，避免多个 GM 同时迁移。");
}
function startupVersion() {
  return game.settings.get(MODULE_ID, STARTUP_VERSION) ?? 0;
}
function documents() {
  const result = [], seen = new Set();
  function visit(doc) {
    if (!doc || seen.has(doc.uuid) || doc.inCompendium) return;
    seen.add(doc.uuid); result.push(doc);
    for (const [kind,field] of Object.entries(doc.constructor.metadata?.embedded ?? {})) {
      if (kind === "ActorDelta") continue;
      const embedded = doc[field];
      if (embedded?.contents) for (const child of embedded.contents) visit(child);
      else if (embedded?.documentName) visit(embedded);
    }
  }
  for (const name of ROOTS) for (const doc of game[name]?.contents ?? []) visit(doc);
  // A synthetic Actor writes through ActorDelta, preserving the linked base Actor.
  for (const scene of game.scenes?.contents ?? []) for (const token of scene.tokens?.contents ?? []) {
    if (token.actorLink) continue;
    const actor = token.actor;
    if (actor?.isToken && actor.token?.id === token.id) visit(actor);
  }
  return result;
}
function legacyOperations(docs) {
  if (game.settings.get(MODULE_ID, LEGACY)) return [];
  const operations = [];
  for (const document of docs) {
    const data = document.toObject(true);
    for (const field of Object.values(document.constructor.metadata?.embedded ?? {})) delete data[field];
    const updates = renameReferences(data);
    if (!Object.keys(updates).length) continue;
    const before = Object.fromEntries(Object.keys(updates).map(p=>[p,fieldState(document.toObject(true),p)]));
    const expected = Object.entries(updates).map(([path,value])=>({path,state:{present:true,value}}));
    operations.push({document,updates,before,expected});
  }
  return operations;
}
function semanticGroups(docs) {
  const groups = [], reviews = [];
  let confirmed = 0, unchanged = 0;
  for (const item of docs.filter(d=>["Item","Macro"].includes(d.documentName))) {
    const own = provenance(item.toObject(true), item.documentName);
    let source = own.source;
    if (own.conflicting && own.classpack) {reviews.push({uuid:item.uuid,reason:"conflicting-provenance"}); continue;}
    if (item.parent?.documentName === "Actor") {
      const parent = provenance(item.parent.toObject(true), "Actor");
      const candidate = parent.source ? `${parent.source}.Item.${item.id}` : null;
      if (bySource.has(candidate)) {
        if (!own.hasSource || own.classpack) source = candidate;
        else {reviews.push({uuid:item.uuid,source:own.source,reason:"foreign-embedded-provenance",actorSource:parent.source}); continue;}
      }
    }
    const entry = bySource.get(source);
    if (!entry) continue;
    confirmed++;
    const planned = evaluateTargets(item,entry);
    reviews.push(...planned.reviews.map(r=>({uuid:item.uuid,source,...r})));
    if (planned.operations.length) groups.push({uuid:item.uuid,source,operations:planned.operations});
    else if (!planned.reviews.length) unchanged++;
  }
  return {groups,reviews,confirmed,unchanged};
}
function publicOperation(operation) {
  return {uuid:operation.document.uuid,updates:operation.updates,before:operation.before};
}
function stalkersFlurryOperations(docs) {
  const operations = [];
  for (const document of docs) {
    if (document.documentName !== "Item" || document.system.identifier !== "stalkers-flurry") continue;
    const data = document.toObject(true);
    if (source(data) !== "Compendium.dnd5e_classpack.extra-ability.Item.lvgd0LAWO41fbYRk") continue;
    const {uses} = data.system;
    if (uses.max || uses.recovery?.length) continue;
    const updates = {"system.uses.max": "1", "system.uses.recovery": [{period: "turnStart", type: "recoverAll"}]};
    const before = Object.fromEntries(Object.keys(updates).map(path => [path, fieldState(data, path)]));
    const expected = Object.entries(updates).map(([path, value]) => ({path, state: {present: true, value}}));
    operations.push({document, updates, before, expected});
  }
  return operations;
}
async function writeOperation(operation, report) {
  requireWriter();
  const original = operation.document.toObject(true);
  for (const [path,state] of Object.entries(operation.before)) {
    if (!equal(fieldState(original,path),state)) throw new Error(`字段在检查后发生变化：${operation.document.uuid} ${path}`);
  }
  const attempt = publicOperation(operation);
  report.writeAttempts.push(attempt);
  await operation.document.update(structuredClone(operation.updates), {diff:true,recursive:true});
  report.writes.push({...attempt,verification:"pending"});
  const saved = operation.document.toObject(true);
  for (const field of operation.expected) if (!equal(fieldState(saved,field.path),field.state)) {
    throw new Error(`字段保存后校验失败：${operation.document.uuid} ${field.path}`);
  }
  report.writes.at(-1).verification = "PASS";
}
function reportBase(mode) {
  return {mode,createdAt:new Date().toISOString(),world:game.world.id,core:game.version,system:game.system.version,
    module:game.modules.get(MODULE_ID)?.version,versionBefore:currentVersion(),versionAfter:currentVersion(),
    legacyMarkerBefore:game.settings.get(MODULE_ID,LEGACY),startupVersion:startupVersion(),
    registry,writes:[],writeAttempts:[],errors:[],reviews:[],deferred:catalog.deferred};
}
export async function checkWorldMigrations() {
  requireEnvironment();
  const report = reportBase("check"), docs = documents();
  const legacy = legacyOperations(docs), semantic = semanticGroups(docs);
  report.documentsScanned = docs.length;
  const placementPending = report.versionBefore < 3 && report.startupVersion < 3;
  report.pending = registry.filter(m => m.version > report.versionBefore && (m.version !== 3 || placementPending));
  report.mergedFeatures = {pending: mergedFeatureMigrationPending()};
  report.kensei = {pending: kenseiMigrationPending()};
  report.astralArms = {pending: astralArmsMigrationPending()};
  report.unwaveringMark = {pending: unwaveringMarkMigrationPending()};
  report.psiWarrior = {pending: psiWarriorMigrationPending()};
  report.wayOfMercy = {pending: mercyMigrationPending()};
  report.classFeatures = {pending: classFeatureMigrationPending()};
  report.barbarianFeatures = {pending: barbarianMigrationPending()};
  report.legacy = {pending:!report.legacyMarkerBefore,operations:legacy.map(publicOperation)};
  report.semantic = {confirmed:semantic.confirmed,unchanged:semantic.unchanged,groups:semantic.groups.map(g=>({...g,operations:g.operations.map(publicOperation)}))};
  report.reviews = semantic.reviews;
  const placement = placementOperations(docs);
  report.placement = {pending: placementPending, operations: placementPending ? placement.operations.map(publicOperation) : [],
    previouslyGranted: placement.previouslyGranted};
  if (report.versionBefore < 4) {
    const energy = soulknifeEnergyOperations(docs);
    report.soulknifeEnergy = {operations: energy.operations.map(publicOperation), reviews: energy.reviews};
    report.reviews.push(...energy.reviews);
  }
  if (report.versionBefore < 5) report.stalkersFlurry = {
    operations: stalkersFlurryOperations(docs).map(publicOperation)
  };
  report.worldDocumentsWritten = 0;
  return report;
}
async function applyWorldMigrations(mode) {
  requireEnvironment(); requireWriter();
  if (running) throw new Error("迁移已在当前客户端运行。");
  const report = reportBase(mode);
  running = true;
  try {
    if (report.versionBefore < 1 || !report.legacyMarkerBefore) {
      for (const operation of legacyOperations(documents())) {
        try {await writeOperation(operation,report);} catch (e) {report.errors.push({uuid:operation.document.uuid,message:e.message});}
      }
      if (report.errors.length) return report;
      requireWriter();
      if (!game.settings.get(MODULE_ID,LEGACY)) await game.settings.set(MODULE_ID,LEGACY,true);
      const adopted = Math.max(report.versionBefore,1);
      await game.settings.set(MODULE_ID,VERSION,adopted); report.versionAfter = adopted;
    }
    if (report.versionBefore < 2) {
      const semantic = semanticGroups(documents());
      report.reviews = semantic.reviews;
      report.semantic = {confirmed:semantic.confirmed,unchanged:semantic.unchanged,groups:semantic.groups.length};
      for (const group of semantic.groups) {
        try {for (const operation of group.operations) await writeOperation(operation,report);}
        catch (e) {report.errors.push({uuid:group.uuid,message:e.message});}
      }
      if (!report.errors.length && !report.reviews.length) {
        requireWriter(); await game.settings.set(MODULE_ID,VERSION,2); report.versionAfter = 2;
      }
    }
    if (report.versionBefore < 3 && !report.errors.length) {
      if (report.startupVersion < 3) {
        const placement = placementOperations(documents());
        report.placement = {operations: placement.operations.length, previouslyGranted: placement.previouslyGranted};
        for (const operation of placement.operations) {
          try {await writeOperation(operation,report);}
          catch (e) {report.errors.push({uuid:operation.document.uuid,message:e.message});}
        }
      }
      if (report.versionAfter >= 2 && !report.errors.length) {
        requireWriter(); await game.settings.set(MODULE_ID,VERSION,3); report.versionAfter = 3;
      }
    }
    if (report.versionBefore < 4 && !report.errors.length) {
      const reviews = [];
      for (const synthetic of [false, true]) {
        const energy = soulknifeEnergyOperations(documents().filter(document => Boolean(document.parent?.isToken) === synthetic));
        reviews.push(...energy.reviews);
        for (const operation of energy.operations) {
          try {await writeOperation(operation,report);}
          catch (e) {report.errors.push({uuid:operation.document.uuid,message:e.message});}
        }
      }
      report.reviews.push(...reviews);
      if (report.versionAfter >= 3 && !report.errors.length && !reviews.length) {
        requireWriter(); await game.settings.set(MODULE_ID,VERSION,4); report.versionAfter = 4;
      }
    }
    if (report.versionBefore < 5 && !report.errors.length) {
      for (const synthetic of [false, true]) {
        const flurry = documents().filter(document => Boolean(document.parent?.isToken) === synthetic);
        for (const operation of stalkersFlurryOperations(flurry)) {
          try {await writeOperation(operation,report);}
          catch (e) {report.errors.push({uuid:operation.document.uuid,message:e.message});}
        }
      }
      if (report.versionAfter >= 4 && !report.errors.length) {
        requireWriter(); await game.settings.set(MODULE_ID,VERSION,5); report.versionAfter = 5;
      }
    }
    if (mode === "startup" && !report.errors.length) {
      // A successful startup pass may still have custom fields awaiting manual review.
      requireWriter();
      await game.settings.set(MODULE_ID, STARTUP_VERSION, registry.at(-1).version);
    }
  } catch (e) {report.errors.push({message:e.message});}
  finally {running = false; report.worldDocumentsWritten = report.writes.length; report.complete = report.versionAfter === registry.at(-1).version;}
  return report;
}
export function runWorldMigrations() {
  return applyWorldMigrations("migrate");
}

export async function migrateWorldOnReady() {
  if (running || !supportsWorldMigrations() || !isActiveGM()) return;
  try {
    const latest = registry.at(-1).version;
    const version = currentVersion();
    if (startupVersion() >= latest || (version === latest && game.settings.get(MODULE_ID, LEGACY))) return;
    const report = await applyWorldMigrations("startup");
    if (report.errors.length) console.error(`${MODULE_ID} | 世界迁移失败`, report.errors);
    return report;
  } catch (error) {
    console.error(`${MODULE_ID} | 世界迁移失败`, error);
  }
}

export const worldMigrations = Object.freeze({check:checkWorldMigrations,run:runWorldMigrations,registry});
