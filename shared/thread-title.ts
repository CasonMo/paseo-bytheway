/** 侧聊线程标题的本地化前缀；旧中文前缀仍需兼容展示与重命名。 */
export const THREAD_TITLE_PREFIX = {
  zh: "[侧聊]",
  en: "[ByTheWay]",
} as const;

const THREAD_TITLE_PREFIX_RE = /^\[(?:侧聊(?:·Build)?|ByTheWay(?:·Build)?)\]\s*/;

export function stripThreadTitlePrefix(title: string): string {
  return title.replace(THREAD_TITLE_PREFIX_RE, "");
}
