import { useEffect, useId, useMemo, useState } from "react";
import { Check, Gift } from "lucide-react";
import { Button } from "./shadcn/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./shadcn/dialog";
import { UiSearchInput } from "./ui/SearchInput";
import { SettingsChoiceControl } from "./SettingsChoiceControl";
import { useUiLanguage } from "../i18n/react";
import { uiText } from "../i18n";
import { formatUiCurrency, formatUiNumber } from "../i18n/format";
import { loadGiftCatalogConfig } from "../protocol/gifts";
import {
  filterGiftCatalog,
  giftCatalogItems,
  type GiftCatalogCategory,
  type WorkbenchGiftCatalogItem,
  type WorkbenchGiftSelection,
} from "../protocol/giftCatalog";
import "./workbenchGiftPicker.css";

export type { WorkbenchGiftSelection } from "../protocol/giftCatalog";

function GiftImage({
  gift,
  preview = false,
}: {
  gift: WorkbenchGiftSelection;
  preview?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const animated =
    preview && gift.animatedImage && !failed.includes(gift.animatedImage)
      ? gift.animatedImage
      : undefined;
  const image =
    gift.image && !failed.includes(gift.image) ? gift.image : undefined;
  const src = animated || image;
  return (
    <span className="workbench-gift-picture" aria-hidden="true">
      {src ? (
        <picture>
          {image && (
            <source media="(prefers-reduced-motion: reduce)" srcSet={image} />
          )}
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(event) => {
              const failedSource = event.currentTarget.currentSrc || src;
              setFailed((previous) => [...previous, failedSource]);
            }}
          />
        </picture>
      ) : (
        <Gift size={24} />
      )}
    </span>
  );
}

function GiftChoice({
  gift,
  selected,
  onChoose,
  showId = false,
}: {
  gift: WorkbenchGiftCatalogItem;
  selected: boolean;
  onChoose: () => void;
  showId?: boolean;
}) {
  const [preview, setPreview] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className="workbench-gift-choice"
      aria-pressed={selected}
      onMouseEnter={() => setPreview(true)}
      onMouseLeave={() => setPreview(false)}
      onFocus={() => setPreview(true)}
      onBlur={() => setPreview(false)}
      onClick={onChoose}
    >
      <GiftImage gift={gift} preview={preview} />
      <span className="workbench-gift-name">{gift.name}</span>
      <span className="workbench-gift-meta ui-type-meta">
        {gift.isFree
          ? uiText("giftPicker.free")
          : gift.price !== undefined
            ? formatUiCurrency(gift.price)
            : gift.variants.some(
                  (variant) => variant.price !== gift.variants[0].price,
                )
              ? uiText("giftPicker.multiplePrices")
              : ""}
      </span>
      {showId && <span className="ui-type-meta">ID {gift.id}</span>}
      {selected && (
        <Check className="workbench-gift-check" size={16} aria-hidden="true" />
      )}
    </Button>
  );
}

export function GiftCatalogPicker({
  roomId,
  value,
  kind,
  categoryFilter,
  onChange,
  label,
  exactId = false,
  triggerLabel,
}: {
  triggerLabel?: string;
  exactId?: boolean;
  roomId?: number;
  value?: WorkbenchGiftSelection;
  kind?: "gift" | "blind";
  categoryFilter?: Exclude<GiftCatalogCategory, "all">;
  onChange: (gift: WorkbenchGiftSelection) => void;
  label?: string;
}) {
  useUiLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<GiftCatalogCategory>("all");
  const [items, setItems] = useState<WorkbenchGiftCatalogItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [retry, setRetry] = useState(0);
  const triggerId = useId();
  useEffect(() => {
    if (!open && !value) return;
    let active = true;
    setStatus("loading");
    loadGiftCatalogConfig(roomId ?? 0).then(
      (config) => {
        if (!active) return;
        const grouped = giftCatalogItems(config, categoryFilter);
        setItems(
          exactId
            ? grouped.flatMap((item) =>
                item.variants
                  .filter((variant) => variant.price !== undefined)
                  .map((variant) => ({
                    ...variant,
                    ids: [variant.id],
                    variants: [variant],
                  })),
              )
            : grouped,
        );
        setStatus("ready");
      },
      () => {
        if (active) setStatus("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [open, roomId, retry, categoryFilter, exactId]);
  const allowedItems = useMemo(
    () => (kind ? items.filter((item) => item.kind === kind) : items),
    [items, kind],
  );
  const visible = useMemo(
    () => filterGiftCatalog(allowedItems, query, category),
    [allowedItems, query, category],
  );
  const selected =
    value &&
    items.find(
      (item) =>
        item.kind === value.kind &&
        (item.ids?.includes(value.id) ||
          (!exactId && item.name === value.name.trim())),
    );
  const options: { value: GiftCatalogCategory; label: string }[] = [
    { value: "all", label: uiText("giftPicker.all") },
    ...(!kind
      ? [
          { value: "gift" as const, label: uiText("giftPicker.gift") },
          { value: "blind" as const, label: uiText("giftPicker.blind") },
        ]
      : []),
    ...(kind !== "blind"
      ? [{ value: "free" as const, label: uiText("giftPicker.free") }]
      : []),
  ];
  return (
    <div className="workbench-gift-picker">
      {label && <label htmlFor={triggerId}>{label}</label>}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) {
            setQuery("");
            setCategory("all");
          }
        }}
      >
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            id={triggerId}
            className="workbench-gift-trigger"
            aria-label={triggerLabel || label || uiText("giftPicker.choose")}
          >
            {value && <GiftImage gift={selected || value} />}
            <span>{value?.name || triggerLabel || uiText("giftPicker.choose")}</span>
            {value && (
              <span className="workbench-gift-action">
                {uiText("giftPicker.replace")}
              </span>
            )}
          </Button>
        </DialogTrigger>
        <DialogContent className="workbench-gift-dialog">
          <DialogTitle>{uiText("giftPicker.choose")}</DialogTitle>
          <DialogDescription className="sr-only">
            {uiText("giftPicker.description")}
          </DialogDescription>
          <UiSearchInput
            autoFocus
            value={query}
            onValueChange={setQuery}
            aria-label={uiText("giftPicker.search")}
            placeholder={uiText("giftPicker.search")}
          />
          {!categoryFilter && options.length > 1 && (
            <div className="workbench-gift-filters">
              <SettingsChoiceControl
                label={uiText("giftPicker.category")}
                value={category}
                options={options}
                onChange={setCategory}
              />
            </div>
          )}
          {value && (
            <div className="workbench-gift-current">
              <GiftImage gift={selected || value} />
              <span>
                {uiText("giftPicker.saved", { name: value.name })}
                {!selected && status === "ready" && (
                  <small>{uiText("giftPicker.notListed")}</small>
                )}
              </span>
            </div>
          )}
          <div
            className="workbench-gift-results"
            aria-busy={status === "loading"}
          >
            {status === "loading" ? (
              <p className="workbench-gift-status" role="status">
                {uiText("giftPicker.loading")}
              </p>
            ) : status === "failed" ? (
              <div className="workbench-gift-status" role="alert">
                <p>{uiText("giftPicker.failed")}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRetry((n) => n + 1)}
                >
                  {uiText("common.retry")}
                </Button>
              </div>
            ) : visible.length ? (
              <div className="workbench-gift-grid">
                {visible.map((gift) => (
                  <GiftChoice
                    key={gift.id}
                    gift={gift}
                    showId={exactId}
                    selected={selected === gift}
                    onChoose={() => {
                      onChange(categoryFilter ? gift.variants[0] : gift);
                      setOpen(false);
                    }}
                  />
                ))}
              </div>
            ) : (
              <p className="workbench-gift-status" role="status">
                {uiText("giftPicker.empty")}
              </p>
            )}
          </div>
          <p className="workbench-gift-count" role="status">
            {status === "ready"
              ? uiText("giftPicker.count", {
                  count: formatUiNumber(visible.length),
                })
              : "\u00a0"}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
