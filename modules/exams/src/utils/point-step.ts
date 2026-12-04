import type { Exams } from '@viccoboard/core';

const EPSILON = 1e-6;

export function isPointStepValid(points: number, step: number): boolean {
  const count = points / step;
  return Number.isFinite(points) && points >= 0 && Number.isFinite(count) &&
    step > 0 && Math.abs(count - Math.round(count)) <= EPSILON;
}

export function resolveAllowedPointStep(exam: Exams.Exam): number {
  if (exam.structure.pointStep !== undefined) {
    return exam.structure.pointStep;
  }

  // Preserve finer legacy increments; repair whole-point contracts with half-point maxima.
  const decimals = exam.gradingKey.roundingRule.decimalPlaces;
  if (Number.isFinite(decimals) && decimals > 0) {
    return 1 / Math.pow(10, decimals);
  }
  const maxima = exam.structure.tasks.flatMap(task => [task.points, task.bonusPoints ?? 0, ...task.criteria.map(criterion => criterion.points)]);
  return maxima.some(points => !isPointStepValid(points, 1)) ? 0.5 : 1;
}

export function assertExamPointStep(exam: Exams.Exam): void {
  const step = resolveAllowedPointStep(exam);
  if (!Number.isFinite(step) || step <= 0) {
    throw new Error('Ungültige Punkteschrittweite.');
  }
  for (const task of exam.structure.tasks) {
    if (!isPointStepValid(task.points, step) || !isPointStepValid(task.bonusPoints ?? 0, step) ||
        task.criteria.some(criterion => !isPointStepValid(criterion.points, step))) {
      throw new Error(`Aufgabe "${task.title}": Aufgaben- und Kriterienpunkte müssen zur Schrittweite ${step} passen.`);
    }
  }
}

export function assertExistingScoresFitPointStep(corrections: readonly Exams.CorrectionEntry[], step: number): void {
  for (const correction of corrections) {
    for (const score of correction.taskScores) {
      if (!isPointStepValid(score.points, step) ||
          score.criterionScores?.some(criterion => !isPointStepValid(criterion.points, step))) {
        throw new Error('Die neue Punkteschrittweite ist mit vorhandenen Bewertungen nicht vereinbar. Wähle eine feinere Schrittweite.');
      }
    }
  }
}
