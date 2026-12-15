//! Studio application services, undo/redo command stack, and autosave coordinator.

use quizora_schema::Quiz;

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

    pub fn can_undo(&self) -> bool {
        !self.undo_snapshots.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo_snapshots.is_empty()
    }
}
