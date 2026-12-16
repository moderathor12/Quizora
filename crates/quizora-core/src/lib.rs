//! Studio application services, undo/redo command stack, and autosave coordinator.

pub mod studio_service;

pub use studio_service::{
    build_default_question, CoreError, QuestionUpdateInput, QuizSettingsUpdateInput, StudioService,
    UndoStack,
};

#[cfg(test)]
mod tests {
    use super::*;
    use quizora_schema::question::TrueFalseAnswer;
    use quizora_schema::{Difficulty, Question, QuestionKind};
    use quizora_storage::open_and_migrate;
    use std::collections::HashSet;
    use std::path::Path;

    #[test]
    fn studio_service_editor_undo_redo_and_export() {
        let conn = open_and_migrate(Path::new(":memory:")).unwrap();
        let mut svc = StudioService::new(conn);

        let quiz = svc
            .create_quiz("Biology Basics", Some("Science".into()))
            .unwrap();
        assert_eq!(quiz.questions.len(), 1);

        let idx = svc.add_question(QuestionKind::TrueFalse).unwrap();
        assert_eq!(idx, 1);
        assert_eq!(svc.active_quiz.as_ref().unwrap().questions.len(), 2);

        svc.update_question_details(
            1,
            QuestionUpdateInput {
                text: "Cells have DNA?".into(),
                points: 1500,
                time_limit_seconds: 20,
                difficulty: Difficulty::Easy,
                explanation: Some("All living cells".into()),
                randomize_options: false,
            },
        )
        .unwrap();
        svc.set_true_false_answer(1, TrueFalseAnswer::True).unwrap();
        assert!(svc.dirty);

        assert!(svc.undo());
        assert!(svc.redo());

        svc.save_active_quiz().unwrap();
        assert!(!svc.dirty);
    }

    #[test]
    fn persistence_across_restarts_and_duplicate_quizx_imports() {
        let dir = tempfile::tempdir().unwrap();
        let db_path = dir.path().join("studio.db");
        let export_path = dir.path().join("biology.quizx");

        let original_quiz_id;
        // Session 1: Create quiz, add all question types, edit options, save & export
        {
            let conn = open_and_migrate(&db_path).unwrap();
            let mut svc = StudioService::new(conn);
            let q = svc
                .create_quiz("Full Persistence Test", Some("STEM".into()))
                .unwrap();
            original_quiz_id = q.id;

            svc.add_option(0).unwrap();
            svc.update_option(0, 0, "Paris".into()).unwrap();
            svc.toggle_option_correct(0, 0).unwrap();

            for kind in [
                QuestionKind::TrueFalse,
                QuestionKind::MultipleSelect,
                QuestionKind::ShortAnswer,
                QuestionKind::FillInTheBlank,
                QuestionKind::MatchingPairs,
                QuestionKind::Ordering,
                QuestionKind::Poll,
                QuestionKind::OpenEnded,
            ] {
                svc.add_question(kind).unwrap();
            }

            svc.save_active_quiz().unwrap();
            let manifest = svc.export_active_quizx(&export_path).unwrap();
            assert_eq!(manifest.question_count, 9);
        }

        // Session 2: Simulate app restart with fresh SQLite connection
        {
            let conn = open_and_migrate(&db_path).unwrap();
            let mut svc = StudioService::new(conn);
            let library = svc.list_library(false).unwrap();
            assert_eq!(library.len(), 1);
            assert_eq!(library[0].id, original_quiz_id);
            assert_eq!(library[0].question_count, 9);

            let reopened = svc.open_quiz(original_quiz_id).unwrap();
            assert_eq!(reopened.questions.len(), 9);

            // Import the exported .quizx twice and verify all IDs are unique
            let imp1 = svc.import_quizx(&export_path).unwrap();
            let imp2 = svc.import_quizx(&export_path).unwrap();
            assert_ne!(imp1.id, original_quiz_id);
            assert_ne!(imp2.id, original_quiz_id);
            assert_ne!(imp1.id, imp2.id);

            let mut all_q_ids = HashSet::new();
            for q in reopened
                .questions
                .iter()
                .chain(imp1.questions.iter())
                .chain(imp2.questions.iter())
            {
                assert!(all_q_ids.insert(q.id()), "Duplicate question ID found");
                if let Question::MultipleChoice(mc) = q {
                    for opt in &mc.options {
                        assert!(all_q_ids.insert(opt.id), "Duplicate option ID found");
                    }
                }
            }
        }
    }
}
