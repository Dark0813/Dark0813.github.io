import { CHAT_MAX_LENGTH, CHAT_MIN_INTERVAL_MS } from '@city/shared';
import type { ChatChannel, ChatEntry } from '@city/shared';
import { prisma } from '../database/client';

const lastMessageAt = new Map<string, number>();

/** Strip control characters / zero-width chars and collapse whitespace. */
export function sanitiseChatBody(body: string): string {
  return body
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHAT_MAX_LENGTH);
}

export function checkChatRate(characterId: string): boolean {
  const now = Date.now();
  const last = lastMessageAt.get(characterId) ?? 0;
  if (now - last < CHAT_MIN_INTERVAL_MS) return false;
  lastMessageAt.set(characterId, now);
  return true;
}

export async function persistChat(input: {
  serverId: string;
  characterId: string;
  name: string;
  channel: ChatChannel;
  body: string;
}) {
  return prisma.chatMessage.create({
    data: {
      serverId: input.serverId,
      characterId: input.characterId,
      name: input.name,
      channel: input.channel,
      body: input.body,
    },
  });
}

export async function chatHistory(serverId: string, limit = 60): Promise<ChatEntry[]> {
  const rows = await prisma.chatMessage.findMany({
    where: { serverId, channel: { in: ['GLOBAL', 'LOCAL', 'JOB'] } },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return rows
    .reverse()
    .map((r) => ({
      id: r.id,
      channel: r.channel as ChatEntry['channel'],
      name: r.name,
      characterId: r.characterId ?? undefined,
      body: r.body,
      at: r.createdAt.getTime(),
    }));
}

export function systemEntry(body: string): ChatEntry {
  return {
    id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    channel: 'SYSTEM',
    name: 'CITY',
    body,
    at: Date.now(),
  };
}
