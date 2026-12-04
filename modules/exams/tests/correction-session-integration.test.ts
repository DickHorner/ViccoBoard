import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import {
  SQLiteStorage,
  InitialSchemaMigration,
  GradingSchemaMigration,
  ExamSchemaMigration,
  CorrectionSchemaMigration
} from '@viccoboard/storage/node';
import { Exams } from '@viccoboard/core';

import { ExamRepository } from '../src/repositories/exam.repository';
import { CorrectionEntryRepository } from '../src/repositories/correction-entry.repository';
import { RecordCorrectionUseCase } from '../src/use-cases/record-correction.use-case-v2';
import { ExportCorrectionSessionArtifactsUseCase } from '../src/use-cases/export-correction-session.use-case';
import { ImportKbrCorrectionBundleUseCase } from '../src/use-cases/import-kbr-correction-bundle.use-case';
import { loadDefaultCorrectionSessionRulePack } from '../src/rule-packs/loader';
import { parseExamDefinition } from '../src/use-cases/import-exam-definition.use-case';
import { assertExistingScoresFitPointStep } from '../src/utils/point-step';

/**
 * Domain-agnostic factory for task nodes.
 */
function createGenericTask(
  overrides: Partial<Exams.TaskNode> & Pick<Exams.TaskNode, 'id' | 'level' | 'order' | 'title' | 'points'>
): Exams.TaskNode {
  return {
    isChoice: false,
    criteria: [],
    allowComments: true,
    allowSupportTips: false,
    commentBoxEnabled: true,
    subtasks: [],
    ...overrides
  };
}

describe('Correction Session Integration (Domain-Agnostic)', () => {
  let storage: SQLiteStorage;
  let examRepo: ExamRepository;
  let correctionRepo: CorrectionEntryRepository;
  let recordUseCase: RecordCorrectionUseCase;
  let exportUseCase: ExportCorrectionSessionArtifactsUseCase;
  let importUseCase: ImportKbrCorrectionBundleUseCase;

  beforeEach(async () => {
    storage = new SQLiteStorage({
      databasePath: ':memory:',
      memory: true
    });
    await storage.initialize('test-password');
    storage.registerMigration(new InitialSchemaMigration(storage));
    storage.registerMigration(new GradingSchemaMigration(storage));
    storage.registerMigration(new ExamSchemaMigration(storage));
    storage.registerMigration(new CorrectionSchemaMigration(storage));
    await storage.migrate();

    const adapter = storage.getAdapter();
    examRepo = new ExamRepository(adapter);
    correctionRepo = new CorrectionEntryRepository(adapter);
    recordUseCase = new RecordCorrectionUseCase(correctionRepo, examRepo);
    exportUseCase = new ExportCorrectionSessionArtifactsUseCase();
    importUseCase = new ImportKbrCorrectionBundleUseCase(examRepo, correctionRepo, recordUseCase);
  });

  afterEach(async () => {
    await storage.close();
  });

  it('executes a full export-import chain with hierarchical data and rule validation', async () => {
    // 1. Load Default Rule Pack
    const rulePack = loadDefaultCorrectionSessionRulePack();
    expect(rulePack.manifest.id).toBe('default');
    expect(rulePack.rules.deductionGovernance).toBeDefined();

    // 2. Setup Hierarchical, Domain-Agnostic Exam
    const exam = await examRepo.create({
      title: 'Agnostic Assessment Alpha',
      assessmentFormat: 'klausur',
      mode: Exams.ExamMode.Complex,
      structure: {
        parts: [
          {
            id: 'part-alpha',
            name: 'Module Alpha',
            description: 'Core components',
            taskIds: ['root-1'],
            calculateSubScore: true,
            scoreType: 'points',
            printable: true,
            order: 1
          }
        ],
        tasks: [
          createGenericTask({
            id: 'root-1',
            level: 1,
            order: 1,
            title: 'Section 1',
            points: 20,
            subtasks: ['leaf-1-1', 'leaf-1-2']
          }),
          createGenericTask({
            id: 'leaf-1-1',
            parentId: 'root-1',
            level: 2,
            order: 1,
            title: 'Sub-task 1.1',
            points: 10,
            criteria: [
              {
                id: 'crit-1-1-1',
                text: 'Quality Attribute A',
                points: 5,
                aspectBased: false,
                formatting: {}
              },
              {
                id: 'crit-1-1-2',
                text: 'Quality Attribute B',
                points: 5,
                aspectBased: false,
                formatting: {}
              }
            ]
          }),
          createGenericTask({
            id: 'leaf-1-2',
            parentId: 'root-1',
            level: 2,
            order: 2,
            title: 'Sub-task 1.2',
            points: 10
          })
        ],
        allowsComments: true,
        allowsSupportTips: false,
        totalPoints: 20
      },
      gradingKey: {
        id: 'gk-agnostic',
        name: 'Standard Points',
        type: Exams.GradingKeyType.Points,
        totalPoints: 20,
        gradeBoundaries: [],
        roundingRule: { type: 'nearest', decimalPlaces: 1 },
        errorPointsToGrade: false,
        customizable: true,
        modifiedAfterCorrection: false
      },
      candidates: [
        { id: 'c-1', firstName: 'Candidate', lastName: 'One', examId: 'placeholder' },
        { id: 'c-2', firstName: 'Candidate', lastName: 'Two', examId: 'placeholder' }
      ],
      candidateGroups: [],
      printPresets: [],
      status: 'in-progress'
    });

    // 3. Export Correction Session
    const sessionId = 'session-integration-test';
    const exportResult = exportUseCase.execute({ exam, sessionId });

    expect(exportResult.sessionId).toBe(sessionId);
    expect(exportResult.artifact.contract.rules.rulePackId).toBe('default');
    
    // Verify Contract Structure
    const { contract, promptFile, localReferenceMap } = exportResult.artifact;
    expect(contract.taskTree).toHaveLength(3); // root + 2 leaves
    expect(contract.scoringUnits).toHaveLength(2); // 2 leaves
    
    // Verify Mapping Files
    expect(promptFile.content).toContain(contract.chatRef);
    expect(Object.keys(localReferenceMap.candidateIdByChatRef)).toHaveLength(2);
    
    const chatRef1 = Object.keys(localReferenceMap.candidateIdByChatRef)[0];
    const candidateId1 = localReferenceMap.candidateIdByChatRef[chatRef1];

    // Prepare session map for import
    const importSessionMap = {
      examId: exam.id,
      sessionId,
      candidateIdByChatRef: localReferenceMap.candidateIdByChatRef,
      taskIdByRef: localReferenceMap.taskIdByRef
    };

    // 4. Import Correction Bundle (KbrCorrectionImportBundle)
    // Scenario: Candidate 1 gets full points, Candidate 2 gets deduction with/without evidence
    
    // Test Case A: Valid Import with Deduction + Evidence (Rules: requireEvidenceForDeductions = true)
    const bundleWithEvidence: Exams.KbrCorrectionImportBundle = {
      contract: contract,
      chatRef: chatRef1,
      importedTaskScores: [
        {
          taskId: 'task-1.1', // Ref from contract
          scoringUnitId: 'task-1.1.score',
          criterionId: 'crit-1-1-1',
          points: 3,
          maxPoints: 5,
          comment: 'Attribute A is missing specific details.',
          evidenceIds: ['ev-1']
        },
        {
          taskId: 'task-1.1',
          scoringUnitId: 'task-1.1.score',
          criterionId: 'crit-1-1-2',
          points: 5,
          maxPoints: 5
        },
        {
          taskId: 'task-1.2',
          points: 10,
          maxPoints: 10
        }
      ],
      evidence: [
        {
          id: 'ev-1',
          kind: 'structured',
          value: 'Found no mention of detailed specs in response line 5.',
          taskRef: 'task-1.1',
          scoringUnitId: 'task-1.1.score',
          criterionId: 'crit-1-1-1',
          defectStatement: 'Attribute A lacks specific details.',
          explanation: 'The response does not mention detailed specs in line 5.'
        }
      ],
      metadata: {
        generalComment: 'Solid performance overall.'
      }
    };

    const importResultA = await importUseCase.execute({
      examId: exam.id,
      sessionId,
      sessionMap: importSessionMap,
      bundle: bundleWithEvidence
    });

    expect(importResultA.candidateId).toBe(candidateId1);
    expect(importResultA.importedTaskScoreCount).toBe(3);
    expect(importResultA.uncertainties).toHaveLength(0); // Should be clean because evidence is provided
    
    // Verify correction persistence
    const correctionA = await correctionRepo.findByExamAndCandidate(exam.id, candidateId1);
    expect(correctionA).toBeDefined();
    expect(correctionA?.taskScores).toHaveLength(2);
    expect(correctionA?.taskScores.find(ts => ts.taskId === 'leaf-1-1')?.points).toBe(8);
    expect(correctionA?.taskScores.find(ts => ts.taskId === 'leaf-1-1')?.criterionScores).toEqual([
      { criterionId: 'crit-1-1-1', points: 3, maxPoints: 5 },
      { criterionId: 'crit-1-1-2', points: 5, maxPoints: 5 }
    ]);

    // Test Case B: Validation of Deduction Rules (Missing Evidence)
    const chatRef2 = Object.keys(localReferenceMap.candidateIdByChatRef)[1];
    const candidateId2 = localReferenceMap.candidateIdByChatRef[chatRef2];
    
    const bundleWithoutEvidence: Exams.KbrCorrectionImportBundle = {
      contract: contract,
      chatRef: chatRef2,
      importedTaskScores: [
        {
          taskId: 'task-1.1',
          scoringUnitId: 'task-1.1.score',
          criterionId: 'crit-1-1-1',
          points: 5,
          maxPoints: 5
        },
        {
          taskId: 'task-1.1',
          scoringUnitId: 'task-1.1.score',
          criterionId: 'crit-1-1-2',
          points: 4,
          maxPoints: 5,
          comment: 'Major flaws.'
          // missing evidenceIds
        }
      ]
    };

    await expect(importUseCase.execute({
      examId: exam.id,
      sessionId,
      sessionMap: importSessionMap,
      bundle: bundleWithoutEvidence
    })).rejects.toThrow('deduction without evidenceIds');
    
    // 5. Verify Hierarchical Structure Reuse
    // Ensure that root tasks can also be scored if configured, 
    // but default rule pack usually targets leaves ('leaf-only')
    expect(contract.rules.taskSelection).toBe('leaf-only');
    expect(contract.scoringUnits.find(su => su.id === 'task-1.score')).toBeUndefined();
  });

  it.each([undefined, 0.5])('roundtrips half-point criteria with pointStep %s', async (pointStep) => {
    const template = parseExamDefinition({
      format: 'viccoboard-exam',
      version: 1,
      title: 'Half-point regression',
      assessmentFormat: 'test',
      tasks: [
        { title: 'Task A', criteria: [{ text: 'Criterion A', points: 1.5 }, { text: 'Criterion B', points: 2.5 }] },
        { title: 'Task B', criteria: [{ text: 'Criterion C', points: 2.5 }] }
      ]
    });
    const exam = await examRepo.create({
      ...template,
      kind: 'exam',
      structure: { ...template.structure, pointStep },
      candidates: [{ id: 'half-candidate', examId: template.id, firstName: 'Test', lastName: 'Candidate' }]
    });
    expect(exam.gradingKey.roundingRule.decimalPlaces).toBe(0);
    expect(exam.structure.pointStep).toBe(pointStep);
    const sessionId = 'half-point-session';
    const { contract, localReferenceMap } = exportUseCase.execute({ exam, sessionId }).artifact;
    expect(contract.metadata).toMatchObject({ allowedPointStep: 0.5 });
    expect(contract.scoringUnits).toHaveLength(2);
    expect(contract.scoringUnits[0].metadata).toMatchObject({
      allowedPointStep: 0.5,
      criteria: [{ points: 1.5, pointsStep: 0.5 }, { points: 2.5, pointsStep: 0.5 }]
    });
    expect(contract.scoringUnits[1].metadata).toMatchObject({
      allowedPointStep: 0.5,
      criteria: [{ points: 2.5, pointsStep: 0.5 }]
    });

    const chatRef = Object.keys(localReferenceMap.candidateIdByChatRef)[0];
    const sessionMap = {
      examId: exam.id,
      sessionId,
      candidateIdByChatRef: localReferenceMap.candidateIdByChatRef,
      taskIdByRef: localReferenceMap.taskIdByRef
    };
    const [taskA, taskB] = exam.structure.tasks;
    const taskARef = Object.keys(sessionMap.taskIdByRef).find(ref => sessionMap.taskIdByRef[ref] === taskA.id)!;
    const taskBRef = Object.keys(sessionMap.taskIdByRef).find(ref => sessionMap.taskIdByRef[ref] === taskB.id)!;
    const bundle: Exams.KbrCorrectionImportBundle = {
      contract,
      chatRef,
      importedTaskScores: [
        { taskId: taskARef, scoringUnitId: contract.scoringUnits[0].id, criterionId: taskA.criteria[0].id, points: 1.5, maxPoints: 1.5 },
        { taskId: taskARef, scoringUnitId: contract.scoringUnits[0].id, criterionId: taskA.criteria[1].id, points: 2, maxPoints: 2.5, comment: 'One required detail is missing.', evidenceIds: ['half-evidence-b'] },
        { taskId: taskBRef, scoringUnitId: contract.scoringUnits[1].id, criterionId: taskB.criteria[0].id, points: 0.5, maxPoints: 2.5, comment: 'Only one required detail is present.', evidenceIds: ['half-evidence-c'] }
      ],
      evidence: [
        { id: 'half-evidence-b', kind: 'structured', value: 'One detail is missing.', taskRef: taskARef, scoringUnitId: contract.scoringUnits[0].id, criterionId: taskA.criteria[1].id, defectStatement: 'Required detail omitted.', explanation: 'The response lacks the required detail.' },
        { id: 'half-evidence-c', kind: 'structured', value: 'Only one detail is present.', taskRef: taskBRef, scoringUnitId: contract.scoringUnits[1].id, criterionId: taskB.criteria[0].id, defectStatement: 'Several required details omitted.', explanation: 'The response includes only one required detail.' }
      ]
    };
    await importUseCase.execute({ examId: exam.id, sessionId, sessionMap, bundle });
    const correction = await correctionRepo.findByExamAndCandidate(exam.id, 'half-candidate');
    expect(correction?.totalPoints).toBe(4);
    expect(correction?.taskScores.map(score => score.points)).toEqual([3.5, 0.5]);
    expect(correction?.taskScores[0].criterionScores?.map(score => score.points)).toEqual([1.5, 2]);
    expect(correction?.taskScores[1].criterionScores?.map(score => score.points)).toEqual([0.5]);

    const invalidBundle = {
      ...bundle,
      importedTaskScores: bundle.importedTaskScores.map((score, index) =>
        index === 1 ? { ...score, points: 1.75 } : score)
    };
    await expect(importUseCase.execute({ examId: exam.id, sessionId, sessionMap, bundle: invalidBundle }))
      .rejects.toThrow('violates allowed point step');
    expect(await correctionRepo.findByExamAndCandidate(exam.id, 'half-candidate')).toEqual(correction);

    const corrections = await correctionRepo.findByExam(exam.id);
    expect(() => assertExistingScoresFitPointStep(corrections, 1)).toThrow('vorhandenen Bewertungen');
    expect(() => assertExistingScoresFitPointStep(corrections, 0.5)).not.toThrow();
    await examRepo.update(exam.id, { structure: { ...exam.structure, pointStep: 0.5 } });
    expect((await examRepo.findById(exam.id))?.structure.pointStep).toBe(0.5);
    expect(await correctionRepo.findByExamAndCandidate(exam.id, 'half-candidate')).toEqual(correction);
  });

});
