/** 客户端请求 id：服务端用它去重，避免重试创建重复线程。 */
export function newRequestId(): string {
  return `skreq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
