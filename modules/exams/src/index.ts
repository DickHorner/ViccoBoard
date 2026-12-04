/**
 * KBR Module Exports
 * Main entry point for exam builder and correction
 */

// Repositories
export { ExamRepository } from './repositories/exam.repository.js';
export { TaskNodeRepository } from './repositories/task-node.repository.js';
export { CriterionRepository } from './repositories/criterion.repository.js';
export { CorrectionEntryRepository } from './repositories/correction-entry.repository.js';
export {
  CorrectionSheetPresetRepository,
  createDefaultCorrectionSheetPreset
} from './repositories/correction-sheet-preset.repository.js';
export { SupportTipRepository } from './repositories/support-tip.repository.js';
export { CorrectionSheetTemplateRepository } from './repositories/correction-sheet-template.repository.js';
export type { CorrectionSheetTemplate } from './repositories/correction-sheet-template.repository.js';
export { ApplyPointAdjustmentsUseCase } from './use-cases/apply-point-adjustments.use-case.js';
export type { ApplyPointAdjustmentsInput, PointAdjustment } from './use-cases/apply-point-adjustments.use-case.js';
export { StudentLongTermNoteRepository } from './repositories/student-long-term-note.repository.js';
export type { StudentLongTermNote, CompetencyArea, DevelopmentNote } from './repositories/student-long-term-note.repository.js';

// Services
export {
  GradingKeyService,
  GERMAN_1_6_PRESET,
  GERMAN_0_15_PRESET,
  KBR_GRADING_PRESETS
} from './services/grading-key.service.js';
export {
  GradingKeyEngine,
  GradingKeyUIHelper,
  type GradingKeyChange,
  type GradingKeyModificationResult
} from './services/grading-key-engine.service.js';
export {
  AlternativeGradingService,
  AlternativeGradingUIHelper,
  STANDARD_ALTERNATIVE_SCALE,
  SIMPLIFIED_ALTERNATIVE_SCALE,
  type AlternativeGradeType,
  type AlternativeGradingConfig,
  type AlternativeGradingScale
} from './services/alternative-grading.service.js';
export {
  CommentManagementService,
  CorrectionCommentUseCase,
  type CommentTemplate
} from './services/comment-management.service.js';
export {
  SupportTipManagementService,
  SupportTipUIHelper
} from './services/support-tip-management.service.js';
export {
  ExamAnalysisService,
  AnalysisUIHelper,
  type DifficultyAnalysis,
  type ExamStatistics,
  type PointAdjustmentSuggestion
} from './services/exam-analysis.service.js';
export {
  LongTermNoteManagementService,
  LongTermNoteUIHelper,
  type CompetencyProgress,
  type StudentGrowthAnalysis
} from './services/long-term-note.service.js';
export {
  getCorrectionRelevantTaskNodes,
  getRootTaskNodes,
  getTotalRootTaskPoints
} from './utils/task-tree.js';

export { resolveAllowedPointStep, isPointStepValid, assertExamPointStep, assertExistingScoresFitPointStep } from './utils/point-step.js';

// Use cases
export * from './use-cases/create-exam.use-case.js';
export * from './use-cases/import-exam-definition.use-case.js';
export * from './use-cases/record-correction.use-case.js';
export * from './use-cases/calculate-grade.use-case.js';
export * from './use-cases/get-correction-sheet-preset.use-case.js';
export * from './use-cases/save-correction-sheet-preset.use-case.js';
export * from './use-cases/build-correction-sheet-projection.use-case.js';
export * from './use-cases/finalize-all-corrections.use-case.js';
export * from './use-cases/export-correction-sheets-pdf.use-case.js';
export * from './use-cases/export-correction-session.use-case.js';
export * from './use-cases/import-kbr-correction-bundle.use-case.js';
export * from './use-cases/update-grading-key.use-case.js';
export { RecordCorrectionUseCase } from './use-cases/record-correction.use-case-v2.js';
export type { RecordCorrectionInput } from './use-cases/record-correction.use-case-v2.js';
export * from './validators/correction-import-bundle.validator.js';
