import { registerSilveryBarbs } from "./silvery-barbs.mjs";
import { ravenousVoid } from "./ravenous-void.mjs";
import { arcaneDeflection } from "./arcane-deflection.mjs";
import { deflectingShroud } from "./deflecting-shroud.mjs";
import { instinctiveCharm } from "./instinctive-charm.mjs";
import { counterspell } from "./counterspell.mjs";
import { dispelMagic } from "./dispel-magic.mjs";
import { powerSurge } from "./power-surge.mjs";
import { guardedMind } from "./guarded-mind.mjs";
import { telekineticMovement } from "./telekinetic-movement.mjs";
import { magicalGuidance } from "./magical-guidance.mjs";
import { pathOfTheKensei, oneWithTheBlade } from "./kensei.mjs";
import { gloriousDefense } from "./glorious-defense.mjs";
import { livingLegend } from "./living-legend.mjs";
import { emissaryOfRedemption } from "./emissary-of-redemption.mjs";
import { auraOfTheGuardian } from "./aura-of-the-guardian.mjs";
import { rebukeTheViolent } from "./rebuke-the-violent.mjs";
import { empoweredHealing } from "./empowered-healing.mjs";
import { recklessAbandon, registerRecklessAbandonTempHPTracking } from "./reckless-abandon.mjs";
import { battleragerArmor } from "./battlerager-armor.mjs";
import { spikedRetribution } from "./spiked-retribution.mjs";
import { totemicAttunementTiger } from "./totemic-attunement-tiger.mjs";
import { stormAura, syncStormAuraAfterAdvancement } from "./storm-aura.mjs";
import { shieldingStorm } from "./shielding-storm.mjs";
import { ragingStorm } from "./raging-storm.mjs";
import { rageBeyondDeath, registerRageBeyondDeathProtection } from "./rage-beyond-death.mjs";
import { thunderousBlows } from "./thunderous-blows.mjs";
import { hurricaneStrike } from "./hurricane-strike.mjs";
import { registerUnstoppable, unstoppable } from "./unstoppable.mjs";
import { restoreBalance } from "./restore-balance.mjs";
import { bastionOfLaw } from "./bastion-of-law.mjs";
import { clockworkCavalcade } from "./clockwork-cavalcade.mjs";
import { eldritchStrike } from "./eldritch-strike.mjs";
import { battleragerCharge } from "./battlerager-charge.mjs";
import { sharpenTheBlade } from "./sharpen-the-blade.mjs";
import { unerringAccuracy } from "./unerring-accuracy.mjs";
import { mortalBulwark } from "./mortal-bulwark.mjs";
import { vigilantRebuke } from "./vigilant-rebuke.mjs";
import { divineAllegiance } from "./divine-allegiance.mjs";
import { convergentFuture, registerConvergentFuture } from "./convergent-future.mjs";
import { arcaneAbeyance } from "./arcane-abeyance.mjs";
import { championChallenge, registerChampionChallenge } from "./champion-challenge.mjs";
import { embodimentOfTheLaw } from "./embodiment-of-the-law.mjs";
import { voiceOfAuthority } from "./voice-of-authority.mjs";
import { ordersWrath } from "./orders-wrath.mjs";
import { quiveringPalm } from "./quivering-palm.mjs";
import { unsettlingWords } from "./unsettling-words.mjs";
import { moonFire } from "./moon-fire.mjs";
import { graspingTentacles, registerGraspingTentaclesProtection } from "./grasping-tentacles.mjs";
import { celestialResilience } from "./celestial-resilience.mjs";
import { drunkenTechnique } from "./drunken-technique.mjs";
import { shadowLore } from "./shadow-lore.mjs";
import { spiritualFocus } from "./spiritual-focus.mjs";
import { guardianCoil } from "./guardian-coil.mjs";
import { astralArms, astralBody, awakenedAstralSelf } from "./astral-self.mjs";
import { drunkardsLuck } from "./drunkards-luck.mjs";
import { searingVengeance } from "./searing-vengeance.mjs";
import { tranquility } from "./tranquility.mjs";
import { lunarBoons, lunarEmbodiment, waxingAndWaning, lunarEmpowerment, lunarPhenomenon } from "./lunar-sorcery.mjs";
import { spiritSession, registerSpiritSessionExpiration } from "./spirit-session.mjs";
import { talesFromBeyond, registerTravelerExpiry } from "./tales-from-beyond.mjs";
import { redirectAttack } from "./redirect-attack.mjs";
import { physiciansTouch } from "./physicians-touch.mjs";
import { handOfHarm, handOfHealing, intoxicatedFrenzy } from "./monk-flurry-specializations.mjs";
import { infectiousInspiration, unfailingInspiration } from "./infectious-inspiration.mjs";
import { mantleOfWhispers } from "./mantle-of-whispers.mjs";
import { ferociousCharger } from "./ferocious-charger.mjs";
import { registerUnwaveringMarkCleanup, unwaveringMark, unwaveringMarkEffect } from "./unwavering-mark.mjs";
import { wardingManeuver } from "./warding-maneuver.mjs";
import { bulwark } from "./bulwark.mjs";
import { arcaneCharge } from "./arcane-charge.mjs";
import { rallyingCry } from "./rallying-cry.mjs";
import { inspiringSurge } from "./inspiring-surge.mjs";
import { shadowyDodge } from "./shadowy-dodge.mjs";
import { spectralDefense } from "./spectral-defense.mjs";
import { skirmisher } from "./skirmisher.mjs";
import { stalkersFlurry } from "./stalkers-flurry.mjs";
import { distantStrike } from "./distant-strike.mjs";
import { masterDuelist } from "./master-duelist.mjs";
import { ambushMaster } from "./ambush-master.mjs";
import { suddenStrike } from "./sudden-strike.mjs";
import { mistyWanderer } from "./misty-wanderer.mjs";
import { elegantManeuver } from "./elegant-maneuver.mjs";
import { planarWarrior, planarWarriorMark } from "./planar-warrior.mjs";
import { feyReinforcements } from "./fey-reinforcements.mjs";
import { gatheredSwarm } from "./gathered-swarm.mjs";
import { writhingTide } from "./writhing-tide.mjs";
import { swarmingDispersal } from "./swarming-dispersal.mjs";
import { huntersSense } from "./hunters-sense.mjs";
import { slayersPrey } from "./slayers-prey.mjs";
import { supernaturalDefense } from "./supernatural-defense.mjs";
import { slayersCounter } from "./slayers-counter.mjs";
import { magicUsersNemesis } from "./magic-users-nemesis.mjs";
import { registerSymbioticTempHPReplacement, symbioticEntity } from "./symbiotic-entity.mjs";
import { haloOfSpores } from "./halo-of-spores.mjs";
import { spreadingSpores } from "./spreading-spores.mjs";
import { fungalInfestation } from "./fungal-infestation.mjs";
import { bendLuck } from "./bend-luck.mjs";
import { spellBombardment } from "./spell-bombardment.mjs";
import { abjureEnemy } from "./abjure-enemy.mjs";
import { registerVowHitPointExpiry, vowOfEnmity } from "./vow-of-enmity.mjs";
import { relentlessAvenger } from "./relentless-avenger.mjs";
import { soulOfVengeance } from "./soul-of-vengeance.mjs";
import { avengingAngel } from "./avenging-angel.mjs";

const features = {
  "channel-divinity-abjure-enemy": { id: "7nwusoIaAEN4QtdU", macro: abjureEnemy, pack: "class-abilityphb" },
  "channel-divinity-vow-of-enmity": { id: "9tHkjupIEW3QqBa2", macro: vowOfEnmity, pack: "class-abilityphb" },
  "relentless-avenger": { id: "Z0wwVSUtN7YlJNeg", macro: relentlessAvenger, pack: "class-abilityphb" },
  "soul-of-vengeance": { id: "X7VhirgyfXKUNPdu", macro: soulOfVengeance, pack: "class-abilityphb" },
  "avenging-angel": { id: "8zoMnbYdejOaDvXu", macro: avengingAngel, pack: "class-abilityphb" },
  "bend-luck": { id: "2rHHPjPZWDNC4BSY", macro: bendLuck, pack: "class-abilityphb" },
  "spell-bombardment": { id: "5PwOFQEanri0RnxI", macro: spellBombardment, pack: "class-abilityphb" },
  "gathered-swarm": { id: "PTCrPW76ym8UFl6t", macro: gatheredSwarm },
  "writhing-tide": { id: "x5rkrFYjoYkkY1jj", macro: writhingTide },
  "swarming-dispersal": { id: "IMV7fmo8A5rk0rzm", macro: swarmingDispersal },
  "hunters-sense": { id: "kIUKnDJ9qdscR3zt", macro: huntersSense },
  "slayers-prey": { id: "zJRRsdKNnidyjqQD", macro: slayersPrey },
  "supernatural-defense": { id: "YMVLurWdUfCApbPa", macro: supernaturalDefense },
  "magic-users-nemesis": { id: "6tL2DF7EFrYNcZki", macro: magicUsersNemesis },
  "slayers-counter": { id: "FghPh1QoXjq2lH5W", macro: slayersCounter },
  "halo-of-spores": { id: "XvZtgLjExeMcMxrd", macro: haloOfSpores },
  "symbiotic-entity": { id: "RakISgKJ0fWy44XM", macro: symbioticEntity },
  "fungal-infestation": { id: "esOkyryLICY1Aew7", macro: fungalInfestation },
  "spreading-spores": { id: "lRPmBxHLeaBTnDC0", macro: spreadingSpores },
  "fey-reinforcements": { id: "DcQOhZPhVZbslq9W", macro: feyReinforcements },
  "shadowy-dodge": { id: "PdBrw1PES4UJnlVT", macro: shadowyDodge },
  "stalkers-flurry": { id: "lvgd0LAWO41fbYRk", macro: stalkersFlurry },
  "misty-wanderer": { id: "zQWK8f7vSXGh4fp4", macro: mistyWanderer },
  "planar-warrior": { id: "7BefhtXtZoz4BHvd", macro: planarWarrior },
  "distant-strike": { id: "pe25DA4ut0EIbs7s", macro: distantStrike },
  "spectral-defense": { id: "SFFwY3txdXNZ2f9z", macro: spectralDefense },
  "ambush-master": { id: "bOFe0xoSUxAi6tVB", macro: ambushMaster },
  "skirmisher": { id: "WPcWzlID9ERHe7Ed", macro: skirmisher },
  "sudden-strike": { id: "OnxBC6Vx8CVxOc5c", macro: suddenStrike },
  "master-duelist": { id: "eS7Ex4p5Yh3jDtSb", macro: masterDuelist },
  "elegant-maneuver": { id: "x59pCLlBTi0kYjkD", macro: elegantManeuver },
  "ferocious-charger": { id: "70pWX5593uWhDFSO", macro: ferociousCharger },
  "unwavering-mark": { id: "LqBlv1BYu1IQVkgj", macro: unwaveringMark },
  "warding-maneuver": { id: "iWd81TlNiudP2qNo", macro: wardingManeuver },
  "bulwark": { id: "WmhbakjejSlngoD3", macro: bulwark },
  "arcane-charge": { id: "zW2FJS83OyM5SIp0", macro: arcaneCharge, pack: "class-abilityphb" },
  "rallying-cry": { id: "Z8Rs95GtdznfMCrf", macro: rallyingCry },
  "inspiring-surge": { id: "bSAdOpitFQ7qM60V", macro: inspiringSurge },
  "mantle-of-whispers": { id: "i8fpZzA2N0hL3Irs", macro: mantleOfWhispers },
  "unfailing-inspiration": { id: "9XTkHHU2VpBZRkDl", macro: unfailingInspiration },
  "infectious-inspiration": { id: "WrdYtYe9gaMhdkvq", macro: infectiousInspiration },
  "hand-of-harm": { id: "bolUalIQ1Ad2I6Mg", macro: handOfHarm },
  "hand-of-healing": { id: "R9VbDJOCQk2Mb9eG", macro: handOfHealing },
  "intoxicated-frenzy": { id: "bm2e5C25S0klCPH7", macro: intoxicatedFrenzy },
  "physicians-touch": { id: "lu8NYi2MWNx8h6ZX", macro: physiciansTouch },
  "redirect-attack": { id: "rzP2m3P2fpTodEGE", macro: redirectAttack },
  "tales-from-beyond": { id: "dpOHLoQUpFbxl3Nj", macro: talesFromBeyond },
  "spirit-session": { id: "AVUZ9OuiFXpfOOla", macro: spiritSession },
  "lunar-phenomenon": { id: "6pO6buPK01H57vW8", macro: lunarPhenomenon },
  "lunar-empowerment": { id: "5KjxUbqZwzdTyNoA", macro: lunarEmpowerment },
  "waxing-and-waning": { id: "uaTAid19VLIGlP7S", macro: waxingAndWaning },
  "lunar-boons": { id: "BNNaDgv2YRadqPgX", macro: lunarBoons },
  "lunar-embodiment": { id: "93SWuqQa3gbWs70m", macro: lunarEmbodiment },
  "tranquility": { id: "Y3yZcHJQTw2VMf0R", macro: tranquility, pack: "class-abilityphb" },
  "searing-vengeance": { id: "c0gGX4Cu8ZXvxR8f", macro: searingVengeance },
  "drunkards-luck": { id: "Il7oiu5wAWIjE0lI", macro: drunkardsLuck },
  "arms-of-the-astral-self": { id: "Qctmiuim4M9SfU1E", macro: astralArms },
  "body-of-the-astral-self": { id: "lG7lOXsvmj7RXhkk", macro: astralBody },
  "awakened-astral-self": { id: "V0GUfk7uwMz5sWiM", macro: awakenedAstralSelf },
  "guardian-coil": { id: "9Plsb93N8fdRkpoo", macro: guardianCoil },
  "drunken-technique": { id: "nuM7CwcvvLx2uQaO", macro: drunkenTechnique },
  "shadow-lore": { id: "m9IA0eF0U0iEV2cv", macro: shadowLore },
  "spiritual-focus": { id: "Sew4Tj3ec9CwH53H", macro: spiritualFocus },
  "moon-fire": { id: "Jgr0YniF73oALVYy", macro: moonFire },
  "grasping-tentacles": { id: "aJhiEEOneWfQG6Ge", macro: graspingTentacles },
  "celestial-resilience": { id: "c9cngYUCPCjGvMOi", macro: celestialResilience },
  "quivering-palm": { id: "0rjI9c9iLX50a2CN", pack: "class-abilityphb", macro: quiveringPalm },
  "unsettling-words": { id: "My3oEiXWQLulUxDs", macro: unsettlingWords },
  "sharpen-the-blade": { id: "7ShzwIqbtJW9M2cg", macro: sharpenTheBlade },
  "unerring-accuracy": { id: "gRkU4RaaZC8IY85b", macro: unerringAccuracy },
  "mortal-bulwark": { id: "rt2w2oWZgdNmOm3n", macro: mortalBulwark },
  "vigilant-rebuke": { id: "qbFSJVzyStMuTGX8", macro: vigilantRebuke },
  "divine-allegiance": { id: "bSCZVMQSSZKxYCPP", macro: divineAllegiance },
  "convergent-future": { id: "3WduPYXM4xkBwqrz", macro: convergentFuture },
  "arcane-abeyance": { id: "x5BlmsznCsW5gADs", macro: arcaneAbeyance },
  "channel-divinity-champion-challenge": { id: "xOBdlv4Zjgee9YqR", macro: championChallenge },
  "embodiment-of-the-law": { id: "pkGt4Q7woUwRpSM3", macro: embodimentOfTheLaw },
  "voice-of-authority": { id: "nPHVVZk27pA42YF0", macro: voiceOfAuthority },
  "orders-wrath": { id: "43ixbr7CHIZP2QHF", macro: ordersWrath },
  "restore-balance": { id: "6qqLbKy8xduVuv7b", macro: restoreBalance },
  "bastion-of-law": { id: "6jGuuF5BdCqhifqA", macro: bastionOfLaw },
  "clockwork-cavalcade": { id: "4xZZ0tToXgEQ8hhs", macro: clockworkCavalcade },
  "eldritch-strike": { id: "gbeI1jzw3FZ9n7F6", pack: "class-abilityphb", macro: eldritchStrike },
  "battlerager-charge": { id: "wLvqmpb18BmQrxPK", macro: battleragerCharge },
  "instinctive-charm": { id: "as3ge4MyQw6ppNFD", pack: "class-abilityphb", macro: instinctiveCharm },
  "arcane-deflection": { id: "WsBRhWXSAk452GUy", macro: arcaneDeflection },
  "deflecting-shroud": { id: "6tZeJ4sDyNLBoRXY", macro: deflectingShroud },
  "power-surge": { id: "NBjwheX8oDN8LiWF", macro: powerSurge },
  "guarded-mind": { id: "gUogqXt5i3DjyA2j", macro: guardedMind },
  "telekinetic-movement": { id: "w6wzRcoxxL5rrnxe", macro: telekineticMovement },
  "magical-guidance": { id: "nkWhDnMPtZYewwyF", macro: magicalGuidance },
  "path-of-the-kensei": { id: "teODKKtETrQCBQJT", macro: pathOfTheKensei },
  "one-with-the-blade": { id: "zOSOTnM4IZ7DmLmY", macro: oneWithTheBlade },
  "glorious-defense": { id: "VBR3UzO0EwZ0pdHk", macro: gloriousDefense },
  "living-legend": { id: "bag3ib2jXUYCe535", macro: livingLegend },
  "emissary-of-redemption": { id: "ky0dMTWSMVEztfGF", macro: emissaryOfRedemption },
  "aura-of-the-guardian": { id: "hhdcnaUYZaV2iWIl", macro: auraOfTheGuardian },
  "rebuke-the-violent": { id: "vzqFME5OV7DyzHmy", macro: rebukeTheViolent },
  "empowered-healing": { id: "XvBRljAgLsoFFPF4", macro: empoweredHealing },
  "reckless-abandon": { id: "QzZhaAWQvPYyGE6Z", macro: recklessAbandon },
  "battlerager-armor": { id: "IVYt0wRd4gXpDjxW", macro: battleragerArmor },
  "spiked-retribution": { id: "K1uqnxIh9uueqWon", macro: spikedRetribution },
  "totemic-attunement-tiger": { id: "uSp4goRELXnh5A02", pack: "class-abilityphb", macro: totemicAttunementTiger },
  "storm-aura-desert": { id: "mJPG2DTNn9y5pAFY", macro: stormAura },
  "storm-aura-sea": { id: "Bp3UiPvoLmGPrmat", macro: stormAura },
  "storm-aura-tundra": { id: "2jHNE8mVgTGTTu8I", macro: stormAura },
  "shielding-storm": { id: "LUKdeJg2uAVPG7Jh", macro: shieldingStorm },
  "raging-storm": { id: "LhefyQBwJJlkUD96", macro: ragingStorm },
  "rage-beyond-death": { id: "Q7NJcwdlXiX4SPFC", macro: rageBeyondDeath },
  "thunderous-blows": { id: "2aL7IVkH7DSEWlOi", macro: thunderousBlows },
  "hurricane-strike": { id: "xXq49jJDojpAVN4c", macro: hurricaneStrike },
  "unstoppable": { id: "vh5xrh8XqGQhmE97", macro: unstoppable }
};

Hooks.once("setup", () => {
  registerGraspingTentaclesProtection();
  registerSpiritSessionExpiration();
  if (!game.modules.get("cat")?.active) return;
  registerTravelerExpiry();
  cat.api.registerFnMacro(ravenousVoid);
  cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier: "planar-warrior-mark", ...planarWarriorMark });
  registerUnwaveringMarkCleanup();
  cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier: "unwavering-mark-effect", ...unwaveringMarkEffect });
  cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier: "counterspell", ...counterspell });
  cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier: "dispel-magic", ...dispelMagic });
  for (const [identifier, { macro }] of Object.entries(features)) {
    cat.api.registerFnMacro({ source: "dnd5e_classpack", identifier, ...macro });
  }
  Hooks.on("dnd5e.advancementManagerComplete", syncStormAuraAfterAdvancement);
  registerRecklessAbandonTempHPTracking();
  registerSymbioticTempHPReplacement();
  registerVowHitPointExpiry();
  registerRageBeyondDeathProtection();
  if (game.modules.get("chris-premades")?.active) registerUnstoppable();
  registerConvergentFuture();
  registerChampionChallenge();
  registerSilveryBarbs();
});

Hooks.once("catReady", () => {
  const source = "classpack-automation";
  const version = game.modules.get("dnd5e_classpack").version;
  cat.api.registerSourceName(source, "Classpack 自动化");
  cat.api.registerAutomations([
    { identifier: "silvery-barbs", uuid: "Compendium.dnd5e_classpack.spell.Item.SRXFuIkZsIJecpSi", type: "spell", version },
    { identifier: "ravenous-void", uuid: "Compendium.dnd5e_classpack.spell.Item.jW7PSiC6nwFx2zyV", type: "spell", version },
    { identifier: "counterspell", uuid: "Compendium.dnd5e_classpack.spell.Item.895yeeloz2EhpEYC", type: "spell", version: counterspell.version },
    { identifier: "dispel-magic", uuid: "Compendium.dnd5e_classpack.spell.Item.as6xgBANCbyoWPXX", type: "spell", version: dispelMagic.version },

    ...(game.modules.get("chris-premades")?.active ? [
      { identifier: "benign-transposition", uuid: "Compendium.dnd5e_classpack.class-abilityphb.Item.HgAQFcV5JFxGLmKf", type: "feat", featType: "class", version },
      { identifier: "dimension-door", uuid: "Compendium.dnd5e_classpack.spell.Item.u86hMx0ODfccAtu8", type: "spell", version },
      { identifier: "psychic-blades-whispers", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.krzQeK2QuWmhc4C1", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "protective-field", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.IGFbodPoYQ6aujAT", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "psionic-strike", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.uaPefnuz8mYlc7Th", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "storms-fury", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.LiZlPc65hISeVSrS", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "hand-of-ultimate-mercy", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.gDsqXKtRpltzhHLP", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "mastery-of-death", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.w0IMquliwMc0Awb4", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "demolishing-might", uuid: "Compendium.dnd5e_classpack.extra-ability.Item.H71jDR9VzqPUYgi7", type: "feat", featType: "class", version: "1.0.0" },
      { identifier: "banishing-smite", uuid: "Compendium.dnd5e_classpack.spell.Item.2CIeVJ6dzmDcGfic", type: "spell", version: "1.0.0" },
    ] : []),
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
