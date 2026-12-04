import { registerSilveryBarbs } from "./silvery-barbs.mjs";
import { ravenousVoid } from "./ravenous-void.mjs";
import { arcaneDeflection } from "./arcane-deflection.mjs";
import { deflectingShroud } from "./deflecting-shroud.mjs";
import { instinctiveCharm } from "./instinctive-charm.mjs";
import { dispelMagic } from "./dispel-magic.mjs";
import { powerSurge } from "./power-surge.mjs";

const features = {
  "instinctive-charm": { id: "as3ge4MyQw6ppNFD", pack: "class-abilityphb", macro: instinctiveCharm },
  "arcane-deflection": { id: "WsBRhWXSAk452GUy", macro: arcaneDeflection },
  "deflecting-shroud": { id: "6tZeJ4sDyNLBoRXY", macro: deflectingShroud },
  "power-surge": { id: "NBjwheX8oDN8LiWF", macro: powerSurge }
};

Hooks.once("setup", () => {
  if (!game.modules.get("cat")?.active) return;
  cat.api.registerFnMacro(ravenousVoid);
  cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier: "dispel-magic", ...dispelMagic });
  for (const [identifier, { macro }] of Object.entries(features)) {
    cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier, ...macro });
  }
  registerSilveryBarbs();
});

Hooks.once("catReady", () => {
  const source = "classpack-automation";
  const version = game.modules.get("dnd5e_classpack").version;
  cat.api.registerSourceName(source, "Classpack 自动化");
  cat.api.registerAutomations([
    { identifier: "silvery-barbs", uuid: "Compendium.dnd5e_classpack.spell.Item.SRXFuIkZsIJecpSi", type: "spell", version },
    { identifier: "ravenous-void", uuid: "Compendium.dnd5e_classpack.spell.Item.jW7PSiC6nwFx2zyV", type: "spell", version },
    { identifier: "dispel-magic", uuid: "Compendium.dnd5e_classpack.spell.Item.as6xgBANCbyoWPXX", type: "spell", version: dispelMagic.version },
    ...Object.entries(features).map(([identifier, { id, macro, pack = "extra-ability" }]) => ({
      identifier,
      uuid: `Compendium.dnd5e_classpack.${pack}.Item.${id}`,
      type: "feat",
      featType: "class",
      rules: macro.rules,
      version: macro.version
    }))
  ].map(automation => ({ source, rules: "2014", ...automation })));
});
