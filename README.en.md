# Shizuo · 拾作

[简体中文](README.md) · [Build](#build) · [Local data](#local-data) · [Tests](#tests)

**Find an old Codex output by its cover, compare two versions, and bring the original files into your next task on the same Mac.**

Shizuo groups the contents of each task’s `outputs` folder into a single entry. Search by filename, conversation title, page title, date or note. You can also point it at an ordinary folder without a Codex installation.

![Shizuo’s library showing a poster, trail map, album cover, model and interactive web page](docs/images/library.png)

*The screenshots use fictional artwork and file metadata. The app interface is in Simplified Chinese.*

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

1. Press `⌘ F` to search. Combine terms with spaces. Press Return to open the first match.
2. Use the arrow keys to move between files in the same group. Press Space for Quick Look. Click **加入续作台** to add a file to the reference tray.
3. Add a second file from the same group or another task. Press `⌘ J` to open the tray. If both files have compatible previews, choose **对比画面** and drag the divider.
4. Describe the changes in the tray. Review the prompt under **查看完整指令** and click **复制续作指令** to copy it. Paste it into a local Codex conversation.

| Compare two versions | Reuse the originals |
|:--|:--|
| <img src="docs/images/compare.png" alt="A sailboat poster in two color schemes with a movable divider" width="570"> | <img src="docs/images/desk.png" alt="Reference tray with the two poster files and a revision request" width="365"> |

The generated Chinese prompt includes absolute paths, notes and the requested changes. It asks Codex to keep the originals and save new work separately. If the target conversation cannot access the paths, use **复制文件** to copy the actual files. Shizuo never sends a message on your behalf.

## Local data

- **Library.** The default layout is `~/Documents/Codex/YYYY-MM-DD/<task>/outputs/`. Shizuo lists each output directory’s direct children and expands one additional level of image/video-only galleries in the default library. An ordinary custom folder shows its top-level contents. Use `⌘ R` to refresh.
- **Conversation links.** For the default library, the app reads titles from `~/.codex/session_index.jsonl` and the first metadata record of local session logs in `sessions` and `archived_sessions`. It does not parse conversation messages or tool output. **回到原对话** appears only for a unique directory match. Missing metadata or changes in the local Codex format can prevent linking.
- **Previews.** Video previews use a still frame. PDFs show the first page. Web previews extract supported static SVG artwork and omit script-driven elements. Some formats display a file icon. Open only trusted files in external applications.
- **Optional text search.** Off by default. The scan button in the search box enables on-device Chinese and English image recognition and extracts selectable text from the first four PDF pages. The per-file limit is 96 MiB. Results stay in memory until the feature is disabled or the app quits.
- **Storage.** Favorites, recent items, notes, cover choices, tray drafts and settings are stored in macOS preferences under `local.shizuo.mac`. They are path-based and do not follow a renamed or moved file.

Shizuo does not move, overwrite or upload originals. The scanner skips hidden items, symlinks, app bundles and certain sensitive filenames. Name-based filtering cannot detect all confidential data. Check copied file paths and notes before sharing anything from the system clipboard.

## Tests

Run the native index tests with synthetic files in an isolated temporary home directory.

```sh
bash Tests/run.sh
```

The optional UI suite uses a simulated native bridge. With Node.js 20 or later installed, run the following from the repository root.

```sh
npm --prefix Tests ci
npm --prefix Tests run browsers
npm --prefix Tests test
```

The first two commands download the test dependencies and browsers. To work on the app, start with [the macOS host](src/main.swift), [the indexer](src/Library.swift), [the WebKit UI](src/UI) and [the design notes](DESIGN.md). Opening the HTML file directly will not provide the native file APIs.

When reporting a bug, include your macOS version, file type and reproducible steps. Please remove private file paths, conversation IDs and personal artwork.

## License

[MIT](LICENSE). Shizuo is an independent project and is not affiliated with OpenAI.
