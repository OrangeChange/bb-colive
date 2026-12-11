import type {
  DebugIssue,
  DebugRuntimeState,
  DebugSendingPreset,
  DebugTestConfig,
} from "./debugModel.ts";
export const DEBUG_CONTROL_LABEL = "debug-control";
export const DEBUG_CONTROL_COMMAND = "debug-control:command";
export const DEBUG_CONTROL_STATE = "debug-control:state";
export const DEBUG_CONTROL_REPLY = "debug-control:reply";
export type DebugControlCommand =
  | { type: "start"; config: DebugTestConfig; preset: DebugSendingPreset }
  | { type: "send-one"; config: DebugTestConfig; eventId: string }
  | { type: "resource-room"; roomId: number }
  | { type: "pause" | "resume" | "end" | "state" };
export const DEBUG_CONTROL_TIMEOUT_MS = 10000;
export interface DebugControlRequest {
  id: string;
  expiresAt: number;
  command: DebugControlCommand;
}
export interface DebugControlReply {
  id: string;
  issues: DebugIssue[];
  config?: DebugTestConfig;
}
export interface DebugControlStateMessage {
  state: Omit<DebugRuntimeState, "records">;
  records: DebugRuntimeState["records"];
  offset: number;
  reset: boolean;
}
export const emptyDebugRuntimeState = (): DebugRuntimeState => ({
  connected: false,
  running: false,
  status: "idle",
  sent: 0,
  eventCount: 0,
  total: 0,
  round: 1,
  rounds: 1,
  configName: "",
  presetName: "",
  records: [],
});
interface DebugCommandRuntime {
  getSnapshot(): DebugRuntimeState;
  start(config: DebugTestConfig, preset: DebugSendingPreset): DebugIssue[];
  sendOne(config: DebugTestConfig, eventId: string): DebugIssue[];
  setResourceRoom(roomId: number): void;
  pause(): void;
  resume(): void;
  end(): void;
}
export function createDebugControlHandler(runtime: DebugCommandRuntime) {
  return (command: DebugControlCommand, expiresAt = Infinity): DebugIssue[] => {
    if (Date.now() >= expiresAt) return [{ key: "debug.commandTimeout" }];
    if (command.type === "state") return [];
    if (!runtime.getSnapshot().connected)
      return [{ key: "debugPanel.issue.notConnected" }];
    switch (command.type) {
      case "resource-room":
        if (
          runtime.getSnapshot().running ||
          runtime.getSnapshot().status === "paused"
        )
          return [{ key: "debugPanel.finishRunBeforeRoomChange" }];
        runtime.setResourceRoom(command.roomId);
        return [];
      case "start":
        return runtime.start(command.config, command.preset);
      case "send-one":
        return runtime.sendOne(command.config, command.eventId);
      case "pause":
        runtime.pause();
        return [];
      case "resume":
        runtime.resume();
        return [];
      case "end":
        runtime.end();
        return [];
    }
  };
}

export function applyDebugControlState(
  previous: DebugRuntimeState | undefined,
  message: DebugControlStateMessage,
): DebugRuntimeState {
  return {
    ...message.state,
    records: message.reset
      ? message.records
      : !message.records.length && message.offset === previous?.records.length
        ? previous.records
        : (previous?.records ?? []).slice(0, message.offset).concat(message.records),
  };
}
