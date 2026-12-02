export const translationQualitySamples = [
  {
    id: "short",
    context: undefined,
    text: "晚上好！今天一起聊音乐吧。",
    protected: [],
    numbers: [],
  },
  {
    id: "mixed",
    context: undefined,
    text: "小橙[笑]这波操作太强了，2333 😂",
    protected: ["小橙", "[笑]"],
    numbers: [],
  },
  {
    id: "gift",
    context: "gift-name" as const,
    text: "夏日音乐礼盒",
    protected: [],
    numbers: [],
  },
  {
    id: "requirements",
    context: "participation" as const,
    text: "仅总督可参与，粉丝牌至少5级且已关注主播。",
    protected: [],
    numbers: ["5"],
  },
  {
    id: "system",
    context: "system-reason" as const,
    text: "请调整直播内容，勿展示个人联系方式。",
    protected: [],
    numbers: [],
  },
];
export const translationSourceSamples = [
  { source: "zh-TW", text: "歡迎來到直播間，今晚一起聽音樂。" },
  { source: "en", text: "Thanks for the stream! That was amazing." },
  { source: "ja", text: "配信ありがとう！今日の歌も素敵でした。" },
  { source: "ko", text: "방송 감사합니다! 오늘 노래도 정말 좋았어요." },
];
