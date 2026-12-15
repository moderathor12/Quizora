//! Shared Slint UI component library for Quizora Studio and Quizora Viewer.

pub fn components_slint_path() -> &'static str {
    concat!(env!("CARGO_MANIFEST_DIR"), "/ui/components.slint")
}
