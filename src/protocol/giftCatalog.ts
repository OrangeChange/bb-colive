import type { GiftConfigItem } from "../protocol/api.ts";

export interface WorkbenchGiftSelection {
  id: number;
  ids?: number[];
  name: string;
  kind: "gift" | "blind";
  image?: string;
  animatedImage?: string;
  /** 人民币元；免费礼物为零。 */
  price?: number;
}

export interface WorkbenchGiftCatalogItem extends WorkbenchGiftSelection {
  isFree: boolean;
  variants: (WorkbenchGiftSelection & { isFree: boolean })[];
}

export type GiftCatalogCategory = "all" | "gift" | "blind" | "free";

export function giftCatalogItems(
  config: readonly GiftConfigItem[],
  category?: Exclude<GiftCatalogCategory, "all">,
): WorkbenchGiftCatalogItem[] {
  const groups = new Map<string, WorkbenchGiftCatalogItem>();
  for (const gift of config) {
    const blind = gift.gift_type === 6 || gift.gift_attrs?.includes(6);
    if (
      category &&
      (category === "blind"
        ? !blind
        : category === "free"
          ? blind || gift.coin_type !== "silver"
          : blind || gift.coin_type === "silver")
    )
      continue;
    const variant = {
      id: gift.id,
      name: gift.name.trim(),
      kind:
        gift.gift_type === 6 || gift.gift_attrs?.includes(6)
          ? ("blind" as const)
          : ("gift" as const),
      image: gift.img_basic,
      animatedImage: gift.webp || gift.gif,
      price:
        gift.coin_type === "silver"
          ? 0
          : gift.price === undefined
            ? undefined
            : gift.price / 1000,
      isFree: gift.coin_type === "silver",
    };
    const key = `${variant.kind}:${variant.name}`;
    const existing = groups.get(key);
    if (existing) {
      existing.ids!.push(variant.id);
      existing.variants.push(variant);
      existing.isFree = existing.variants.every((item) => item.isFree);
      if (existing.price !== variant.price) existing.price = undefined;
    } else
      groups.set(key, { ...variant, ids: [variant.id], variants: [variant] });
  }
  return [...groups.values()];
}

export function filterGiftCatalog(
  items: readonly WorkbenchGiftCatalogItem[],
  query: string,
  category: GiftCatalogCategory,
): WorkbenchGiftCatalogItem[] {
  const text = query.trim().toLocaleLowerCase();
  return items.filter(
    (item) =>
      (category === "all" ||
        (category === "free"
          ? item.variants.some((variant) => variant.isFree)
          : item.kind === category &&
            (category !== "gift" ||
              item.variants.some((variant) => !variant.isFree)))) &&
      (!text ||
        item.name.toLocaleLowerCase().includes(text) ||
        (item.ids ?? [item.id]).some((id) => String(id).includes(text))),
  );
}
