/**
 * ClassPack shared API entry point.
 *
 * Exposes:
 * - socketlib-backed remote functions (updateTargets / teleport)
 * - ClasspackDialogApp: an ApplicationV2-based dialog window
 * - ClasspackTeleport: point-and-click token teleporting
 * - ClasspackCrosshairs: the Region placement facade used by teleport
 * - dialogUtils: dialog helpers (buttonDialog, selectTargetDialog, ...)
 *
 * Global access:
 *   globalThis.dnd5eClasspack / globalThis.classpack
 *   socket handle: dnd5eClasspack.socket
 *
 * The implementation is split across `scripts/api/` for maintainability. The
 * GitHub release workflow bundles this entry and its imports back into a single
 * `scripts/api.mjs` file.
 */

import { canUpdateToken, firstOwner, getCatUtils, log, MODULE_ID, SOCKET_NAME, registerHandlebarsHelpers, resolveOriginPoint, resolveToken, resolveUserId, toSocketSafeOptions } from "./api/utils.mjs";
import { ClasspackDialogApp } from "./api/dialog-app.mjs";
import { registerImportedAutomation, installImportedSpellUse, prepareImportedItem } from "./integrations/imported-automation.mjs";
import { ClasspackCrosshairs } from "./api/crosshairs.mjs";
import { ClasspackTeleport } from "./api/teleport.mjs";
import { createDialogUtils } from "./api/dialog-utils.mjs";
import { calculatePushUpdates } from "./api/push.mjs";
import { pushWithCat, teleportWithCat } from "./api/cat-movement.mjs";
import { socketFunctions } from "./api/socket-functions.mjs";
import { createActorItems, addFavorite, removeFavorite } from "./api/actor-items.mjs";
import { hideActivity, installActivityVisibility } from "./api/activity-visibility.mjs";
import { moveTokens, registerMovementActions } from "./api/movement.mjs";
import { tokenDocument } from "./api/geometry.mjs";
export { occupied } from "./api/geometry.mjs";
import { checkCompatibility, isCompatibleVersion } from "./compatibility.mjs";
import { migrateBarbarianOnReady } from "./migrations/barbarian-features.mjs";
import { migrateWorldOnReady, registerMigrationSettings, worldMigrations } from "./migrations/index.mjs";
import { migratePsiWarriorOnReady } from "./migrations/psi-warrior.mjs";
import { migrateAstralArmsOnReady, migrateKenseiOnReady, migrateMergedFeaturesOnReady, migrateUnwaveringMarkOnReady } from "./migrations/merged-features.mjs";
import { migrateMercyOnReady } from "./migrations/way-of-mercy.mjs";
import { migrateClassFeaturesOnReady, migrateSorceryPointsOnReady } from "./migrations/class-features.mjs";
import { registerSuperiorityPool } from "./api/superiority-dice.mjs";

import { createAutomationRegistry } from "./api/automations.mjs";
import { createResourceApi } from "./api/resources.mjs";
import { createRollApi } from "./api/rolls.mjs";
import { createRollDisplayApi } from "./api/roll-display.mjs";
import { createRollInterventionApi } from "./api/roll-interventions.mjs";
import { registerLucky2014 } from "./api/lucky2014.mjs";
import { installSpellAdvancementRules } from "./advancement-spells.mjs";
import { registerCantripFormulas } from "./cantrip-formulas.mjs";
import { registerChannelDivinity } from "./channel-divinity.mjs";

import { registerWildMagicSurgeTurnEffects, wildMagicSurge } from "./api/wild-magic-surge.mjs";

const api = {
  wildMagicSurge,
  createActorItems,
  prepareImportedItem,
  addFavorite,
  removeFavorite,
  hideActivity,
  socket: null,
  compatibility: null,
  migrations: worldMigrations,
  DialogApp: ClasspackDialogApp,
  Crosshairs: ClasspackCrosshairs,
  Teleport: ClasspackTeleport,

  /**
   * Open an ApplicationV2 dialog:
   * dialog(title, content, inputs, buttons, options?)
   *
   * The optional fifth argument may include `userId` (or `user`). When that
   * user is not the current client, the dialog is opened on their client via
   * socketlib and the result is returned here.
   */
  dialog: async (...args) => {
    const [title, content, inputs, buttons, config = {}] = args;
    const { userId, user, ...options } = config ?? {};
    const targetUserId = resolveUserId(userId ?? user);
    const catDialog = getCatUtils()?.dialogUtils;
    if (catDialog?.runDialog && !options.compact) {
      return catDialog.runDialog(targetUserId, title, content, inputs, buttons, options);
    }

    if (targetUserId && targetUserId !== game.user.id) {
      if (!api.socket) {
        log("warn", "socketlib is not ready; opening the dialog on the local client instead.");
        return ClasspackDialogApp.dialog(...args);
      }
      const remoteArgs = [...args];
      remoteArgs[4] = toSocketSafeOptions(options, targetUserId);
      return await api.socket.executeAsUser("dialog", targetUserId, ...remoteArgs);
    }

    return await ClasspackDialogApp.dialog(...args);
  },

  /**
   * Set targets on the local client, or on another user's client via socketlib.
   * Pass a Midi workflow to update its targets as well.
   */
  updateTargets: async function (tokens, user = game.user, workflow) {
    tokens = tokens?.documents ?? tokens;
    let list = Array.isArray(tokens) || tokens instanceof Set ? tokens : [tokens];
    const targetUser = (typeof user === "string" ? game.users.get(user) : user) ?? game.user;
    if (workflow) {
      const resolved = await Promise.all(Array.from(list, resolveToken));
      const documents = resolved.filter(Boolean).map(tokenDocument);
      const catWorkflow = getCatUtils()?.workflowUtils;
      if (!workflow.workflowOptions.ignoreUserTargets && catWorkflow?.updateTargets) {
        return await catWorkflow.updateTargets(workflow, documents, targetUser.id);
      }
      workflow.targets = new Set(documents);
      if (workflow.workflowOptions.ignoreUserTargets) return;
      list = workflow.targets.documents;
    }
    const ids = Array.from(list, token => token?.id ?? token);

    if (targetUser === game.user) {
      canvas.tokens?.setTargets(ids);
    } else {
      if (!api.socket) {
        log("warn", "socketlib is not ready; updateTargets only affects the local client.");
        return;
      }
      await api.socket.executeAsUser("updateTargets", targetUser.id, ids);
    }
  },

  /**
   * Teleport one or more tokens.
   *
   * Two modes:
   * - Point mode (target omitted/null): the crosshair is anchored on the first
   *   token (or `options.centerpoint`) and the destination can be picked
   *   anywhere within `options.range`.
   * - Token mode (target provided): the crosshair is anchored on the target
   *   token and the moved tokens are placed relative to that point.
   *
   * Tokens and target can be Token placeables, TokenDocuments, or UUID strings.
   *
   * Options:
   * - `centerpoint`: a Token, TokenDocument, UUID string, or plain `{x, y}`
   *   point to use as the range anchor / reference point. Defaults to the
   *   controlling token centre (the target token in token mode, the first
   *   moved token in point mode).
   * - `userId` / `user`: run the teleport (including its crosshair UI) on that
   *   user's client via socketlib.
   * - `previewTokens` (default true): show native image copies of the
   *   moved tokens at their actual snapped destinations, including group offsets.
   * - `previewAlpha` (default 1): opacity multiplier for these local previews.
   * - If no user is specified and the local user lacks update permission for
   *   the moved tokens, the crosshair UI still runs on the
   *   local client, and only the final token position updates are sent to a GM
   *   client via socketlib.
   */
  teleport: async function (tokens, target = null, options = {}) {
    const list = Array.isArray(tokens) || tokens instanceof Set ? Array.from(tokens) : [tokens];
    const resolved = (await Promise.all(list.map(resolveToken))).filter(Boolean);
    if (!resolved.length) return;
    const scene = tokenDocument(resolved[0]).parent;
    if (scene.id !== canvas.scene?.id) throw new Error("ClassPack placement requires the originating scene to be viewed.");
    const reference = target == null ? null : await resolveToken(target);
    if (target != null && !reference) return;
    if (resolved.some(token => tokenDocument(token).parent !== scene)
      || (reference && tokenDocument(reference).parent !== scene)) throw new Error("ClassPack teleport requires one scene.");
    const cat = getCatUtils();
    const catMovement = cat?.tokenUtils;
    const customPlacement = options.commit || options.callbacks || options.signal || options.validityFunctions?.length
      || Object.keys(options.updates ?? {}).length || options.preserveOffsets === false || options.isSynchronous === false
      || options.previewTokens === false || options.previewAlpha != null || options.avoidOccupied === false
      || (options.checkCollision && !options.displace);
    if (catMovement?.aimDestinationAs && catMovement.teleportToken && !customPlacement
      && (!options.displace || catMovement.displaceToken)) {
      return teleportWithCat(cat, resolved, reference, options);
    }
    const requested = resolveUserId(options.userId ?? options.user);
    if (requested && requested !== game.user.id && api.socket) {
      const remote = toSocketSafeOptions({ ...options,
        sightToken: options.sightToken ? tokenDocument(await resolveToken(options.sightToken))?.uuid : undefined,
        centerpoint: options.centerpoint ? await resolveOriginPoint(options.centerpoint) : undefined }, requested);
      const uuids = resolved.map(token => tokenDocument(token).uuid);
      return reference ? api.socket.executeAsUser("teleport", requested, uuids, tokenDocument(reference).uuid, remote)
        : api.socket.executeAsUser("teleportPoint", requested, uuids, remote);
    }
    const local = resolved.every(canUpdateToken);
    if (!options.commit && !local && !api.socket) {
      log("warn", "No permission to move these tokens; socketlib is unavailable.");
      return { x: 0, y: 0, direction: 0, elevation: 0, valid: false, cancelled: true };
    }
    const settings = local || options.commit ? options
      : { ...options, commit: updates => api.socket.executeAsGM(options.displace ? "pushUpdate" : "teleportUpdate", scene.id, updates,
      { animate: options.animate === true, animation: options.movementAnimation }) };
    return reference ? (resolved.length > 1 ? ClasspackTeleport.group(resolved, reference, settings)
      : ClasspackTeleport.target(resolved[0], reference, settings)) : ClasspackTeleport.point(resolved, settings);
  },

  /** Choose a landing point for forced movement. */
  displace: (token, options = {}) => api.teleport(token, null, {
    checkCollision: true, avoidOccupied: true, animate: true, ...options, displace: true
  }),

  /** Push/pull in scene units, using a zero-cost forced movement action. */
  push: async function (targets, origin, distance, options = {}) {
    const list = Array.isArray(targets) || targets instanceof Set ? Array.from(targets) : [targets];
    const resolved = (await Promise.all(list.map(resolveToken))).filter(Boolean);
    if (!resolved.length) return {};
    const sceneId = tokenDocument(resolved[0]).parent.id;
    if (resolved.some(token => tokenDocument(token).parent.id !== sceneId)) throw new Error("ClassPack push requires one scene.");
    const originDocument = tokenDocument(typeof origin === "string" ? await fromUuid(origin) : origin);
    const point = await resolveOriginPoint(originDocument);
    if (!point) return {};
    const cat = getCatUtils();
    if (cat?.tokenUtils?.slideToken && cat.tokenUtils.displaceToken &&
      options.animate !== false && options.checkCollision !== false && !options.animation) {
      return pushWithCat(cat, resolved, originDocument?.documentName === "Token" ? originDocument : undefined,
        point, Number(distance), options);
    }
    const updates = calculatePushUpdates(resolved, point, Number(distance), options);
    if (!updates.length) return {};
    const movementOptions = { animate: options.animate !== false, animation: options.animation };
    if (resolved.every(canUpdateToken)) return moveTokens(sceneId, updates, movementOptions);
    if (api.socket) return api.socket.executeAsGM("pushUpdate", sceneId, updates, movementOptions);
    log("warn", "No permission to move these tokens; socketlib is unavailable.");
    return {};
  },

  /**
   * Convenience wrapper for `push` with a negative distance.
   */
  pull: async function (targets, origin, distance, options = {}) {
    return await api.push(targets, origin, -Math.abs(distance), options);
  }
};

api.dialogUtils = createDialogUtils((...args) => api.dialog(...args));
api.firstOwner = firstOwner;
api.automations = createAutomationRegistry();
api.resources = createResourceApi(api);
api.rolls = createRollApi(api);
api.rollDisplay = createRollDisplayApi();
api.rollInterventions = createRollInterventionApi(api);
api.lucky2014 = registerLucky2014(api);

/* -------------------------------------------------------------------------- *
 *  Registration
 * -------------------------------------------------------------------------- */

Hooks.once("init", () => {
  CONFIG.ActiveEffect.changeTypes.classpackAddExistingSpeed = {
    label: "增加已有移动速度",
    defaultPriority: 1000,
    handler(actor, change, options) {
      if (!change.key.startsWith("system.attributes.movement.speeds.")) return;
      const speed = foundry.utils.getProperty(actor, change.key);
      if (dnd5e.utils.simplifyBonus(speed, options.replacementData) > 0) {
        ActiveEffect.implementation.applyChangeField(actor, {...change, type: "add"}, options);
      }
    }
  };
  if (game.modules.get("midi-qol")?.active) {
    registerWildMagicSurgeTurnEffects();
    game.settings.register(MODULE_ID, "wildMagicSurgeGMConfirmation", {
      name: "Classpack.WildSurge.GMConfirmation",
      hint: "Classpack.WildSurge.GMConfirmationHint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });
  }
  registerMigrationSettings();
  registerImportedAutomation();
  api.lucky2014.registerSettings();
  api.rollInterventions.installEffectFilter();
  registerHandlebarsHelpers();
  registerMovementActions();
  const module = game.modules?.get?.(MODULE_ID);
  if (module) module.api = api;
});

Hooks.once("socketlib.ready", () => {
  const socketlib = globalThis.socketlib;
  const dependency = Array.from(game.modules.get(MODULE_ID).relationships.requires).find(entry => entry.id === "socketlib");
  const installed = game.modules.get("socketlib");
  if (!socketlib || !installed?.active || !isCompatibleVersion(installed.version, dependency?.compatibility)) {
    log("warn", "socketlib is not available; remote functions will be disabled.");
    return;
  }

  api.socket = socketlib.registerModule(SOCKET_NAME);
  if (!api.socket) {
    log("warn", "socketlib rejected the socket registration (is `socket: true` set in module.json?).");
    return;
  }

  const registered = [];
  for (const [name, fn] of Object.entries(socketFunctions)) {
    api.socket.register(name, fn);
    registered.push(name);
  }
  log("info", "socket functions registered:", registered.join(", "));
});

Hooks.once("ready", () => {
  api.compatibility = checkCompatibility();
  installActivityVisibility();
  installImportedSpellUse();
  api.rollDisplay.install();
  installSpellAdvancementRules();
  registerCantripFormulas();
  registerChannelDivinity();
  try {
    if (game.modules.get("midi-qol")?.active && api.socket && globalThis.libWrapper) {
      api.lucky2014.prepareLegacyBridge();
      api.rollInterventions.install();
      api.rolls.install();
      api.lucky2014.install();
      api.rollInterventions.refreshActors();
    }
  } catch (error) { log("error", "Roll automation initialization failed:", error); }
  registerSuperiorityPool();
  void migrateWorldOnReady().then(migrateBarbarianOnReady).then(migratePsiWarriorOnReady).then(migrateMercyOnReady).then(migrateClassFeaturesOnReady)
    .then(migrateSorceryPointsOnReady).then(migrateMergedFeaturesOnReady).then(migrateKenseiOnReady).then(migrateAstralArmsOnReady).then(migrateUnwaveringMarkOnReady);
  Hooks.callAll("dnd5eClasspackReady", api);
});

globalThis.dnd5eClasspack = api;
globalThis.classpack = api;
