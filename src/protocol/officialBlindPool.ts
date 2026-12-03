export interface OfficialBlindPool {
  id: number;
  name: string;
  price: number | null;
  gifts: {
    id: number;
    name: string;
    image?: string;
    price: number | null;
    chance: string;
    ratio: number | null;
  }[];
}
const number = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const gold = (v: unknown) => {
  const n = number(v);
  return n === null ? null : n / 1000;
};
export function normalizeOfficialPool(d: any, id: number): OfficialBlindPool {
  const price = gold(d.blind_price);
  return {
    id,
    name: d.blind_gift_name,
    price,
    gifts: (d.gifts ?? []).map((g: any) => ({
      id: g.gift_id,
      name: g.gift_name,
      image: g.gift_img,
      price: gold(g.price),
      chance: g.chance ?? "—",
      ratio: price && number(g.price) !== null ? g.price / 1000 / price : null,
    })),
  };
}
