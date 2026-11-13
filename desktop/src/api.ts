// Joplin 3.x 插件沙箱只注入全局 joplin 对象，require("api") 会抛 Cannot find module；
// 枚举值与 @joplin/lib/services/plugins/api/types.ts 的 SettingItemType 一致。
declare const joplin: any;

export const SettingItemType = { Int: 1, String: 2, Bool: 3, Array: 4, Object: 5, Button: 6 } as const;

export default joplin;