# `.quizx` Compatibility & Security Fixtures

Generated and verified by `crates/quizora-quizx/tests/security_and_compatibility.rs`:

- `minimal-valid.quizx`: Minimal 1-question multiple-choice package.
- `all-question-types.quizx`: Covers all 10 question variants (9 Quizora 2.0 types + legacy `image_question`) with embedded PNG media and explanations.
- `large-valid.quizx`: 50-question package verifying bounded streaming and scale.
- `older-compatible-v1.quizx`: Quizora 1.x `schemaVersion: "1.0.0"` compatibility fixture.
