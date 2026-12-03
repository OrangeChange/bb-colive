import {
  createDebugViewerGroup,
  createDebugEventConfig,
  createDebugStep,
} from "../src/debug/debugModel.ts";
export function fixture(types = ["chat"]) {
  const group = createDebugViewerGroup("观众");
  group.id = "g";
  const events = types.map((type) => ({
    ...createDebugEventConfig(type, type),
    viewerGroupId: "g",
    data: {
      ...(type === "blindGift"
        ? { blindId: 9, blindName: "盲盒", blindPrice: 1, boxes: 1 }
        : {}),
      text: "你好",
      gifts: [
        {
          id: "a",
          giftId: 1,
          name: "礼物",
          price: 2,
          min: 1,
          max: 1,
          weight: 1,
        },
      ],
      media: [
        {
          id: "m",
          name: "表情",
          url: "https://example.org/a.png",
          width: 30,
          height: 40,
          weight: 1,
        },
      ],
    },
  }));
  const config = {
    id: "c",
    name: "配置",
    audienceMode: "counts",
    viewerCount: 10,
    groups: [group],
    nicknameTemplate: "观众{序号}",
    nicknameWords: ["喵"],
    viewerReuse: "same",
    events,
  };
  const step = createDebugStep("发送");
  step.events = events.map((e) => ({
    id: e.id,
    eventId: e.id,
    count: 1,
    weight: 1,
  }));
  return {
    config,
    preset: {
      id: "p",
      name: "预设",
      steps: [step],
      repeats: 1,
      requirements: [],
    },
  };
}
