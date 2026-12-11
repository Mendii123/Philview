export type ArScaleProfile = {
  targetMeters: number;
  minMeters: number;
  maxMeters: number;
};

type PropertyScaleInput = {
  propertyType: string;
  stories: number;
  variantKey: string;
};

const roundToTwo = (value: number) => Math.round(value * 100) / 100;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const buildScaleProfile = (targetMeters: number, minFactor = 0.6, maxFactor = 1.55): ArScaleProfile => {
  const safeTarget = roundToTwo(targetMeters);
  const minMeters = roundToTwo(clamp(safeTarget * minFactor, 0.5, safeTarget));
  const maxMeters = roundToTwo(Math.max(safeTarget * maxFactor, safeTarget + 0.5));
  return {
    targetMeters: safeTarget,
    minMeters,
    maxMeters,
  };
};

const inferPropertyBaseMeters = (propertyType: string) => {
  const normalized = propertyType.trim().toLowerCase();
  if (!normalized) return 8;
  if (/(industrial|warehouse|factory)/i.test(normalized)) return 10;
  if (/(commercial|office|retail|mall)/i.test(normalized)) return 9;
  if (/(condo|minium|apartment|tower)/i.test(normalized)) return 8.5;
  if (/(house|villa|residential|bungalow|home)/i.test(normalized)) return 7.5;
  if (/(townhouse|townhome|duplex)/i.test(normalized)) return 7;
  return 8;
};

export const getPropertyModelScaleProfile = ({
  propertyType,
  stories,
  variantKey,
}: PropertyScaleInput): ArScaleProfile => {
  const safeStories = Math.max(1, Math.floor(stories || 1));
  const storyBonus = Math.min(safeStories - 1, 6) * 0.55;
  const wholeTarget = inferPropertyBaseMeters(propertyType) + storyBonus;

  if (variantKey === "whole") {
    return buildScaleProfile(clamp(wholeTarget, 6.5, 12));
  }

  if (variantKey.startsWith("floor_")) {
    return buildScaleProfile(clamp(wholeTarget * 0.82, 5, 10.5));
  }

  return buildScaleProfile(clamp(wholeTarget * 0.9, 5.5, 11));
};

export const getFurnitureScaleProfile = (category: string): ArScaleProfile => {
  const normalized = category.trim().toLowerCase();

  if (/(bed|dining table|conference table)/i.test(normalized)) {
    return buildScaleProfile(2.4, 0.7, 1.45);
  }
  if (/(sofa|couch|sectional|loveseat)/i.test(normalized)) {
    return buildScaleProfile(2.2, 0.7, 1.45);
  }
  if (/(wardrobe|cabinet|bookshelf|closet|refrigerator|fridge)/i.test(normalized)) {
    return buildScaleProfile(2.0, 0.65, 1.45);
  }
  if (/(desk|table|island|counter)/i.test(normalized)) {
    return buildScaleProfile(1.8, 0.65, 1.45);
  }
  if (/(chair|stool|bench|toilet)/i.test(normalized)) {
    return buildScaleProfile(1.1, 0.65, 1.5);
  }
  if (/(lamp|plant|decor|decoration|nightstand|side table|shelf|art)/i.test(normalized)) {
    return buildScaleProfile(0.75, 0.65, 1.6);
  }
  if (/(appliance|tv|television|washer|dryer|oven|microwave)/i.test(normalized)) {
    return buildScaleProfile(1.4, 0.65, 1.5);
  }

  return buildScaleProfile(1.5, 0.65, 1.5);
};
