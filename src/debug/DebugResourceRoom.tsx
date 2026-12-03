import { isDebugRoom, parseDebugResourceRoom } from "./debugRoom";
import { useEffect, useRef, useState } from "react";
import { Button } from "../components/shadcn/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../components/shadcn/dialog";
import { Input } from "../components/shadcn/input";
import { AnchorMenuRow } from "../components/AnchorMenuRow";
function AnchorAvatar({name,face,size=24}:{name?:string;face?:string;size?:number}){return <span className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised text-t2" style={{width:size,height:size}}>{face?<img className="size-full object-cover" src={face} alt={name??""}/>:name?.slice(0,1)??"?"}</span>}
import { getMasterInfo, getRealRoomId } from "../protocol/api";
import { loadAnchors, type Anchor } from "../protocol/anchors";
import { useSession } from "../stores/session";
import { sendDebugControlCommand } from "./debugControlBridge";
import type { DebugRuntimeState } from "./debugModel";
import { t } from "./panel/controls";
export function DebugResourceRoom({ state }: { state: DebugRuntimeState }) {
  const session = useSession((s) => s.session),
    [open, setOpen] = useState(false),
    [input, setInput] = useState(""),
    [history, setHistory] = useState<Anchor[]>([]),
    [selected, setSelected] = useState<Anchor>(),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const generation = useRef(0),
    locked = state.running || state.status === "paused";
  useEffect(() => {
    let active = true;
    setName("");
    if (state.resourceRoomId)
      void getRealRoomId(String(state.resourceRoomId), session?.cookie ?? "")
        .then((r) => getMasterInfo(r.uid, session?.cookie ?? ""))
        .then(
          (a) => {
            if (active) setName(a.uname);
          },
          () => {},
        );
    return () => {
      active = false;
    };
  }, [state.resourceRoomId, session?.cookie]);
  const changeOpen = (value: boolean) => {
    generation.current++;
    setOpen(value);
    setError("");
    setSelected(undefined);
    setInput("");
    setBusy(false);
    if (value)
      void loadAnchors().then(
        (a) =>
          setHistory(
            a.filter((x) => x.realRoomId > 0 && !isDebugRoom(x.realRoomId)),
          ),
        () => setError(t("roomHistoryFailed")),
      );
  };
  const lookup = async () => {
    const token = ++generation.current;
    setBusy(true);
    setError("");
    setSelected(undefined);
    try {
      const roomId = parseDebugResourceRoom(input);
      if (!roomId) throw Error();
      const r = await getRealRoomId(roomId, session?.cookie ?? "");
      if (r.room_id <= 0) throw Error();
      const a = await getMasterInfo(r.uid, session?.cookie ?? "");
      if (token === generation.current)
        setSelected({
          roomIdInput: input.trim(),
          realRoomId: r.room_id,
          uname: a.uname,
          face: a.face,
          liveStatus: r.live_status,
          lastConnectedAt: 0,
        });
    } catch {
      if (token === generation.current) setError(t("roomLookupFailed"));
    } finally {
      if (token === generation.current) setBusy(false);
    }
  };
  const apply = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await sendDebugControlCommand({
        type: "resource-room",
        roomId: selected.realRoomId,
      });
      changeOpen(false);
    } catch (e) {
      setError(String((e as Error).message));
      setBusy(false);
    }
  };
  return (
    <>
      <div className="debug-resource-bar">
        <strong>{t("materialRoomTitle")}</strong>
        <span>
          {state.resourceRoomId
            ? `${name ? name + " · " : ""}${state.resourceRoomId}`
            : t("roomNotSelected")}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!state.connected || locked}
          title={locked ? t("finishRunBeforeRoomChange") : undefined}
          onClick={() => changeOpen(true)}
        >
          {t("changeMaterialRoom")}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="debug-overlay">
          <DialogHeader>
            <DialogTitle>{t("changeMaterialRoom")}</DialogTitle>
          </DialogHeader>

          <form
            className="debug-room-search"
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.nativeEvent.isComposing)
                e.preventDefault();
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void lookup();
            }}
          >
            <label htmlFor="debug-material-room">{t("roomNumberOrLink")}</label>
            <div className="debug-inline">
              <Input
                id="debug-material-room"
                value={input}
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => {
                  generation.current++;
                  setBusy(false);
                  setInput(e.target.value);
                  setSelected(undefined);
                  setError("");
                }}
              />
              <Button
                type="submit"
                variant="outline"
                disabled={busy || !input.trim()}
              >
                {t("lookupRoom")}
              </Button>
            </div>
          </form>
          {!!history.length && (
            <div className="debug-room-history">
              {history.map((a) => (
                <AnchorMenuRow
                  key={a.realRoomId}
                  anchor={a}
                  selected={a.realRoomId === selected?.realRoomId}
                  avatar={
                    <AnchorAvatar name={a.uname} face={a.face} size={24} />
                  }
                  onSelect={() => {
                    generation.current++;
                    setBusy(false);
                    setSelected(a);
                    setError("");
                  }}
                />
              ))}
            </div>
          )}
          {selected && (
            <div className="debug-room-result">
              <AnchorAvatar name={selected.uname} face={selected.face} />
              <strong>{selected.uname}</strong>
              <span>{selected.realRoomId}</span>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => changeOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              disabled={busy || !selected || locked}
              onClick={() => void apply()}
            >
              {t("useRoomResources")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
