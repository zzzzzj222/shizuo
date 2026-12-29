use std::{env, path::PathBuf, process::Command};

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").unwrap() == "macos" {
        build_apple_adapter();
    }
    tauri_build::build();
}

// Link the system frameworks directly. No helper executable or copy of the Swift
// runtime needs to be installed on a user's machine.
fn build_apple_adapter() {
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "aarch64" => "arm64",
        "x86_64" => "x86_64",
        _ => panic!("Unsupported Mac architecture"),
    };
    let files = [
        "mac/Bridge.swift",
        "../src/Preview.swift",
        "../src/Lettering.swift",
        "../src/Library.swift",
        "../src/MacCommands.swift",
    ];
    for file in files {
        println!("cargo:rerun-if-changed={file}");
    }
    let mut compiler = Command::new("xcrun");
    compiler.args([
        "swiftc",
        "-swift-version",
        "5",
        "-target",
        &format!("{arch}-apple-macosx14.0"),
        "-parse-as-library",
        "-emit-library",
        "-static",
        "-O",
        "-whole-module-optimization",
        "-module-name",
        "ShizuoMac",
    ]);
    if env::var_os("CARGO_FEATURE_SMOKE").is_some() {
        compiler.args(["-D", "ISOLATED_SMOKE"]);
    }
    assert!(
        compiler
            .args(files)
            .arg("-o")
            .arg(out.join("libShizuoMac.a"))
            .status()
            .expect("Install Apple's Command Line Tools")
            .success(),
        "Swift compilation failed"
    );
    println!("cargo:rustc-link-search=native={}", out.display());
    let info = Command::new("xcrun")
        .args(["swiftc", "-print-target-info"])
        .output()
        .unwrap();
    let info: serde_json::Value = serde_json::from_slice(&info.stdout).unwrap();
    for path in info["paths"]["runtimeLibraryPaths"].as_array().unwrap() {
        println!("cargo:rustc-link-search=native={}", path.as_str().unwrap());
    }
    println!("cargo:rustc-link-lib=static=ShizuoMac");
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
}
