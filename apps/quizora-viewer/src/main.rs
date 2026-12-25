#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use anyhow::Result;
use chrono::Utc;
use quizora_common::{init_logging, AppInfo, AppPaths};
use quizora_presentation::PresentationController;
use quizora_quiz_engine::{AnswerSubmission, GamePhase};
use quizora_quizx::{read_quizx_file, LoadedQuizxPackage};
use quizora_schema::question::TrueFalseAnswer;
use quizora_schema::{GameMode, Question, QuestionKind};
use quizora_settings::AppSettings;
use quizora_storage::open_and_migrate;
use quizora_storage::viewer_repo::{
    list_recent_sessions, save_session, QuestionResultInput, SaveSessionInput,
    SessionParticipantInput,
};
use rusqlite::Connection;
use slint::{ComponentHandle, ModelRc, SharedString, Timer, TimerMode, VecModel};
use std::cell::RefCell;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::Duration;
use uuid::Uuid;

slint::include_modules!();

struct ViewerState {
    conn: Connection,
    settings: AppSettings,
    settings_path: PathBuf,
    loaded: Option<LoadedQuizxPackage>,
    controller: Option<PresentationController>,
    multi_selected: HashSet<Uuid>,
    last_selected_index: Option<usize>,
    revealed: bool,
    last_feedback: String,
    last_is_correct: bool,
}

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

fn sync_home(window: &ViewerWindow, state: &ViewerState) {
    let mut seen = HashSet::new();
    let files: Vec<RecentFileItem> = state
        .settings
        .recent_files
        .iter()
        .filter_map(|p| {
            let canonical = std::fs::canonicalize(p)
                .map(|c| c.display().to_string())
                .unwrap_or_else(|_| p.clone());
            if !seen.insert(canonical) {
                return None;
            }
            let title = Path::new(p)
                .file_stem()
                .and_then(|n| n.to_str())
                .unwrap_or("Quiz")
                .to_string();
            let filename = Path::new(p)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("quiz.quizx")
                .to_string();
            Some(RecentFileItem {
                title: title.into(),
                subtitle: format!("{filename}  •  Quiz Package").into(),
                path: p.clone().into(),
            })
        })
        .collect();
    window.set_recent_files(ModelRc::new(VecModel::from(files)));

    let sessions: Vec<SessionHistoryItem> = list_recent_sessions(&state.conn, 10)
        .unwrap_or_default()
        .into_iter()
        .map(|s| SessionHistoryItem {
            quiz_title: s.quiz_title.into(),
            mode: s.game_mode.into(),
            score: s.total_score as i32,
        })
        .collect();
    window.set_recent_sessions(ModelRc::new(VecModel::from(sessions)));
}

fn load_package_into_info(window: &ViewerWindow, state: &mut ViewerState, path: &Path) {
    match read_quizx_file(path) {
        Ok(pkg) => {
            let qcount = pkg.quiz.questions.len();
            let total_secs: u32 = pkg
                .quiz
                .questions
                .iter()
                .map(|q| q.meta().time_limit_seconds.max(10))
                .sum();
            let mins = (total_secs / 60).max(1);

            window.set_info_title(pkg.quiz.title.clone().into());
            window.set_info_description(pkg.quiz.description.clone().unwrap_or_default().into());
            window.set_info_author(pkg.quiz.author.clone().unwrap_or_default().into());
            window.set_info_question_count(qcount as i32);
            window.set_info_duration(format!("{mins} min").into());

            let p_str = std::fs::canonicalize(path)
                .unwrap_or_else(|_| path.to_path_buf())
                .display()
                .to_string();
            state.settings.recent_files.retain(|x| {
                let cx = std::fs::canonicalize(x)
                    .unwrap_or_else(|_| PathBuf::from(x))
                    .display()
                    .to_string();
                cx != p_str
            });
            state.settings.recent_files.insert(0, p_str);
            state.settings.recent_files.truncate(8);
            let _ = state.settings.save(&state.settings_path);

            state.loaded = Some(pkg);
            sync_home(window, state);
            window.set_screen("info".into());
        }
        Err(e) => {
            window.set_toast_message(e.user_message().into());
            window.set_toast_is_error(true);
        }
    }
}

fn sync_play(window: &ViewerWindow, state: &ViewerState) {
    let Some(ctrl) = &state.controller else {
        return;
    };
    let total = ctrl.total_questions().max(1);
    let idx = ctrl.current_index();
    let score = ctrl.leaderboard().first().map(|p| p.score).unwrap_or(0);
    let secs = ctrl.remaining_seconds();
    let total_ms = u64::from(ctrl.session.timer.duration_seconds) * 1000;
    let timer_ratio = if total_ms > 0 {
        (ctrl.session.timer.remaining_ms as f32 / total_ms as f32).clamp(0.0, 1.0)
    } else {
        1.0
    };

    window.set_play_progress_label(format!("Question {} / {}", idx + 1, total).into());
    window.set_play_progress_ratio(timer_ratio);
    window.set_play_timer_secs(secs as i32);
    window.set_play_timer_urgent(secs <= 5);
    window.set_play_score(score as i32);
    window.set_play_revealed(state.revealed);
    window.set_play_is_correct(state.last_is_correct);
    window.set_play_feedback(state.last_feedback.clone().into());

    if let Some(q) = ctrl.current_question() {
        window.set_play_question_kind(kind_key(q.kind()).into());
        window.set_play_question_text(q.meta().text.clone().into());
        window.set_play_explanation(
            if state.revealed && ctrl.session.quiz.settings.show_explanation {
                q.meta().explanation.clone().unwrap_or_default()
            } else {
                String::new()
            }
            .into(),
        );

        let letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
        let opts: Vec<ViewerOptionItem> = match q {
            Question::MultipleChoice(mc) => mc
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| ViewerOptionItem {
                    index: i as i32,
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: state.last_selected_index == Some(i)
                        || state.multi_selected.contains(&o.id),
                    is_correct: o.id == mc.correct_answer_id,
                })
                .collect(),
            Question::ImageQuestion(iq) => iq
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| ViewerOptionItem {
                    index: i as i32,
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: state.last_selected_index == Some(i)
                        || state.multi_selected.contains(&o.id),
                    is_correct: o.id == iq.correct_answer_id,
                })
                .collect(),
            Question::TrueFalse(tf) => vec![
                ViewerOptionItem {
                    index: 0,
                    letter: "T".into(),
                    text: "True".into(),
                    selected: state.last_selected_index == Some(0),
                    is_correct: tf.correct_answer == TrueFalseAnswer::True,
                },
                ViewerOptionItem {
                    index: 1,
                    letter: "F".into(),
                    text: "False".into(),
                    selected: state.last_selected_index == Some(1),
                    is_correct: tf.correct_answer == TrueFalseAnswer::False,
                },
            ],
            Question::MultipleSelect(ms) => ms
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| ViewerOptionItem {
                    index: i as i32,
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: state.multi_selected.contains(&o.id),
                    is_correct: ms.correct_answer_ids.contains(&o.id),
                })
                .collect(),
            Question::Poll(p) => p
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| ViewerOptionItem {
                    index: i as i32,
                    letter: letters.get(i).copied().unwrap_or("?").into(),
                    text: o.text.clone().into(),
                    selected: state.last_selected_index == Some(i)
                        || state.multi_selected.contains(&o.id),
                    is_correct: false,
                })
                .collect(),
            Question::MatchingPairs(mp) => mp
                .pairs
                .iter()
                .enumerate()
                .map(|(i, pair)| ViewerOptionItem {
                    index: i as i32,
                    letter: format!("{}", i + 1).into(),
                    text: format!("{}  ↔  {}", pair.left, pair.right).into(),
                    selected: false,
                    is_correct: true,
                })
                .collect(),
            Question::Ordering(ord) => ord
                .items
                .iter()
                .enumerate()
                .map(|(i, item)| ViewerOptionItem {
                    index: i as i32,
                    letter: format!("{}", i + 1).into(),
                    text: item.text.clone().into(),
                    selected: false,
                    is_correct: true,
                })
                .collect(),
            _ => Vec::new(),
        };
        window.set_play_options(ModelRc::new(VecModel::from(opts)));
    }
}

fn finalize_results(window: &ViewerWindow, state: &mut ViewerState) {
    let Some(ctrl) = &state.controller else {
        return;
    };
    let summary = ctrl.summary();
    let board = ctrl.leaderboard();

    window.set_result_score(summary.total_score as i32);
    window.set_result_correct(summary.correct_count as i32);
    window.set_result_incorrect(summary.incorrect_count as i32);
    window.set_result_accuracy(format!("{:.0}%", summary.accuracy_percent).into());
    window
        .set_result_avg_time(format!("{:.1}s", summary.average_response_ms as f64 / 1000.0).into());

    let entries: Vec<LeaderboardEntry> = board
        .iter()
        .enumerate()
        .map(|(i, p)| LeaderboardEntry {
            rank: (i + 1) as i32,
            name: p.name.clone().into(),
            score: p.score as i32,
        })
        .collect();
    window.set_leaderboard(ModelRc::new(VecModel::from(entries)));

    // Persist session to SQLite
    let pkg_id = state
        .loaded
        .as_ref()
        .map(|l| l.manifest.package_id)
        .unwrap_or(ctrl.session.quiz.id);
    let participants: Vec<SessionParticipantInput> = board
        .iter()
        .map(|p| SessionParticipantInput {
            id: p.id,
            name: p.name.clone(),
            participant_type: "individual".into(),
            color: p.color.clone(),
            total_score: p.score,
        })
        .collect();
    let results: Vec<QuestionResultInput> = ctrl
        .session
        .answers
        .iter()
        .map(|a| QuestionResultInput {
            participant_id: a.participant_id,
            question_id: a.question_id,
            selected_answers: Vec::new(),
            is_correct: a.is_correct,
            points_earned: a.points_earned,
            response_time_ms: a.response_time_ms,
        })
        .collect();

    let _ = save_session(
        &mut state.conn,
        &SaveSessionInput {
            session_id: ctrl.session.id,
            package_id: pkg_id,
            quiz_title: &ctrl.session.quiz.title,
            game_mode: match ctrl.session.game_mode {
                GameMode::Individual => "individual",
                GameMode::Team => "team",
                GameMode::SelfPaced => "self_paced",
            },
            started_at: ctrl.session.started_at,
            completed_at: Utc::now(),
            participants: &participants,
            results: &results,
        },
    );
    sync_home(window, state);
    window.set_screen("results".into());
}

fn main() -> Result<()> {
    let paths = AppPaths::resolve_and_create()?;
    init_logging("quizora-viewer", Some(&paths.logs_dir));

    let conn = open_and_migrate(&paths.database_path())?;
    let settings_path = paths.settings_path("viewer");
    let settings = AppSettings::load_or_default(&settings_path).unwrap_or_default();

    let state = Rc::new(RefCell::new(ViewerState {
        conn,
        settings,
        settings_path,
        loaded: None,
        controller: None,
        multi_selected: HashSet::new(),
        last_selected_index: None,
        revealed: false,
        last_feedback: String::new(),
        last_is_correct: false,
    }));

    let window = ViewerWindow::new()?;
    window.set_app_name(AppInfo::VIEWER.product_name.into());
    window.set_app_version(AppInfo::VIEWER.version.into());
    window.set_copyright_text(AppInfo::VIEWER.copyright.into());
    window.set_slint_attribution(AppInfo::VIEWER.slint_attribution.into());

    sync_home(&window, &state.borrow());

    // Handle CLI .quizx file argument (Windows file association / Open With)
    if let Some(arg_path) = std::env::args().nth(1) {
        let p = PathBuf::from(arg_path);
        if p.exists() {
            load_package_into_info(&window, &mut state.borrow_mut(), &p);
        }
    }

    // Countdown Timer (smooth ~60fps delta tick using Instant; full UI sync only when integer second changes)
    let timer = Timer::default();
    let last_tick = Rc::new(RefCell::new(std::time::Instant::now()));
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        let lt = Rc::clone(&last_tick);
        timer.start(TimerMode::Repeated, Duration::from_millis(16), move || {
            let now = std::time::Instant::now();
            let elapsed_ms = {
                let mut prev = lt.borrow_mut();
                let ms = now.duration_since(*prev).as_millis() as u64;
                if ms == 0 {
                    return;
                }
                *prev = now;
                // Cap huge jump (e.g. debugger/sleep) while preserving smooth normal frames
                ms.min(1000)
            };

            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            let prev_secs = s.controller.as_ref().map(|c| c.remaining_seconds());
            let expired = if let Some(ctrl) = s.controller.as_mut() {
                if ctrl.phase() == GamePhase::Answering {
                    ctrl.tick(elapsed_ms).unwrap_or(false)
                } else {
                    false
                }
            } else {
                false
            };
            if expired {
                s.revealed = true;
                s.last_is_correct = false;
                s.last_feedback = "Time's up! (0 pts)".into();
            }
            if let Some(ctrl) = s.controller.as_ref() {
                if win.get_screen() == "play" {
                    let cur_secs = ctrl.remaining_seconds();
                    if expired || prev_secs != Some(cur_secs) {
                        sync_play(&win, &s);
                    } else {
                        let total_ms = u64::from(ctrl.session.timer.duration_seconds) * 1000;
                        let timer_ratio = if total_ms > 0 {
                            (ctrl.session.timer.remaining_ms as f32 / total_ms as f32)
                                .clamp(0.0, 1.0)
                        } else {
                            1.0
                        };
                        win.set_play_progress_ratio(timer_ratio);
                    }
                }
            }
        });
    }

    // Open File Dialog
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_open_file_dialog(move || {
            let Some(win) = w.upgrade() else { return };
            let file = rfd::FileDialog::new()
                .add_filter("Quizora Package", &["quizx"])
                .pick_file();
            if let Some(path) = file {
                load_package_into_info(&win, &mut st.borrow_mut(), &path);
            }
        });
    }

    // Open Recent File
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_open_recent_file(move |path_str: SharedString| {
            let Some(win) = w.upgrade() else { return };
            load_package_into_info(&win, &mut st.borrow_mut(), Path::new(path_str.as_str()));
        });
    }

    // Start Quiz
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_start_quiz(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            let Some(pkg) = s.loaded.as_ref() else { return };
            if pkg.quiz.questions.is_empty() {
                win.set_toast_message("This .quizx package contains no questions.".into());
                win.set_toast_is_error(true);
                return;
            }
            let mode = match win.get_selected_mode_index() {
                1 => GameMode::Team,
                2 => GameMode::SelfPaced,
                _ => GameMode::Individual,
            };
            let pname = win.get_participant_name().trim().to_string();
            let name = if pname.is_empty() {
                "Classroom".to_string()
            } else {
                pname
            };
            let mut ctrl = PresentationController::from_quiz(pkg.quiz.clone(), mode, name);
            let _ = ctrl.start_question();
            s.controller = Some(ctrl);
            s.multi_selected.clear();
            s.last_selected_index = None;
            s.revealed = false;
            s.last_feedback.clear();
            win.set_play_text_answer("".into());
            sync_play(&win, &s);
            win.set_screen("play".into());
        });
    }

    // Select Option
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_select_option(move |opt_idx: i32| {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            let mut submit_now: Option<AnswerSubmission> = None;
            let idx = opt_idx.max(0) as usize;

            if let Some(ctrl) = s.controller.as_ref() {
                if let Some(q) = ctrl.current_question() {
                    match q {
                        Question::MultipleChoice(mc) => {
                            if let Some(opt) = mc.options.get(idx) {
                                submit_now = Some(AnswerSubmission {
                                    selected_ids: vec![opt.id],
                                    ..Default::default()
                                });
                            }
                        }
                        Question::ImageQuestion(iq) => {
                            if let Some(opt) = iq.options.get(idx) {
                                submit_now = Some(AnswerSubmission {
                                    selected_ids: vec![opt.id],
                                    ..Default::default()
                                });
                            }
                        }
                        Question::Poll(p) => {
                            if let Some(opt) = p.options.get(idx) {
                                submit_now = Some(AnswerSubmission {
                                    selected_ids: vec![opt.id],
                                    ..Default::default()
                                });
                            }
                        }
                        Question::TrueFalse(_) => {
                            submit_now = Some(AnswerSubmission {
                                true_false: Some(if idx == 0 {
                                    TrueFalseAnswer::True
                                } else {
                                    TrueFalseAnswer::False
                                }),
                                ..Default::default()
                            });
                        }
                        Question::MultipleSelect(ms) => {
                            if let Some(opt) = ms.options.get(idx) {
                                let oid = opt.id;
                                if !s.multi_selected.remove(&oid) {
                                    s.multi_selected.insert(oid);
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }

            if let Some(sub) = submit_now {
                s.last_selected_index = Some(idx);
                if let Some(ctrl) = s.controller.as_mut() {
                    if let Ok(rec) = ctrl.submit_answer(&sub) {
                        s.revealed = true;
                        s.last_is_correct = rec.is_correct;
                        s.last_feedback = if rec.is_correct {
                            format!("Correct! +{} pts", rec.points_earned)
                        } else {
                            "Incorrect (0 pts)".into()
                        };
                    }
                }
            }
            sync_play(&win, &s);
        });
    }

    // Submit Multi-Select or Text Answer
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_submit_multi_or_text(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            let multi: Vec<Uuid> = s.multi_selected.iter().copied().collect();
            let text_ans = win.get_play_text_answer().to_string();

            if let Some(ctrl) = s.controller.as_mut() {
                let sub = AnswerSubmission {
                    selected_ids: multi,
                    text: if text_ans.trim().is_empty() {
                        None
                    } else {
                        Some(text_ans)
                    },
                    ..Default::default()
                };
                if let Ok(rec) = ctrl.submit_answer(&sub) {
                    s.revealed = true;
                    s.last_is_correct = rec.is_correct;
                    s.last_feedback = if rec.is_correct {
                        format!("Correct! +{} pts", rec.points_earned)
                    } else {
                        "Answer Recorded".into()
                    };
                }
            }
            sync_play(&win, &s);
        });
    }

    // Next Question
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_next_question(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            let has_next = s
                .controller
                .as_mut()
                .and_then(|c| c.next_question().ok())
                .unwrap_or(false);
            if has_next {
                s.multi_selected.clear();
                s.last_selected_index = None;
                s.revealed = false;
                s.last_feedback.clear();
                win.set_play_text_answer("".into());
                sync_play(&win, &s);
            } else {
                finalize_results(&win, &mut s);
            }
        });
    }

    // Restart Quiz
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_restart_quiz(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            if let Some(ctrl) = s.controller.as_mut() {
                ctrl.restart();
                let _ = ctrl.start_question();
            }
            s.multi_selected.clear();
            s.last_selected_index = None;
            s.revealed = false;
            s.last_feedback.clear();
            win.set_play_text_answer("".into());
            sync_play(&win, &s);
            win.set_screen("play".into());
        });
    }

    // Back to Home
    {
        let w = window.as_weak();
        let st = Rc::clone(&state);
        window.on_back_to_home(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            s.controller = None;
            sync_home(&win, &s);
            win.set_screen("home".into());
        });
    }

    // Fullscreen Toggle
    {
        let w = window.as_weak();
        window.on_toggle_fullscreen(move || {
            let Some(win) = w.upgrade() else { return };
            let next = !win.get_is_fullscreen();
            win.window().set_fullscreen(next);
            win.set_is_fullscreen(next);
        });
    }

    tracing::info!("Quizora Viewer ready");
    window.run()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use quizora_quizx::write_quizx_atomic;
    use quizora_schema::question::{
        AnswerOption, Difficulty, MultipleChoiceQuestion, QuestionMeta,
    };
    use quizora_schema::Quiz;
    use std::collections::HashMap;

    #[test]
    fn studio_quizx_opens_and_plays_offline_in_viewer() {
        let dir = tempfile::tempdir().unwrap();
        let pkg_path = dir.path().join("classroom.quizx");

        let mut quiz = Quiz::new_draft("Classroom Geography");
        let opt_ok = Uuid::new_v4();
        let opt_bad = Uuid::new_v4();
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "Capital of Azerbaijan?".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 30,
                    explanation: Some("Baku is the capital.".into()),
                    order: 0,
                    difficulty: Difficulty::Easy,
                    randomize_options: false,
                },
                options: vec![
                    AnswerOption {
                        id: opt_ok,
                        text: "Baku".into(),
                        media_id: None,
                    },
                    AnswerOption {
                        id: opt_bad,
                        text: "Ganja".into(),
                        media_id: None,
                    },
                ],
                correct_answer_id: opt_ok,
            }));

        write_quizx_atomic(&pkg_path, &quiz, &HashMap::new()).unwrap();

        let loaded = read_quizx_file(&pkg_path).unwrap();
        let mut ctrl =
            PresentationController::from_quiz(loaded.quiz, GameMode::Individual, "Class 10A");
        ctrl.start_question().unwrap();
        let rec = ctrl
            .submit_answer(&AnswerSubmission {
                selected_ids: vec![opt_ok],
                ..Default::default()
            })
            .unwrap();
        assert!(rec.is_correct);
        assert!(rec.points_earned >= 1000);
        assert!(!ctrl.next_question().unwrap());
        assert_eq!(ctrl.phase(), GamePhase::Results);
        assert_eq!(ctrl.summary().correct_count, 1);

        let mut conn = open_and_migrate(&dir.path().join("viewer.db")).unwrap();
        save_session(
            &mut conn,
            &SaveSessionInput {
                session_id: ctrl.session.id,
                package_id: loaded.manifest.package_id,
                quiz_title: &ctrl.session.quiz.title,
                game_mode: "individual",
                started_at: ctrl.session.started_at,
                completed_at: Utc::now(),
                participants: &[SessionParticipantInput {
                    id: ctrl.active_participant_id,
                    name: "Class 10A".into(),
                    participant_type: "individual".into(),
                    color: None,
                    total_score: ctrl.summary().total_score,
                }],
                results: &[QuestionResultInput {
                    participant_id: ctrl.active_participant_id,
                    question_id: rec.question_id,
                    selected_answers: vec![opt_ok.to_string()],
                    is_correct: true,
                    points_earned: rec.points_earned,
                    response_time_ms: rec.response_time_ms,
                }],
            },
        )
        .unwrap();

        let history = list_recent_sessions(&conn, 5).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].quiz_title, "Classroom Geography");
    }
}
