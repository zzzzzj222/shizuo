# Shizuo · 拾作

[简体中文](README.md) · [Build](#build) · [Local data](#local-data) · [Tests](#tests)

**Find an old Codex output by its cover, compare two versions, and bring the original files into your next task on the same Mac.**

Shizuo groups the contents of each task’s `outputs` folder into a single entry. Search by filename, conversation title, page title, date or note. You can also point it at an ordinary folder without a Codex installation.

![Shizuo’s library showing a poster, trail map, album cover, model and interactive web page](docs/images/library.png)

*The screenshots use fictional artwork and file metadata. The app interface is in Simplified Chinese.*

**Version 1.1** adds multi-selection across searches, side-by-side comparison, saved reference sets and optional document search. Large libraries render the rows near the viewport, and unchanged background scans leave the current view intact.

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

The tray flags references outside the current library and copies only available items. Check the source folder and press `⌘ R` to refresh. If a file disappears between refresh and copy, Shizuo cancels the copy and preserves the clipboard.

## Local data

- **Library.** The default layout is `~/Documents/Codex/YYYY-MM-DD/<task>/outputs/`. Shizuo lists each output directory’s direct children and expands one additional level of image/video-only galleries in the default library. An ordinary custom folder shows its top-level contents. Use `⌘ R` to refresh.
- **Conversation links.** For the default library, the app reads titles from `~/.codex/session_index.jsonl` and the first metadata record of local session logs in `sessions` and `archived_sessions`. It does not parse conversation messages or tool output. **回到原对话** appears only for a unique directory match. Missing metadata or changes in the local Codex format can prevent linking.
- **Previews.** Video previews use a still frame. PDFs show the first page. Web previews extract supported static SVG artwork and omit script-driven elements. Some formats display a file icon. Open only trusted files in external applications.
- **Optional text search.** Click the scan icon or press `⌘ ,` to enable either of two independent options. Both default to off. Document search uses the first 64 KiB of local UTF-8 Markdown, TXT and CSV files. The other option recognizes Chinese and English in images and extracts selectable text from the first four PDF pages, up to 96 MiB per input. Each index holds up to 8,388,608 UTF-16 code units in memory. Disabling the corresponding option or quitting clears it.
- **Storage.** Favorites, recent items, notes, cover choices, tray drafts, saved sets, reference identifiers and settings use macOS preferences under `local.shizuo.mac`. A saved set stores the order of references and the draft. The originals remain in place.

**Upgrading from 1.0** works best if you let 1.1 scan the original paths before renaming any files. When a path disappears, a unique local file identifier can reconnect saved references within the same library. Copies, moves between volumes, hard links, folders and files without a reliable identifier cannot be followed. An existing path still takes precedence.

Shizuo does not move, overwrite or upload originals. The scanner skips hidden items, symlinks, app bundles and certain sensitive filenames. Name-based filtering cannot detect all confidential data. Check copied file paths and notes before sharing anything from the system clipboard.

## Tests

Run the native tests with synthetic files in an isolated temporary home directory. The second command requires a graphical macOS session. It launches the test app twice with its own preference domain and private pasteboard.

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
