# 联机插件更新软件

支持 TMP、HMP 和 TLMP 的本地联机插件更新软件。

软件内置 TMP、HMP 和 TLMP 三个更新源。TMP 使用 `https://tmplistoss.bgydook.cn/api/tmp/files`，HMP 使用 `https://hmplistoss.bgydook.cn/api/hmp/files`。切换到 HMP 后选择 HaulMP 文件目录，软件会按清单中的相对路径写入 `.hmpk` 等文件，并使用 SHA-256 校验。

桌面版切换到 HMP 后会自动检测 `%LOCALAPPDATA%\HaulMP`，也就是 `C:\Users\<用户名>\AppData\Local\HaulMP`。

TLMP 清单地址为 `https://tlmplistoss.bgydook.cn/api/tlmp/files`。桌面版切换到“TLMP（TrucklineMP）”后自动检测 `%PROGRAMDATA%\TrucklineMP`，并检查 `%LOCALAPPDATA%\TrucklineMP`。目录中存在插件 DLL 或 `data/ui` 时识别为已安装，也可手动选择安装目录。清单中的 `/TrucklineMP/` 前缀在写入本地时移除，下载地址保持清单原值，使用 MD5 校验。

公开 API 文档：<https://tmplistoss.bgydook.cn/docs/>、<https://hmplistoss.bgydook.cn/docs/>。项目内的接口说明见 [API.md](API.md)。

## 功能

- 拉取远端文件清单并按系统、欧卡、美卡筛选
- 比较本地文件大小与校验值，TMP 使用 MD5，HMP 使用 SHA-256
- 流式下载，显示当前文件、总进度、下载速度、剩余时间和校验/安装阶段
- 网络中断、服务端限流或校验失败时自动重试两次；失败文件可一键重试
- 下载中断后保留 `.part` 临时文件，支持断点续传；桌面版支持暂停和继续
- 支持强制修复模式，重新下载并校验清单中的全部文件
- 下载后强制校验，TMP 使用 MD5，HMP 使用 SHA-256
- 用临时文件安装，并在覆盖前保留最近三次可恢复的本地备份
- 关于界面提供备份回滚、旧备份清理和 TMP API 网络诊断
- 本地目录授权与校验值指纹缓存，减少重复计算
- 支持批量更新、取消、单文件重试和错误提示
- 桌面版自动读取 TruckersMP 的 `launcher-options.json`，启动时自动扫描
- 每 5 分钟自动重新检测客户端目录和文件差异，可随时关闭
- 可驻留系统托盘继续检测；新更新或后台更新结果通过系统通知提醒
- 导出包含版本、文件状态、错误和本次操作记录的 JSON 诊断日志
- 关于界面显示作者、GitHub/CNB 仓库，并从 CNB Release 检查和安装软件更新
- 软件安装包支持断点续传，并在存在 `.sha256` 附件时完成 SHA-256 完整性校验
- 浅色 / 深色主题切换，首次启动跟随系统并记住用户选择
- 保留仪表盘布局，目录卡片集中显示连接、检查和更新状态
- 按待更新、已是最新、检查异常筛选，待处理文件优先显示
- 每次检测后，有待更新文件时仅显示待更新项；全部最新时自动显示完整清单，也可手动切换筛选
- 文件详情显示大小、MD5、清单更新时间和完整失败原因
- “智能更新”处理全部待更新文件，“更新所选”仅处理勾选文件
- 更新结束后重新检查，保留失败原因并支持重试；自动检查期间刷新远端清单

## 运行

Windows 桌面版（推荐）：

```powershell
npm install
npm run desktop:dev
```

桌面版启动后会自动读取：

```text
%APPDATA%\TruckersMP\launcher-options.json
%LOCALAPPDATA%\TruckersMP\launcher-options.json
```

工具从其中的 `installPath` 定位 TruckersMP 的 `installation` 目录，并自动比较文件大小与 MD5。自动检测不会静默覆盖文件，实际更新前仍会显示确认窗口。

仅运行浏览器版本：

```powershell
npm install
npm run dev
```

打开终端输出的本地地址，建议使用最新版 Chrome 或 Edge。首次使用时选择一个可读写的 TMP 客户端目录，工具会在本地完成扫描和写入，不会上传客户端文件。

生产构建：

```powershell
npm run build
npm run preview
```

构建 Windows 安装包：

```powershell
npm run desktop:build
```

安装包输出到 `release/`。

## GitHub 同步到 CNB

项目使用一个 GitHub Actions 工作流 `.github/workflows/release-cnb.yml`，名称为 `Sync, build and publish to GitHub and CNB`：

- 每次推送分支时，将同名分支同步到 CNB。
- 推送默认分支时，如果 `package.json` 中的版本尚无对应标签，自动创建 `vX.Y.Z` 标签，然后在同一次运行中构建 Windows 安装包、发布 GitHub Release 和 CNB Release 附件，无需另行推送标签。
- 已有版本标签指向较早提交时，只同步代码，并在运行摘要中提示先提升版本号；不会把已有版本标签移动到新提交。
- 版本号统一读取 `package.json`，标签自动生成为 `v版本号`，无需在 Actions 中填写版本。直接推送对应标签也支持构建发布。

首次使用时，在 GitHub 仓库的 **Settings → Secrets and variables → Actions** 中配置：

| 名称 | 类型 | 内容 |
| --- | --- | --- |
| `CNB_USERNAME` | Secret | CNB 用户名 |
| `CNB_TOKEN` | Secret | CNB 个人访问令牌，需要仓库写入权限 |
| `CNB_REPO_SLUG` | Repository variable | CNB 仓库路径，例如 `你的组织/tmp-file-mirror` |

CNB 仓库需要提前创建，并确保这个令牌可以推送代码和创建/上传 Release 附件。GitHub 和 CNB 的默认分支名称建议保持一致。令牌只放在 GitHub Actions Secret 中，不要写入工作流文件。

发布新版本的流程：

```powershell
# 用 npm version 同时更新 package.json 和 package-lock.json；前端、桌面程序和烟测会自动读取它
npm version 1.3.8 --no-git-tag-version
git add package.json package-lock.json
git commit -m "release: v1.3.8"
git push origin master
```

如果你的 GitHub 默认分支是 `main`，把上面的 `master` 换成 `main`。之后每次修改版本号并推送代码，即可自动同步、创建标签、构建和发布。所有任务都检出本次推送的同一提交，并直接读取其中的 `package.json`，无需跨任务传递版本号，也不依赖标签推送再触发另一条工作流。

如果构建或发布失败，在对应运行中选择 **Re-run failed jobs** 即可重试。手动选择 **Run workflow** 时无需填写版本号；新版本选择默认分支，重试旧版本可选择对应标签。重试会复用已有 Release，并重新上传安装包与校验文件。

桌面版启动后会静默检查 CNB Release。发现新版本时，在“关于与使用说明”中点击“安装”即可下载 CNB 安装包并启动安装程序。安装程序启动后应用会退出，软件更新需要重启完成；文件更新和软件更新使用不同的流程。

应用图标为橙色卡车与更新箭头，包含 SVG 源文件、512 px PNG，以及 16–256 px 共 10 个尺寸的 ICO，位于 `public/app-icon.*`。Windows 程序、安装包和浏览器均已接入。修改 SVG 后可用 `npm run build:icons` 重新生成（需要 Chrome / Edge，或设置 `CHROME_PATH`）。

默认使用国内镜像下载 electron-builder 的 Windows 打包工具；如需切换镜像，可设置 `ELECTRON_BUILDER_BINARIES_MIRROR` 环境变量。

在开发服务器运行期间，可执行真实下载校验和界面扫描测试：

```powershell
npm run smoke:download
npm run smoke:ui
npm run smoke:native
npm run smoke:theme
npm run smoke:dashboard
```

测试使用隔离的临时目录和浏览器临时文件系统，不会读写真实客户端目录。`smoke:native` 覆盖自动路径检测、本地差异扫描、下载、MD5 校验、备份恢复、强制修复和覆盖写入。

`smoke:dashboard` 使用模拟桌面桥和固定清单，覆盖筛选、文件详情、两种批量操作、取消、失败保留、定时刷新和窄窗口布局。

## 更新前

建议先退出欧卡 2 或美卡，避免 Windows 文件锁导致覆盖失败。TruckersMP 启动器可以保持打开。所有下载地址都会带上 `v={md5}` 参数，并在替换原文件前完成 MD5 校验。

桌面版在更新前会检查欧卡 2 和美卡进程是否仍在运行；TruckersMP 启动器可以保持打开。

## 浏览器支持

独立桌面版没有浏览器目录限制。浏览器备用模式依赖 File System Access API，因此需使用 Chromium 内核浏览器，并通过 `localhost` 或 HTTPS 访问。

## 发布版加固

- 渲染层、主进程和 preload 在打包前执行字符串编码、控制流变换、死代码注入、标识符重命名等混淆
- 关闭 source map、调试控制台输出和打包版 DevTools 快捷键
- 启用 Electron fuses，禁用 `ELECTRON_RUN_AS_NODE`、`NODE_OPTIONS` 和 Node 调试参数
- 启用 ASAR 完整性校验，并限制只能从 `app.asar` 加载应用代码
- IPC 仅接受当前应用主页面发起的调用
- 扫描和更新只允许使用自动检测或系统文件选择器确认过的 TruckersMP 目录
- API 地址固定，阻止清单和下载请求重定向到其他域名
- CSP 与网络白名单限制渲染层访问外部地址

这些措施能显著提高静态分析和运行时篡改成本，但客户端代码无法做到绝对不可逆向。正式对外分发时仍应使用可信的 Windows 代码签名证书，避免安装包被替换或冒名发布。
