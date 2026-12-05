import {isDebugRoom} from "../debug/debugRoom.ts";
import { acceptTranslationEvent, observeTranslationRemoval, clearTranslationConversation } from "../translation/runtime.ts";
import { createEventDelivery, type EventDeliveryOutputs } from "./eventDelivery.ts";
import { publishDisplayEvent, switchDisplayRoom } from "../windows/displayBridge";
import { publishGiftEvent, publishGiftEffectEvent, switchGiftWindowRoom } from "../windows/giftBridge";
import { publishVoiceEvent, switchVoiceRoom, clearVoiceRuntime } from "../voice/voiceRuntime";
import { getEventEffect } from "../protocol/giftEffects";
import { emitGiftEffect } from "../windows/giftEffectBus";

export function createLiveEventDelivery(observe: EventDeliveryOutputs["observe"]) {
  return createEventDelivery({
    display: event => {
      observeTranslationRemoval(event);
      return publishDisplayEvent(event);
    },
    gift: publishGiftEvent,
    voice: event => { acceptTranslationEvent(event); if(!isDebugRoom(event.roomId))publishVoiceEvent(event); },
    observe,
    effect(event) {
      const resource = getEventEffect(event);
      if (!resource) return;
      const notice = { event, resource };
      emitGiftEffect(notice);
      publishGiftEffectEvent(notice);
    },
    switchRoom(roomId) {
      clearTranslationConversation();
      switchDisplayRoom(roomId);
      switchGiftWindowRoom(roomId);
      switchVoiceRoom(roomId);
    },
    clearVoice: () => { clearTranslationConversation();clearVoiceRuntime(); },
  });
}
