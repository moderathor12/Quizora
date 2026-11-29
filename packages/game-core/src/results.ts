import type { Participant, AnswerRecord } from './game-state';

// ─── Result Calculations ───────────────────────────────────────────────────────

export interface ParticipantResult {
  participant: Participant;
  rank: number;
  totalScore: number;
  correctAnswers: number;
  incorrectAnswers: number;
  accuracyPercent: number;
  answers: AnswerRecord[];
}

export interface SessionResults {
  sessionId: string;
  quizTitle: string;
  totalQuestions: number;
  participantResults: ParticipantResult[];
  completedAt: string;
}

export function calculateResults(
  sessionId: string,
  quizTitle: string,
  participants: Participant[],
  answers: AnswerRecord[],
  totalQuestions: number
): SessionResults {
  const participantResults: ParticipantResult[] = participants
    .map((participant) => {
      const participantAnswers = answers.filter((a) => a.participantId === participant.id);
      const correctAnswers = participantAnswers.filter((a) => a.isCorrect).length;
      const incorrectAnswers = participantAnswers.filter((a) => !a.isCorrect).length;
      const totalScore = participantAnswers.reduce((sum, a) => sum + a.pointsEarned, 0);
      const accuracyPercent =
        participantAnswers.length > 0
          ? Math.round((correctAnswers / participantAnswers.length) * 100)
          : 0;

      return {
        participant: { ...participant, score: totalScore },
        rank: 0, // Will be set after sorting
        totalScore,
        correctAnswers,
        incorrectAnswers,
        accuracyPercent,
        answers: participantAnswers,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);

  // Assign ranks (handle ties)
  let rank = 1;
  for (let i = 0; i < participantResults.length; i++) {
    if (i > 0 && participantResults[i].totalScore < participantResults[i - 1].totalScore) {
      rank = i + 1;
    }
    participantResults[i].rank = rank;
  }

  return {
    sessionId,
    quizTitle,
    totalQuestions,
    participantResults,
    completedAt: new Date().toISOString(),
  };
}

export function getLeaderboard(participants: Participant[]): Participant[] {
  return [...participants].sort((a, b) => b.score - a.score);
}

/**
 * Export session results as CSV string.
 */
export function resultsToCSV(results: SessionResults): string {
  const headers = ['Rank', 'Name', 'Score', 'Correct', 'Incorrect', 'Accuracy (%)'];
  const rows = results.participantResults.map((r) => [
    r.rank,
    `"${r.participant.name.replace(/"/g, '""')}"`,
    r.totalScore,
    r.correctAnswers,
    r.incorrectAnswers,
    r.accuracyPercent,
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
