# dsh-skills-manager · 技能管理面板

在 DSH 左侧栏加一个「技能管理」入口，把**所有**技能摊开：看得见哪些开着、哪些关着，点一下就能切换，点标题能看 SKILL.md 原文。

## 它管哪些技能

DSH 的技能来自两条链路，面板把两边合并成一份列表：

| 来源 | 例子 | 开关方式 |
| --- | --- | --- |
| 磁盘技能（`$DSH_HOME/skills`） | 你自己写的 `bid-content-writer`、`office` 等 | 目录在 `skills/` ↔ `skills-off/` 之间搬移，和 DSH 原生停用语义一致 |
| 插件/预设提供（`bundled` / `runtime`） | `wechat-writer`、`dsh-doc`、钉钉系列 | 无法搬出磁盘，改为写入屏蔽名单，由 `tools.guard` 拦截 `skill` 工具加载 |

行尾按钮含义：

- **已启用 / 已停用**：磁盘技能，真实搬目录；下一条消息起生效（技能目录按需重扫）。
- **可加载 / 已屏蔽**：插件提供的只读技能（标 `只读`），屏蔽后模型调用 `skill` 工具加载会被守卫拦下，返回拒绝理由。

点击任意一行打开预览，正文优先取 `skills.get(name)`，拿不到就直接读 `SKILL.md`。

## 界面

- 顶部：总数 / 启用 / 停用，以及全局技能根目录。
- 工具栏：搜索（名称 / 描述 / 来源）、筛选（全部 / 已启用 / 已停用 / 插件提供）、刷新。
- 列表：每行显示名称、来源徽标（用户 / 项目 / 插件 / 运行时 / 自定义）、描述、大小、所在侧（`skills/` 或 `skills-off/`）。
- 底部：启用目录与停用目录的绝对路径，便于核对。

## 实现

```
dsh-skills-manager/
├── package.json          # dsh.bundle.patch + dsh.client（platform: web）
├── cordis.patch.yml      # 插入 skills-manager 插件
├── src/host.js           # POST /dsh-skills/api：status / setEnabled / read
└── client/client.js      # main 面板 + sidebar.panellist 图标
```

Host 侧：

- `ctx.get('webServer').register({ kind: 'exact', path: '/dsh-skills/api', handler })`；只接受来自 loopback 或同源 Origin 的 POST。
- 列表数据 = 磁盘扫描（解析 `SKILL.md` frontmatter 的 `name` / `description` / `whenToUse`）+ `ctx.get('skills').list()`，按 kebab 名合并。
- 开关：磁盘技能 `fs.rename`（跨卷回退 `cp` + `rm`），重名自动加后缀；非磁盘技能写 `$DSH_HOME/skills-manager.json`。
- 守卫：`ctx.get('tools').guard(exec => ...)`，命中屏蔽名单的 `skill` 调用返回 `{ reason }`。

Client 侧：`slots.register({ name: 'sidebar.panellist', id: 'skills-manager', order: 23, label: () => '技能管理' })` 放图标，`slots.register({ name: 'main', key: 'skills-manager' })` 放面板；所有读写走同源 `fetch('/dsh-skills/api')`。

## 安装（desktop profile）

```powershell
# 1) 链接进 profile
cmd /c mklink /J "$env:DSH_PROFILE_DIR\node_modules\dsh-skills-manager" "D:\HBuilderProjects\DSH\dsh-skills-manager"
# 2) profile package.json：dependencies 加 link 依赖，dsh.profile.bundles 里加 "dsh-skills-manager"
# 3) 刷新 GUI 页面；图标没出现就重启 DSH
```

## 注意

- `skills-off` 目录本身是惯例做法，DSH 不会扫描它，所以停用的技能不会进系统提示词。
- 屏蔽名单只拦「模型主动加载」，不影响已经写在提示词里的技能目录条目；真想让它从目录里消失，得用磁盘技能那一套。
