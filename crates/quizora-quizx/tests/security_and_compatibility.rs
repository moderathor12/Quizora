use chrono::Utc;
use quizora_media::sha256_hex;
use quizora_quizx::{
    read_quizx_bytes, read_quizx_bytes_with_limits, read_quizx_file, write_quizx_atomic,
    QuizxError, QuizxLimits, QuizxManifest, QUIZX_CONTENT_FILE, QUIZX_FORMAT_NAME,
};
use quizora_schema::question::{
    AnswerOption, Difficulty, FillInTheBlankQuestion, ImageQuestion, MatchingPair,
    MatchingPairsQuestion, MultipleChoiceQuestion, MultipleSelectQuestion, OpenEndedQuestion,
    OrderingItem, OrderingQuestion, PollQuestion, QuestionMeta, ShortAnswerQuestion,
    TrueFalseAnswer, TrueFalseQuestion,
};
use quizora_schema::{MediaAsset, MediaType, Question, Quiz};
use std::collections::HashMap;
use std::io::{Cursor, Write};
use std::path::PathBuf;
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

fn meta(text: &str, explanation: Option<&str>) -> QuestionMeta {
    QuestionMeta {
        id: Uuid::new_v4(),
        text: text.into(),
        media_id: None,
        points: 1000,
        time_limit_seconds: 30,
        explanation: explanation.map(str::to_string),
        order: 0,
        difficulty: Difficulty::Medium,
        randomize_options: false,
    }
}

fn minimal_quiz() -> Quiz {
    let mut quiz = Quiz::new_draft("Minimal Valid Quiz");
    let a1 = Uuid::new_v4();
    let a2 = Uuid::new_v4();
    quiz.questions
        .push(Question::MultipleChoice(MultipleChoiceQuestion {
            meta: meta("2 + 2 = ?", Some("Basic arithmetic")),
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "4".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "5".into(),
                    media_id: None,
                },
            ],
            correct_answer_id: a1,
        }));
    quiz
}

fn build_raw_zip(entries: &[(&str, &[u8], CompressionMethod)]) -> Vec<u8> {
    let mut buf = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut buf);
        for (name, data, method) in entries {
            let opts = SimpleFileOptions::default().compression_method(*method);
            zip.start_file(*name, opts).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap();
    }
    buf.into_inner()
}

fn make_manifest(quiz: &Quiz, quiz_bytes: &[u8], format_version: &str) -> QuizxManifest {
    QuizxManifest {
        format: QUIZX_FORMAT_NAME.into(),
        format_version: format_version.into(),
        package_id: quiz.id,
        title: quiz.title.clone(),
        author: quiz.author.clone(),
        description: quiz.description.clone(),
        created_at: quiz.created_at,
        exported_at: Utc::now(),
        engine_version: "2.0.0".into(),
        minimum_viewer_version: "1.0.0".into(),
        content_file: QUIZX_CONTENT_FILE.into(),
        checksum: Some(sha256_hex(quiz_bytes)),
        question_count: quiz.questions.len(),
        has_media: !quiz.media_assets.is_empty(),
    }
}

#[test]
fn rejects_path_traversal_and_invalid_filenames() {
    for bad in [
        "../evil.txt",
        "assets/images/../../evil.png",
        "/etc/passwd",
        "C:\\Windows\\System32\\cmd.exe",
        "assets/images/bad\0name.png",
        "assets/other/file.png",
        "random.txt",
    ] {
        let bytes = build_raw_zip(&[(bad, b"x", CompressionMethod::Stored)]);
        let err = read_quizx_bytes(&bytes).unwrap_err();
        assert!(
            matches!(err, QuizxError::UnsafePath(_)),
            "Expected UnsafePath for {bad:?}, got {err:?}"
        );
    }

    let long_name = format!("assets/images/{}.png", "a".repeat(260));
    let bytes = build_raw_zip(&[(&long_name, b"x", CompressionMethod::Stored)]);
    let err = read_quizx_bytes(&bytes).unwrap_err();
    assert!(matches!(err, QuizxError::UnsafePath(_)));
}

#[test]
fn rejects_forbidden_extensions() {
    for bad in [
        "assets/images/payload.exe",
        "assets/images/script.js",
        "assets/images/module.mjs",
        "assets/images/page.html",
        "assets/images/page.htm",
        "assets/images/run.bat",
        "assets/images/run.cmd",
        "assets/images/run.ps1",
        "assets/images/run.sh",
        "assets/images/run.vbs",
    ] {
        let bytes = build_raw_zip(&[(bad, b"x", CompressionMethod::Stored)]);
        let err = read_quizx_bytes(&bytes).unwrap_err();
        assert!(matches!(err, QuizxError::UnsafePath(_)));
    }
}

#[test]
fn rejects_duplicate_normalized_paths() {
    let quiz = minimal_quiz();
    let q_bytes = serde_json::to_vec(&quiz).unwrap();
    let m_bytes = serde_json::to_vec(&make_manifest(&quiz, &q_bytes, "1.0")).unwrap();
    let bytes = build_raw_zip(&[
        ("manifest.json", &m_bytes, CompressionMethod::Stored),
        ("quiz.json", &q_bytes, CompressionMethod::Stored),
        ("assets/images/Logo.png", b"1", CompressionMethod::Stored),
        ("assets/images/logo.png", b"2", CompressionMethod::Stored),
    ]);
    let err = read_quizx_bytes(&bytes).unwrap_err();
    assert!(matches!(err, QuizxError::DuplicateEntry(_)));
}

#[test]
fn rejects_duplicate_raw_central_directory_entries() {
    // Construct a minimal ZIP with two identical Central Directory entries
    let quiz = minimal_quiz();
    let q_bytes = serde_json::to_vec(&quiz).unwrap();
    let m_bytes = serde_json::to_vec(&make_manifest(&quiz, &q_bytes, "1.0")).unwrap();
    let zip_bytes = build_raw_zip(&[
        ("manifest.json", &m_bytes, CompressionMethod::Stored),
        ("quiz.json", &q_bytes, CompressionMethod::Stored),
    ]);

    // Locate EOCD and duplicate the first CD entry in-place by rebuilding EOCD
    let eocd_idx = zip_bytes
        .windows(4)
        .rposition(|w| w == b"PK\x05\x06")
        .unwrap();
    let cd_size =
        u32::from_le_bytes(zip_bytes[eocd_idx + 12..eocd_idx + 16].try_into().unwrap()) as usize;
    let cd_offset =
        u32::from_le_bytes(zip_bytes[eocd_idx + 16..eocd_idx + 20].try_into().unwrap()) as usize;
    let first_cd_len = 46
        + u16::from_le_bytes(
            zip_bytes[cd_offset + 28..cd_offset + 30]
                .try_into()
                .unwrap(),
        ) as usize;

    let first_cd = zip_bytes[cd_offset..cd_offset + first_cd_len].to_vec();
    let mut crafted = zip_bytes[..cd_offset + cd_size].to_vec();
    crafted.extend_from_slice(&first_cd);
    let new_cd_size = (cd_size + first_cd_len) as u32;
    let mut eocd = zip_bytes[eocd_idx..].to_vec();
    eocd[8..10].copy_from_slice(&3u16.to_le_bytes());
    eocd[10..12].copy_from_slice(&3u16.to_le_bytes());
    eocd[12..16].copy_from_slice(&new_cd_size.to_le_bytes());
    crafted.extend_from_slice(&eocd);

    let err = read_quizx_bytes(&crafted).unwrap_err();
    assert!(matches!(err, QuizxError::DuplicateEntry(_)));
}

#[test]
fn rejects_corrupt_and_truncated_archives_without_panic() {
    assert!(matches!(
        read_quizx_bytes(b"not a zip").unwrap_err(),
        QuizxError::InvalidArchive(_)
    ));

    let valid = build_raw_zip(&[("manifest.json", b"{}", CompressionMethod::Stored)]);
    let truncated = &valid[..valid.len() - 10];
    assert!(matches!(
        read_quizx_bytes(truncated).unwrap_err(),
        QuizxError::InvalidArchive(_)
    ));

    // Corrupt CD signature
    let mut corrupt = valid.clone();
    let cd_pos = corrupt.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
    corrupt[cd_pos] = 0x00;
    assert!(matches!(
        read_quizx_bytes(&corrupt).unwrap_err(),
        QuizxError::InvalidArchive(_)
    ));

    // Unsupported compression method in CD (e.g. 99)
    let mut bad_method = valid.clone();
    let cd_pos = bad_method
        .windows(4)
        .position(|w| w == b"PK\x01\x02")
        .unwrap();
    bad_method[cd_pos + 10..cd_pos + 12].copy_from_slice(&99u16.to_le_bytes());
    assert!(matches!(
        read_quizx_bytes(&bad_method).unwrap_err(),
        QuizxError::InvalidArchive(_)
    ));
}

#[test]
fn rejects_missing_malformed_and_invalid_schema_content() {
    // Missing manifest
    let no_manifest = build_raw_zip(&[("quiz.json", b"{}", CompressionMethod::Stored)]);
    assert!(matches!(
        read_quizx_bytes(&no_manifest).unwrap_err(),
        QuizxError::MissingRequiredContent(_)
    ));

    // Malformed manifest JSON
    let bad_manifest = build_raw_zip(&[
        ("manifest.json", b"{bad json", CompressionMethod::Stored),
        ("quiz.json", b"{}", CompressionMethod::Stored),
    ]);
    assert!(matches!(
        read_quizx_bytes(&bad_manifest).unwrap_err(),
        QuizxError::CorruptedFile(_)
    ));

    // Checksum mismatch
    let quiz = minimal_quiz();
    let q_bytes = serde_json::to_vec(&quiz).unwrap();
    let mut m = make_manifest(&quiz, &q_bytes, "1.0");
    m.checksum = Some("f".repeat(64));
    let m_bytes = serde_json::to_vec(&m).unwrap();
    let bad_chk = build_raw_zip(&[
        ("manifest.json", &m_bytes, CompressionMethod::Stored),
        ("quiz.json", &q_bytes, CompressionMethod::Stored),
    ]);
    assert!(matches!(
        read_quizx_bytes(&bad_chk).unwrap_err(),
        QuizxError::CorruptedFile(_)
    ));

    // Invalid Quiz Schema (empty questions)
    let mut invalid_quiz = minimal_quiz();
    invalid_quiz.questions.clear();
    let iq_bytes = serde_json::to_vec(&invalid_quiz).unwrap();
    let im_bytes = serde_json::to_vec(&make_manifest(&invalid_quiz, &iq_bytes, "1.0")).unwrap();
    let bad_schema = build_raw_zip(&[
        ("manifest.json", &im_bytes, CompressionMethod::Stored),
        ("quiz.json", &iq_bytes, CompressionMethod::Stored),
    ]);
    assert!(matches!(
        read_quizx_bytes(&bad_schema).unwrap_err(),
        QuizxError::InvalidQuizSchema(_)
    ));
}

#[test]
fn enforces_version_compatibility_policy() {
    let quiz = minimal_quiz();
    let q_bytes = serde_json::to_vec(&quiz).unwrap();

    // Incompatible major versions
    for v in ["2.0", "0.9", "99.0", "invalid"] {
        let m_bytes = serde_json::to_vec(&make_manifest(&quiz, &q_bytes, v)).unwrap();
        let pkg = build_raw_zip(&[
            ("manifest.json", &m_bytes, CompressionMethod::Stored),
            ("quiz.json", &q_bytes, CompressionMethod::Stored),
        ]);
        assert!(matches!(
            read_quizx_bytes(&pkg).unwrap_err(),
            QuizxError::UnsupportedVersion(_)
        ));
    }

    // Newer minor version (1.1) -> compatible with VERSION_WARNING
    let m_minor = serde_json::to_vec(&make_manifest(&quiz, &q_bytes, "1.1")).unwrap();
    let pkg_minor = build_raw_zip(&[
        ("manifest.json", &m_minor, CompressionMethod::Stored),
        ("quiz.json", &q_bytes, CompressionMethod::Stored),
    ]);
    let loaded = read_quizx_bytes(&pkg_minor).unwrap();
    assert_eq!(loaded.warnings.len(), 1);
    assert_eq!(loaded.warnings[0].code, "VERSION_WARNING");
}

#[test]
fn enforces_resource_limits_and_decompression_bombs() {
    let quiz = minimal_quiz();
    let q_bytes = serde_json::to_vec(&quiz).unwrap();
    let m_bytes = serde_json::to_vec(&make_manifest(&quiz, &q_bytes, "1.0")).unwrap();
    let valid = build_raw_zip(&[
        ("manifest.json", &m_bytes, CompressionMethod::Deflated),
        ("quiz.json", &q_bytes, CompressionMethod::Deflated),
        (
            "assets/images/big.png",
            &vec![0u8; 4096],
            CompressionMethod::Deflated,
        ),
    ]);

    // Entry count limit
    let err = read_quizx_bytes_with_limits(
        &valid,
        &QuizxLimits {
            max_entry_count: 2,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(matches!(err, QuizxError::ResourceLimitExceeded(_)));

    // Per-asset limit
    let err = read_quizx_bytes_with_limits(
        &valid,
        &QuizxLimits {
            max_asset_bytes: 1024,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(matches!(err, QuizxError::ResourceLimitExceeded(_)));

    // Decompression bomb ratio check with small threshold (128 KB zeros compress to <300 bytes => >400:1)
    let bomb = build_raw_zip(&[
        ("manifest.json", &m_bytes, CompressionMethod::Deflated),
        ("quiz.json", &q_bytes, CompressionMethod::Deflated),
        (
            "assets/images/bomb.png",
            &vec![0u8; 131_072],
            CompressionMethod::Deflated,
        ),
    ]);
    let err = read_quizx_bytes_with_limits(
        &bomb,
        &QuizxLimits {
            ratio_check_min_bytes: 10_000,
            max_compression_ratio: 50,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(matches!(err, QuizxError::ResourceLimitExceeded(_)));
}

#[test]
fn generates_and_validates_compatibility_fixtures() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/quizx");
    std::fs::create_dir_all(&dir).unwrap();

    // 1. minimal-valid.quizx
    let min_q = minimal_quiz();
    write_quizx_atomic(&dir.join("minimal-valid.quizx"), &min_q, &HashMap::new()).unwrap();
    assert!(read_quizx_file(&dir.join("minimal-valid.quizx")).is_ok());

    // 2. all-question-types.quizx (all 9+1 types)
    let mut all_q = Quiz::new_draft("All Supported Question Types");
    let a1 = Uuid::new_v4();
    let a2 = Uuid::new_v4();
    let img_id = Uuid::new_v4();
    all_q.media_assets.push(MediaAsset {
        id: img_id,
        media_type: MediaType::Image,
        path: "assets/images/diagram.png".into(),
        mime_type: "image/png".into(),
        size_bytes: 8,
        original_filename: Some("diagram.png".into()),
        sha256: None,
    });
    all_q.questions = vec![
        Question::MultipleChoice(MultipleChoiceQuestion {
            meta: meta("MC", Some("MC explanation")),
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "A".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "B".into(),
                    media_id: None,
                },
            ],
            correct_answer_id: a1,
        }),
        Question::TrueFalse(TrueFalseQuestion {
            meta: meta("TF", None),
            correct_answer: TrueFalseAnswer::True,
        }),
        Question::MultipleSelect(MultipleSelectQuestion {
            meta: meta("MS", None),
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "1".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "2".into(),
                    media_id: None,
                },
            ],
            correct_answer_ids: vec![a1, a2],
            allow_partial_credit: true,
        }),
        Question::ImageQuestion(ImageQuestion {
            meta: QuestionMeta {
                media_id: Some(img_id),
                ..meta("IMG", None)
            },
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "X".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "Y".into(),
                    media_id: None,
                },
            ],
            correct_answer_id: a1,
        }),
        Question::ShortAnswer(ShortAnswerQuestion {
            meta: meta("SA", None),
            accepted_answers: vec!["Baku".into()],
            case_sensitive: false,
            normalize_whitespace: true,
        }),
        Question::FillInTheBlank(FillInTheBlankQuestion {
            meta: meta("The ___ is blue", None),
            accepted_answers: vec!["sky".into()],
            case_sensitive: false,
            normalize_whitespace: true,
        }),
        Question::MatchingPairs(MatchingPairsQuestion {
            meta: meta("MP", None),
            pairs: vec![
                MatchingPair {
                    id: Uuid::new_v4(),
                    left: "1".into(),
                    right: "One".into(),
                },
                MatchingPair {
                    id: Uuid::new_v4(),
                    left: "2".into(),
                    right: "Two".into(),
                },
            ],
        }),
        Question::Ordering(OrderingQuestion {
            meta: meta("ORD", None),
            items: vec![
                OrderingItem {
                    id: Uuid::new_v4(),
                    text: "First".into(),
                    correct_position: 0,
                },
                OrderingItem {
                    id: Uuid::new_v4(),
                    text: "Second".into(),
                    correct_position: 1,
                },
            ],
            allow_partial_credit: false,
        }),
        Question::Poll(PollQuestion {
            meta: meta("Poll", None),
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "Yes".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "No".into(),
                    media_id: None,
                },
            ],
            allow_multiple_selections: false,
        }),
        Question::OpenEnded(OpenEndedQuestion {
            meta: meta("Open", None),
            rubric: Some("Clear reasoning".into()),
            max_length: Some(500),
        }),
    ];
    let mut media_map = HashMap::new();
    media_map.insert(
        "assets/images/diagram.png".into(),
        vec![137, 80, 78, 71, 13, 10, 26, 10],
    );
    write_quizx_atomic(&dir.join("all-question-types.quizx"), &all_q, &media_map).unwrap();
    let loaded_all = read_quizx_file(&dir.join("all-question-types.quizx")).unwrap();
    assert_eq!(loaded_all.quiz.questions.len(), 10);

    // 3. large-valid.quizx (50 questions)
    let mut large_q = Quiz::new_draft("Large 50-Question Exam");
    for i in 0..50 {
        let o1 = Uuid::new_v4();
        let o2 = Uuid::new_v4();
        large_q
            .questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: meta(&format!("Question {}", i + 1), Some("Review notes")),
                options: vec![
                    AnswerOption {
                        id: o1,
                        text: "Correct".into(),
                        media_id: None,
                    },
                    AnswerOption {
                        id: o2,
                        text: "Wrong".into(),
                        media_id: None,
                    },
                ],
                correct_answer_id: o1,
            }));
    }
    write_quizx_atomic(&dir.join("large-valid.quizx"), &large_q, &HashMap::new()).unwrap();
    assert_eq!(
        read_quizx_file(&dir.join("large-valid.quizx"))
            .unwrap()
            .quiz
            .questions
            .len(),
        50
    );

    // 4. older-compatible-v1.quizx (v1.0 schemaVersion "1.0.0")
    let mut v1_q = minimal_quiz();
    v1_q.schema_version = "1.0.0".into();
    write_quizx_atomic(
        &dir.join("older-compatible-v1.quizx"),
        &v1_q,
        &HashMap::new(),
    )
    .unwrap();
    assert!(read_quizx_file(&dir.join("older-compatible-v1.quizx")).is_ok());
}
