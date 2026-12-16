#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use anyhow::Result;
use quizora_common::{init_logging, AppInfo, AppPaths};
use quizora_core::{QuestionUpdateInput, QuizSettingsUpdateInput, StudioService};
use quizora_presentation::PresentationController;
use quizora_quiz_engine::AnswerSubmission;
use quizora_schema::question::TrueFalseAnswer;
use quizora_schema::{Difficulty, GameMode, MediaType, Question, QuestionKind, QuizStatus};
use quizora_storage::open_and_migrate;
use slint::{ComponentHandle, ModelRc, SharedString, VecModel};
use std::cell::RefCell;
use std::rc::Rc;
use uuid::Uuid;

slint::include_modules!();

fn kind_key(kind: QuestionKind) -> &'static str {
    match kind {
        QuestionKind::MultipleChoice => "multiple_choice",
        QuestionKind::TrueFalse => "true_false",
        QuestionKind::MultipleSelect => "multiple_select",
        QuestionKind::ImageQuestion => "image_question",
        QuestionKind::ShortAnswer => "short_answer",
        QuestionKind::FillInTheBlank => "fill_in_the_blank",
        QuestionKind::MatchingPairs => "matching_pairs",
        QuestionKind::Ordering => "ordering",
        QuestionKind::Poll => "poll",
        QuestionKind::OpenEnded => "open_ended",
    }
}

fn kind_label(kind: QuestionKind) -> &'static str {
    match kind {
        QuestionKind::MultipleChoice => "Multiple Choice",
        QuestionKind::TrueFalse => "True / False",
        QuestionKind::MultipleSelect => "Multiple Select",
        QuestionKind::ImageQuestion => "Image Question",
        QuestionKind::ShortAnswer => "Short Answer",
        QuestionKind::FillInTheBlank => "Fill in the Blank",
        QuestionKind::MatchingPairs => "Matching Pairs",
        QuestionKind::Ordering => "Ordering",
        QuestionKind::Poll => "Poll",
        QuestionKind::OpenEnded => "Open-ended",
    }
}

fn index_to_kind(idx: i32) -> QuestionKind {
    match idx {
        0 => QuestionKind::MultipleChoice,
        1 => QuestionKind::TrueFalse,
        2 => QuestionKind::MultipleSelect,
        3 => QuestionKind::ShortAnswer,
        4 => QuestionKind::FillInTheBlank,
        5 => QuestionKind::MatchingPairs,
        6 => QuestionKind::Ordering,
        7 => QuestionKind::Poll,
        _ => QuestionKind::OpenEnded,
    }
}

fn status_label(status: QuizStatus) -> &'static str {
    match status {
        QuizStatus::Draft => "Draft",
        QuizStatus::Ready => "Ready",
        QuizStatus::Archived => "Archived",
    }
}

fn sync_library(window: &StudioWindow, svc: &StudioService, query: &str, show_archived: bool) {
    let q_lower = query.trim().to_ascii_lowercase();
    let items: Vec<QuizLibraryItem> = svc
        .list_library(show_archived)
        .unwrap_or_default()
        .into_iter()
        .filter(|q| q_lower.is_empty() || q.title.to_ascii_lowercase().contains(&q_lower))
        .map(|q| QuizLibraryItem {
            id: q.id.to_string().into(),
            title: q.title.into(),
            category: q.category.unwrap_or_default().into(),
            question_count: q.question_count as i32,
            is_favorite: q.is_favorite,
            is_archived: q.is_archived,
            status: status_label(q.status).into(),
        })
        .collect();
    window.set_library_quizzes(ModelRc::new(VecModel::from(items)));

    let templates: Vec<TemplateListItem> = svc
        .list_templates()
        .unwrap_or_default()
        .into_iter()
        .map(|t| TemplateListItem {
            id: t.id.to_string().into(),
            title: t.title.into(),
            category: t.category.into(),
            question_count: t.quiz.questions.len() as i32,
        })
        .collect();
    window.set_templates(ModelRc::new(VecModel::from(templates)));

    let media: Vec<MediaAssetItem> = svc
        .list_media()
        .unwrap_or_default()
        .into_iter()
        .map(|m| MediaAssetItem {
            id: m.id.to_string().into(),
            filename: m.original_filename.unwrap_or_else(|| m.path.clone()).into(),
            media_type: match m.media_type {
                MediaType::Image => "Image",
                MediaType::Audio => "Audio",
                MediaType::Video => "Video",
            }
            .into(),
            size_label: format!("{} KB", (m.size_bytes / 1024).max(1)).into(),
        })
        .collect();
    window.set_media_assets(ModelRc::new(VecModel::from(media)));
}

fn sync_editor(window: &StudioWindow, svc: &StudioService) {
    window.set_is_dirty(svc.dirty);
    window.set_can_undo(svc.undo_stack.can_undo());
    window.set_can_redo(svc.undo_stack.can_redo());

    if let Some(quiz) = &svc.active_quiz {
        window.set_has_active_quiz(true);
        window.set_active_quiz_title(quiz.title.clone().into());
        window.set_active_quiz_description(quiz.description.clone().unwrap_or_default().into());
        window.set_active_quiz_category(quiz.category.clone().unwrap_or_default().into());
        window.set_setting_time_bonus(quiz.settings.time_bonus_scoring);
        window.set_setting_shuffle_q(quiz.settings.shuffle_questions);
        window.set_setting_shuffle_a(quiz.settings.shuffle_answers);
        window.set_setting_show_correct(quiz.settings.show_correct_answer);
        window.set_setting_show_explanation(quiz.settings.show_explanation);

        let q_items: Vec<QuestionListItem> = quiz
            .questions
            .iter()
            .enumerate()
            .map(|(idx, q)| QuestionListItem {
                id: q.id().to_string().into(),
                index: idx as i32,
                kind_label: kind_label(q.kind()).into(),
                text: q.meta().text.clone().into(),
            })
            .collect();
        window.set_editor_questions(ModelRc::new(VecModel::from(q_items)));

        let sel = (window.get_selected_question_index() as usize)
            .min(quiz.questions.len().saturating_sub(1));
        window.set_selected_question_index(sel as i32);

        if let Some(q) = quiz.questions.get(sel) {
            let meta = q.meta();
            window.set_q_kind_key(kind_key(q.kind()).into());
            window.set_q_kind_label(kind_label(q.kind()).into());
            window.set_q_text(meta.text.clone().into());
            window.set_q_points(meta.points.to_string().into());
            window.set_q_time_limit(meta.time_limit_seconds.to_string().into());
            window.set_q_difficulty_index(match meta.difficulty {
                Difficulty::Easy => 0,
                Difficulty::Medium => 1,
                Difficulty::Hard => 2,
            });
            window.set_q_explanation(meta.explanation.clone().unwrap_or_default().into());
            window.set_q_randomize(meta.randomize_options);
            let media_name = meta
                .media_id
                .and_then(|mid| quiz.media_assets.iter().find(|a| a.id == mid))
                .and_then(|a| a.original_filename.clone().or_else(|| Some(a.path.clone())))
                .unwrap_or_default();
            window.set_q_attached_media(media_name.into());

            sync_question_type_fields(window, q);
        }
    } else {
        window.set_has_active_quiz(false);
        window.set_editor_questions(ModelRc::new(VecModel::from(Vec::new())));
    }
}

fn sync_question_type_fields(window: &StudioWindow, q: &Question) {
    let mut options_out = Vec::new();
    let mut pairs_out = Vec::new();
    let mut order_out = Vec::new();

    match q {
        Question::MultipleChoice(mc) => {
            for (i, opt) in mc.options.iter().enumerate() {
                options_out.push(OptionEditorItem {
                    index: i as i32,
                    text: opt.text.clone().into(),
                    is_correct: opt.id == mc.correct_answer_id,
                });
            }
        }
        Question::ImageQuestion(iq) => {
            for (i, opt) in iq.options.iter().enumerate() {
                options_out.push(OptionEditorItem {
                    index: i as i32,
                    text: opt.text.clone().into(),
                    is_correct: opt.id == iq.correct_answer_id,
                });
            }
        }
        Question::MultipleSelect(ms) => {
            for (i, opt) in ms.options.iter().enumerate() {
                options_out.push(OptionEditorItem {
                    index: i as i32,
                    text: opt.text.clone().into(),
                    is_correct: ms.correct_answer_ids.contains(&opt.id),
                });
            }
        }
        Question::Poll(p) => {
            for (i, opt) in p.options.iter().enumerate() {
                options_out.push(OptionEditorItem {
                    index: i as i32,
                    text: opt.text.clone().into(),
                    is_correct: false,
                });
            }
        }
        Question::TrueFalse(tf) => {
            window.set_q_tf_is_true(tf.correct_answer == TrueFalseAnswer::True);
        }
        Question::ShortAnswer(sa) => {
            window.set_q_accepted_answers(sa.accepted_answers.join(", ").into());
            window.set_q_case_sensitive(sa.case_sensitive);
        }
        Question::FillInTheBlank(fb) => {
            window.set_q_accepted_answers(fb.accepted_answers.join(", ").into());
            window.set_q_case_sensitive(fb.case_sensitive);
        }
        Question::MatchingPairs(mp) => {
            for (i, pair) in mp.pairs.iter().enumerate() {
                pairs_out.push(PairEditorItem {
                    index: i as i32,
                    left: pair.left.clone().into(),
                    right: pair.right.clone().into(),
                });
            }
        }
        Question::Ordering(ord) => {
            for (i, item) in ord.items.iter().enumerate() {
                order_out.push(OptionEditorItem {
                    index: i as i32,
                    text: item.text.clone().into(),
                    is_correct: true,
                });
            }
        }
        Question::OpenEnded(oe) => {
            window.set_q_open_rubric(oe.rubric.clone().unwrap_or_default().into());
        }
    }

    window.set_q_options(ModelRc::new(VecModel::from(options_out)));
    window.set_q_pairs(ModelRc::new(VecModel::from(pairs_out)));
    window.set_q_ordering_items(ModelRc::new(VecModel::from(order_out)));
}

fn sync_preview(
    window: &StudioWindow,
    ctrl: &PresentationController,
    revealed: bool,
    feedback: &str,
) {
    let total = ctrl.total_questions();
    let idx = ctrl.current_index();
    window.set_preview_q_progress(format!("Question {} / {}", idx + 1, total).into());
    window.set_preview_timer_secs(ctrl.remaining_seconds() as i32);
    let score = ctrl.leaderboard().first().map(|p| p.score).unwrap_or(0);
    window.set_preview_score(score as i32);
    window.set_preview_revealed(revealed);
    window.set_preview_feedback(feedback.into());

    if let Some(q) = ctrl.current_question() {
        window.set_preview_q_text(q.meta().text.clone().into());
        let letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
        let opts: Vec<PreviewOptionItem> = match q {
            Question::MultipleChoice(mc) => mc
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| PreviewOptionItem {
                    id: o.id.to_string().into(),
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: false,
                    is_correct: o.id == mc.correct_answer_id,
                })
                .collect(),
            Question::ImageQuestion(iq) => iq
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| PreviewOptionItem {
                    id: o.id.to_string().into(),
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: false,
                    is_correct: o.id == iq.correct_answer_id,
                })
                .collect(),
            Question::TrueFalse(tf) => vec![
                PreviewOptionItem {
                    id: "true".into(),
                    letter: "T".into(),
                    text: "True".into(),
                    selected: false,
                    is_correct: tf.correct_answer == TrueFalseAnswer::True,
                },
                PreviewOptionItem {
                    id: "false".into(),
                    letter: "F".into(),
                    text: "False".into(),
                    selected: false,
                    is_correct: tf.correct_answer == TrueFalseAnswer::False,
                },
            ],
            Question::MultipleSelect(ms) => ms
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| PreviewOptionItem {
                    id: o.id.to_string().into(),
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: false,
                    is_correct: ms.correct_answer_ids.contains(&o.id),
                })
                .collect(),
            Question::Poll(p) => p
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| PreviewOptionItem {
                    id: o.id.to_string().into(),
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: false,
                    is_correct: true,
                })
                .collect(),
            _ => vec![PreviewOptionItem {
                id: "continue".into(),
                letter: "✓".into(),
                text: "Mark Reviewed / Continue".into(),
                selected: false,
                is_correct: true,
            }],
        };
        window.set_preview_options(ModelRc::new(VecModel::from(opts)));
    }
}

fn show_toast(window: &StudioWindow, msg: &str, is_error: bool) {
    window.set_toast_message(msg.into());
    window.set_toast_is_error(is_error);
}

fn main() -> Result<()> {
    let paths = AppPaths::resolve_and_create()?;
    init_logging("quizora-studio", Some(&paths.logs_dir));

    let conn = open_and_migrate(&paths.database_path())?;
    let service = Rc::new(RefCell::new(StudioService::new(conn)));
    let preview_ctrl: Rc<RefCell<Option<PresentationController>>> = Rc::new(RefCell::new(None));

    let window = StudioWindow::new()?;
    window.set_app_name(AppInfo::STUDIO.product_name.into());
    window.set_app_version(AppInfo::STUDIO.version.into());
    window.set_copyright_text(AppInfo::STUDIO.copyright.into());
    window.set_slint_attribution(AppInfo::STUDIO.slint_attribution.into());

    sync_library(&window, &service.borrow(), "", false);

    // Create / Open / Delete / Favorite / Archive / Search
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_create_quiz(move |title: SharedString| {
            let Some(win) = w.upgrade() else { return };
            let clean = if title.trim().is_empty() {
                "Untitled Quiz".to_string()
            } else {
                title.trim().to_string()
            };
            let mut s = svc.borrow_mut();
            match s.create_quiz(clean, None) {
                Ok(_) => {
                    sync_library(
                        &win,
                        &s,
                        &win.get_library_search(),
                        win.get_library_show_archived(),
                    );
                    sync_editor(&win, &s);
                    win.set_selected_question_index(0);
                    win.set_active_nav("editor".into());
                    show_toast(&win, "Quiz created", false);
                }
                Err(e) => show_toast(&win, &format!("Create failed: {e}"), true),
            }
        });
    }

    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_open_quiz(move |id_str: SharedString| {
            let Some(win) = w.upgrade() else { return };
            if let Ok(id) = Uuid::parse_str(id_str.as_str()) {
                let mut s = svc.borrow_mut();
                match s.open_quiz(id) {
                    Ok(_) => {
                        win.set_selected_question_index(0);
                        sync_editor(&win, &s);
                        win.set_active_nav("editor".into());
                    }
                    Err(e) => show_toast(&win, &format!("Open failed: {e}"), true),
                }
            }
        });
    }

    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_delete_quiz(move |id_str: SharedString| {
            let Some(win) = w.upgrade() else { return };
            if let Ok(id) = Uuid::parse_str(id_str.as_str()) {
                let mut s = svc.borrow_mut();
                if let Err(e) = s.remove_quiz(id) {
                    show_toast(&win, &format!("Delete failed: {e}"), true);
                } else {
                    sync_library(
                        &win,
                        &s,
                        &win.get_library_search(),
                        win.get_library_show_archived(),
                    );
                    sync_editor(&win, &s);
                    show_toast(&win, "Quiz deleted", false);
                }
            }
        });
    }

    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_toggle_favorite(move |id_str: SharedString, fav: bool| {
            let Some(win) = w.upgrade() else { return };
            if let Ok(id) = Uuid::parse_str(id_str.as_str()) {
                let s = svc.borrow();
                let _ = s.toggle_favorite(id, fav);
                sync_library(
                    &win,
                    &s,
                    &win.get_library_search(),
                    win.get_library_show_archived(),
                );
            }
        });
    }

    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_toggle_archive(move |id_str: SharedString, arch: bool| {
            let Some(win) = w.upgrade() else { return };
            if let Ok(id) = Uuid::parse_str(id_str.as_str()) {
                let s = svc.borrow();
                let _ = s.toggle_archive(id, arch);
                sync_library(
                    &win,
                    &s,
                    &win.get_library_search(),
                    win.get_library_show_archived(),
                );
            }
        });
    }

    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_search_library(move |query: SharedString, show_arch: bool| {
            let Some(win) = w.upgrade() else { return };
            sync_library(&win, &svc.borrow(), query.as_str(), show_arch);
        });
    }

    // Save Quiz & Quiz Settings
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_save_quiz(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            match s.save_active_quiz() {
                Ok(_) => {
                    sync_library(
                        &win,
                        &s,
                        &win.get_library_search(),
                        win.get_library_show_archived(),
                    );
                    sync_editor(&win, &s);
                    show_toast(&win, "Quiz saved", false);
                }
                Err(e) => show_toast(&win, &format!("Save failed: {e}"), true),
            }
        });
    }

    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_save_quiz_settings(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            let desc = win.get_active_quiz_description().to_string();
            let cat = win.get_active_quiz_category().to_string();
            if s.update_quiz_settings(QuizSettingsUpdateInput {
                title: win.get_active_quiz_title().to_string(),
                description: if desc.trim().is_empty() {
                    None
                } else {
                    Some(desc)
                },
                category: if cat.trim().is_empty() {
                    None
                } else {
                    Some(cat)
                },
                time_bonus_scoring: win.get_setting_time_bonus(),
                shuffle_questions: win.get_setting_shuffle_q(),
                shuffle_answers: win.get_setting_shuffle_a(),
                show_correct_answer: win.get_setting_show_correct(),
                show_explanation: win.get_setting_show_explanation(),
            })
            .is_ok()
            {
                let _ = s.save_active_quiz();
                sync_library(
                    &win,
                    &s,
                    &win.get_library_search(),
                    win.get_library_show_archived(),
                );
                sync_editor(&win, &s);
                show_toast(&win, "Quiz settings saved", false);
            }
        });
    }

    // Undo / Redo
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_undo(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            if s.undo() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_redo(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            if s.redo() {
                sync_editor(&win, &s);
            }
        });
    }

    // Question Selection & Explorer
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_select_question(move |idx: i32| {
            let Some(win) = w.upgrade() else { return };
            win.set_selected_question_index(idx);
            sync_editor(&win, &svc.borrow());
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_add_question(move |kind_idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            if let Ok(new_idx) = s.add_question(index_to_kind(kind_idx)) {
                win.set_selected_question_index(new_idx as i32);
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_duplicate_question(move |idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            if let Ok(new_idx) = s.duplicate_question(idx.max(0) as usize) {
                win.set_selected_question_index(new_idx as i32);
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_delete_question(move |idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let mut s = svc.borrow_mut();
            if s.delete_question(idx.max(0) as usize).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_move_question_up(move |idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let i = idx.max(0) as usize;
            if i > 0 {
                let mut s = svc.borrow_mut();
                if s.move_question(i, i - 1).is_ok() {
                    win.set_selected_question_index((i - 1) as i32);
                    sync_editor(&win, &s);
                }
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_move_question_down(move |idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let i = idx.max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.move_question(i, i + 1).is_ok() {
                win.set_selected_question_index((i + 1) as i32);
                sync_editor(&win, &s);
            }
        });
    }

    // Apply Question Prompt & Inspector
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_apply_question_edits(move || {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let points = win.get_q_points().parse::<u32>().unwrap_or(1000);
            let time_limit = win.get_q_time_limit().parse::<u32>().unwrap_or(30);
            let diff = match win.get_q_difficulty_index() {
                0 => Difficulty::Easy,
                2 => Difficulty::Hard,
                _ => Difficulty::Medium,
            };
            let expl_raw = win.get_q_explanation().to_string();
            let expl = if expl_raw.trim().is_empty() {
                None
            } else {
                Some(expl_raw)
            };
            let mut s = svc.borrow_mut();
            match s.update_question_details(
                idx,
                QuestionUpdateInput {
                    text: win.get_q_text().to_string(),
                    points,
                    time_limit_seconds: time_limit,
                    difficulty: diff,
                    explanation: expl,
                    randomize_options: win.get_q_randomize(),
                },
            ) {
                Ok(_) => {
                    sync_editor(&win, &s);
                    show_toast(&win, "Question updated", false);
                }
                Err(e) => show_toast(&win, &format!("Update failed: {e}"), true),
            }
        });
    }

    // Type-Specific Option / Answer Callbacks
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_add_option(move || {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.add_option(idx).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_remove_option(move |opt_idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.remove_option(idx, opt_idx.max(0) as usize).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_update_option_text(move |opt_idx: i32, text: SharedString| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            let _ = s.update_option(idx, opt_idx.max(0) as usize, text.to_string());
            win.set_is_dirty(s.dirty);
            win.set_can_undo(s.undo_stack.can_undo());
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_toggle_option_correct(move |opt_idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.toggle_option_correct(idx, opt_idx.max(0) as usize)
                .is_ok()
            {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_set_tf_answer(move |is_true: bool| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            let ans = if is_true {
                TrueFalseAnswer::True
            } else {
                TrueFalseAnswer::False
            };
            if s.set_true_false_answer(idx, ans).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_apply_accepted_answers(move |csv: SharedString, cs: bool| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            let _ = s.set_accepted_answers(idx, csv.as_str(), cs);
            win.set_is_dirty(s.dirty);
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_add_pair(move || {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.add_matching_pair(idx).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_update_pair(
            move |pair_idx: i32, left: SharedString, right: SharedString| {
                let Some(win) = w.upgrade() else { return };
                let idx = win.get_selected_question_index().max(0) as usize;
                let mut s = svc.borrow_mut();
                let _ = s.update_matching_pair(
                    idx,
                    pair_idx.max(0) as usize,
                    left.into(),
                    right.into(),
                );
                win.set_is_dirty(s.dirty);
            },
        );
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_add_ordering_item(move || {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.add_ordering_item(idx).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_update_ordering_item(move |item_idx: i32, text: SharedString| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            let _ = s.update_ordering_item(idx, item_idx.max(0) as usize, text.into());
            win.set_is_dirty(s.dirty);
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_apply_rubric(move |rubric: SharedString| {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            let r = if rubric.trim().is_empty() {
                None
            } else {
                Some(rubric.to_string())
            };
            let _ = s.set_open_ended_rubric(idx, r);
            win.set_is_dirty(s.dirty);
        });
    }

    // Templates
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_save_as_template(move || {
            let Some(win) = w.upgrade() else { return };
            let s = svc.borrow();
            let title = win.get_active_quiz_title().to_string();
            match s.save_active_as_template(&title, "General", None) {
                Ok(_) => {
                    sync_library(
                        &win,
                        &s,
                        &win.get_library_search(),
                        win.get_library_show_archived(),
                    );
                    show_toast(&win, "Saved as template", false);
                }
                Err(e) => show_toast(&win, &format!("Template failed: {e}"), true),
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_create_from_template(move |id_str: SharedString| {
            let Some(win) = w.upgrade() else { return };
            if let Ok(tid) = Uuid::parse_str(id_str.as_str()) {
                let mut s = svc.borrow_mut();
                match s.create_from_template(tid) {
                    Ok(_) => {
                        sync_library(
                            &win,
                            &s,
                            &win.get_library_search(),
                            win.get_library_show_archived(),
                        );
                        sync_editor(&win, &s);
                        win.set_selected_question_index(0);
                        win.set_active_nav("editor".into());
                        show_toast(&win, "Created quiz from template", false);
                    }
                    Err(e) => show_toast(&win, &format!("Template load failed: {e}"), true),
                }
            }
        });
    }

    // Import / Export .quizx & Media
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_export_quizx(move || {
            let Some(win) = w.upgrade() else { return };
            let file = rfd::FileDialog::new()
                .add_filter("Quizora Package", &["quizx"])
                .set_file_name("quiz.quizx")
                .save_file();
            if let Some(path) = file {
                let mut s = svc.borrow_mut();
                match s.export_active_quizx(&path) {
                    Ok(_) => {
                        sync_editor(&win, &s);
                        show_toast(&win, "Exported .quizx package", false);
                    }
                    Err(e) => show_toast(&win, &format!("Export failed: {e}"), true),
                }
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_import_quizx(move || {
            let Some(win) = w.upgrade() else { return };
            let file = rfd::FileDialog::new()
                .add_filter("Quizora Package", &["quizx"])
                .pick_file();
            if let Some(path) = file {
                let mut s = svc.borrow_mut();
                match s.import_quizx(&path) {
                    Ok(_) => {
                        sync_library(
                            &win,
                            &s,
                            &win.get_library_search(),
                            win.get_library_show_archived(),
                        );
                        sync_editor(&win, &s);
                        win.set_selected_question_index(0);
                        win.set_active_nav("editor".into());
                        show_toast(&win, "Imported .quizx package", false);
                    }
                    Err(e) => show_toast(&win, &format!("Import failed: {e}"), true),
                }
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_import_media(move || {
            let Some(win) = w.upgrade() else { return };
            let file = rfd::FileDialog::new()
                .add_filter(
                    "Media",
                    &["png", "jpg", "jpeg", "webp", "gif", "mp3", "wav", "mp4"],
                )
                .pick_file();
            if let Some(path) = file {
                let mut s = svc.borrow_mut();
                match s.import_media_file(&path) {
                    Ok(asset) => {
                        sync_library(
                            &win,
                            &s,
                            &win.get_library_search(),
                            win.get_library_show_archived(),
                        );
                        show_toast(&win, &format!("Imported {}", asset.path), false);
                    }
                    Err(e) => show_toast(&win, &format!("Media import failed: {e}"), true),
                }
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_delete_media(move |id_str: SharedString| {
            let Some(win) = w.upgrade() else { return };
            if let Ok(id) = Uuid::parse_str(id_str.as_str()) {
                let mut s = svc.borrow_mut();
                if s.remove_media(id).is_ok() {
                    sync_library(
                        &win,
                        &s,
                        &win.get_library_search(),
                        win.get_library_show_archived(),
                    );
                    sync_editor(&win, &s);
                    show_toast(&win, "Media removed", false);
                }
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_attach_media_to_question(move || {
            let Some(win) = w.upgrade() else { return };
            let file = rfd::FileDialog::new()
                .add_filter(
                    "Media",
                    &["png", "jpg", "jpeg", "webp", "gif", "mp3", "wav", "mp4"],
                )
                .pick_file();
            if let Some(path) = file {
                let idx = win.get_selected_question_index().max(0) as usize;
                let mut s = svc.borrow_mut();
                if let Ok(asset) = s.import_media_file(&path) {
                    let _ = s.attach_media_to_question(idx, Some(asset));
                    sync_library(
                        &win,
                        &s,
                        &win.get_library_search(),
                        win.get_library_show_archived(),
                    );
                    sync_editor(&win, &s);
                    show_toast(&win, "Media attached to question", false);
                }
            }
        });
    }
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        window.on_clear_question_media(move || {
            let Some(win) = w.upgrade() else { return };
            let idx = win.get_selected_question_index().max(0) as usize;
            let mut s = svc.borrow_mut();
            if s.attach_media_to_question(idx, None).is_ok() {
                sync_editor(&win, &s);
            }
        });
    }

    // Quiz Preview (using shared PresentationController)
    {
        let w = window.as_weak();
        let svc = Rc::clone(&service);
        let pctrl = Rc::clone(&preview_ctrl);
        window.on_start_preview(move || {
            let Some(win) = w.upgrade() else { return };
            let s = svc.borrow();
            let Some(quiz) = s.active_quiz.clone() else {
                return;
            };
            if quiz.questions.is_empty() {
                show_toast(&win, "Add at least one question to preview", true);
                return;
            }
            let mut ctrl = PresentationController::from_quiz(quiz, GameMode::Individual, "Preview");
            let _ = ctrl.start_question();
            win.set_preview_finished(false);
            sync_preview(&win, &ctrl, false, "");
            *pctrl.borrow_mut() = Some(ctrl);
            win.set_show_preview_modal(true);
        });
    }
    {
        let w = window.as_weak();
        let pctrl = Rc::clone(&preview_ctrl);
        window.on_preview_select_option(move |opt_idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let mut guard = pctrl.borrow_mut();
            let Some(ctrl) = guard.as_mut() else { return };
            let mut sub = AnswerSubmission::default();
            if let Some(q) = ctrl.current_question() {
                match q {
                    Question::MultipleChoice(mc) => {
                        if let Some(opt) = mc.options.get(opt_idx.max(0) as usize) {
                            sub.selected_ids.push(opt.id);
                        }
                    }
                    Question::ImageQuestion(iq) => {
                        if let Some(opt) = iq.options.get(opt_idx.max(0) as usize) {
                            sub.selected_ids.push(opt.id);
                        }
                    }
                    Question::MultipleSelect(ms) => {
                        if let Some(opt) = ms.options.get(opt_idx.max(0) as usize) {
                            sub.selected_ids.push(opt.id);
                        }
                    }
                    Question::Poll(p) => {
                        if let Some(opt) = p.options.get(opt_idx.max(0) as usize) {
                            sub.selected_ids.push(opt.id);
                        }
                    }
                    Question::TrueFalse(_) => {
                        sub.true_false = Some(if opt_idx == 0 {
                            TrueFalseAnswer::True
                        } else {
                            TrueFalseAnswer::False
                        });
                    }
                    _ => {}
                }
            }
            if let Ok(rec) = ctrl.submit_answer(&sub) {
                let expl = ctrl
                    .current_question()
                    .and_then(|q| q.meta().explanation.clone())
                    .unwrap_or_default();
                let fb = if rec.is_correct {
                    format!("Correct! +{} pts. {}", rec.points_earned, expl)
                } else {
                    format!("Incorrect (0 pts). {}", expl)
                };
                sync_preview(&win, ctrl, true, &fb);
            }
        });
    }
    {
        let w = window.as_weak();
        let pctrl = Rc::clone(&preview_ctrl);
        window.on_preview_next(move || {
            let Some(win) = w.upgrade() else { return };
            let mut guard = pctrl.borrow_mut();
            let Some(ctrl) = guard.as_mut() else { return };
            if ctrl.next_question().unwrap_or(false) {
                sync_preview(&win, ctrl, false, "");
            } else {
                win.set_preview_finished(true);
            }
        });
    }

    tracing::info!("Quizora Studio ready");
    window.run()?;
    Ok(())
}
