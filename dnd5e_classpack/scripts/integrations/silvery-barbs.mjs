export function registerSilveryBarbs() {
  const source = "dnd5e_classpack";
  const identifier = "silvery-barbs";
  const advantageId = "silvery-barbs-advantage";
  const rules = "2014";
  const noBenefit = "cast-without-benefit";
  const { actorUtils, automationUtils, dialogUtils, documentUtils, effectUtils, itemUtils, queryUtils,
      rollUtils, tokenUtils, workflowUtils } = cat.utils;

  function activeD20(roll) {
      return roll.terms.find(term => term.faces === 20)?.results.find(result => result.active);
  }

  async function castReaction(spell, rolledToken, succeeded = () => true) {
      const actor = spell.actor;
      if (!rolledToken || MidiQOL.checkIncapacitated(actor, false) ||
          actorUtils.hasUsedReaction(actor) || !itemUtils.canCast(spell)) return false;

      const caster = actorUtils.getTokens(actor).find(token => token === rolledToken ||
          (tokenUtils.isWithinDistance(token, rolledToken, 60) && tokenUtils.canSee(token, rolledToken)));
      if (!caster) return false;

      const activity = spell.system.activities.find(activity => activity.type === "utility");
      const template = spell.effects.find(effect => effect.flags.cat?.identifier === advantageId);
      if (!activity || !template || !await succeeded()) return false;

      const nearby = [caster, ...tokenUtils.findNearby(caster, 60)];
      const recipients = nearby.filter(token => token.actor && token.actor.uuid !== rolledToken.actor.uuid &&
          (token === caster || tokenUtils.canSee(caster, token)));
      const userId = queryUtils.firstOwner(actor, true);
      const choice = await dialogUtils.selectDialog(spell.name, `对 ${rolledToken.name} 使用银光锐语？`, {
          label: "获得优势的生物",
          name: "beneficiary",
          options: {options: [
              ...recipients.map(token => ({value: token.uuid, label: token.name})),
              {value: noBenefit, label: "施法，不授予优势"}
          ]}
      }, {userId});
      if (choice === undefined) return false;

      const cast = await workflowUtils.completeActivityUse(activity, [caster], {
          userId,
          options: {ignoreUserTargets: true, workflowOptions: {targetConfirmation: "none"}}
      });
      if (!cast || cast.aborted) return false;

      const beneficiary = recipients.find(token => token.uuid === choice);
      if (beneficiary) {
          const effect = template.toObject();
          delete effect._id;
          effect.system.origin = {item: spell.uuid};
          await effectUtils.createEffects(beneficiary.actor, [effect]);
      }
      return true;
  }

  function isWorkflowRoll(config, message) {
      const midi = config.midiOptions;
      return Boolean(config.workflow || midi?.workflow || midi?.workflowId || midi?.saveActivityUuid ||
          message?.flags?.["midi-qol"]?.requestId || message?.data?.flags?.["midi-qol"]?.requestId);
  }

  async function rerollLower(roll, die) {
      const reroll = await new Roll("1d20").evaluate();
      if (reroll.total < die.result) rollUtils.replaceD20(roll, reroll.total);
      return roll;
  }

  async function reactToCheck({document: spell, token, roll, config, message, saveId}) {
      const workflowRoll = isWorkflowRoll(config, message);
      if (saveId === "dex" && workflowRoll) return;
      const die = activeD20(roll);
      if (!die || roll.options.midiAutoResult || (die.count !== undefined && die.count !== die.result)) return;

      const dc = roll.options.target;
      if (dc == null || dc === "" || !Number.isFinite(Number(dc))) return;

      let succeeded = roll.isSuccess;
      if (workflowRoll && MidiQOL.checkRule("criticalSaves")) {
          const {criticalSuccess = 20, criticalFailure = 1} = roll.terms[0].options ?? {};
          succeeded = (succeeded || die.result >= criticalSuccess) && die.result > criticalFailure;
      }
      if (!succeeded) return;
      if (!await castReaction(spell, token)) return;
      return rerollLower(roll, die);
  }

  async function reactToDexteritySave({document: spell, data: {token, roll, die, succeeded}}) {
      if (!await castReaction(spell, token, succeeded)) return;
      await rerollLower(roll, die);
      return true;
  }

  async function beforeMidiSaveResult(wrapped, target, rolls, context) {
      if (context.rollType !== "save" || context.rollAbility !== "dex") return wrapped(target, rolls, context);

      const roll = rolls[0];
      const die = roll && activeD20(roll);
      const dc = Number.isNumeric(roll?.options.target) ? Number(roll.options.target) : context.rollDC;
      const token = target.documentName === "Token" ? target : target.document;
      if (!token?.actor || !Number.isFinite(dc) || !die || roll.options.midiAutoResult ||
          (die.count !== undefined && die.count !== die.result)) return wrapped(target, rolls, context);

      const total = rolls.reduce((sum, result) => sum + result.total, 0);
      const checkCritical = MidiQOL.checkRule("criticalSaves");
      const {isCritical, isFumble} = this.determineCriticalOrFumble(roll, total);
      const isSuccess = value => checkCritical ? (isCritical || value >= dc) && !isFumble : value >= dc;
      const successBeforeCover = isSuccess(total);

      // Resolve cover only if a caster is eligible, and share that check across all eligible casters.
      let coverResult;
      const succeeded = () => successBeforeCover || (coverResult ??= this.calculateCoverSaveBonus(
          target, context.template, context.rollAbility, context.templateCoverOrigin
      ).then(cover => cover === Infinity || isSuccess(total + Math.max(cover, 0))));

      await automationUtils.calledEvent("silveryBarbsDexteritySave", token.actor, {
          data: {token, roll, die, succeeded}
      });
      return wrapped(target, rolls, context);
  }

  function hasTargetHitOverride(target) {
      const grants = target.actor.flags["midi-qol"]?.grants;
      return grants?.criticalThreshold || grants?.critical || grants?.noCritical ||
          grants?.fumble || grants?.noFumble || grants?.attack?.success || grants?.attack?.fail;
  }

  function updateEarlierHit(workflow, row, isHit, isCritical, isFumble) {
      row.isHit = isHit;
      row.attackTotal = workflow.attackTotal;
      row.hitClass = isHit ? "success" : "failure";
      const hideOutcome = game.user.isGM && ["hitMiss", "hidden"].includes(MidiQOL.configSettings().gmAttackDisplay);
      row.hitSymbol = !isHit ? "fa-xmark" : hideOutcome ? "fa-tick" : isCritical ? "fa-check-double" : "fa-check";
      row.hitResultNumeric = isFumble ? "--" : isCritical ? "++"
          : `${workflow.attackTotal}/${Number.isFinite(row.ac) ? Math.abs(workflow.attackTotal - row.ac) : "∞"}`;
  }

  async function reactToAttack({document: spell, workflow, token, hitData, attackTotal}) {
      const targets = workflow.targets.documents;
      if (hitData.target.uuid !== targets.at(-1)?.uuid) return;
      if (!hitData.isHit && !workflow.hitTargets.count) return;
      const armorRule = MidiQOL.checkRule("challengeModeArmor");
      if (armorRule && armorRule !== "none") return;

      const roll = workflow.attackRoll;
      const die = roll && activeD20(roll);
      if (!die || (die.count !== undefined && die.count !== die.result)) return;
      const {critical, fumble, modifiers} = workflow.attackRollModifierTracker;
      if (modifiers.willSucceed || modifiers.willFail || critical.hasOverride || fumble.hasOverride ||
          targets.some(hasTargetHitOverride)) return;

      const targetBonus = attackTotal - roll.total;
      const lastAC = hitData.ac - targetBonus;
      const earlierHits = targets.slice(0, -1).map(target => ({target, row: workflow.hitDisplayData[target.uuid]}));
      const matchesHit = (total, ac, crit, failed) => Number.isFinite(ac) && (crit || (!failed && total >= ac));
      const currentHit = ac => matchesHit(roll.total, ac, workflow.isCritical, workflow.isFumble);
      if (hitData.isHit !== currentHit(lastAC) || earlierHits.some(({target, row}) =>
          !row || workflow.hitTargets.has(target) !== currentHit(row.ac))) return;
      if (!await castReaction(spell, token)) return;

      const reroll = await new Roll("1d20").evaluate();
      if (reroll.total >= die.result) return true;

      const criticalThreshold = roll.options.criticalSuccess ?? 20;
      const defaultFumble = roll.options.criticalFailure ?? 1;
      const activityFumble = workflow.activity.fumbleThreshold ?? 1;
      const fumbleThreshold = defaultFumble === 0 || (activityFumble === 0 && defaultFumble === 1)
          ? 0 : Math.max(defaultFumble, activityFumble);
      const isCritical = !critical.isSuppressed && (critical.isForced || reroll.total >= criticalThreshold);
      const isFumble = !fumble.isSuppressed && (fumble.isForced || reroll.total <= fumbleThreshold);

      await workflow.setAttackRoll(rollUtils.replaceD20(roll, reroll.total));
      workflow.diceRoll = reroll.total;
      if (workflow.isCritical !== isCritical) critical.setOverride(isCritical, identifier, spell.name);
      if (workflow.isFumble !== isFumble) fumble.setOverride(isFumble, identifier, spell.name);
      const revisedHit = ac => matchesHit(workflow.attackTotal, ac, isCritical, isFumble);
      const hitTargets = workflow.hitTargets;
      for (const {target, row} of earlierHits) {
          const isHit = revisedHit(row.ac);
          if (!isHit) hitTargets.delete(target);
          updateEarlierHit(workflow, row, isHit, isCritical, isFumble);
      }
      if (earlierHits.length) workflow.hitTargets = hitTargets;
      workflowUtils.changeHit(workflow, hitData, revisedHit(lastAC), {document: spell});
      return true;
  }

  async function expireAfterToolCheck({document: effect}) {
      await documentUtils.deleteDocument(effect);
  }

  libWrapper.register(source, "MidiQOL.Workflow.prototype.processTargetSaveResult", beforeMidiSaveResult, "WRAPPER");
  const check = {pass: "sceneBonus", macro: reactToCheck, thirdParty: true, canOverlap: true};
  cat.api.registerFnMacro({
      source, identifier, rules,
      roll: [{pass: "sceneChangeHit", macro: reactToAttack, thirdParty: true, canOverlap: true}],
      check: [check], skill: [check], save: [check], tool: [check],
      called: [{pass: "sceneSilveryBarbsDexteritySave", macro: reactToDexteritySave, thirdParty: true, canOverlap: true}]
  });
  cat.api.registerFnMacro({
      source, identifier: advantageId, rules,
      tool: [{pass: "actorPost", macro: expireAfterToolCheck}]
  });
}
