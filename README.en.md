# Shizuo · 拾作

[简体中文](README.md) · [Build](#build) · [Local data](#local-data) · [Tests](#tests)

**Find an old Codex output by its cover, compare two versions, and bring the original files into your next task on the same Mac.**

Shizuo groups the contents of each task’s `outputs` folder into a single entry. Search by filename, conversation title, page title, date or note. You can also point it at an ordinary folder without a Codex installation.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/library-dark.png">
  <img src="docs/images/library.png" alt="Shizuo’s library showing a poster, trail map, album cover, model and interactive web page">
</picture>

*The screenshots use fictional artwork and file metadata. The interface uses Simplified Chinese and follows the Mac’s light or dark appearance.*

**Version 1.2** adds **继续上次工作** (Resume last task). Reopen a library to see your last reference set, updates, moved files and unresolved slots. Compare a new version with an existing original in one click. Each library keeps a separate draft and search preferences.

## Build

Requires an **Apple silicon Mac running macOS 14 or later** and Xcode Command Line Tools or Xcode. Tested with Swift 6.4.4. If needed, run `xcode-select --install` first.

```sh
git clone https://github.com/zzzzzj222/shizuo.git
cd shizuo
bash src/build.sh "$PWD/build"
open "$PWD/build/拾作.app"
```

The build script generates the icon, compiles the arm64 app, applies an ad hoc signature and verifies it. It stops if an app of the same name exists in the output directory. Use another destination such as `"$PWD/build-next"` for the next build. You can move the resulting app into Applications.

No API key, Node.js runtime or local server is required to run Shizuo. Allow access to Documents when prompted, or press `⌘ ,` and choose a folder.

## Pick up a previous design

1. Press `⌘ F` to search. Combine terms with spaces. Click the count on a cover to browse just that task. Use the arrow keys to move between files and Space for Quick Look.
2. Click **选择文件** or **多选**. Command-click to select individual files or Shift-click a range. Changing the query keeps your picks. The bottom bar counts hidden selections.
3. With two compatible files selected, click **对比画面** to drag the divider or **并排** to see both in full. Swapping the images leaves the reference order intact.
4. Click **加入续作台**, then press `⌘ J`. Use the arrows on each row to change the order. Describe your changes, review **查看完整指令** and click **复制续作指令**. Paste the result into a local Codex conversation.
5. Click **保存方案** to save the ordered references and draft under a name. Reopen it from **已存方案** with the latest notes. Use **撤销** to undo clearing the tray, loading a set or removing a saved set.

| Compare two versions | Reuse the originals |
|:--|:--|
| <img src="docs/images/compare.png" alt="A sailboat poster in two color schemes with a movable divider" width="570"> | <img src="docs/images/desk.png" alt="Reference tray with the two poster files and a revision request" width="365"> |

The generated Chinese prompt includes absolute paths, notes and the requested changes. It asks Codex to keep the originals and save new work separately. If the target conversation cannot access the paths, use **复制文件** to copy the actual files. Shizuo never sends a message on your behalf.

## Resume and verify

On the home screen, **继续上次工作** restores the tray or the most recently viewed file. Press `⌘ J` to open the tray directly. A comparison needs two previewable files still on disk. Shizuo stores no historical copies.

| Situation | What to do |
|:--|:--|
| An original moved or changed | Review the marked row. Unique local renames are reconnected automatically. Confirm with **已核对**. |
| A file is missing | Its numbered slot stays in place. Click **重新定位** to reconnect it or remove the slot. **仅复制可用文件** explicitly copies the remaining files. |
| A different file occupies the old path | Choose between the moved original and the current file. Notes, favorites and saved sets follow your choice. |
| Reference numbers changed | Review the old and new positions, edit your instructions and click **确认新顺序**. Shizuo leaves your text intact. |
| Saving failed | **复制文字** copies pending edits. Resolve disk space or permission issues, then click **重试**. |

![The tray highlights an updated poster and a renamed reference](docs/images/recovery.png)

**新建空白续作** clears the files and draft together. **只移除文件** keeps the editable text. To carry a draft and file slots into another library, explicitly choose **带入** and relink missing files within the new source.

File and prompt copies recheck local file metadata. When a source changes after a scan, the copy stops and the clipboard keeps its previous contents. Recheck the originals before retrying. Files can still change after you copy a path.

## Local data

- **Library.** The default layout is `~/Documents/Codex/YYYY-MM-DD/<task>/outputs/`. Shizuo lists each output directory’s direct children and expands one additional level of image/video-only galleries in the default library. A custom folder can show top-level entries, dated task outputs, or both (default). Search by task date or modification date, including `2026-03-22` and `3月22日`. Duplicate filenames show their project or directory. Press `⌘ R` to refresh without losing the current file or the cursor in its note.
- **Conversation links.** For the default library, the app reads titles from `~/.codex/session_index.jsonl` and the first metadata record of local session logs in `sessions` and `archived_sessions`. It does not parse conversation messages or tool output. **回到原对话** appears only for a unique directory match. Missing metadata or changes in the local Codex format can prevent linking.
- **Previews.** Video previews use a still frame. PDFs show the first page. Web previews extract supported static SVG artwork and omit script-driven elements. Some formats display a file icon. Open only trusted files in external applications.
- **Optional text search.** Click the scan icon or press `⌘ ,` to enable either of two independent options. Both default to off. Document search uses the first 64 KiB of local UTF-8 Markdown, TXT and CSV files. The other option recognizes Chinese and English in images and extracts selectable text from the first four PDF pages, up to 96 MiB per input. Each index holds up to 8,388,608 UTF-16 code units in memory. Disabling the corresponding option or quitting clears it. Search results flag incomplete coverage. **补搜当前范围** checks remaining files for the current query within the same per-file limits. Failed reads can be retried, including those from a supplementary search.
- **Storage.** Each library has an atomic JSON file under `~/Library/Application Support/local.shizuo.mac/Libraries/` with a limit of 32 MiB. It includes favorites, recent items, notes, covers, drafts, named sets, settings, and referenced filenames, identifiers, sizes and timestamps. **资料库设置** shows the size of the current profile and its largest category. Keep backups private. Input is coalesced and flushed before switching, copying and normal quit.

**Upgrading from 1.0 or 1.1.** The first library opened inherits the previously shared records. The old `local.shizuo.mac` preferences remain untouched. Other libraries start with separate empty records. Scan the original directory once before moving files. Automatic relinking excludes copies, cross-volume moves, hard links, folders and entries without unique local identities. Editors that save by replacing files may trigger a review prompt.

Shizuo does not move, overwrite or upload originals. The scanner skips hidden items, symlinks, app bundles and certain sensitive filenames. Name-based filtering cannot detect all confidential data. Check copied file paths and notes before sharing anything from the system clipboard.

## Tests

Run the native tests with synthetic files in an isolated temporary home directory. The second command requires a graphical macOS session. It launches the test app three times with an isolated home, preferences and pasteboard to check relinking, replacement conflicts and the final edit at quit.

```sh
bash Tests/run.sh
bash Tests/app.sh
```

The optional UI suite uses a simulated native bridge. With Node.js 20 or later installed, run the following from the repository root.

```sh
npm --prefix Tests ci
npm --prefix Tests run browsers
npm --prefix Tests test
npm --prefix Tests run benchmark
```

The suite exercises WebKit and Chromium. The benchmark reports the median of seven runs with 2,000 synthetic files. It measures JavaScript through layout, excluding file scans, thumbnail decoding, debounce delays, disk writes and screen painting.

The first two commands download the test dependencies and browsers. To work on the app, start with [the macOS host](src/main.swift), [the indexer](src/Library.swift), [the WebKit UI](src/UI) and [the design notes](DESIGN.md). Opening the HTML file directly will not provide the native file APIs.

When reporting a bug, include your macOS version, file type and reproducible steps. Please remove private file paths, conversation IDs and personal artwork.

## License

[MIT](LICENSE). Shizuo is an independent project and is not affiliated with OpenAI.
