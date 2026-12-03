import { useRef, useState } from "react";
import { Plus, MoreHorizontal, Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import { SelectionTools, SelectAll, SortHandle } from "./ListActions";
import { reorderVisible, audienceIssue } from "./interactionModel";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../../components/shadcn/dropdown-menu";
import { Input } from "../../components/shadcn/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../../components/shadcn/dialog";
import {
  createDebugViewerGroup,
  newDebugId,
  type DebugLevelRule,
  type DebugTestConfig,
  type DebugViewerGroup,
} from "../debugModel";
import {
  Choice,
  Num,
  Pick,
  Row,
  Section,
  Text,
  Toggle,
  t,
  uniqueName,
} from "./controls";
function LevelEditor({
  label,
  value,
  onChange,
  fieldId,
}: {
  fieldId?: string;
  label: string;
  value: DebugLevelRule;
  onChange: (v: DebugLevelRule) => void;
}) {
  return (
    <Section title={label} fieldId={fieldId}>
      <Choice
        label={t("generationMode")}
        value={value.mode}
        values={["fixed", "range", "weighted"]}
        onChange={(mode) => onChange({ ...value, mode })}
      />
      {value.mode === "fixed" ? (
        <Num
          label={t("level")}
          value={value.value}
          onChange={(n) => onChange({ ...value, value: n })}
        />
      ) : value.mode === "range" ? (
        <div className="debug-inline">
          <Num
            label={t("minimum")}
            value={value.min}
            onChange={(min) => onChange({ ...value, min })}
          />
          <Num
            label={t("maximum")}
            value={value.max}
            onChange={(max) => onChange({ ...value, max })}
          />
        </div>
      ) : (
        <>
          {value.weights.map((w, i) => (
            <div className="debug-inline" key={i}>
              <Num
                label={t("level")}
                value={w.value}
                onChange={(n) =>
                  onChange({
                    ...value,
                    weights: value.weights.map((x, j) =>
                      i === j ? { ...x, value: n } : x,
                    ),
                  })
                }
              />
              <Num
                label={t("weight")}
                value={w.weight}
                onChange={(weight) =>
                  onChange({
                    ...value,
                    weights: value.weights.map((x, j) =>
                      i === j ? { ...x, weight } : x,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                aria-label={t("remove")}
                onClick={() =>
                  onChange({
                    ...value,
                    weights: value.weights.filter((_, j) => i !== j),
                  })
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() =>
              onChange({
                ...value,
                weights: [...value.weights, { value: 0, weight: 0 }],
              })
            }
          >
            <Plus />
            {t("addLevel")}
          </Button>
        </>
      )}
    </Section>
  );
}
export function AudienceEditor({
  config,
  onChange,
  onDelete,
  onDeleteMany,
}: {
  config: DebugTestConfig;
  onChange: (c: DebugTestConfig) => void;
  onDelete: (g: DebugViewerGroup) => void;
  onDeleteMany: (groups: DebugViewerGroup[]) => void;
}) {
  const [editing, setEditing] = useState<DebugViewerGroup | null>(null),
    [tab, setTab] = useState("identity"),
    [error, setError] = useState("");
  const [selected, setSelected] = useState<string[]>([]),
    [closing, setClosing] = useState(false);
  const editingBase = useRef("");
  const closeErrorFocus = useRef<(() => void) | null>(null);
  const [errorField, setErrorField] = useState("");
  const closeEditor = () => {
    if (editing && JSON.stringify(editing) !== editingBase.current)
      setClosing(true);
    else setEditing(null);
  };
  const nameInput = useRef<HTMLInputElement>(null),
    fileInput = useRef<HTMLInputElement>(null);
  const put = (patch: Partial<DebugViewerGroup>) =>
      setEditing((g) => (g ? { ...g, ...patch } : g)),
    update = (id: string, patch: Partial<DebugViewerGroup>) =>
      onChange({
        ...config,
        groups: config.groups.map((g) =>
          g.id === id ? { ...g, ...patch } : g,
        ),
      });
  const open = (g: DebugViewerGroup) => {
    editingBase.current = JSON.stringify(g);
    setEditing(structuredClone(g));
    setTab("identity");
    setError("");
    setErrorField("");
  };
  const finish = () => {
    if (!editing) return;
    const g = { ...editing, name: editing.name.trim() },
      issue = audienceIssue(g, config.groups);
    if (issue) {
      setError(
        t(issue.key, {
          field: t(
            issue.field === "guardWeights"
              ? "guard"
              : issue.field === "name"
                ? "groupName"
                : issue.field,
          ),
        }),
      );
      setErrorField(issue.field);
      setTab(issue.tab);
      const focusField = () => {
        const field = document.querySelector<HTMLElement>(
          `[data-debug-field="${issue.field}"]`,
        );
        field?.scrollIntoView({ block: "nearest" });
        const weightLabel =
          issue.key === "weightsInvalid"
            ? [...(field?.querySelectorAll("label") ?? [])].find((label) =>
                label.textContent?.includes(t("weight")),
              )
            : undefined;
        (
          weightLabel?.querySelector<HTMLElement>("input") ??
          field?.querySelector<HTMLElement>('input[type="number"]') ??
          field?.querySelector<HTMLElement>("input,button")
        )?.focus({ preventScroll: true });
      };
      if (closing) closeErrorFocus.current = focusField;
      else requestAnimationFrame(focusField);
      return;
    }
    onChange({
      ...config,
      groups: config.groups.some((x) => x.id === g.id)
        ? config.groups.map((x) => (x.id === g.id ? g : x))
        : [...config.groups, g],
    });
    setEditing(null);
  };
  const images = async (files: FileList | null) => {
    if (!files) return;
    try {
      const urls = await Promise.all(
        Array.from(files).map(
          (f) =>
            new Promise<string>((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(String(r.result));
              r.onerror = reject;
              r.readAsDataURL(f);
            }),
        ),
      );
      setEditing((g) => (g ? { ...g, avatars: [...g.avatars, ...urls] } : g));
    } catch {
      setError(t("imageError"));
    }
  };
  return (
    <>
      <Section title={t("generatedViewers")}>
        <Choice
          label={t("audienceMode")}
          value={config.audienceMode}
          values={["counts", "weights"]}
          onChange={(audienceMode) => onChange({ ...config, audienceMode })}
        />
        <Row label={t("viewerCount")}>
          {config.audienceMode === "counts" ? (
            <strong>{config.groups.reduce((n, g) => n + g.count, 0)}</strong>
          ) : (
            <Num
              label={t("viewerCount")}
              value={config.viewerCount}
              min={1}
              onChange={(viewerCount) => onChange({ ...config, viewerCount })}
            />
          )}
        </Row>
        <Choice
          label={t("viewerReuse")}
          value={config.viewerReuse}
          values={["same", "new"]}
          onChange={(viewerReuse) => onChange({ ...config, viewerReuse })}
        />
        <Pick
          label={t("anchor")}
          value={config.anchorGroupId ?? "none"}
          options={[
            { value: "none", label: t("noAnchor") },
            ...config.groups.map((g) => ({ value: g.id, label: g.name })),
          ]}
          onChange={(anchorGroupId) =>
            onChange({
              ...config,
              anchorGroupId:
                anchorGroupId === "none" ? undefined : anchorGroupId,
            })
          }
        />
      </Section>
      <Section
        title={t("audience")}
        action={
          <Button
            variant="outline"
            onClick={() =>
              open(
                createDebugViewerGroup(
                  uniqueName(
                    t("newGroup"),
                    config.groups.map((g) => g.name),
                  ),
                ),
              )
            }
          >
            <Plus />
            {t("addGroup")}
          </Button>
        }
      >
        <SelectionTools
          selected={selected.filter((id) =>
            config.groups.some((g) => g.id === id),
          )}
          visible={config.groups.map((g) => g.id)}
          onChange={setSelected}
        />
        {!!selected.filter((id) => config.groups.some((g) => g.id === id))
          .length && (
          <div className="debug-bulk-actions">
            <Button
              variant="outline"
              onClick={() =>
                onDeleteMany(
                  config.groups.filter((g) => selected.includes(g.id)),
                )
              }
            >
              {t("deleteSelected")}
            </Button>
          </div>
        )}
        <div className="debug-table-wrap">
          <table className="debug-table debug-audience-table">
            <thead>
              <tr>
                <th className="debug-sort-cell" />
                <th className="debug-select-cell">
                  <SelectAll
                    selected={selected}
                    visible={config.groups.map((g) => g.id)}
                    onChange={setSelected}
                  />
                </th>
                <th>{t("groupName")}</th>
                <th>
                  {t(config.audienceMode === "counts" ? "count" : "weight")}
                </th>
                <th>{t("identity")}</th>
                <th>{t("manage")}</th>
              </tr>
            </thead>
            <tbody data-sort-list>
              {config.groups.map((g) => (
                <tr key={g.id} data-sort-id={g.id}>
                  <td className="debug-sort-cell">
                    <SortHandle
                      id={g.id}
                      name={g.name}
                      onMove={(source, target) =>
                        onChange({
                          ...config,
                          groups: reorderVisible(
                            config.groups,
                            config.groups.map((g) => g.id),
                            source,
                            target,
                          ),
                        })
                      }
                    />
                  </td>
                  <td className="debug-select-cell">
                    <Toggle
                      label={t("selectNamed", { name: g.name })}
                      value={selected.includes(g.id)}
                      onChange={(value) =>
                        setSelected((ids) =>
                          value
                            ? [...ids, g.id]
                            : ids.filter((id) => id !== g.id),
                        )
                      }
                    />
                  </td>
                  <td className="debug-name-cell">
                    <Button
                      variant="link"
                      className="debug-name-link"
                      title={g.name}
                      onClick={() => open(g)}
                    >
                      {g.name}
                    </Button>
                  </td>
                  <td>
                    <Num
                      hideLabel
                      label={g.name}
                      value={
                        config.audienceMode === "counts" ? g.count : g.weight
                      }
                      onChange={(v) =>
                        update(g.id, {
                          [config.audienceMode === "counts"
                            ? "count"
                            : "weight"]: v,
                        })
                      }
                    />
                  </td>
                  <td>
                    {t("options." + g.identity)} ·{" "}
                    {g.guardMode === "fixed"
                      ? t("guardLevels." + g.guard)
                      : t("options.weighted")}
                  </td>
                  <td>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon-sm"
                          aria-label={t("moreNamed", { name: g.name })}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            const next = {
                              ...structuredClone(g),
                              id: newDebugId(),
                              name: uniqueName(
                                g.name + " " + t("copySuffix"),
                                config.groups.map((g) => g.name),
                              ),
                            };
                            onChange({
                              ...config,
                              groups: [...config.groups, next],
                            });
                            open(next);
                          }}
                        >
                          {t("duplicate")}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onDelete(g)}>
                          {t("delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title={t("naming")}>
        <Text
          label={t("nicknameTemplate")}
          value={config.nicknameTemplate}
          onChange={(nicknameTemplate) =>
            onChange({ ...config, nicknameTemplate })
          }
        />
        <p className="debug-hint">{t("templateHint")}</p>
        <Text
          label={t("nicknameWords")}
          multiline
          value={config.nicknameWords.join("\n")}
          onChange={(value) =>
            onChange({ ...config, nicknameWords: value.split("\n") })
          }
        />
      </Section>
      <Dialog open={!!editing} onOpenChange={(open) => !open && closeEditor()}>
        <DialogContent className="debug-dialog debug-overlay">
          <DialogHeader>
            <DialogTitle>{editing?.name ?? t("audience")}</DialogTitle>
          </DialogHeader>
          {editing && (
            <>
              <Text
                fieldId="name"
                label={t("groupName")}
                value={editing.name}
                onChange={(name) => put({ name })}
              />
              <Choice
                label={t("groupSettings")}
                value={tab}
                values={["identity", "levels", "appearance"]}
                onChange={setTab}
              />
              <div className="debug-dialog-body">
                {tab === "identity" && (
                  <>
                    <Choice
                      label={t("identity")}
                      value={editing.identity}
                      values={["viewer", "admin", "mixed"]}
                      onChange={(identity) => put({ identity })}
                    />
                    {editing.identity === "mixed" && (
                      <Num
                        fieldId="adminPercent"
                        label={t("adminPercent")}
                        value={editing.adminPercent}
                        max={100}
                        onChange={(adminPercent) => put({ adminPercent })}
                      />
                    )}
                    <Section title={t("guard")} fieldId="guardWeights">
                      <Choice
                        label={t("generationMode")}
                        value={editing.guardMode}
                        values={["fixed", "weighted"]}
                        onChange={(guardMode) => put({ guardMode })}
                      />
                      {editing.guardMode === "fixed" ? (
                        <Pick
                          label={t("identity")}
                          value={String(editing.guard)}
                          options={[0, 1, 2, 3].map((n) => ({
                            value: String(n),
                            label: t("guardLevels." + n),
                          }))}
                          onChange={(n) =>
                            put({ guard: Number(n) as 0 | 1 | 2 | 3 })
                          }
                        />
                      ) : (
                        <>
                          {[0, 1, 2, 3].map((g, i) => (
                            <Num
                              key={g}
                              label={t("guardLevels." + g)}
                              value={editing.guardWeights[i]}
                              onChange={(n) =>
                                put({
                                  guardWeights: editing.guardWeights.map(
                                    (w, j) => (i === j ? n : w),
                                  ) as [number, number, number, number],
                                })
                              }
                            />
                          ))}
                        </>
                      )}
                    </Section>
                  </>
                )}
                {tab === "levels" && (
                  <>
                    <LevelEditor
                      fieldId="glory"
                      label={t("glory")}
                      value={editing.glory}
                      onChange={(glory) => put({ glory })}
                    />
                    <LevelEditor
                      fieldId="medalLevel"
                      label={t("medalLevel")}
                      value={editing.medalLevel}
                      onChange={(medalLevel) => put({ medalLevel })}
                    />
                    <LevelEditor
                      fieldId="userLevel"
                      label={t("userLevel")}
                      value={editing.userLevel}
                      onChange={(userLevel) => put({ userLevel })}
                    />
                    <LevelEditor
                      fieldId="currentRank"
                      label={t("currentRank")}
                      value={
                        editing.currentRank ?? {
                          mode: "fixed",
                          value: 0,
                          min: 0,
                          max: 100,
                          weights: [{ value: 1, weight: 100 }],
                        }
                      }
                      onChange={(currentRank) => put({ currentRank })}
                    />
                    <Section title={t("medal")}>
                      <div className="debug-inline">
                        {(
                          [
                            "medalPercent",
                            "lightPercent",
                            "currentMedalPercent",
                          ] as const
                        ).map((key) => (
                          <Num
                            key={key}
                            fieldId={key}
                            label={t(key)}
                            value={editing[key]}
                            max={100}
                            onChange={(n) => put({ [key]: n })}
                          />
                        ))}
                      </div>
                      <Text
                        label={t("medalName")}
                        value={editing.medalName}
                        onChange={(medalName) => put({ medalName })}
                      />
                      <Text
                        label={t("otherAnchorName")}
                        value={editing.otherAnchorName}
                        onChange={(otherAnchorName) => put({ otherAnchorName })}
                      />
                    </Section>
                  </>
                )}
                {tab === "appearance" && (
                  <>
                    <Toggle
                      label={t("ownTemplate")}
                      value={editing.nameTemplate !== undefined}
                      onChange={(value) =>
                        put({
                          nameTemplate: value
                            ? config.nicknameTemplate
                            : undefined,
                        })
                      }
                    />
                    {editing.nameTemplate !== undefined && (
                      <>
                        <label className="debug-field">
                          <span>{t("nicknameTemplate")}</span>
                          <Input
                            ref={nameInput}
                            value={editing.nameTemplate}
                            onChange={(e) =>
                              put({ nameTemplate: e.target.value })
                            }
                          />
                        </label>
                        <div className="debug-inline">
                          {[
                            "{序号}",
                            "{随机昵称}",
                            "{随机数字:4}",
                            "{观众组}",
                          ].map((token) => (
                            <Button
                              variant="outline"
                              key={token}
                              onClick={() => {
                                const value = editing.nameTemplate ?? "",
                                  at =
                                    nameInput.current?.selectionStart ??
                                    value.length;
                                put({
                                  nameTemplate:
                                    value.slice(0, at) +
                                    token +
                                    value.slice(at),
                                });
                                nameInput.current?.focus();
                              }}
                            >
                              {token}
                            </Button>
                          ))}
                        </div>
                      </>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => fileInput.current?.click()}
                    >
                      {t("avatars")}
                    </Button>
                    <Input
                      ref={fileInput}
                      className="sr-only"
                      aria-label={t("avatars")}
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => {
                        void images(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <div className="debug-inline">
                      {editing.avatars.map((url, i) => (
                        <div className="debug-avatar-item" key={i}>
                          <img
                            className="debug-media"
                            src={url}
                            alt={t("avatarNumber", { number: i + 1 })}
                          />
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("remove")}
                            onClick={() =>
                              put({
                                avatars: editing.avatars.filter(
                                  (_, j) => j !== i,
                                ),
                              })
                            }
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
              {error && (
                <p
                  role="alert"
                  data-error-field={errorField}
                  className="debug-error"
                >
                  {error}
                </p>
              )}
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeEditor}>
              {t("cancel")}
            </Button>
            <Button onClick={finish}>{t("apply")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent
          className="debug-name-dialog debug-overlay"
          onCloseAutoFocus={(event) => {
            if (closeErrorFocus.current) {
              event.preventDefault();
              const focus = closeErrorFocus.current;
              closeErrorFocus.current = null;
              requestAnimationFrame(focus);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("unsaved")}</DialogTitle>
          </DialogHeader>

          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(false)}>
              {t("keepEditing")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setClosing(false);
                setEditing(null);
              }}
            >
              {t("discardChanges")}
            </Button>
            <Button
              onClick={() => {
                finish();
                setClosing(false);
              }}
            >
              {t("apply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
