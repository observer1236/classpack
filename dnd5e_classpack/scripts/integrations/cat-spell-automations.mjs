import { registerSilveryBarbs } from "./silvery-barbs.mjs";
import { ravenousVoid } from "./ravenous-void.mjs";

Hooks.once("setup", () => {
  if (!game.modules.get("cat")?.active) return;
  cat.api.registerFnMacro(ravenousVoid);
  if (game.modules.get("midi-qol")?.active && globalThis.libWrapper) registerSilveryBarbs();
});

Hooks.once("catReady", () => {
  const source = "classpack-automation";
  const version = game.modules.get("dnd5e_classpack").version;
  cat.api.registerSourceName(source, "Classpack 自动化");
  cat.api.registerAutomations([
    ["silvery-barbs", "SRXFuIkZsIJecpSi"],
    ["ravenous-void", "jW7PSiC6nwFx2zyV"]
  ].map(([identifier, id]) => ({
    source, identifier, uuid: "Compendium.dnd5e_classpack.spell.Item." + id,
    rules: "2014", type: "spell", version
  })));
});
