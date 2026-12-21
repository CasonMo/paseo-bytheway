import type { UserAttachment } from "../../shared/attachments";

export interface ThinkingOption {
  id: string;
  label: string;
  description?: string;
  isDefault?: boolean;
}

export interface ModelOption {
  isDefault?: boolean;
  id: string;
  label: string;
  thinkingOptions?: ThinkingOption[];
  defaultThinkingOptionId?: string;
}

export interface ProviderCatalogEntry {
  id: string;
  label: string;
  models: ModelOption[];
}

export interface BackgroundWorkItem {
  id: string;
  kind: string;
  description: string | null;
  command?: string;
  startedAt: string;
  canStop?: boolean;
  stopToken?: string;
}

export interface PendingAttachment extends UserAttachment {
  id: string;
  size: number;
  previewUrl: string | null;
}

export interface QueuedMessageItem {
  id: string;
  text: string;
  attachmentCount: number;
  createdAt: number;
}
