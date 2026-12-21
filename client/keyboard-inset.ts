/**
 * 面板底部需要让出的高度。
 *
 * iOS 的键盘高度包含底部安全区，而面板底边通常停在安全区上沿，所以要减掉这段宿主间隙。
 * Android 11+ 的 keyboardDidShow 高度已经扣掉系统栏，面板底边也停在安全区上沿，
 * 直接使用键盘高度即可；再减间隙会少抬一个导航栏。
 */
export function resolveKeyboardInset(keyboardHeight: number, hostGap: number): number {
  return Math.max(0, Math.round(keyboardHeight - hostGap));
}

export function resolveKeyboardStyles(platform: string, hasAgentChat: boolean, inset: number) {
  if (inset <= 0) return { root: null, composer: null };
  // Android 的 AgentChat 即使关闭内置输入框，也会随键盘上移。保持列表高度，只移动插件输入框。
  if (platform === "android" && hasAgentChat) {
    return { root: null, composer: { transform: [{ translateY: -inset }] } };
  }
  return { root: { marginBottom: inset }, composer: null };
}
