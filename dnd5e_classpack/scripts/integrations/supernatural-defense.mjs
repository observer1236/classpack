import { isPrey } from "./slayers-prey.mjs";

async function defendAgainstPrey({document: feature, config, roll, skillId, checkId}) {
  const {workflowUtils} = cat.utils;
  const workflowId = config.midiOptions?.workflowId;
  const workflow = workflowId && MidiQOL.Workflow.getWorkflow(workflowId);
  const uuid = workflowUtils.getWorkflowProperty(config, "grappleEscape.grapplerUuid")
    ?? (workflow && workflowUtils.getWorkflowProperty(workflow, "grappleEscape.grapplerUuid"));
  const source = uuid ? fromUuidSync(uuid, {strict: false})?.actor : (!skillId && !checkId && workflowUtils.getSaveSource(config)?.actor);
  if (isPrey(feature.actor, source)) return cat.utils.rollUtils.addToRoll(roll, "1d6[卓越防守]");
}

export const supernaturalDefense = {
  name: "卓越防守", rules: "2014", version: "1.0.0",
  save: [{pass: "actorBonus", macro: defendAgainstPrey, priority: 150}],
  skill: [{pass: "actorBonus", macro: defendAgainstPrey, priority: 150}],
  check: [{pass: "actorBonus", macro: defendAgainstPrey, priority: 150}]
};
