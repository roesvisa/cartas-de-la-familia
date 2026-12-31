export interface User {
  id: string;
  name: string;
  initials: string;
  avatarUrl?: string;
}
export interface Collection {
  id: string;
  name: string;
  description: string;
  year: string;
}
export interface Card {
  id: string;
  collectionId: string;
  number: number;
  title: string;
  category: string;
  /** Illustrated version: discovered on the back of owned cards. */
  imageUrl: string;
  /** Realistic version: shown first in packs and collection; optional only while completing assets. */
  realisticImageUrl?: string;
  /** Optional 3:4 previews for the collection grid only. */
  realisticThumbnailUrl?: string | null;
  illustratedThumbnailUrl?: string | null;
  /** Optional private prototype motion on the reverse. */
  backVideoUrl?: string;
  backVideoPosterUrl?: string;
  realisticImagePosition?: "left" | "center" | "right";
  availableInPacks?: boolean;
}
export interface Pack {
  id: string;
  userId: string;
  collectionId: string;
  status: "available" | "opened";
}
export interface Inventory {
  userId: string;
  collectionId: string;
  quantities: Record<string, number>;
}
export interface RankingEntry extends User { unique: number; position?: number; }
export interface Snapshot {
  /** Server time and refill deadline, absent in the local demo. */
  serverNow?: string;
  nextPackAt?: string | null;
  /** Only returned for the authorized private family test account. */
  birthdayAccess?: boolean;
  /** Only returned for isolated test accounts while validating trades. */
  tradesAccess?: boolean;
  leaderboard?: RankingEntry[];
  user: User;
  collection: Collection;
  cards: Card[];
  packs: Pack[];
  inventories: Inventory[];
  users: User[];
}
export interface RevealedCard {
  card: Card;
  duplicate: boolean;
}
export interface OpenPackResult {
  snapshot: Snapshot;
  revealed: RevealedCard[];
}

export const TRADE_POINTS: Record<string, number> = {
  Común: 1,
  Rara: 3,
  Especial: 6,
};

export function cardTradePoints(category: string): number {
  return TRADE_POINTS[category] ?? 0;
}

export interface TradePartnerDuplicate {
  cardId: string;
  spare: number;
}

export interface TradePartner extends User {
  duplicates: TradePartnerDuplicate[];
  needs?: string[];
}

export interface Trade {
  id: string;
  collectionId: string;
  fromUser: User;
  toUser: User;
  offeredCards: string[];
  requestedCards: string[];
  offeredPoints: number;
  requestedPoints: number;
  status: "pending" | "accepted" | "rejected" | "cancelled";
  createdAt: string;
  resolvedAt?: string | null;
  expiresAt?: string | null;
  fromSeenAt?: string | null;
  resolutionReason?: 'expired' | 'unavailable' | 'participation_disabled' | 'legacy' | null;
}
