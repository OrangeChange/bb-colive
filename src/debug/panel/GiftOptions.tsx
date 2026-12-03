import { Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import { UiSelect } from "../../components/ui/Select";
import {
  GiftCatalogPicker,
  type WorkbenchGiftSelection,
} from "../../components/GiftCatalogPicker";
import { getGiftIcon } from "../../protocol/gifts";
import { newDebugId, type DebugGiftOption } from "../debugModel";
import type { OfficialBlindPool } from "../../protocol/officialBlindPool";
import { Num, Section, t } from "./controls";

export function GiftOptions({
  value,
  onChange,
  title,
  mode = "gifts",
  pool,
  roomId,
}: {
  pool?: OfficialBlindPool;
  roomId?: number;
  value: DebugGiftOption[];
  onChange: (v: DebugGiftOption[]) => void;
  title: string;
  mode?: "gifts" | "free" | "blind" | "requirement" | "awards";
}) {
  const update = (id: string, patch: Partial<DebugGiftOption>) =>
    onChange(value.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const categoryFilter =
    mode === "free"
      ? "free"
      : mode === "gifts" || mode === "blind"
        ? "gift"
        : undefined;
  const selection = (
    gift: WorkbenchGiftSelection,
  ): Partial<DebugGiftOption> => ({
    giftId: gift.id,
    name: gift.name,
    price: gift.price!,
    icon: gift.image,
    resources: getGiftIcon(gift.id),
    custom: false,
  });
  const poolSelection = (id: string): Partial<DebugGiftOption> | undefined => {
    const gift = pool?.gifts.find(
      (g) => g.id === Number(id) && g.price !== null,
    );
    return gift
      ? {
          giftId: gift.id,
          name: gift.name,
          price: gift.price!,
          icon: gift.image,
          resources: { icon: gift.image },
          custom: false,
        }
      : undefined;
  };
  const append = (gift: Partial<DebugGiftOption>) =>
    onChange([
      ...value,
      {
        id: newDebugId(),
        min: 1,
        max: 1,
        weight: 100,
        ...gift,
      } as DebugGiftOption,
    ]);
  const poolOptions =
    pool?.gifts
      .filter((g) => g.price !== null)
      .map((g) => ({
        value: String(g.id),
        label: `${g.name} · ${g.price} ${t("currencyYuan")} · ${g.chance}`,
      })) ?? [];
  const add =
    mode === "requirement" && value.length > 0 ? undefined : pool ? (
      <UiSelect
        ariaLabel={t("addGift")}
        value=""
        placeholder={t("addGift")}
        options={poolOptions}
        onValueChange={(id) => {
          const gift = poolSelection(id);
          if (gift) append(gift);
        }}
      />
    ) : mode === "blind" ? undefined : (
      <GiftCatalogPicker
        triggerLabel={t("addGift")}
        exactId
        roomId={roomId}
        categoryFilter={categoryFilter}
        onChange={(gift) => {
          if (gift.price !== undefined) append(selection(gift));
        }}
      />
    );
  return (
    <Section title={title} action={add}>
      {value.map((g) => (
        <div className="debug-subsection debug-gift-option" key={g.id}>
          <div className="debug-gift-fields">
            <div className="debug-gift-selection">
              {pool ? (
                <UiSelect
                  ariaLabel={t("blindResults")}
                  value={
                    pool.gifts.some((p) => p.id === g.giftId)
                      ? String(g.giftId)
                      : ""
                  }
                  options={poolOptions}
                  onValueChange={(id) => {
                    const gift = poolSelection(id);
                    if (gift) update(g.id, gift);
                  }}
                />
              ) : mode === "blind" ? (
                <span>{g.name}</span>
              ) : (
                <GiftCatalogPicker
                  exactId
                  roomId={roomId}
                  categoryFilter={categoryFilter}
                  value={{
                    id: g.giftId,
                    name: g.name,
                    kind: "gift",
                    price: g.price,
                    image: g.icon,
                    animatedImage: g.resources?.webp || g.resources?.gif,
                  }}
                  onChange={(gift) => {
                    if (gift.price !== undefined) update(g.id, selection(gift));
                  }}
                />
              )}
            </div>
            <span className="debug-gift-facts">
              {g.price} {t("currencyYuan")}
            </span>
            {(mode === "gifts" || mode === "free") && (
              <>
                <Num
                  label={t("giftQuantityMin")}
                  value={g.min}
                  min={1}
                  onChange={(min) => update(g.id, { min })}
                />
                <Num
                  label={t("giftQuantityMax")}
                  value={g.max}
                  min={1}
                  onChange={(max) => update(g.id, { max })}
                />
              </>
            )}
            {(mode === "gifts" || mode === "blind" || mode === "free") && (
              <Num
                label={t("weight")}
                step={mode === "blind" ? 0.01 : 1}
                value={g.weight}
                onChange={(weight) => update(g.id, { weight })}
              />
            )}
            {mode === "awards" && (
              <Num
                label={t("fields.awardCount")}
                value={g.min}
                min={1}
                onChange={(min) => update(g.id, { min, max: min })}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              aria-label={t("removeNamed", { name: g.name })}
              onClick={() => onChange(value.filter((x) => x.id !== g.id))}
            >
              <Trash2 />
            </Button>
          </div>
          {pool &&
            !pool.gifts.some((p) => p.id === g.giftId && p.price !== null) && (
              <p role="alert">{t("poolMismatch")}</p>
            )}
        </div>
      ))}
      {(mode === "gifts" || mode === "blind" || mode === "free") && (
        <p className="debug-hint">
          {t("weightTotal", { total: value.reduce((n, g) => n + g.weight, 0) })}
        </p>
      )}
    </Section>
  );
}
