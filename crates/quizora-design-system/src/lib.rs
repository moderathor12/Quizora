//! Antigravity-inspired design system tokens for Slint UI.

/// Returns the filesystem path to `tokens.slint` for `slint-build` library imports.
pub fn tokens_slint_path() -> &'static str {
    concat!(env!("CARGO_MANIFEST_DIR"), "/ui/tokens.slint")
}
