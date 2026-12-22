import { randomUUID } from "node:crypto";
import type { UserAttachment } from "../shared/attachments";
import type { ImageEchoData } from "../shared/image-echo";

export interface QueuedSend {
  id: string;
  threadId: string;
  question: string;
  attachments?: UserAttachment[];
  echoImages?: ImageEchoData;
  locale?: string;
  createdAt: number;
}

export interface QueuedSendView {
  id: string;
  text: string;
  attachmentCount: number;
  createdAt: number;
}

const queues = new Map<string, QueuedSend[]>();

export function enqueue(
  threadId: string,
  question: string,
  attachments?: UserAttachment[],
  echoImages?: ImageEchoData,
  locale?: string,
): QueuedSend {
  const item: QueuedSend = {
    id: randomUUID(),
    threadId,
    question,
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
    ...(echoImages ? { echoImages } : {}),
    ...(locale ? { locale } : {}),
    createdAt: Date.now(),
  };
  const queue = queues.get(threadId) ?? [];
  queue.push(item);
  queues.set(threadId, queue);
  return item;
}

export function list(threadId: string): QueuedSendView[] {
  return (queues.get(threadId) ?? []).map((item) => ({
    id: item.id,
    text: item.question,
    attachmentCount: item.attachments?.length ?? 0,
    createdAt: item.createdAt,
  }));
}

export function takeFirst(threadId: string): QueuedSend | undefined {
  const queue = queues.get(threadId);
  if (!queue || queue.length === 0) return undefined;
  const item = queue.shift();
  if (queue.length === 0) queues.delete(threadId);
  return item;
}

export function takeById(threadId: string, id: string): QueuedSend | undefined {
  const queue = queues.get(threadId);
  if (!queue) return undefined;
  const index = queue.findIndex((item) => item.id === id);
  if (index < 0) return undefined;
  const [item] = queue.splice(index, 1);
  if (queue.length === 0) queues.delete(threadId);
  return item;
}

export function remove(threadId: string, id: string): boolean {
  const queue = queues.get(threadId);
  if (!queue) return false;
  const index = queue.findIndex((item) => item.id === id);
  if (index < 0) return false;
  queue.splice(index, 1);
  if (queue.length === 0) queues.delete(threadId);
  return true;
}

export function requeueFront(threadId: string, item: QueuedSend): void {
  const queue = queues.get(threadId) ?? [];
  queue.unshift(item);
  queues.set(threadId, queue);
}

export function clear(threadId: string): void {
  queues.delete(threadId);
}
