use super::Info;
use crate::{
    catalog::key,
    media::{data_uri, status},
};
use ::windows::{
    core::{w, Interface, HSTRING, PCWSTR},
    Data::Pdf::{PdfDocument, PdfPageRenderOptions},
    Globalization::Language,
    Graphics::Imaging::BitmapDecoder,
    Media::Ocr::OcrEngine,
    Storage::{
        FileProperties::{ThumbnailMode, ThumbnailOptions, ThumbnailType},
        StorageFile,
        Streams::{
            Buffer, DataReader, IRandomAccessStream, InMemoryRandomAccessStream, InputStreamOptions,
        },
    },
    Win32::{
        Foundation::HANDLE,
        Storage::FileSystem::{
            GetDriveTypeW, GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
        },
        System::{
            Com::CoTaskMemFree,
            WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
        },
        UI::{
            Shell::{SHOpenFolderAndSelectItems, SHParseDisplayName, ShellExecuteW},
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
};
use clipboard_win::{formats, Clipboard, Setter};
use image::{imageops::FilterType, DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use serde_json::{json, Value};
use std::{
    fs,
    io::Cursor,
    os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    },
    path::Path,
};

#[cfg(not(feature = "smoke"))]
pub fn legacy(_key: &str) -> Option<String> {
    None
}

// Every call is made from a blocking worker. Balance successful WinRT
// initializations on the same thread, even on a decoder error.
struct Apartment;
impl Apartment {
    fn start() -> Option<Self> {
        unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.ok()?;
        Some(Self)
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { RoUninitialize() }
    }
}

fn local_volume(root: &str) -> bool {
    let Some(drive) = root.get(..3).filter(|s| s.ends_with(":\\")) else {
        return false;
    };
    matches!(unsafe { GetDriveTypeW(&HSTRING::from(drive)) }, 2 | 3 | 6)
}
pub fn profile_tag(path: &str) -> String {
    // Windows accepts both separators, including in a single path. Keep
    // casing for case-sensitive directories, normalizing only the drive.
    let mut tag = path.replace('/', "\\");
    if tag.as_bytes().get(1) == Some(&b':') && tag.as_bytes()[0].is_ascii_alphabetic() {
        tag[..1].make_ascii_uppercase();
    }
    tag
}
pub fn info(path: &Path, root: &str) -> Option<Info> {
    let meta = fs::symlink_metadata(path).ok()?;
    let flags = meta.file_attributes();
    if flags & (0x2 | 0x4 | 0x400) != 0 || !(meta.is_dir() || meta.is_file()) {
        return None;
    }
    let local = flags & (0x1000 | 0x40000 | 0x400000) == 0 && local_volume(root);
    let identity = if meta.is_file() && local {
        identity(path, root)
    } else {
        None
    };
    let ticks = meta.last_write_time();
    Some(Info {
        folder: meta.is_dir(),
        local,
        identity,
        modified: (ticks as i128 - 116444736000000000i128) as f64 / 10_000_000.,
        bytes: if meta.is_file() { meta.file_size() } else { 0 },
    })
}
fn identity(path: &Path, root: &str) -> Option<String> {
    let file = fs::OpenOptions::new()
        .access_mode(0x80)
        .share_mode(7)
        .custom_flags(0x00200000)
        .open(path)
        .ok()?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    unsafe { GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info) }.ok()?;
    let index = ((info.nFileIndexHigh as u64) << 32) | info.nFileIndexLow as u64;
    if info.nNumberOfLinks != 1 || index == 0 || info.dwFileAttributes & 0x400 != 0 {
        return None;
    }
    Some(key(&format!(
        "{root}\0{}\0{index}\0{}:{}",
        info.dwVolumeSerialNumber,
        info.ftCreationTime.dwHighDateTime,
        info.ftCreationTime.dwLowDateTime
    )))
}

pub fn clipboard_version() -> i64 {
    clipboard_win::seq_num().map_or(0, |n| i64::from(n.get()))
}
pub fn copy(expected: i64, paths: &[String], text: Option<&str>) -> bool {
    // CF_HDROP and CF_UNICODETEXT are native Windows clipboard formats.
    let Ok(_clipboard) = Clipboard::new_attempts(10) else {
        return false;
    };
    if clipboard_version() != expected {
        return false;
    }
    let result = if let Some(s) = text {
        formats::Unicode.write_clipboard(&s)
    } else {
        formats::FileList.write_clipboard(paths)
    };
    #[cfg(feature = "smoke")]
    {
        if result.is_err() {
            return false;
        }
        if let Some(s) = text {
            return clipboard_win::get::<String, _>(formats::Unicode).is_ok_and(|v| v == s);
        }
        clipboard_win::get::<Vec<String>, _>(formats::FileList).is_ok_and(|v| v == paths)
    }
    #[cfg(not(feature = "smoke"))]
    result.is_ok()
}
pub fn open(target: &str, reveal: bool, _quick: bool) -> bool {
    let _apartment = Apartment::start();
    let path = HSTRING::from(target);
    unsafe {
        if reveal {
            let mut pidl = std::ptr::null_mut();
            if SHParseDisplayName(&path, None, &mut pidl, 0, None).is_err() || pidl.is_null() {
                return false;
            }
            let result = SHOpenFolderAndSelectItems(pidl, None, 0);
            CoTaskMemFree(Some(pidl.cast()));
            return result.is_ok();
        }
        ShellExecuteW(
            None,
            w!("open"),
            &path,
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
        .0 as isize
            > 32
    }
}
pub fn executable(p: &Path) -> bool {
    matches!(
        p.extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "bat"
            | "cmd"
            | "com"
            | "exe"
            | "msi"
            | "scr"
            | "pif"
            | "lnk"
            | "url"
            | "ps1"
            | "js"
            | "vbs"
            | "hta"
            | "reg"
    )
}

fn storage_file(path: &Path) -> Option<StorageFile> {
    StorageFile::GetFileFromPathAsync(&HSTRING::from(path.to_str()?))
        .ok()?
        .join()
        .ok()
}
fn thumbnail_stream(file: &StorageFile, pdf: bool, edge: u32) -> Option<IRandomAccessStream> {
    if pdf {
        let doc = PdfDocument::LoadFromFileAsync(file).ok()?.join().ok()?;
        let page = doc.GetPage(0).ok()?;
        let size = page.Size().ok()?;
        if !size.Width.is_finite() || !size.Height.is_finite() || size.Width.min(size.Height) <= 0.
        {
            return None;
        }
        let options = PdfPageRenderOptions::new().ok()?;
        if size.Width >= size.Height {
            options.SetDestinationWidth(edge).ok()?;
        } else {
            options.SetDestinationHeight(edge).ok()?;
        }
        let stream = InMemoryRandomAccessStream::new().ok()?;
        page.RenderWithOptionsToStreamAsync(&stream, &options)
            .ok()?
            .join()
            .ok()?;
        let _ = page.Close();
        stream.cast().ok()
    } else {
        let thumb = file
            .GetThumbnailAsync(
                ThumbnailMode::SingleItem,
                edge,
                ThumbnailOptions::ResizeThumbnail,
            )
            .ok()?
            .join()
            .ok()?;
        if thumb.Type().ok()? != ThumbnailType::Image {
            return None;
        }
        thumb.cast().ok()
    }
}
fn system_preview(path: &Path, pdf: bool, edge: u32) -> Option<DynamicImage> {
    let _apartment = Apartment::start()?;
    let stream = thumbnail_stream(&storage_file(path)?, pdf, edge)?;
    let size = stream.Size().ok()?;
    if !(1..=32 * 1024 * 1024).contains(&size) {
        return None;
    }
    let buffer = Buffer::Create(size as u32).ok()?;
    stream.Seek(0).ok()?;
    let bytes = stream
        .ReadAsync(&buffer, size as u32, InputStreamOptions::None)
        .ok()?
        .join()
        .ok()?;
    let mut data = vec![0; size as usize];
    DataReader::FromBuffer(&bytes)
        .ok()?
        .ReadBytes(&mut data)
        .ok()?;
    image::load_from_memory(&data).ok()
}
fn decode(path: &Path) -> Option<DynamicImage> {
    let reader = ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    let mut decoder = reader.into_decoder().ok()?;
    let (width, height) = decoder.dimensions();
    if width == 0
        || height == 0
        || u64::from(width) * u64::from(height) > 60_000_000
        || decoder.total_bytes() > 240_000_000
    {
        return None;
    }
    let orientation = decoder.orientation().ok();
    let mut image = DynamicImage::from_decoder(decoder).ok()?;
    if let Some(orientation) = orientation {
        image.apply_orientation(orientation);
    }
    Some(image)
}
pub fn preview(path: &Path, edge: u32) -> Option<String> {
    let ext = path.extension()?.to_str()?.to_lowercase();
    let raster = crate::catalog::kind(&ext) == "image";
    let bitmap = if raster && path.metadata().ok()?.len() <= 96 * 1024 * 1024 {
        decode(path)
    } else {
        None
    };
    let image = bitmap.or_else(|| system_preview(path, ext == "pdf", edge))?;
    let image = if image.width().max(image.height()) > edge {
        image.resize(edge, edge, FilterType::Triangle)
    } else {
        image
    };
    let mut output = Cursor::new(Vec::new());
    let alpha = image.color().has_alpha();
    if alpha {
        image.write_to(&mut output, ImageFormat::Png).ok()?;
    } else {
        image.write_to(&mut output, ImageFormat::Jpeg).ok()?;
    }
    Some(data_uri(
        if alpha { "image/png" } else { "image/jpeg" },
        output.get_ref(),
    ))
}
fn recognize(path: &Path) -> Option<String> {
    let _apartment = Apartment::start()?;
    // An English-only system engine may return nonempty Latin guesses for
    // Chinese artwork. In that case use the bundled bilingual recognizer.
    let chinese = Language::CreateLanguage(&HSTRING::from("zh-Hans")).ok()?;
    let engine = OcrEngine::TryCreateFromLanguage(&chinese).ok()?;
    let file = storage_file(path)?;
    let stream = file.OpenReadAsync().ok()?.join().ok()?;
    let decoder = BitmapDecoder::CreateAsync(&stream).ok()?.join().ok()?;
    let max = OcrEngine::MaxImageDimension().ok()?.min(4096);
    if decoder.PixelWidth().ok()?.max(decoder.PixelHeight().ok()?) > max {
        return None;
    }
    let bitmap = decoder.GetSoftwareBitmapAsync().ok()?.join().ok()?;
    let recognized = engine.RecognizeAsync(&bitmap).ok()?.join().ok()?;
    Some(recognized.Text().ok()?.to_string())
}
fn pdf_text(path: &Path) -> Option<Value> {
    let doc = lopdf::Document::load(path).ok()?;
    if doc.is_encrypted() {
        return Some(status("unsupported"));
    }
    let pages = doc.get_pages();
    let mut result = String::new();
    let mut cut = pages.len() > 4;
    for n in pages.keys().take(4) {
        let text = doc.extract_text(&[*n]).ok()?;
        if text.chars().count() > 8192 {
            cut = true;
        }
        if !result.is_empty() {
            result.push('\n');
        }
        result.extend(text.chars().take(8192));
    }
    Some(
        json!({"status":if cut{"cut"}else if result.trim().is_empty(){"empty"}else{"ok"},"text":result}),
    )
}
pub fn read(path: &Path) -> Option<Value> {
    if path.extension()?.eq_ignore_ascii_case("pdf") {
        return std::panic::catch_unwind(|| pdf_text(path))
            .ok()
            .flatten()
            .or_else(|| Some(status("unsupported")));
    }
    if let Some(text) = recognize(path).filter(|t| !t.trim().is_empty()) {
        return Some(
            json!({"status":if text.chars().count()>32768{"cut"}else{"ok"},"text":text.chars().take(32768).collect::<String>()}),
        );
    }
    // WinRT OCR may be unavailable to unpackaged apps. The included worker
    // gets only bounded, re-encoded pixels, never a file-access permission.
    preview(path, 2048).map(|pixels| json!({"status":"localOcr","image":pixels,"text":""}))
}
