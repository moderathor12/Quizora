use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    slint_build::compile("ui/viewer.slint").expect("Failed to compile viewer.slint");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR missing"));
        let res_obj = out_dir.join("viewer_res.o");
        println!("cargo:rerun-if-changed=viewer.rc");
        println!("cargo:rerun-if-changed=../../assets/icons/quizora.ico");

        if let Ok(status) = Command::new("windres")
            .args(["viewer.rc", "-O", "coff", "-o"])
            .arg(&res_obj)
            .status()
        {
            if status.success() {
                println!("cargo:rustc-link-arg={}", res_obj.display());
            }
        }
    }
}
