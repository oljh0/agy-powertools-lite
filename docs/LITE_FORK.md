# Agy Powertools Lite（B1 硬锁裁剪说明）

本仓库为个人维护的 `WhiteBr1ck/agy-powertools` 精简分支（`oljh0/agy-powertools-lite`），采用 **B1 最小侵入硬锁策略**：不破坏原有文件结构，在配置层、宿主 IPC 层、客户端注入层和设置 UI 层做精准硬断路，既消除高危/无关行为，又方便日后通过 `git rebase upstream/main` 跟进上游对 Antigravity 新版本的适配。

---

## 一、保留的核心功能（4 大块）

1. **上下文、速度与双环额度（纯手动刷新）**：输入框旁上下文占用拆解、缓存复用、压缩次数、Orchestrator 分模型进度、速度码表/吞吐折线/TTFT/参考费用，以及 `5 小时 + 周限额` 同心双环指示器。
2. **本地用量看板**：左侧栏 `Powertools` 页面与标题栏快捷浮窗，合并桌面端与 `agy` CLI 本地数据，含 53 周热力图、压缩计价、短间隔缓存异常标红、报错复制、美元/人民币实时汇率与 `万/亿` 单位。
3. **右侧概览增强与未读提醒**：步骤清单解析、3D 粒子球、20 点阵进度条、可折叠账号额度（手动刷新）、单行子智能体统计、窄窗口固定图钉与窗口标题未读计数。
4. **免 TUN 独立代理**：HTTP / SOCKS5 / HTTPS 代理配置、自动检测、连通性测试、强制 HTTP/1.1（`GODEBUG=http2client=0`）与 Windows 直启快捷方式。

---

## 二、保留的低风险功能（全部支持可逆禁用与恢复）

以下功能均可在 **Powertools → 设置** 中随时关闭（立即恢复客户端原生行为）并随时重新开启恢复，不会丢失已保存配置：

| 功能 | 设置键 | 所在设置分类 | 禁用与恢复表现 |
| :--- | :--- | :--- | :--- |
| 原生界面汉化 | `nativeI18n` | 常规与外观 | 关闭立即恢复 Antigravity 原生英文，同时保留 Powertools 自身所选语言；重新开启立即恢复汉化 |
| 本地字体与字重 | `customFontEnabled` | 常规与外观 | 关闭立即恢复客户端默认字体，同时**保留已选字体与字重**；重新开启一键恢复 |
| 紧凑排版 | `compact` | 常规与外观 | 关闭立即移除紧凑样式属性；重新开启立即恢复 |
| 自定义样式 (CSS) | `customCssEnabled` | 常规与外观 | 关闭移除注入样式并保留本地 `custom.css`；重新开启热重载恢复 |
| 全文检索 | `sessionSearch` | 统计与增强 | 关闭恢复原生搜索；重新开启恢复全文检索 |
| 会话分支 | `responseBranch` | 统计与增强 | 关闭移除分支入口；重新开启恢复 |
| 原位消息编辑 | `messageEdit` | 统计与增强 | 关闭取消编辑并**彻底还原原生 `sendUserCascadeMessage`**；重新开启恢复 |
| 文件右键菜单 | `fileContextMenu` | 统计与增强 | 关闭停用右键菜单并拒绝 `file.*` RPC；重新开启恢复 |
| 拖拽文件夹建项目 | `sidebarFolderDrop` | 统计与增强 | 关闭恢复原生拖放；重新开启恢复 |
| 拖入大文件转引用 | `composerFileDrop` | 统计与增强 | 关闭恢复原生拖放；重新开启恢复 >20 MB 自动转原生文件引用 |

---

## 三、B1 硬锁禁用的功能与防护边界

所有硬锁逻辑均带有 `// [lite]` 注释标记，集中在以下极小切口：

1. **多账号切换与耗尽自动切号**：
   - `lib/settings.mjs`：`LITE_LOCKED_SETTINGS` 强制锁死 `multiAccount: false`、`accountSwitcher: false`、`autoSwitchAccount: false`；
   - `lib/native-host.mjs`：启动时不实例化 `createCredentialVault()`，不读写系统凭据管理器；`accounts.*` RPC 全部短路拒绝；
   - `lib/native-panels.js`：隐藏设置页多账号区块。
2. **客户端请求参数改写 Hook（阶段汇报 / 并行检索 / 上下文目标）**：
   - `lib/settings.mjs`：锁死 `stageUpdates: false`、`efficientIO: false`、`contextLimit: 0`；
   - `lib/native-client.js`：永久不 Hook `hookNames.resolve`，永远不修改发往后端的 `CascadeConfig`。
3. **自动允许权限审批**：
   - `lib/settings.mjs` 锁死 `autoAllow: false`；`lib/native-ui.js` 不挂载 `installAutoAllow`；`lib/native-host.mjs` 拒绝 `autoAllow.*` RPC。
4. **外部子智能体 MCP & 高级 AI 功能（思维翻译 / 标题翻译 / 意图预测）**：
   - `mcp_config.json` 清空为 `{"mcpServers": {}}`，不拉起常驻外部 MCP 进程；
   - `lib/native-host.mjs` 短路拒绝 `beta.*`、`external.*`，不启动后台标题重命名器；
   - `lib/native-panels.js` 移除「高级功能」分类页签。
5. **多设备同步**：
   - 锁死 `syncEnabled: false`，拒绝 `sync.*` RPC，隐藏设置区块。
6. **应用内自动检查与热更新（保护本地裁剪不被覆盖）**：
   - 锁死 `autoCheckUpdates: false`、`autoInstallUpdates: false`；
   - `lib/native-host.mjs` 与 `sidecars/inspector/main.mjs` 拒绝 `update.check` / `update.autoCheck` / `update.install`；`lib/native-ui.js` 不启动定时检查；`About` 卡片标注 `Lite B1`。

---

## 四、配额纯手动刷新机制

- `lib/native-ui.js` 中的 `refreshAccount()` 增加了强制 `{ manual: true }` 入口门禁，并移除了 60s 定时轮询、150s 强制轮询、每轮结束自动刷新、切换看板自动刷新与切开关自动刷新；
- 仅在用户主动点击以下按钮时才会调用一次 `retrieveUserQuotaSummary({ forceRefresh: true })`：
  - 输入框双环额度浮窗的「刷新额度」按钮（未拉取时也会显示静音占位图标以便随时点击刷新）；
  - 右侧概览「当前额度」折叠卡片内的「手动刷新额度」按钮；
  - `Powertools → 额度` 页签内的「刷新额度」按钮或顶栏刷新按钮（切在其他页签点击顶栏刷新仅刷新本地 SQLite 看板，不触发配额请求）。

---

## 五、本地安装与后续同步上游方法

### 本地安装（无需管理员权限）

```powershell
Set-Location -LiteralPath 'f:\OpenAI\agy-powertools-lite'
node scripts/install.mjs
```

安装完成后重启 Antigravity 即可生效（卸载可执行 `node scripts/uninstall.mjs`）。

### 验证测试

```powershell
# 运行 Lite 专属硬锁测试 + 全部保留功能测试
npm run test:lite
```

### 后续跟进上游 Antigravity 新版适配

```powershell
Set-Location -LiteralPath 'f:\OpenAI\agy-powertools-lite'
git fetch upstream
git rebase upstream/main
npm run test:lite
git push --force-with-lease origin main
node scripts/install.mjs
```
