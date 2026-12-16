use chrono::Utc;
use quizora_import_export::{export_quiz_from_storage, import_quizx_to_storage, ImportExportError};
use quizora_media::{
    detect_media_type, sha256_hex, MediaError, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES,
};
use quizora_quizx::QuizxManifest;
use quizora_schema::question::{
    AnswerOption, Difficulty, FillInTheBlankQuestion, MatchingPair, MatchingPairsQuestion,
    MultipleChoiceQuestion, MultipleSelectQuestion, OpenEndedQuestion, OrderingItem,
    OrderingQuestion, PollQuestion, QuestionMeta, ShortAnswerQuestion, TrueFalseAnswer,
    TrueFalseQuestion,
};
use quizora_schema::{MediaAsset, MediaType, Question, QuestionKind, Quiz};
use quizora_storage::studio_repo::{
    delete_media_asset, delete_quiz, list_all_media_assets, list_quizzes, list_recent_activity,
    list_templates, load_quiz, load_template, record_recent_activity, save_media_asset, save_quiz,
    save_template, set_quiz_archived, set_quiz_favorite, QuizSummary, QuizTemplateRecord,
    RecentActivityItem,
};
use quizora_storage::StorageError;
use rusqlite::Connection;
use std::path::Path;
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("Storage error: {0}")]
    Storage(#[from] StorageError),
    #[error("Import/Export error: {0}")]
    ImportExport(#[from] ImportExportError),
    #[error("Media error: {0}")]
    Media(#[from] MediaError),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("No active quiz is open")]
    NoActiveQuiz,
    #[error("Question index {0} out of bounds")]
    InvalidQuestionIndex(usize),
}

/// Undo/Redo command history for the Studio Quiz Editor.
#[derive(Debug, Default)]
pub struct UndoStack {
    undo_snapshots: Vec<Quiz>,
    redo_snapshots: Vec<Quiz>,
}

impl UndoStack {
    pub fn push(&mut self, snapshot: Quiz) {
        self.undo_snapshots.push(snapshot);
        self.redo_snapshots.clear();
    }

    pub fn undo(&mut self, current: Quiz) -> Option<Quiz> {
        let prev = self.undo_snapshots.pop()?;
        self.redo_snapshots.push(current);
        Some(prev)
    }

    pub fn redo(&mut self, current: Quiz) -> Option<Quiz> {
        let next = self.redo_snapshots.pop()?;
        self.undo_snapshots.push(current);
        Some(next)
    }

    pub fn clear(&mut self) {
        self.undo_snapshots.clear();
        self.redo_snapshots.clear();
    }

    pub fn can_undo(&self) -> bool {
        !self.undo_snapshots.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo_snapshots.is_empty()
    }
}

/// Constructs a default `Question` for any of the 9 Quizora 2.0 question types.
pub fn build_default_question(kind: QuestionKind, order: usize) -> Question {
    let meta = QuestionMeta {
        id: Uuid::new_v4(),
        text: "New Question".to_string(),
        media_id: None,
        points: 1000,
        time_limit_seconds: 30,
        explanation: None,
        order,
        difficulty: Difficulty::Medium,
        randomize_options: false,
    };

    match kind {
        QuestionKind::MultipleChoice | QuestionKind::ImageQuestion => {
            let opt1 = AnswerOption {
                id: Uuid::new_v4(),
                text: "Option A".into(),
                media_id: None,
            };
            let opt2 = AnswerOption {
                id: Uuid::new_v4(),
                text: "Option B".into(),
                media_id: None,
            };
            let correct_id = opt1.id;
            Question::MultipleChoice(MultipleChoiceQuestion {
                meta,
                options: vec![opt1, opt2],
                correct_answer_id: correct_id,
            })
        }
        QuestionKind::TrueFalse => Question::TrueFalse(TrueFalseQuestion {
            meta,
            correct_answer: TrueFalseAnswer::True,
        }),
        QuestionKind::MultipleSelect => {
            let opt1 = AnswerOption {
                id: Uuid::new_v4(),
                text: "Choice 1".into(),
                media_id: None,
            };
            let opt2 = AnswerOption {
                id: Uuid::new_v4(),
                text: "Choice 2".into(),
                media_id: None,
            };
            let correct_id = opt1.id;
            Question::MultipleSelect(MultipleSelectQuestion {
                meta,
                options: vec![opt1, opt2],
                correct_answer_ids: vec![correct_id],
                allow_partial_credit: false,
            })
        }
        QuestionKind::ShortAnswer => Question::ShortAnswer(ShortAnswerQuestion {
            meta,
            accepted_answers: vec!["Answer".into()],
            case_sensitive: false,
            normalize_whitespace: true,
        }),
        QuestionKind::FillInTheBlank => Question::FillInTheBlank(FillInTheBlankQuestion {
            meta: QuestionMeta {
                text: "The capital of Azerbaijan is ___.".into(),
                ..meta
            },
            accepted_answers: vec!["Baku".into()],
            case_sensitive: false,
            normalize_whitespace: true,
        }),
        QuestionKind::MatchingPairs => Question::MatchingPairs(MatchingPairsQuestion {
            meta,
            pairs: vec![
                MatchingPair {
                    id: Uuid::new_v4(),
                    left: "Item 1".into(),
                    right: "Match 1".into(),
                },
                MatchingPair {
                    id: Uuid::new_v4(),
                    left: "Item 2".into(),
                    right: "Match 2".into(),
                },
            ],
        }),
        QuestionKind::Ordering => Question::Ordering(OrderingQuestion {
            meta,
            items: vec![
                OrderingItem {
                    id: Uuid::new_v4(),
                    text: "Step 1".into(),
                    correct_position: 0,
                },
                OrderingItem {
                    id: Uuid::new_v4(),
                    text: "Step 2".into(),
                    correct_position: 1,
                },
            ],
            allow_partial_credit: false,
        }),
        QuestionKind::Poll => Question::Poll(PollQuestion {
            meta,
            options: vec![
                AnswerOption {
                    id: Uuid::new_v4(),
                    text: "Agree".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: Uuid::new_v4(),
                    text: "Disagree".into(),
                    media_id: None,
                },
            ],
            allow_multiple_selections: false,
        }),
        QuestionKind::OpenEnded => Question::OpenEnded(OpenEndedQuestion {
            meta,
            rubric: None,
            max_length: Some(500),
        }),
    }
}

#[derive(Debug, Clone)]
pub struct QuizSettingsUpdateInput {
    pub title: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub time_bonus_scoring: bool,
    pub shuffle_questions: bool,
    pub shuffle_answers: bool,
    pub show_correct_answer: bool,
    pub show_explanation: bool,
}

#[derive(Debug, Clone)]
pub struct QuestionUpdateInput {
    pub text: String,
    pub points: u32,
    pub time_limit_seconds: u32,
    pub difficulty: Difficulty,
    pub explanation: Option<String>,
    pub randomize_options: bool,
}

/// Central Studio application service separating domain/persistence logic from Slint UI.
pub struct StudioService {
    conn: Connection,
    pub active_quiz: Option<Quiz>,
    pub dirty: bool,
    pub undo_stack: UndoStack,
}

impl StudioService {
    pub fn new(conn: Connection) -> Self {
        Self {
            conn,
            active_quiz: None,
            dirty: false,
            undo_stack: UndoStack::default(),
        }
    }

    pub fn connection(&self) -> &Connection {
        &self.conn
    }

    pub fn create_quiz(
        &mut self,
        title: impl Into<String>,
        category: Option<String>,
    ) -> Result<Quiz, CoreError> {
        let mut quiz = Quiz::new_draft(title);
        quiz.category = category;
        quiz.questions
            .push(build_default_question(QuestionKind::MultipleChoice, 0));
        save_quiz(&mut self.conn, &quiz)?;
        record_recent_activity(&self.conn, &quiz.id.to_string(), "quiz", &quiz.title, None)?;
        self.undo_stack.clear();
        self.active_quiz = Some(quiz.clone());
        self.dirty = false;
        Ok(quiz)
    }

    pub fn open_quiz(&mut self, quiz_id: Uuid) -> Result<Quiz, CoreError> {
        let quiz = load_quiz(&self.conn, quiz_id)?;
        record_recent_activity(&self.conn, &quiz.id.to_string(), "quiz", &quiz.title, None)?;
        self.undo_stack.clear();
        self.active_quiz = Some(quiz.clone());
        self.dirty = false;
        Ok(quiz)
    }

    pub fn save_active_quiz(&mut self) -> Result<(), CoreError> {
        let quiz = self.active_quiz.as_mut().ok_or(CoreError::NoActiveQuiz)?;
        quiz.updated_at = Utc::now();
        save_quiz(&mut self.conn, quiz)?;
        self.dirty = false;
        Ok(())
    }

    fn mutate_active<F>(&mut self, f: F) -> Result<(), CoreError>
    where
        F: FnOnce(&mut Quiz) -> Result<(), CoreError>,
    {
        let current = self.active_quiz.clone().ok_or(CoreError::NoActiveQuiz)?;
        self.undo_stack.push(current);
        let quiz = self.active_quiz.as_mut().ok_or(CoreError::NoActiveQuiz)?;
        if let Err(e) = f(quiz) {
            if let Some(prev) = self.undo_stack.undo_snapshots.pop() {
                self.active_quiz = Some(prev);
            }
            return Err(e);
        }
        quiz.updated_at = Utc::now();
        self.dirty = true;
        Ok(())
    }

    pub fn set_quiz_title(&mut self, title: String) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            q.title = title;
            Ok(())
        })
    }

    pub fn add_question(&mut self, kind: QuestionKind) -> Result<usize, CoreError> {
        let mut new_idx = 0;
        self.mutate_active(|q| {
            new_idx = q.questions.len();
            q.questions.push(build_default_question(kind, new_idx));
            Ok(())
        })?;
        Ok(new_idx)
    }

    pub fn duplicate_question(&mut self, index: usize) -> Result<usize, CoreError> {
        let mut new_idx = 0;
        self.mutate_active(|q| {
            let mut cloned = q
                .questions
                .get(index)
                .cloned()
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            cloned.meta_mut().id = Uuid::new_v4();
            cloned.meta_mut().text = format!("{} (Copy)", cloned.meta().text);
            new_idx = index + 1;
            q.questions.insert(new_idx, cloned);
            for (i, item) in q.questions.iter_mut().enumerate() {
                item.meta_mut().order = i;
            }
            Ok(())
        })?;
        Ok(new_idx)
    }

    pub fn delete_question(&mut self, index: usize) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if index >= q.questions.len() {
                return Err(CoreError::InvalidQuestionIndex(index));
            }
            q.questions.remove(index);
            for (i, item) in q.questions.iter_mut().enumerate() {
                item.meta_mut().order = i;
            }
            Ok(())
        })
    }

    pub fn move_question(&mut self, from: usize, to: usize) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if from >= q.questions.len() {
                return Err(CoreError::InvalidQuestionIndex(from));
            }
            if to >= q.questions.len() {
                return Err(CoreError::InvalidQuestionIndex(to));
            }
            let item = q.questions.remove(from);
            q.questions.insert(to, item);
            for (i, item) in q.questions.iter_mut().enumerate() {
                item.meta_mut().order = i;
            }
            Ok(())
        })
    }

    pub fn update_question_details(
        &mut self,
        index: usize,
        input: QuestionUpdateInput,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            let item = q
                .questions
                .get_mut(index)
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            let meta = item.meta_mut();
            meta.text = input.text;
            meta.points = input.points;
            meta.time_limit_seconds = input.time_limit_seconds;
            meta.difficulty = input.difficulty;
            meta.explanation = input.explanation;
            meta.randomize_options = input.randomize_options;
            Ok(())
        })
    }

    pub fn undo(&mut self) -> bool {
        if let Some(current) = self.active_quiz.take() {
            if let Some(prev) = self.undo_stack.undo(current.clone()) {
                self.active_quiz = Some(prev);
                self.dirty = true;
                return true;
            }
            self.active_quiz = Some(current);
        }
        false
    }

    pub fn redo(&mut self) -> bool {
        if let Some(current) = self.active_quiz.take() {
            if let Some(next) = self.undo_stack.redo(current.clone()) {
                self.active_quiz = Some(next);
                self.dirty = true;
                return true;
            }
            self.active_quiz = Some(current);
        }
        false
    }

    pub fn list_library(&self, include_archived: bool) -> Result<Vec<QuizSummary>, CoreError> {
        Ok(list_quizzes(&self.conn, include_archived)?)
    }

    pub fn list_recent(&self, limit: usize) -> Result<Vec<RecentActivityItem>, CoreError> {
        Ok(list_recent_activity(&self.conn, limit)?)
    }

    pub fn toggle_favorite(&self, quiz_id: Uuid, favorite: bool) -> Result<(), CoreError> {
        Ok(set_quiz_favorite(&self.conn, quiz_id, favorite)?)
    }

    pub fn toggle_archive(&self, quiz_id: Uuid, archived: bool) -> Result<(), CoreError> {
        Ok(set_quiz_archived(&self.conn, quiz_id, archived)?)
    }

    pub fn remove_quiz(&mut self, quiz_id: Uuid) -> Result<(), CoreError> {
        delete_quiz(&self.conn, quiz_id)?;
        if self.active_quiz.as_ref().map(|q| q.id) == Some(quiz_id) {
            self.active_quiz = None;
            self.dirty = false;
            self.undo_stack.clear();
        }
        Ok(())
    }

    pub fn import_media_file(&mut self, path: &Path) -> Result<MediaAsset, CoreError> {
        let filename = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("asset.bin");
        let (media_type, mime) = detect_media_type(filename)?;
        let bytes = std::fs::read(path)?;
        let size = bytes.len() as u64;
        let limit = match media_type {
            MediaType::Image => MAX_IMAGE_BYTES,
            MediaType::Audio => MAX_AUDIO_BYTES,
            MediaType::Video => MAX_VIDEO_BYTES,
        };
        if size > limit {
            return Err(CoreError::Media(MediaError::FileTooLarge { size, limit }));
        }

        let id = Uuid::new_v4();
        let folder = match media_type {
            MediaType::Image => "images",
            MediaType::Audio => "audio",
            MediaType::Video => "videos",
        };
        let ext = filename
            .rsplit('.')
            .next()
            .unwrap_or("bin")
            .to_ascii_lowercase();
        let archive_path = format!("assets/{folder}/{id}.{ext}");
        let asset = MediaAsset {
            id,
            media_type,
            path: archive_path,
            mime_type: mime.to_string(),
            size_bytes: size,
            original_filename: Some(filename.to_string()),
            sha256: Some(sha256_hex(&bytes)),
        };

        let quiz_id = self.active_quiz.as_ref().map(|q| q.id);
        save_media_asset(&self.conn, quiz_id, &asset, &bytes)?;
        if let Some(quiz) = &mut self.active_quiz {
            quiz.media_assets.push(asset.clone());
            self.dirty = true;
        }
        Ok(asset)
    }

    pub fn save_active_as_template(
        &self,
        title: &str,
        category: &str,
        description: Option<&str>,
    ) -> Result<Uuid, CoreError> {
        let quiz = self.active_quiz.as_ref().ok_or(CoreError::NoActiveQuiz)?;
        Ok(save_template(
            &self.conn,
            title,
            category,
            description,
            quiz,
        )?)
    }

    pub fn list_templates(&self) -> Result<Vec<QuizTemplateRecord>, CoreError> {
        Ok(list_templates(&self.conn)?)
    }

    pub fn export_active_quizx(&mut self, dest_path: &Path) -> Result<QuizxManifest, CoreError> {
        self.save_active_quiz()?;
        let quiz_id = self.active_quiz.as_ref().ok_or(CoreError::NoActiveQuiz)?.id;
        Ok(export_quiz_from_storage(&self.conn, quiz_id, dest_path)?)
    }

    pub fn import_quizx(&mut self, src_path: &Path) -> Result<Quiz, CoreError> {
        let (quiz, _) = import_quizx_to_storage(&mut self.conn, src_path)?;
        self.undo_stack.clear();
        self.active_quiz = Some(quiz.clone());
        self.dirty = false;
        Ok(quiz)
    }

    pub fn create_from_template(&mut self, template_id: Uuid) -> Result<Quiz, CoreError> {
        let tpl = load_template(&self.conn, template_id)?;
        let mut quiz = tpl.quiz;
        let now = Utc::now();
        quiz.id = Uuid::new_v4();
        quiz.title = format!("{} (From Template)", tpl.title);
        quiz.created_at = now;
        quiz.updated_at = now;
        for q in &mut quiz.questions {
            q.meta_mut().id = Uuid::new_v4();
        }
        save_quiz(&mut self.conn, &quiz)?;
        record_recent_activity(&self.conn, &quiz.id.to_string(), "quiz", &quiz.title, None)?;
        self.undo_stack.clear();
        self.active_quiz = Some(quiz.clone());
        self.dirty = false;
        Ok(quiz)
    }

    pub fn update_quiz_settings(
        &mut self,
        input: QuizSettingsUpdateInput,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            q.title = input.title;
            q.description = input.description;
            q.category = input.category;
            q.settings.time_bonus_scoring = input.time_bonus_scoring;
            q.settings.shuffle_questions = input.shuffle_questions;
            q.settings.shuffle_answers = input.shuffle_answers;
            q.settings.show_correct_answer = input.show_correct_answer;
            q.settings.show_explanation = input.show_explanation;
            Ok(())
        })
    }

    pub fn list_media(&self) -> Result<Vec<MediaAsset>, CoreError> {
        Ok(list_all_media_assets(&self.conn)?)
    }

    pub fn remove_media(&mut self, asset_id: Uuid) -> Result<(), CoreError> {
        delete_media_asset(&self.conn, asset_id)?;
        if let Some(quiz) = &mut self.active_quiz {
            quiz.media_assets.retain(|a| a.id != asset_id);
            for q in &mut quiz.questions {
                if q.meta().media_id == Some(asset_id) {
                    q.meta_mut().media_id = None;
                }
            }
            self.dirty = true;
        }
        Ok(())
    }

    pub fn attach_media_to_question(
        &mut self,
        index: usize,
        asset: Option<MediaAsset>,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            let item = q
                .questions
                .get_mut(index)
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            item.meta_mut().media_id = asset.as_ref().map(|a| a.id);
            if let Some(a) = asset {
                if !q.media_assets.iter().any(|existing| existing.id == a.id) {
                    q.media_assets.push(a);
                }
            }
            Ok(())
        })
    }

    pub fn add_option(&mut self, index: usize) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            let item = q
                .questions
                .get_mut(index)
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            let opt = AnswerOption {
                id: Uuid::new_v4(),
                text: "New Option".into(),
                media_id: None,
            };
            match item {
                Question::MultipleChoice(mc) if mc.options.len() < 6 => mc.options.push(opt),
                Question::ImageQuestion(iq) if iq.options.len() < 6 => iq.options.push(opt),
                Question::MultipleSelect(ms) if ms.options.len() < 8 => ms.options.push(opt),
                Question::Poll(p) if p.options.len() < 8 => p.options.push(opt),
                _ => {}
            }
            Ok(())
        })
    }

    pub fn remove_option(&mut self, index: usize, opt_index: usize) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            let item = q
                .questions
                .get_mut(index)
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            match item {
                Question::MultipleChoice(mc)
                    if mc.options.len() > 2 && opt_index < mc.options.len() =>
                {
                    let removed = mc.options.remove(opt_index);
                    if mc.correct_answer_id == removed.id {
                        mc.correct_answer_id = mc.options[0].id;
                    }
                }
                Question::ImageQuestion(iq)
                    if iq.options.len() > 2 && opt_index < iq.options.len() =>
                {
                    let removed = iq.options.remove(opt_index);
                    if iq.correct_answer_id == removed.id {
                        iq.correct_answer_id = iq.options[0].id;
                    }
                }
                Question::MultipleSelect(ms)
                    if ms.options.len() > 2 && opt_index < ms.options.len() =>
                {
                    let removed = ms.options.remove(opt_index);
                    ms.correct_answer_ids.retain(|id| *id != removed.id);
                    if ms.correct_answer_ids.is_empty() {
                        ms.correct_answer_ids.push(ms.options[0].id);
                    }
                }
                Question::Poll(p) if p.options.len() > 2 && opt_index < p.options.len() => {
                    p.options.remove(opt_index);
                }
                _ => {}
            }
            Ok(())
        })
    }

    pub fn update_option(
        &mut self,
        index: usize,
        opt_index: usize,
        text: String,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            let item = q
                .questions
                .get_mut(index)
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            match item {
                Question::MultipleChoice(mc) => {
                    if let Some(opt) = mc.options.get_mut(opt_index) {
                        opt.text = text;
                    }
                }
                Question::ImageQuestion(iq) => {
                    if let Some(opt) = iq.options.get_mut(opt_index) {
                        opt.text = text;
                    }
                }
                Question::MultipleSelect(ms) => {
                    if let Some(opt) = ms.options.get_mut(opt_index) {
                        opt.text = text;
                    }
                }
                Question::Poll(p) => {
                    if let Some(opt) = p.options.get_mut(opt_index) {
                        opt.text = text;
                    }
                }
                _ => {}
            }
            Ok(())
        })
    }

    pub fn toggle_option_correct(
        &mut self,
        index: usize,
        opt_index: usize,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            let item = q
                .questions
                .get_mut(index)
                .ok_or(CoreError::InvalidQuestionIndex(index))?;
            match item {
                Question::MultipleChoice(mc) => {
                    if let Some(opt) = mc.options.get(opt_index) {
                        mc.correct_answer_id = opt.id;
                    }
                }
                Question::ImageQuestion(iq) => {
                    if let Some(opt) = iq.options.get(opt_index) {
                        iq.correct_answer_id = opt.id;
                    }
                }
                Question::MultipleSelect(ms) => {
                    if let Some(opt) = ms.options.get(opt_index) {
                        if ms.correct_answer_ids.contains(&opt.id) {
                            if ms.correct_answer_ids.len() > 1 {
                                ms.correct_answer_ids.retain(|id| *id != opt.id);
                            }
                        } else {
                            ms.correct_answer_ids.push(opt.id);
                        }
                    }
                }
                _ => {}
            }
            Ok(())
        })
    }

    pub fn set_true_false_answer(
        &mut self,
        index: usize,
        answer: TrueFalseAnswer,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if let Some(Question::TrueFalse(tf)) = q.questions.get_mut(index) {
                tf.correct_answer = answer;
            }
            Ok(())
        })
    }

    pub fn set_accepted_answers(
        &mut self,
        index: usize,
        answers_csv: &str,
        case_sensitive: bool,
    ) -> Result<(), CoreError> {
        let parsed: Vec<String> = answers_csv
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        self.mutate_active(|q| {
            match q.questions.get_mut(index) {
                Some(Question::ShortAnswer(sa)) => {
                    sa.accepted_answers = parsed;
                    sa.case_sensitive = case_sensitive;
                }
                Some(Question::FillInTheBlank(fb)) => {
                    fb.accepted_answers = parsed;
                    fb.case_sensitive = case_sensitive;
                }
                _ => {}
            }
            Ok(())
        })
    }

    pub fn set_open_ended_rubric(
        &mut self,
        index: usize,
        rubric: Option<String>,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if let Some(Question::OpenEnded(oe)) = q.questions.get_mut(index) {
                oe.rubric = rubric;
            }
            Ok(())
        })
    }

    pub fn add_matching_pair(&mut self, index: usize) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if let Some(Question::MatchingPairs(mp)) = q.questions.get_mut(index) {
                if mp.pairs.len() < 8 {
                    mp.pairs.push(MatchingPair {
                        id: Uuid::new_v4(),
                        left: "Left".into(),
                        right: "Right".into(),
                    });
                }
            }
            Ok(())
        })
    }

    pub fn update_matching_pair(
        &mut self,
        index: usize,
        pair_idx: usize,
        left: String,
        right: String,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if let Some(Question::MatchingPairs(mp)) = q.questions.get_mut(index) {
                if let Some(pair) = mp.pairs.get_mut(pair_idx) {
                    pair.left = left;
                    pair.right = right;
                }
            }
            Ok(())
        })
    }

    pub fn add_ordering_item(&mut self, index: usize) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if let Some(Question::Ordering(ord)) = q.questions.get_mut(index) {
                if ord.items.len() < 10 {
                    let pos = ord.items.len();
                    ord.items.push(OrderingItem {
                        id: Uuid::new_v4(),
                        text: format!("Step {}", pos + 1),
                        correct_position: pos,
                    });
                }
            }
            Ok(())
        })
    }

    pub fn update_ordering_item(
        &mut self,
        index: usize,
        item_idx: usize,
        text: String,
    ) -> Result<(), CoreError> {
        self.mutate_active(|q| {
            if let Some(Question::Ordering(ord)) = q.questions.get_mut(index) {
                if let Some(item) = ord.items.get_mut(item_idx) {
                    item.text = text;
                }
            }
            Ok(())
        })
    }
}
