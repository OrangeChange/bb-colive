/**
 * 礼物配置与图标缓存：
 * SEND_GIFT 报文的 gift_info 只带爆出物图标，盲盒本体（blind_gift.original_gift_id）
 * 图标不在报文里。连接与礼物选择器共用 giftPanel/giftConfig 请求和缓存。
 *
 * - loadGiftConfig()：连接建立时按房间调用（失败静默，盲盒退化为无图）
 * - getGiftIcon(giftId)：同步查询，未加载/未命中返回 undefined
 */
import { getGiftConfig, type GiftConfigItem } from './api'

export interface GiftIconInfo {
  icon?: string
  webp?: string
  gif?: string
  effect?: number
  effectId?: number
  hasImagedGift?: number
}

const cache = new Map<number, GiftIconInfo>()
const roomCatalogs = new Map<number, readonly GiftConfigItem[]>()
const loadingRooms = new Map<number, Promise<readonly GiftConfigItem[]>>()

/** 拉取礼物目录并预热图片缓存；并发调用共用请求，失败后允许重试。 */
export function loadGiftCatalogConfig(roomId = 0, cookie?: string): Promise<readonly GiftConfigItem[]> {
  const loaded = roomCatalogs.get(roomId)
  if (loaded) return Promise.resolve(loaded)
  const existing = loadingRooms.get(roomId)
  if (existing) return existing
  const loading = getGiftConfig(roomId, cookie)
    .then(data => {
      const list = data?.list ?? []
      for (const g of list) {
        if (g?.id && (g.webp || g.gif || g.img_basic || g.effect_id)) {
          cache.set(g.id, {
            icon: g.img_basic,
            webp: g.webp,
            gif: g.gif,
            effect: g.effect,
            effectId: g.effect_id,
            hasImagedGift: g.has_imaged_gift,
          })
        }
      }
      roomCatalogs.set(roomId, list)
      return list
    })
    .finally(() => {
      loadingRooms.delete(roomId)
    })
  loadingRooms.set(roomId, loading)
  return loading
}

export function loadGiftConfig(roomId: number, cookie?: string): Promise<void> {
  return loadGiftCatalogConfig(roomId, cookie).then(() => {}, () => {})
}

/** 同步查礼物图标（缓存未就绪或未命中返回 undefined） */
export function getGiftIcon(giftId: number): GiftIconInfo | undefined {
  return cache.get(giftId)
}
