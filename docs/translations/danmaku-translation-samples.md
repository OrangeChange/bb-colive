# 五语直播语境样例

使用合成文本，通过独立测试程序请求 MyMemory。用户名、表情及参与门槛保留。2333 可译为 LOL 或 ㅋㅋㅋ 等笑声表达。

| 场景 | 来源 | 目标 | 原文 | 译文 | 状态 |
| --- | --- | --- | --- | --- | --- |
| short | zh-CN | zh-TW | 晚上好！今天一起聊音乐吧。 | 晚上好！今天一起聊音樂吧。 | ok |
| mixed | zh-CN | zh-TW | 小橙[笑]这波操作太强了，2333 😂 | 小橙[笑]這波操作太強了，2333 😂 | ok |
| gift | zh-CN | zh-TW | 夏日音乐礼盒 | 夏日音樂禮盒 | ok |
| requirements | zh-CN | zh-TW | 仅总督可参与，粉丝牌至少5级且已关注主播。 | 僅總督可參與，粉絲牌至少5級且已關注實況主。 | ok |
| system | zh-CN | zh-TW | 请调整直播内容，勿展示个人联系方式。 | 請調整直播內容，勿展示個人聯絡方式。 | ok |
| short | zh-CN | en | 晚上好！今天一起聊音乐吧。 | Good evening! Let's talk about music today. | ok |
| mixed | zh-CN | en | 小橙[笑]这波操作太强了，2333 😂 | 小橙[笑]This move is too strong, LOL 😂 | ok |
| gift | zh-CN | en | 夏日音乐礼盒 | Summer Music Gift Box | ok |
| requirements | zh-CN | en | 仅总督可参与，粉丝牌至少5级且已关注主播。 | Only Governor can participate. Fan medal must be at least level 5 and have followed Streamer. | ok |
| system | zh-CN | en | 请调整直播内容，勿展示个人联系方式。 | Please adjust the livestream content and avoid displaying personal contact information. | ok |
| short | zh-CN | ja | 晚上好！今天一起聊音乐吧。 | こんばんは！今日は一緒に音楽について話しましょう。 | ok |
| mixed | zh-CN | ja | 小橙[笑]这波操作太强了，2333 😂 | 小橙[笑]この操作は強すぎます、2333 😂 | ok |
| gift | zh-CN | ja | 夏日音乐礼盒 | 夏の音楽ギフトボックス | ok |
| requirements | zh-CN | ja | 仅总督可参与，粉丝牌至少5级且已关注主播。 | 総督のみが参加可能。ファンメダルはレベル5以上で、配信者をフォローしている必要があります。 | ok |
| system | zh-CN | ja | 请调整直播内容，勿展示个人联系方式。 | ライブ配信の内容を調整し、個人の連絡先を表示しないようにしてください。 | ok |
| short | zh-CN | ko | 晚上好！今天一起聊音乐吧。 | 안녕하세요! 오늘은 함께 음악에 대해 이야기해 볼게요. | ok |
| mixed | zh-CN | ko | 小橙[笑]这波操作太强了，2333 😂 | 小橙[笑]이 플레이는 너무 강력해요. ㅋㅋㅋ 😂 | ok |
| gift | zh-CN | ko | 夏日音乐礼盒 | 여름 음악 선물 상자 | ok |
| requirements | zh-CN | ko | 仅总督可参与，粉丝牌至少5级且已关注主播。 | 총독만 참여 가능하며, 팬 메달은(는) 최소 레벨 5이고 스트리머을(를) 팔로우하고 있어야 합니다. | ok |
| system | zh-CN | ko | 请调整直播内容，勿展示个人联系方式。 | 라이브 방송 콘텐츠를 수정하고 개인 연락처를 표시하지 마세요. | ok |
| foreign-chat | zh-TW | zh-CN | 歡迎來到直播間，今晚一起聽音樂。 | 欢迎来到直播间，今晚我们一起听音乐。 | ok |
| foreign-chat | en | zh-CN | Thanks for the stream! That was amazing. | 感谢您的直播！太棒了。 | ok |
| foreign-chat | ja | zh-CN | 配信ありがとう！今日の歌も素敵でした。 | 感谢直播！今天的歌曲也很棒。 | ok |
| foreign-chat | ko | zh-CN | 방송 감사합니다! 오늘 노래도 정말 좋았어요. | 感谢您的直播！今天的歌曲也非常好听。 | ok |

原生默认已核验 420 px／16 px、260 px／24 px，覆盖弹幕混排、SC、礼物、大航海、成就、天选、红包及警告事件。

## 已知限制

MyMemory 的译文质量由服务决定。韩语复杂参与条件出现括号式助词，英文部分平台术语的表达偏生硬；样例语义与门槛保留，但不代表母语审校结果。API 与大模型使用模拟请求验证能力和参数，未使用真实账号联调。
