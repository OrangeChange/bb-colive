import type { DebugEventKind } from "./debugModel.ts";
const warning =
  "涉及低俗画面，包括但不限于游戏 / 动漫人物着装暴露或存在低俗表现、桌面壁纸或绘画类素材含低俗形象等";
const cutOff =
  "游戏中玩家语聊、玩家呢称、玩家信息、聊天框内容、素材内容存在违规信息";
export function debugSystemPreset(type: DebugEventKind): string | undefined {
  return type === "warning"
    ? warning
    : type === "cutOff" || type === "lock"
      ? cutOff
      : undefined;
}
