#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::*;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[derive(Clone, Debug, PartialEq)]
pub struct Info {
    pub folder: bool,
    pub modified: f64,
    pub bytes: u64,
    pub identity: Option<String>,
    pub local: bool,
}
