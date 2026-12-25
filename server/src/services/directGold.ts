// The roll and the panel must use identical integer boundaries and rounding order.
type Input = {
  biome: { directGoldMin: number; directGoldMax: number; valueMultiplier: number };
  weatherId: string;
  weatherBonus?: [number, number] | null;
  riftMult?: number;
  intelligence: number;
  endurance: number;
  effects: {
    mapDirectGoldBonusBasisPoints?: number;
    globalDirectGoldBonusBasisPoints?: number;
    directGoldMinBonus?: number;
    directGoldMaxBonus?: number;
    gildedGoldMinBonus?: number;
    gildedGoldMaxBonus?: number;
  };
  reincarnation: Record<string, number>;
  bonuses: { gold: number; regularGoldBp: number; eventGoldBp: number };
  fortuneBait: boolean;
  compassMult: number;
  bondPct: number;
  aquariumMult: number;
  variantMult?: number;
};

export function directGoldTerms(input: Input) {
  const { biome, riftMult, weatherBonus, effects, reincarnation } = input;
  const gilded = input.weatherId === 'gilded_wind' || !!weatherBonus;
  const terrain = riftMult ?? biome.valueMultiplier;
  const rawMin = riftMult == null ? biome.directGoldMin : Math.max(biome.directGoldMin, 580);
  const rawMax = riftMult == null ? biome.directGoldMax : Math.max(biome.directGoldMax, 880);
  const baseMin = Math.floor(rawMin * terrain);
  const baseMax = Math.floor(rawMax * terrain);
  const endurance = Math.floor(input.endurance / 150) * 5;
  const intelligence = Math.floor(input.intelligence / 150) * 5;
  const fixedMin = Number(effects.directGoldMinBonus ?? 0);
  const fixedMax = Number(effects.directGoldMaxBonus ?? 0);
  const reincMin = Number(reincarnation.gold_floor ?? 0);
  const reincMax = Number(reincarnation.gold_ceiling ?? 0);
  const weatherMin = Number(weatherBonus?.[0] ?? 0);
  const weatherMax = Number(weatherBonus?.[1] ?? 0);
  const windMin = gilded ? Number(effects.gildedGoldMinBonus ?? 0) : 0;
  const windMax = gilded ? Number(effects.gildedGoldMaxBonus ?? 0) : 0;
  const min = baseMin + endurance + fixedMin + reincMin + weatherMin + windMin;
  const max = Math.max(min, baseMax + intelligence + fixedMax + reincMax + weatherMax + windMax);
  const mastery = 1 + (Number(effects.mapDirectGoldBonusBasisPoints ?? 0)
    + Number(effects.globalDirectGoldBonusBasisPoints ?? 0)) / 10000;
  const bait = input.fortuneBait ? 1.2 : 1;
  const bonds = 1 + input.bondPct / 100;
  const variant = Math.max(1, Number(input.variantMult ?? 1));
  const ecology = input.compassMult * bonds * input.aquariumMult * variant;
  return {
    rawMin, rawMax, terrain, baseMin, baseMax, endurance, intelligence, fixedMin, fixedMax,
    reincMin, reincMax, weatherMin, weatherMax, windMin, windMax, min, max, mastery,
    bait, bonds, variant, ecology, buffs: input.bonuses.gold,
  };
}

type Terms = ReturnType<typeof directGoldTerms>;

function applyGold(amount: number, t: Terms) {
  return amount * t.mastery * t.buffs * t.bait * t.ecology;
}

export function rollDirectGold(t: Terms, random: number) {
  const amount = Math.floor(random * (t.max - t.min + 1)) + t.min;
  return Math.floor(applyGold(amount, t));
}

export function goldPreview(input: Input) {
  const t = directGoldTerms(input);
  return {
    ...t,
    isRift: input.riftMult != null,
    regular: 1 + input.bonuses.regularGoldBp / 10000,
    event: 1 + input.bonuses.eventGoldBp / 10000,
    compass: input.compassMult,
    aquarium: input.aquariumMult,
    variant: t.variant,
    multiplier: applyGold(1, t),
    directGoldMin: Math.floor(applyGold(t.min, t)),
    directGoldMax: Math.floor(applyGold(t.max, t)),
    directGoldBonusBreakdown: {
      enduranceRangeBonus: [t.endurance, 0],
      intelligenceRangeBonus: [0, t.intelligence],
      talentRangeBonus: [t.fixedMin + t.reincMin, t.fixedMax + t.reincMax],
      weatherRangeBonus: [t.weatherMin, t.weatherMax],
      weatherTalentRangeBonus: [t.windMin, t.windMax],
    },
  };
}
