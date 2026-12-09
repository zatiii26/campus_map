/**
 * 兼容入口。
 *
 * 页面与 main.tsx 仍从 `store/AppStore` 引入，但实现已切换到
 * `AppStore.adapter.tsx` —— 由 DataLayer（src/services/core.ts）驱动，
 * 使用统一契约与 v3 持久化。
 *
 * 回滚：`git checkout <merge 提交> -- src/store/AppStore.tsx`
 */
export { AppProvider, useApp } from './AppStore.adapter'
export type { OperationResult, StatusChangeInput } from './AppStore.adapter'
