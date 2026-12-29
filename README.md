# 拾作 · Shizuo

[English](README.en.md) · [下载与安装](#下载与安装) · [从源码构建](#从源码构建) · [数据与隐私](#数据与隐私) · [开发与测试](#开发与测试)

**拾作把散落在不同 Codex 对话里的文件，整理成可以搜索、对比和继续修改的本地作品库。** 支持 Windows 和 macOS。

还记得那张海报上的帆船，却忘了文件名和对话标题？从封面找到它，把日落版和蓝调版放在一起，拖动分隔线看差异，再带着两份原稿回到 Codex。下次想继续改，打开保存的方案就能找回文件顺序和修改要求。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/library-dark.png">
  <img src="docs/images/library.png" alt="拾作的作品库按任务展示海报、地图、专辑封面、模型和交互网页">
</picture>

*截图来自拾作界面，使用虚构的演示作品。打开应用后看到的是你选择的本地文件。*

## 下载与安装

**2.0 版** 在 Windows 和 Mac 上共用一套作品库、搜索、对比和续作功能。简体中文界面跟随系统外观。日常使用无需安装 Node.js、Rust，也无需配 API 密钥。普通文件夹同样能用。

[打开 GitHub 的桌面构建](https://github.com/zzzzzj222/shizuo/actions/workflows/desktop.yml)，选择 `main` 上最近一次成功的运行。登录 GitHub 后，在页面下方的 **Artifacts** 下载对应压缩包。先解开外层压缩包，再从中选择一种安装方式。构建产物保留 30 天，过期后可以从源码构建。

| 系统 | 下载包 | 使用方法 |
|:--|:--|:--|
| Windows 10 / 11，x64 | `Shizuo-Windows-x64` | 推荐双击 `*-Setup.exe` 安装到当前用户。需要 MSI 的环境选 `*.msi`。免安装版解压内部的 `*-Windows-x64.zip`，运行 `shizuo.exe`。三种方式选一种即可。 |
| macOS 14 及以上，Apple 芯片 | `Shizuo-macOS-arm64` | 解压内部的 `*-macOS-arm64.zip`，将「拾作.app」拖到「应用程序」。按系统提示授权访问文稿。 |

Windows 使用 WebView2。安装器在缺少运行时时会联网下载，免安装版需要已有 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。文件扫描与文字识别均在本机完成。Windows 安装包未做发布者签名，Mac 包为本地临时签名，未做 Apple 公证。请确认来源并核对包内的 `SHA256SUMS.txt`。若设备要求受信任的发布者，请按所在组织的安装流程处理。

从 Mac 1.2 升级时先退出旧版，保留原件所在目录和本地记录，再打开 2.0。**两台电脑的记录分别保存在本机**。跨平台支持不包含云同步，免安装版也会在当前 Windows 用户目录保存记录。

首次启动时，默认资料库在系统「文档」或「文稿」下的 `Codex` 文件夹。找不到作品时，点左下角「资料库设置」→「选择文件夹」，选择图片、文档所在的目录。Windows 使用 `Ctrl`，Mac 使用 `⌘`。

<details>
<summary>查看 Windows 布局示例</summary>

![Windows 界面示例，顶部搜索栏带有 Ctrl F 快捷键](docs/images/windows.png)

*在 Chromium 中用虚构数据渲染的 Windows 客户区，未包含系统标题栏。*

</details>

## 用两份旧稿开始新任务

1. **找回作品。** 按 `Ctrl F` 或 `⌘ F` 搜索标题、文件名、日期或备注。多个词用空格隔开。点封面左下角的数量展开同组文件，可以在组内搜索。按 `Esc` 返回。
2. **挑出两版。** 点「选择文件」或「多选」，再点选文件。也可以按住 `Ctrl` 或 `⌘` 点选，按住 `Shift` 连选。换搜索词后会保留已选文件，底栏会提示有几份暂时看不见。
3. **对比画面。** 选中两份有静态预览的文件，点「对比画面」。拖动分隔线检查同一位置的差异，或切到「并排」查看完整构图。交换左右画面不会改变引用顺序。
4. **写清改动。** 点「加入续作台」，按 `Ctrl J` 或 `⌘ J` 打开。用每行的上下箭头调整顺序，再写下“保留第 1 份的构图，参考第 2 份的蓝色海面”。展开「查看完整指令」核对路径和备注，点「复制续作指令」粘贴到本机 Codex。
5. **下次接着做。** 点「保存方案」并命名。以后从「已存方案」打开，恢复文件顺序和修改要求，使用最新备注。清空参考文件、切换方案或移除方案后，可用界面上的「撤销」恢复上一步。

| 两个版本放在一起看 | 选好文件，再写修改要求 |
|:--|:--|
| <img src="docs/images/compare.png" alt="同一张海报的日落和蓝调配色，分隔线在帆船中间" width="570"> | <img src="docs/images/desk.png" alt="续作台里有两份原文件、修改要求和复制按钮" width="365"> |

**复制指令和复制文件有什么区别？** 指令包含原文件的绝对路径、备注和修改要求，并请 Codex 把新版本另存到当前任务的 `outputs` 目录。指令里没有文件本体。若目标会话不能读取这些路径，请用「复制文件」把原件粘贴到目标位置。拾作不会替你发送消息。

## 继续上次工作

重开拾作或切回资料库时，在「全部作品」顶部点「继续上次工作」。它会打开上次的续作台，若没有草稿或参考文件，则回到最近查看的作品。按 `Ctrl J` 或 `⌘ J` 可随时打开续作台。

| 你看到的提示 | 如何处理 |
|:--|:--|
| 已更新、已移动 | 检查标记的文件。能唯一定位的同库改名会自动跟随。点「已核对」清除提示。 |
| 同组有新稿 | 点「对比新稿」并排或滑动查看。需要两份仍在磁盘上的可预览文件。 |
| 找不到原件 | 原编号会保留。点「重新定位」查找本库文件，或移除缺件。仅需原件时可点「仅复制可用文件」。 |
| 同名文件已被替换 | 核对旧原件和当前位置的文件。确定后，收藏、备注和已存方案的关联一起更新。 |
| 请核对修改要求中的编号 | 逐行核对旧编号和新编号，修改文字后点「确认新顺序」。拾作不会替你改写要求。 |
| 未保存 | 先点「复制文字」留存草稿或备注，再检查可用空间和写入权限，点「重试」。 |

![续作台标出已更新和已移动的文件，保留引用顺序和修改要求](docs/images/recovery.png)

「新建空白续作」同时清空文件和要求。「只移除文件」会保留可编辑的文字。切换资料库后，只有主动点「带入」才会把上一库的要求和引用带进来，缺件须在新库重新定位。上述操作可即时撤销。

**复制前会重新核对原件。** 若文件自上次扫描后被移走、改写或替换，复制会停止，保留原剪贴板。重新核对后再复制。拾作保存引用和版本信息，无法重建已被覆盖或删除的内容。复制后原件仍可能发生变化。

## 资料库怎么组织

Windows 从系统文档文件夹中的 `Codex` 开始，Mac 从 `~/Documents/Codex` 开始。一个任务对应一组作品。

```text
~/Documents/Codex/
└── 2026-06-28/
    └── island-poster/
        └── outputs/
            ├── 日落航线.png
            ├── 蓝调航线.png
            └── 设计笔记.md
```

- 默认资料库读取各个 `outputs` 的直接子项，另展开一层只含图片和视频的图集。自选文件夹默认同时显示顶层项目和任务输出，可在「资料库设置」切换为仅看其中一种。不会递归遍历整个工程。
- 同名文件会显示项目或目录。支持按任务日期和修改日期搜索，例如 `2026-03-22` 或 `3月22日`。打开作品时有新版本加入，刷新后底部列表会更新，并保留当前文件和备注编辑位置。
- 点心形收藏单个文件，也可以写备注、换作品封面，或在资源管理器、访达中显示原件。文件位置发生变化后，按 `Ctrl R` 或 `⌘ R` 刷新。
- 在原对话能与任务目录唯一匹配时，详情提供「回到原对话」。旧会话缺少元数据、存在多个匹配或 Codex 本机格式变化时，仍可浏览文件。
- 视频使用代表帧，PDF 使用首页，网页仅尝试生成静态 SVG 封面。部分工程文件只显示格式图标。选中后按空格，Mac 调用系统「快速查看」，Windows 打开应用内的静态图片、PDF 首页或文本预览。视频和特殊格式的缩略图取决于系统解码能力。

## 数据与隐私

| 功能 | 读取或保存的内容 |
|:--|:--|
| 索引与预览 | 在本机读取选定目录的文件信息和预览所需内容。拾作不移动、覆盖或上传原文件。 |
| 原对话关联 | 只在默认资料库使用 `~/.codex/session_index.jsonl` 的标题，以及 `sessions` 和 `archived_sessions` 下日志首行的会话元数据。不会解析聊天正文和工具输出。 |
| 文档正文 | 默认关闭。仅处理本机 UTF-8 编码的 Markdown、TXT 和 CSV，每份最多读取开头 64 KiB。代码不参与后台正文检索。 |
| 图片与 PDF 文字 | 默认关闭。Mac 使用 Vision，Windows 优先使用系统中文识别组件，缺少组件或未读出文字时使用随包提供的离线中英文模型。PDF 仅读取前四页可复制的文本。单文件上限为 96 MiB。 |
| 本地记录 | 每个资料库单独保存收藏、最近查看、封面、备注、草稿、方案、索引开关及引用文件的名称、标识、大小与时间。不会保存原件和正文索引。 |

点搜索框里的扫描图标或按 `Ctrl ,` / `⌘ ,` 可分别开启两种内容搜索。结果只保留在内存中，关闭对应开关或退出应用后释放。每种索引最多保留约 838 万个 UTF-16 单元，达到上限时结果页会显示覆盖范围。点「补搜当前范围」可继续查找未纳入索引的文件，仅临时保留当前查询的命中摘要。遇到读取失败可重试，补搜时也可以单独重试失败项。补搜仍遵守单文件的格式、大小和页数限制。

**本地保存与升级。** Mac 的记录在 `~/Library/Application Support/local.shizuo.mac/`，Windows 在 `%LOCALAPPDATA%\local.shizuo.desktop\`。`selection.json` 保存选中的目录，`Libraries` 下每个库独立使用一份 JSON 文件，原子写入，每份上限为 32 MiB。打开「资料库设置」可查看已用容量和占用最多的记录类型。连续输入会合并保存，切库、复制和正常退出时会等待最后一次写入。若运行期间记录被外部改动，拾作会暂停写入。请先复制未保存的文字，再重开资料库核对。备份时请保管好此目录，它可能包含项目名、备注和修改要求。

Mac 1.2 的分库记录可直接沿用。从 1.0 或 1.1 升级时，旧版共用的记录由首次打开的资料库接收，旧的 `local.shizuo.mac` 用户偏好仍保留。其他库默认使用独立的空白记录。先用原目录完成一次扫描，再改名或移动文件。拷贝、跨卷移动、硬链接、目录和没有稳定标识的文件不支持自动跟随。部分编辑器采用替换式保存，遇到核对提示时可选择「改用当前位置的文件」。

拾作会跳过隐藏项、符号链接、Windows 目录联接和其他重解析点、应用包、以「拾作」开头的发行文件和部分名称疑似敏感的文件。部分云盘占位文件可能因此不显示。建议选择本地文件夹。**文件名过滤无法识别所有敏感信息**。复制的路径、备注或文件会进入系统剪贴板，请在分享前检查内容。只用外部应用打开可信的文件。

## 快捷键

| 操作 | Windows | Mac |
|:--|:--|:--|
| 搜索 / 续作台 | `Ctrl F` / `Ctrl J` | `⌘ F` / `⌘ J` |
| 刷新资料库 | `Ctrl R` 或 `F5` | `⌘ R` |
| 资料库设置 / 帮助 | `Ctrl ,` / `Ctrl /` | `⌘ ,` / `⌘ /` |
| 逐份选择 / 连续选择 | `Ctrl` 点选 / `Shift` 点选 | `⌘` 点选 / `Shift` 点选 |
| 全选结果 / 复制所选 | `Ctrl A` / `Ctrl C` | `⌘ A` / `⌘ C` |
| 切换文件、预览、返回 | 方向键、空格、`Esc` | 方向键、空格、`Esc` |

## 从源码构建

安装 Node.js 22、Rust stable 和对应平台的 [Tauri 2 开发依赖](https://v2.tauri.app/start/prerequisites/)。Windows 使用 x64 MSVC 工具链、Visual Studio C++ 桌面开发组件、Windows SDK 和 WebView2。Mac 需要 Apple 芯片、Xcode 命令行工具及 Swift 编译器。首次获取依赖和安装器工具需要联网。

```sh
git clone https://github.com/zzzzzj222/shizuo.git
cd shizuo
npm ci --ignore-scripts
npm run build -- --ci -- --locked
```

生成文件在 `src-tauri/target/release/bundle/`。Mac 位于 `macos/`，Windows 位于 `nsis/` 和 `msi/`。只需 EXE 时可运行 `npm run build -- --ci --bundles nsis -- --locked`。安装 Python 3 后可运行 `python scripts/pack.py`（Mac 上通常用 `python3`）整理原生构建和校验值到 `dist/`。

- 开发时运行 `npm run dev`。打开 HTML 文件无法访问本机文件接口。
- [GitHub Actions](.github/workflows/desktop.yml) 在两个原生系统上测试和构建。Windows 的 MSI 在 Windows 上生成。另有可选的 [NSIS 交叉构建脚本](scripts/cross-windows.cjs)，供已配置 llvm-mingw、Rust `x86_64-pc-windows-gnullvm` 和 NSIS 的 Mac 开发者使用。详见 [Tauri Windows 打包说明](https://v2.tauri.app/distribute/windows-installer/)。
- `src/build.sh` 保留给旧版 Swift 宿主的兼容测试。2.0 使用上面的 npm 命令。

## 开发与测试

```sh
npm test
npm run smoke
npm --prefix Tests ci
npm --prefix Tests run browsers
npm run test:ui
npm --prefix Tests run benchmark
```

`npm test` 检查 Rust 索引、文件身份、分库记录、预览和文本读取。`npm run smoke` 需要图形会话，会用临时主目录和合成作品启动实际 WebView，测试改名恢复、退出保存和重开。Mac 使用旧版 Swift 写入的记录和专用剪贴板。Windows 仅在 GitHub 托管的临时机器上写入测试剪贴板并验证 EXE、MSI 和免安装版。

界面测试使用 WebKit 和 Chromium，另测 Windows 路径、快捷键和离线 OCR。性能脚本使用 2,000 份模拟文件，每项执行 7 次，报告 JavaScript 到布局完成的中位耗时。Mac 还可执行 `bash Tests/run.sh` 和 `bash Tests/app.sh` 复查旧版原生行为。

| 路径 | 职责 |
|:--|:--|
| [src-tauri/src](src-tauri/src) | 桌面生命周期、目录索引、文件核对、分库读写和静态预览 |
| [native/windows.rs](src-tauri/src/native/windows.rs) | 资源管理器、剪贴板、NTFS 文件标识、预览和文字识别 |
| [native/macos.rs](src-tauri/src/native/macos.rs) 与 [Bridge.swift](src-tauri/mac/Bridge.swift) | Mac 系统接口、原生菜单、快速查看、旧记录兼容 |
| [src/UI](src/UI) 与 [DESIGN.md](DESIGN.md) | 两个平台共享的本地界面、交互和设计规范 |
| [scripts/prepare.cjs](scripts/prepare.cjs) | 组装本地界面和 Windows 离线识别资源 |

报告问题时欢迎提供操作系统版本、文件格式和最小复现步骤，请移除私人路径、会话标识和真实作品。

## 许可

[MIT License](LICENSE) · [第三方组件](THIRD_PARTY.md) · 拾作是独立开源项目，与 OpenAI 无隶属关系。
