# @xuequ-scope/dsh-plugin

DSH 平台适配层：左侧边栏"学区房"页面 + `school_district` Agent tool。

- `lib/index.js`（Host）：只读快照路由 `/api/dsh-school-district/snapshot`；按文件 mtime 自动重读
- `lib/client.js`（Client）：页面与侧边栏入口，评分调用 `@xuequ-scope/core`
- `data/snapshot.json`：由数据管道同步，不手工编辑

安装：`plugin_manager` 装本地目录，或在 **Plugins** 页添加本地目录。
本地目录安装是符号链接，改文件后对行执行 `set_plugin enabled: true` 重载。
