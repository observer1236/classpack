import { transferDamage, protectDamage } from "./aura-of-the-guardian.mjs";

export const divineAllegiance = {
  name: "神圣誓忠", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "sceneDamageComplete", macro: event => protectDamage(event, 5, "allegiance-transfer"), priority: 500, thirdParty: true },
    { pass: "itemRollFinished", macro: event => transferDamage(event, "allegiance-transfer"), priority: 50 }
  ]
};
