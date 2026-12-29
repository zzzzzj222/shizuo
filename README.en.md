# Shizuo · 拾作

[简体中文](README.md) · [Build](#build) · [Local data](#local-data) · [Tests](#tests)

**Find an old Codex output by its cover, compare two versions, and bring the original files into your next task on Windows or macOS.**

Shizuo groups the contents of each task’s `outputs` folder into a single entry. Search by filename, conversation title, page title, date or note. You can also point it at an ordinary folder without a Codex installation.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/library-dark.png">
  <img src="docs/images/library.png" alt="Shizuo’s library showing a poster, trail map, album cover, model and interactive web page">
</picture>

*The screenshots use fictional artwork and file metadata. The interface uses Simplified Chinese and follows the system appearance.*

## Download and install

Version 2.2.0 shares one interface, file catalog, reference tracker and local storage model across Windows and macOS. You can use a regular folder without Codex. The app runs without Node.js, a server or an API key.

Open [Desktop builds](https://github.com/zzzzzj222/shizuo/actions/workflows/desktop.yml), sign in and choose the latest successful run on `main`. Download the matching archive under **Artifacts** and unpack the outer ZIP. Build artifacts are retained for 30 days.

| Platform | Artifact | Installation |
|:--|:--|:--|
| Windows 10 / 11 x64 | `Shizuo-Windows-x64` | Run `*-Setup.exe` for a per-user installation, select the MSI for managed installation, or extract the inner Windows ZIP and start `shizuo.exe`. Choose one. |
| Apple silicon, macOS 14+ | `Shizuo-macOS-arm64` | Unpack the inner Mac ZIP. Move `拾作.app` to Applications. Allow Documents access when prompted. |

Windows installers can download the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if it is missing. Portable use requires WebView2 on the computer. File scanning and text recognition run locally. The Windows packages are unsigned. The Mac app has an ad hoc signature and no Apple notarization. Check the source and the included `SHA256SUMS.txt` before installation.

Quit the previous app before upgrading. The Mac version opens existing 1.2 and 2.0 profiles in place. Each machine keeps its own local records, including the portable Windows version. Use [offline plans](#move-a-plan-between-computers) to move work between devices.

<details>
<summary>Windows layout</summary>

![Windows library with Ctrl F shortcut](docs/images/windows.png)

*Chromium rendering of the Windows client area using fictional fixtures. The OS title bar is outside the screenshot.*

</details>

## Build

Install Node.js 22, stable Rust, and the [platform prerequisites for Tauri 2](https://v2.tauri.app/start/prerequisites/). On Windows, use x64 MSVC, Visual Studio C++ desktop tools, Windows SDK and WebView2. On Apple silicon, install Xcode Command Line Tools with Swift.

```sh
git clone https://github.com/zzzzzj222/shizuo.git
cd shizuo
npm ci --ignore-scripts
npm run build -- --ci -- --locked
```

See `src-tauri/target/release/bundle/` for the Mac application under `macos/` and Windows installers under `nsis/` and `msi/`. With Python 3, use `python scripts/pack.py` (`python3` on Mac) to prepare the archives and checksums in `dist/`. Use `npm run dev` during development.

The [desktop workflow](.github/workflows/desktop.yml) builds on native hosts. Windows is required for MSI. Maintainers with llvm-mingw, the Rust `x86_64-pc-windows-gnullvm` target and NSIS can use `npm run build:windows-cross` for an additional NSIS build. See the [Tauri installer documentation](https://v2.tauri.app/distribute/windows-installer/). The original `src/build.sh` is retained for the legacy Mac host.

On Windows use `Ctrl` in place of `⌘` in the instructions below. Press `Ctrl ,` or `⌘ ,` to select a folder.

## Pick up a previous design

1. Press `⌘ F` to search. Combine terms with spaces. Click the count on a cover to browse just that task. Use the arrow keys to move between files and Space for a static preview on Windows or Quick Look on macOS.
2. Click **选择文件** or **多选**. Ctrl-click on Windows or Command-click on Mac to select individual files or Shift-click a range. Changing the query keeps your picks. The bottom bar counts hidden selections.
3. With two compatible files selected, click **对比画面** to drag the divider or **并排** to see both in full. Reference numbers follow their files when you swap sides. Matching filenames include a source label. The prompt order remains unchanged.
4. Click **加入续作台**, then press `⌘ J`. Use the arrows on each row to change the order. Describe your changes, review **查看完整指令** and click **复制续作指令**. Paste the result into a local Codex conversation.
5. Click **保存方案** to save the ordered references and draft under a name. Reopen it from **已存方案** with the latest notes. Use **撤销** to undo clearing the tray, loading a set or removing a saved set.

| Compare two versions | Reuse the originals |
|:--|:--|
| <img src="docs/images/compare.png" alt="A sailboat poster in two color schemes with a movable divider" width="570"> | <img src="docs/images/desk.png" alt="Reference tray with the two poster files and a revision request" width="365"> |

The generated Chinese prompt includes absolute paths, notes and the requested changes. It asks Codex to keep the originals and save new work separately. If the target conversation cannot access the paths, use **复制文件** to copy the actual files. Shizuo never sends a message on your behalf.

## Move a plan between computers

1. On the first machine, save your draft as a plan. Open **续作台 → 已存方案**, select **导出** next to a plan and choose a new `.shizuo` filename.
2. Transfer the plan and the original files separately. On the other machine, open a library containing the originals and click **导入方案** in the same panel.
3. Review the local paths. Unique filename matches appear as suggestions. For duplicate, missing or renamed files, use **选择原件** or **更换**. Each numbered slot needs a different local file.
4. Click **确认关联并保存** to add a new plan. The active tray stays intact. Open the saved plan when ready and check the new local paths in the prompt.

<img src="docs/images/transfer.png" alt="Reviewing local matches on Windows before saving a plan" width="470">

Plans are plain text. They contain the plan title, instructions, ordered filenames and optional notes. Notes require explicit opt-in on both export and import. Existing notes take precedence. Shizuo does not automatically attach absolute paths, machine identifiers, originals or recognized text. Check any sensitive details you typed. Import only trusted plans. The limit is 4 MiB and 10,000 slots. Exports require a new file. There are no automatic uploads or cloud synchronization.

## Resume and verify

On the home screen, **继续上次工作** restores the tray or the most recently viewed file. Press `⌘ J` to open the tray directly. A comparison needs two previewable files still on disk. Shizuo stores no historical copies.

| Situation | What to do |
|:--|:--|
| An original moved or changed | Review the marked row. Unique local renames are reconnected automatically. Confirm with **已核对**. |
| A directory cannot be read | Check access and drive connectivity, then click **重试**. Automatic relinking pauses until the library is readable. |
| A favorite is unavailable | Use **核对收藏** to locate it or review a replacement. Removing a favorite preserves notes and other references. |
| A file is missing | Its numbered slot stays in place. Click **重新定位** to reconnect it or remove the slot. **仅复制可用文件** explicitly copies the remaining files. |
| A different file occupies the old path | Choose between the moved original and the current file. Notes, favorites and saved sets follow your choice. |
| Reference numbers changed | Review the old and new positions, edit your instructions and click **确认新顺序**. Shizuo leaves your text intact. |
| Saving failed | **复制文字** copies pending edits. Resolve disk space or permission issues, then click **重试**. |

![The tray highlights an updated poster and a renamed reference](docs/images/recovery.png)

**新建空白续作** clears the files and draft together. **只移除文件** keeps the editable text. To carry a draft and file slots into another library, explicitly choose **带入** and relink missing files within the new source.

Clearing the draft after reordering restores the default prompt. Unresolved references still block copying the full prompt. **最近查看 → 清空记录** clears every recent item in this library, including unavailable files and those outside the current scope. Other libraries, notes, favorites and plans are preserved.

File and prompt copies recheck local file metadata. When a source changes after a scan, the copy stops and the clipboard keeps its previous contents. Recheck the originals before retrying. Files can still change after you copy a path.

## Local data

- **Library.** The default layout is `Codex/YYYY-MM-DD/<task>/outputs/` under the system Documents folder. Shizuo lists each output directory’s direct children and expands one additional level of image/video-only galleries in the default library. A custom folder can show top-level entries, dated task outputs, or both (default). Search by task date or modification date, including `2026-03-22` and `3月22日`. Duplicate filenames show their project or directory. Press `⌘ R` to refresh without losing the current file or the cursor in its note.
- **Updates.** Foreground updates batch file notifications and enumerate affected projects or top-level files. Editing text defers automatic updates. The next check after five minutes triggers a full verification. Structural changes, watcher failures and reconnections can also trigger a full pass. Use `Ctrl R` or `⌘ R` to run one immediately.
- **Controls.** Cover actions stay visible on touch devices. In a focused text preview, use Up and Down to scroll and Left and Right to switch files.
- **Conversation links.** For the default library, the app reads titles from `~/.codex/session_index.jsonl` and the first metadata record of local session logs in `sessions` and `archived_sessions`. It does not parse conversation messages or tool output. **回到原对话** appears only for a unique directory match. Missing metadata or changes in the local Codex format can prevent linking.
- **Previews.** Video previews use a still frame. PDFs show the first page. Web previews extract supported static SVG artwork and omit script-driven elements. Some formats display a file icon. Open only trusted files in external applications.
- **Optional text search.** Click the scan icon or press `⌘ ,` to enable either of two independent options. Both default to off. Empty results explain coverage. Separate document and OCR queues prioritize the open file, visible items and current scope. Filename search stays available. Use **暂停** to pause after the current file, **继续** to resume or **取消读取** to stop while keeping completed results in memory. Document search uses the first 64 KiB of local UTF-8 Markdown, TXT and CSV files. The other option uses Vision on Mac and Windows Chinese OCR with an offline bilingual Tesseract fallback on Windows. It recognizes Chinese and English in images and extracts selectable text from the first four PDF pages, up to 96 MiB per input. Each index holds up to 8,388,608 UTF-16 code units in memory. Disabling the corresponding option or quitting clears it. Search results flag incomplete coverage. **补搜当前范围** checks remaining files for the current query within the same per-file limits. Failed reads can be retried, including those from a supplementary search.
- **Storage.** Each library has an atomic JSON file under `~/Library/Application Support/local.shizuo.mac/Libraries/` on Mac or `%LOCALAPPDATA%\local.shizuo.desktop\Libraries\` on Windows with a limit of 32 MiB. It includes favorites, recent items, notes, covers, drafts, named sets, settings, and referenced filenames, identifiers, sizes and timestamps. **资料库设置** shows the size of the current profile and its largest category. Keep backups private. If an external change stops a save, copy pending text and reopen the app to review the restored record. Input is coalesced and flushed before switching, copying and normal quit.

**Upgrading from 1.0 or 1.1.** The first library opened inherits the previously shared records. The old `local.shizuo.mac` preferences remain untouched. Other libraries start with separate empty records. Scan the original directory once before moving files. Automatic relinking excludes copies, cross-volume moves, hard links, folders and entries without unique local identities. Editors that save by replacing files may trigger a review prompt.

Shizuo does not move, overwrite or upload originals. The scanner skips hidden items, symlinks, Windows reparse points (including junctions and some cloud placeholders), app bundles and certain sensitive filenames. Name-based filtering cannot detect all confidential data. Check copied file paths and notes before sharing anything from the system clipboard.

## Tests

From a working checkout with the root dependencies installed, run the following commands.

```sh
npm test
npm run smoke
npm --prefix Tests ci
npm --prefix Tests run browsers
npm run test:ui
npm --prefix Tests run benchmark
cargo test --release --locked --manifest-path src-tauri/Cargo.toml benchmark_live_updates -- --ignored --nocapture
```

The native tests use synthetic files. The smoke build needs a graphical session. It launches a real WebView three times with a temporary home, checks draft clearing after reordering, verifies the last edit on exit and follows a rename. Mac tests include an original Swift 1.2 profile and a private pasteboard. Windows system clipboard and installer tests run only on disposable GitHub-hosted machines. For the legacy Mac host run `bash Tests/run.sh` and `bash Tests/app.sh`.

The UI suite exercises WebKit and Chromium, including Windows paths, keyboard controls, layout and offline OCR. The benchmark reports the median of seven runs with 2,000 synthetic files and measures JavaScript through layout. The separate `benchmark_live_updates` test uses real filesystem notifications on 2,000 and 10,000 temporary files. It reports 30 samples after two warm-ups for each size, including the unchanged check, notification latency, native update time and response size.

Start with [the desktop host](src-tauri/src/main.rs), [shared indexer](src-tauri/src/catalog.rs), [native adapters](src-tauri/src/native), [shared UI](src/UI) and [design notes](DESIGN.md). Opening the HTML file directly will not provide the native file APIs.

When reporting a bug, include your OS version, file type and reproducible steps. Remove private paths, conversation IDs and personal artwork.

## License

[MIT](LICENSE) · [Third-party components](THIRD_PARTY.md). Shizuo is an independent project and is not affiliated with OpenAI.
