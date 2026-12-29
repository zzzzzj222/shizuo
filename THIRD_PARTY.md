# Third-party components

Shizuo’s own source is covered by the [MIT license](LICENSE). The components below retain their respective licenses and copyrights. See [Cargo.lock](src-tauri/Cargo.lock) and [package-lock.json](package-lock.json) for exact versions and integrity data.

- [Tauri](https://github.com/tauri-apps/tauri) and [Wry](https://github.com/tauri-apps/wry) provide the desktop shell and system WebViews. Tauri uses MIT or Apache-2.0. The project uses the platform’s own WebKit or [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) runtime.
- [notify](https://github.com/notify-rs/notify) delivers local directory changes on both systems under CC0-1.0.
- [resvg](https://github.com/linebender/resvg) and [tiny-skia](https://github.com/linebender/tiny-skia) rasterize static SVG artwork.
- The Windows adapter uses [windows-rs](https://github.com/microsoft/windows-rs), [clipboard-win](https://github.com/DoumanAsh/clipboard-win), [image](https://github.com/image-rs/image) and [lopdf](https://github.com/J-F-Liu/lopdf).
- The offline Windows recognizer uses [Tesseract.js](https://github.com/naptha/tesseract.js) and [Tesseract.js Core](https://github.com/naptha/tesseract.js-core) under Apache-2.0. The shipped worker, core and client license files are copied by [prepare.cjs](scripts/prepare.cjs). English and simplified Chinese model data are supplied by the [Tesseract language data packages](https://github.com/naptha/tessdata) using the `4.0.0_best_int` models. See the [upstream language data license](https://github.com/tesseract-ocr/tessdata_fast/blob/main/LICENSE).
- Browser tests use [Playwright](https://github.com/microsoft/playwright) under Apache-2.0. It is only a development dependency.

The application does not fetch model data, JavaScript or fonts at runtime. All installation tools and runtime installers are provided by their respective projects.
