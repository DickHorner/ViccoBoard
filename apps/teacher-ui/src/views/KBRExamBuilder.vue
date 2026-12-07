<template>
  <div class="exam-builder-page">
    <div class="builder-header">
      <div>
        <h1>{{ store.kind === 'template' ? 'Prüfungsvorlage' : isEditing ? 'Prüfung bearbeiten' : 'Prüfung erstellen' }}</h1>
        <p>{{ store.mode === 'simple' ? 'Einfach: flache Aufgabenliste' : 'Komplex: verschachtelte Aufgaben (3 Ebenen)' }}</p>
      </div>
      <div class="actions">
        <Button v-if="store.examId" label="Export" severity="secondary" @click="openExportPage" />
        <Button :label="isEditing ? 'Zur Prüfung' : 'Abbrechen'" severity="secondary" @click="goBack" />
        <Button :label="savingExam ? 'Speichert…' : store.kind === 'template' ? 'Vorlage speichern' : 'Prüfung speichern'" :loading="savingExam" :disabled="!canSave || savingExam" @click="saveExam" />
      </div>
    </div>

    <Message v-if="saveError" severity="error" role="alert">{{ saveError }}</Message>
    <Message v-if="!store.pointsAreValid" severity="warn" role="alert">Aufgaben- und Kriterienpunkte müssen zur gewählten Punkteschrittweite passen.</Message>
    <div v-if="!isLoading" class="builder-content">
      <section class="section">
        <h2>Prüfungsdetails</h2>
        <div class="form-group checkbox">
          <input
            id="kbr-exam-template"
            type="checkbox"
            :checked="store.kind === 'template'"
            @change="store.kind = ($event.target as HTMLInputElement).checked ? 'template' : 'exam'"
          />
          <label for="kbr-exam-template">Als Prüfungsvorlage speichern</label>
        </div>
        <p v-if="store.kind === 'template'">Vorlagen enthalten keine Prüflinge. Entferne vorhandene Prüflinge, bevor Du die Vorlage speicherst.</p>
        <div class="form-group">
          <label>Prüfungstitel</label>
          <input v-model="store.title" type="text" placeholder="Prüfungstitel" />
        </div>
        <div class="form-group">
          <label>Beschreibung</label>
          <textarea v-model="store.description" placeholder="Optionale Prüfungsbeschreibung"></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Prüfungsdatum</label>
            <input v-model="examDateValue" type="date" />
          </div>
          <div class="form-group">
            <label>Klasse</label>
            <select v-model="store.classGroupId">
              <option value="">Keine Klasse zugeordnet</option>
              <option v-for="classGroup in classGroups" :key="classGroup.id" :value="classGroup.id">
                {{ classGroup.name }} ({{ classGroup.schoolYear }})
              </option>
            </select>
          </div>
          <div class="form-group">
            <label>Format</label>
            <select v-model="store.assessmentFormat">
              <option v-for="format in assessmentFormats" :key="format.value" :value="format.value">
                {{ format.label }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label>Modus</label>
            <select v-model="store.mode" @change="handleModeChange">
              <option value="simple">Einfach (flach)</option>
              <option value="complex">Komplex (verschachtelt)</option>
            </select>
          </div>
          <div class="form-group checkbox">
            <input v-model="allowsComments" type="checkbox" />
            <label>Kommentare erlauben</label>
          </div>
          <div class="form-group checkbox">
            <input v-model="allowsSupportTips" type="checkbox" />
            <label>Fördertipps erlauben</label>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-header">
          <h2>Kandidaten</h2>
          <button @click="addCandidate" class="btn-small">+ Kandidat manuell hinzufügen</button>
        </div>

        <div class="import-panel">
          <div>
            <strong>Zentrale Schülerdatenbank</strong>
            <p v-if="store.classGroupId">
              {{ classStudents.length }} Schüler in {{ selectedClassLabel }}
            </p>
            <p v-else>Optional: Wählen Sie eine Klasse aus, um Schüler oder komplette Klassen zu übernehmen.</p>
          </div>
          <div class="import-actions">
            <button
              class="btn-secondary-small"
              @click="importWholeClass"
              :disabled="!store.classGroupId || classStudents.length === 0"
            >
              Ganze Klasse übernehmen
            </button>
            <button
              class="btn-secondary-small"
              @click="importSelectedStudents"
              :disabled="selectedStudentIds.length === 0"
            >
              Auswahl übernehmen
            </button>
          </div>
        </div>

        <div v-if="availableImportStudents.length > 0" class="student-import-list">
          <label
            v-for="student in availableImportStudents"
            :key="student.id"
            class="student-import-item"
          >
            <input v-model="selectedStudentIds" type="checkbox" :value="student.id" />
            <span>{{ student.firstName }} {{ student.lastName }}</span>
            <small>{{ student.dateOfBirth ? formatGermanDateOfBirth(student.dateOfBirth) : 'Geburtsdatum fehlt' }}</small>
          </label>
        </div>
        <div v-else-if="store.classGroupId" class="empty-state">
          Alle Schüler der gewählten Klasse sind bereits als Prüflinge angelegt.
        </div>

        <div v-if="candidates.length === 0" class="empty-state">
          Noch keine Kandidaten. Die Prüfung kann als Vorlage gespeichert werden; für Korrektur und PDF-Export fügen Sie später Prüflinge hinzu.
        </div>

        <div v-else class="candidate-list">
          <div v-for="(candidate, index) in candidates" :key="candidate.id" class="candidate-card">
            <div class="candidate-card-header">
              <strong>{{ candidate.firstName || 'Neuer' }} {{ candidate.lastName || 'Prüfling' }}</strong>
              <small v-if="candidate.studentId">Aus Schülerdatenbank verknüpft</small>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Vorname</label>
                <input v-model="candidate.firstName" type="text" placeholder="Vorname" />
              </div>
              <div class="form-group">
                <label>Nachname</label>
                <input v-model="candidate.lastName" type="text" placeholder="Nachname" />
              </div>
              <div class="form-group">
                <label>Kennung (optional)</label>
                <input v-model="candidate.externalId" type="text" placeholder="z. B. Sitznummer" />
              </div>
            </div>
            <button @click="removeCandidate(index)" class="btn-danger-small">Entfernen</button>
          </div>
        </div>
      </section>

      <section v-if="store.assessmentFormat === 'gruppenarbeit'" class="section">
        <div class="section-header">
          <h2>Gruppenarbeiten</h2>
          <button @click="addCandidateGroup" class="btn-small">+ Gruppe hinzufügen</button>
        </div>

        <div v-if="store.candidateGroups.length === 0" class="empty-state">
          Legen Sie Gruppen an und ordnen Sie den Prüflingen ihre Gruppenarbeit zu.
        </div>

        <div v-else class="group-list">
          <div v-for="(group, index) in store.candidateGroups" :key="group.id" class="group-card">
            <div class="form-row">
              <div class="form-group">
                <label>Gruppenname</label>
                <input v-model="group.name" type="text" :placeholder="`Gruppe ${index + 1}`" />
              </div>
              <div class="form-group">
                <label>Thema</label>
                <input v-model="group.topic" type="text" placeholder="Thema oder Auftrag" />
              </div>
            </div>
            <div class="form-group">
              <label>Mitglieder</label>
              <div class="student-import-list compact">
                <label
                  v-for="candidate in candidates"
                  :key="`${group.id}-${candidate.id}`"
                  class="student-import-item"
                >
                  <input v-model="group.memberCandidateIds" type="checkbox" :value="candidate.id" />
                  <span>{{ candidate.firstName }} {{ candidate.lastName }}</span>
                </label>
              </div>
            </div>
            <div class="form-group">
              <label>Notizen</label>
              <textarea v-model="group.notes" placeholder="Optionale Hinweise zur Gruppenarbeit"></textarea>
            </div>
            <button @click="removeCandidateGroup(index)" class="btn-danger-small">Gruppe entfernen</button>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-header">
          <div>
            <h2>Aufgabensammlung</h2>
            <p class="section-subtitle">
              Wiederverwendbare Aufgaben aus bestehenden Prüfungen übernehmen.
            </p>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="task-library-subject">Fach</label>
            <select id="task-library-subject" v-model="reusableTaskSubjectFilter">
              <option value="">Alle Fächer</option>
              <option
                v-for="subject in reusableTaskSubjects"
                :key="subject"
                :value="subject"
              >
                {{ subject }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label for="task-library-grade-level">Klassenstufe</label>
            <select id="task-library-grade-level" v-model="reusableTaskGradeLevelFilter">
              <option value="">Alle Klassenstufen</option>
              <option
                v-for="gradeLevel in reusableTaskGradeLevels"
                :key="gradeLevel"
                :value="gradeLevel"
              >
                {{ gradeLevel }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label for="task-library-search">Suche</label>
            <input
              id="task-library-search"
              v-model="reusableTaskQuery"
              type="text"
              placeholder="Titel oder Kriterien durchsuchen"
            />
          </div>
        </div>

        <div v-if="filteredReusableTasks.length === 0" class="empty-state">
          Noch keine passenden Aufgaben in der Sammlung.
        </div>

        <div v-else class="task-library-list">
          <article
            v-for="item in filteredReusableTasks"
            :key="item.id"
            class="task-library-card"
          >
            <div class="task-library-card-header">
              <div>
                <h3>{{ item.title || 'Ohne Titel' }}</h3>
                <p class="task-library-origin">Aus: {{ item.sourceExamTitle }}</p>
              </div>
              <span class="task-library-points">{{ item.points }} Punkte</span>
            </div>

            <div class="task-library-meta">
              <span v-if="item.subject">Fach: {{ item.subject }}</span>
              <span v-if="item.gradeLevel">Klassenstufe: {{ item.gradeLevel }}</span>
              <span v-if="item.task.children.length > 0">
                {{ item.task.children.length }} Teilaufgaben
              </span>
            </div>

            <p v-if="item.criteriaSummary" class="task-library-criteria">
              {{ item.criteriaSummary }}
            </p>

            <button
              class="btn-secondary-small"
              type="button"
              :disabled="!store.canInsertReusableTask(item)"
              :title="store.canInsertReusableTask(item) ? 'Aufgabe in die aktuelle Prüfung übernehmen' : 'Im einfachen Modus können nur Aufgaben ohne Teilaufgaben übernommen werden.'"
              @click="store.insertReusableTask(item)"
            >
              In Prüfung übernehmen
            </button>
          </article>
        </div>
      </section>

      <section class="section">
        <div class="section-header">
          <h2>Aufgaben</h2>
          <button @click="store.addTask()" class="btn-small">+ Aufgabe hinzufügen</button>
        </div>

        <div v-if="store.tasks.length === 0" class="empty-state">
          Noch keine Aufgaben. Fügen Sie die erste Aufgabe hinzu.
        </div>

        <div v-else class="task-editor-list">
          <TaskEditor
            v-for="(task, index) in store.tasks"
            :key="task.id"
            :task="task"
            :index="index"
            :level="1"
            :mode="store.mode"
            :numbering-path="String(index + 1)"
            @remove="store.removeTask(task.id)"
            @moveUp="store.moveTask(store.tasks, index, -1)"
            @moveDown="store.moveTask(store.tasks, index, 1)"
          />
        </div>
      </section>

      <ExamParts />

      <section class="section">
        <h2>Druckbogen gestalten</h2>
        <p>Layout, Aufgabenübersicht, Schullogo und Unterschrift werden im eigenen Druckbogeneditor mit PDF-Vorschau bearbeitet.</p>
        <button v-if="store.examId" type="button" class="btn-secondary" @click="openSheetDesigner">
          Druckbogeneditor öffnen
        </button>
        <p v-else>Speichere zuerst die Prüfung. Anschließend kannst Du den Druckbogen unabhängig gestalten.</p>
      </section>

      <section class="section">
        <h2>Notenschlüssel</h2>
        <div v-if="isModifiedAfterCorrection || gradingKeyHistory.length > 0" class="grading-history-banner alert alert-info">
          <span>Notenschlüssel wurde nach/während der Korrektur angepasst (Revisionen: {{ gradingKeyHistory.length }})</span>
          <button type="button" class="btn btn-secondary btn-sm" @click="handleRevertGradingKey">
            Auf vorherigen Schlüssel zurücksetzen
          </button>
        </div>
        <div v-if="keyUpdateStatus" class="key-status-msg text-success">
          {{ keyUpdateStatus }}
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Vorgabe</label>
            <select v-model="selectedGradingPresetId" @change="applySelectedGradingPreset">
              <option value="">Keine Vorgabe</option>
              <option v-for="presetOption in gradingPresets" :key="presetOption.id" :value="presetOption.id">
                {{ presetOption.name }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label>Schlüsseltyp</label>
            <select v-model="gradingKeyType">
              <option value="percentage">Prozent</option>
              <option value="points">Punkte</option>
              <option value="error-points">Fehlerpunkte</option>
            </select>
          </div>
          <div class="form-group">
            <label>Gesamtpunkte</label>
            <input :value="store.totalPoints" type="number" min="0" step="1" readonly />
          </div>
          <div class="form-group">
            <label for="exam-point-step">Punkteschrittweite</label>
            <select id="exam-point-step" v-model.number="store.pointStep">
              <option :value="1">1 Punkt</option>
              <option :value="0.5">0,5 Punkte</option>
              <option :value="0.1">0,1 Punkte</option>
              <option v-if="![1, 0.5, 0.1].includes(store.pointStep)" :value="store.pointStep">{{ store.pointStep }} Punkte</option>
            </select>
          </div>
          <div class="form-group">
            <label>Rundung</label>
            <select v-model="roundingRuleType">
              <option value="up">Aufrunden</option>
              <option value="down">Abrunden</option>
              <option value="nearest">Kaufmännisch</option>
              <option value="none">Keine Rundung</option>
            </select>
          </div>
          <div v-if="roundingRuleType !== 'none'" class="form-group">
            <label for="grading-decimal-places">Nachkommastellen der Prozentwerte</label>
            <select id="grading-decimal-places" v-model.number="roundingDecimalPlaces">
              <option :value="0">0 (ganze Prozent)</option>
              <option :value="1">1</option>
              <option :value="2">2</option>
              <option v-if="![0, 1, 2].includes(roundingDecimalPlaces)" :value="roundingDecimalPlaces">{{ roundingDecimalPlaces }}</option>
            </select>
          </div>
        </div>
        <div v-if="selectedGradingPresetDescription" class="grading-preset-hint">
          {{ selectedGradingPresetDescription }}
        </div>
        <div v-if="gradeBoundaries.length > 0">
          <h3>Notengrenzen</h3>
          <table class="boundaries-table">
            <thead>
              <tr>
                <th>Note</th>
                <th>Min. %</th>
                <th>Max. %</th>
                <th>Anzeigewert</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="boundary in gradeBoundaries" :key="boundary.grade">
                <td>{{ boundary.grade }}</td>
                <td>{{ boundary.minPercentage }}%</td>
                <td>{{ boundary.maxPercentage }}%</td>
                <td>{{ boundary.displayValue }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="section summary">
        <h2>Zusammenfassung</h2>
        <div class="summary-grid">
          <div class="summary-item">
            <span class="label">Kandidaten</span>
            <span class="value">{{ candidates.length }}</span>
          </div>
          <div class="summary-item">
            <span class="label">Gruppen</span>
            <span class="value">{{ store.candidateGroups.length }}</span>
          </div>
          <div class="summary-item">
            <span class="label">Aufgaben gesamt</span>
            <span class="value">{{ store.flatTasks.length }}</span>
          </div>
          <div class="summary-item">
            <span class="label">Punkte gesamt</span>
            <span class="value">{{ store.totalPoints }}</span>
          </div>
          <div class="summary-item">
            <span class="label">Prüfungsteile</span>
            <span class="value">{{ store.parts.length }}</span>
          </div>
          <div class="summary-item">
            <span class="label">Modus</span>
            <span class="value">{{ store.mode === 'simple' ? 'Einfach' : 'Komplex' }}</span>
          </div>
          <div class="summary-item">
            <span class="label">Format</span>
            <span class="value">{{ selectedAssessmentFormatLabel }}</span>
          </div>
        </div>
      </section>
    </div>

    <div v-else class="loading">Prüfung wird geladen...</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter, useRoute } from 'vue-router';
import Button from 'openvue/button';
import Message from 'openvue/message';
import { Exams, type ClassGroup, type Student } from '@viccoboard/core';
import {
  KBR_GRADING_PRESETS,
  GradingKeyService,
  assertExistingScoresFitPointStep,
  resolveAllowedPointStep
} from '@viccoboard/exams';
import { createUuid as uuidv4 } from '@/utils/uuid';
import { getSportBridge, initializeSportBridge } from '../composables/useSportBridge';
import { getStudentsBridge, initializeStudentsBridge } from '../composables/useStudentsBridge';
import { useExamsBridge } from '../composables/useExamsBridge';
import {
  filterReusableTasks,
  useExamBuilderStore
} from '../stores/examBuilderStore';
import {
  createCandidateGroup,
  mapStudentToExamCandidate,
  mergeImportedCandidates,
  synchronizeCandidateGroups
} from '../utils/exam-candidates';
import { formatGermanDateOfBirth } from '../utils/locale-format';
import TaskEditor from '../components/TaskEditor.vue';
import ExamParts from '../components/ExamParts.vue';

const router = useRouter();
const route = useRoute();
const store = useExamBuilderStore();

initializeSportBridge();
initializeStudentsBridge();

const sportBridge = getSportBridge();
const studentsBridge = getStudentsBridge();
const {
  examRepository,
  correctionEntryRepository,
  updateGradingKey,
  revertGradingKey
} = useExamsBridge();

const classGroups = ref<ClassGroup[]>([]);
const classStudents = ref<Student[]>([]);
const selectedStudentIds = ref<string[]>([]);
const candidates = ref<Exams.Candidate[]>([]);
const gradingPresets = KBR_GRADING_PRESETS;
const selectedGradingPresetId = ref('');
const examDateValue = ref('');
const reusableTaskSubjectFilter = ref('');
const reusableTaskGradeLevelFilter = ref('');
const reusableTaskQuery = ref('');
const allowsComments = ref(false);
const allowsSupportTips = ref(false);
const gradingKeyType = ref<Exams.GradingKeyType>(Exams.GradingKeyType.Points);
const roundingRuleType = ref<Exams.RoundingRule['type']>('nearest');
const roundingDecimalPlaces = ref(0);
const gradeBoundaries = ref<Exams.GradeBoundary[]>([]);
const gradingKeyHistory = ref<Exams.GradingKeyChange[]>([]);
const isModifiedAfterCorrection = ref(false);
const keyUpdateStatus = ref('');
const examStatus = ref<Exams.Exam['status']>('draft');
const printPresets = ref<Exams.Exam['printPresets']>([]);
const isLoading = ref(true);
const savingExam = ref(false);
const saveError = ref('');
let savedFormSnapshot: string | null = null;

const assessmentFormats: Array<{ value: Exams.ExamAssessmentFormat; label: string }> = [
  { value: 'klausur', label: 'Klausur' },
  { value: 'test', label: 'Test' },
  { value: 'mappenkorrektur', label: 'Mappenkorrektur' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'referat', label: 'Referat' },
  { value: 'referatsrueckmeldung', label: 'Referatsrückmeldung' },
  { value: 'facharbeit', label: 'Facharbeit' },
  { value: 'muendliche-pruefung', label: 'Mündliche Prüfung' },
  { value: 'gruppenarbeit', label: 'Gruppenarbeit' }
];

const isEditing = computed(() => !!route.params.id);
const selectedClassLabel = computed(() => {
  const classGroup = classGroups.value.find((entry) => entry.id === store.classGroupId);
  return classGroup ? `${classGroup.name} (${classGroup.schoolYear})` : 'keine Klasse';
});
const selectedAssessmentFormatLabel = computed(() =>
  assessmentFormats.find((format) => format.value === store.assessmentFormat)?.label ?? 'Klausur'
);
const selectedGradingPresetDescription = computed(() =>
  gradingPresets.find((presetOption: Exams.GradingPreset) => presetOption.id === selectedGradingPresetId.value)?.description ?? ''
);
const reusableTaskSubjects = computed(() =>
  [...new Set(
    store.reusableTaskLibrary
      .map((item) => item.subject.trim())
      .filter((subject) => subject.length > 0)
  )].sort((a, b) => a.localeCompare(b, 'de'))
);
const reusableTaskGradeLevels = computed(() =>
  [...new Set(
    store.reusableTaskLibrary
      .map((item) => item.gradeLevel.trim())
      .filter((gradeLevel) => gradeLevel.length > 0)
  )].sort((a, b) => a.localeCompare(b, 'de'))
);
const filteredReusableTasks = computed(() =>
  filterReusableTasks(store.reusableTaskLibrary, {
    subject: reusableTaskSubjectFilter.value,
    gradeLevel: reusableTaskGradeLevelFilter.value,
    query: reusableTaskQuery.value
  })
);
const availableImportStudents = computed(() => {
  const existingStudentIds = new Set(
    candidates.value.map((candidate) => candidate.studentId).filter((studentId): studentId is string => Boolean(studentId))
  );
  return classStudents.value.filter((student) => !existingStudentIds.has(student.id));
});

const canSave = computed(() => {
  const hasValidCandidates = candidates.value.every((candidate) =>
    candidate.firstName.trim() && candidate.lastName.trim()
  );
  const hasValidGroups = candidates.value.length === 0 ||
    store.assessmentFormat !== 'gruppenarbeit' ||
    store.candidateGroups.every((group: Exams.CandidateGroup) =>
      group.name.trim().length > 0 && group.memberCandidateIds.length > 0
    );

  return Boolean(store.canSave && hasValidCandidates && hasValidGroups);
});

const toDateInput = (value?: Date): string => {
  if (!value) {
    return '';
  }

  const date = new Date(value);
  return date.toISOString().slice(0, 10);
};

const createDraftCandidate = (): Exams.Candidate => ({
  id: uuidv4(),
  examId: store.examId ?? 'draft',
  firstName: '',
  lastName: '',
  externalId: ''
});

const matchPresetByBoundaries = (boundaries: Exams.GradeBoundary[]): string => {
  const serializedBoundaries = JSON.stringify(
    boundaries.map((boundary: Exams.GradeBoundary) => ({
      grade: boundary.grade,
      minPercentage: boundary.minPercentage,
      maxPercentage: boundary.maxPercentage,
      displayValue: boundary.displayValue
    }))
  );

  return gradingPresets.find((presetOption: Exams.GradingPreset) =>
    JSON.stringify(
      presetOption.boundaries.map((boundary: Exams.GradeBoundary) => ({
        grade: boundary.grade,
        minPercentage: boundary.minPercentage,
        maxPercentage: boundary.maxPercentage,
        displayValue: boundary.displayValue
      }))
    ) === serializedBoundaries
  )?.id ?? '';
};

const syncGroupAssignments = () => {
  if (store.assessmentFormat !== 'gruppenarbeit') {
    store.candidateGroups = [];
    return;
  }

  store.candidateGroups = synchronizeCandidateGroups(store.candidateGroups, candidates.value);
};

const loadClassGroups = async () => {
  classGroups.value = await sportBridge.classGroupRepository.findAll();
};

const loadStudentsForSelectedClass = async () => {
  selectedStudentIds.value = [];

  if (!store.classGroupId) {
    classStudents.value = [];
    return;
  }

  classStudents.value = await studentsBridge.studentRepository.findByClassGroup(store.classGroupId);
};

const handleModeChange = () => {
  store.setMode(store.mode);
};

const addCandidate = () => {
  candidates.value.push(createDraftCandidate());
  syncGroupAssignments();
};

const removeCandidate = (index: number) => {
  candidates.value.splice(index, 1);
  syncGroupAssignments();
};

const importStudents = (studentsToImport: Student[]) => {
  const mappedCandidates = studentsToImport.map((student) =>
    mapStudentToExamCandidate(student, store.examId ?? 'draft')
  );
  candidates.value = mergeImportedCandidates(candidates.value, mappedCandidates).map((candidate) => ({
    ...candidate,
    examId: store.examId ?? 'draft'
  }));
  selectedStudentIds.value = [];
  syncGroupAssignments();
};

const importWholeClass = () => {
  importStudents(availableImportStudents.value);
};

const importSelectedStudents = () => {
  const selectedStudents = availableImportStudents.value.filter((student) =>
    selectedStudentIds.value.includes(student.id)
  );
  importStudents(selectedStudents);
};

const addCandidateGroup = () => {
  store.candidateGroups.push(createCandidateGroup(`Gruppe ${store.candidateGroups.length + 1}`));
};

const removeCandidateGroup = (index: number) => {
  store.candidateGroups.splice(index, 1);
};

const applySelectedGradingPreset = () => {
  const selectedPreset = gradingPresets.find((presetOption: Exams.GradingPreset) => presetOption.id === selectedGradingPresetId.value);
  if (!selectedPreset) {
    return;
  }

  gradeBoundaries.value = GradingKeyService.generatePercentageBoundaries(selectedPreset);
  gradingKeyType.value = Exams.GradingKeyType.Percentage;
  roundingRuleType.value = selectedPreset.defaultRounding.type;
  roundingDecimalPlaces.value = selectedPreset.defaultRounding.decimalPlaces;
};

const handleRevertGradingKey = async () => {
  if (!store.examId) return;
  try {
    const result = await revertGradingKey?.(store.examId, 'Notenschlüssel über UI zurückgesetzt');
    if (result) {
      gradingKeyType.value = result.exam.gradingKey.type;
      roundingRuleType.value = result.exam.gradingKey.roundingRule.type;
      roundingDecimalPlaces.value = result.exam.gradingKey.roundingRule.decimalPlaces;
      gradeBoundaries.value = result.exam.gradingKey.gradeBoundaries;
      selectedGradingPresetId.value = matchPresetByBoundaries(result.exam.gradingKey.gradeBoundaries);
      gradingKeyHistory.value = (result.exam.gradingKey.history as Exams.GradingKeyChange[]) || [];
      isModifiedAfterCorrection.value = result.exam.gradingKey.modifiedAfterCorrection;
      keyUpdateStatus.value = `Notenschlüssel zurückgesetzt. ${result.affectedCorrectionsCount} Korrekturen neu berechnet.`;
    }
  } catch (err: any) {
    console.error('Failed to revert grading key:', err);
  }
};

async function persistExam(): Promise<Exams.Exam> {
  if (!examRepository) throw new Error('Prüfungsspeicher nicht verfügbar.');
  syncGroupAssignments();

  const builtExam = store.buildExam();
  const examId = builtExam.id;
  const isErrorPoints = gradingKeyType.value === Exams.GradingKeyType.ErrorPoints;
  const targetGradingKey: Exams.GradingKey = {
    ...builtExam.gradingKey,
    type: gradingKeyType.value,
    totalPoints: store.totalPoints,
    gradeBoundaries: gradeBoundaries.value,
    roundingRule: {
      type: roundingRuleType.value,
      decimalPlaces: roundingDecimalPlaces.value
    },
    errorPointsToGrade: isErrorPoints
  };

  const nextExam: Exams.Exam = {
    ...builtExam,
    date: examDateValue.value ? new Date(`${examDateValue.value}T00:00:00`) : undefined,
    structure: {
      ...builtExam.structure,
      allowsComments: allowsComments.value,
      allowsSupportTips: allowsSupportTips.value,
      totalPoints: store.totalPoints
    },
    gradingKey: targetGradingKey,
    printPresets: printPresets.value,
    candidates: candidates.value.map((candidate) => ({
      ...candidate,
      examId
    })),
    candidateGroups: store.assessmentFormat === 'gruppenarbeit'
      ? synchronizeCandidateGroups(store.candidateGroups, candidates.value)
      : [],
    status: examStatus.value
  };

  if (isEditing.value) {
    const previousExam = await examRepository.findById(nextExam.id);
    if (!previousExam) throw new Error('Prüfung wurde nicht gefunden.');
    if (!correctionEntryRepository) throw new Error('Korrekturspeicher nicht verfügbar.');
    const corrections = await correctionEntryRepository.findByExam(nextExam.id);
    if (resolveAllowedPointStep(previousExam) !== store.pointStep) {
      assertExistingScoresFitPointStep(corrections, store.pointStep);
    }
    const previousKey = previousExam.gradingKey;
    const gradingChanged = previousKey.type !== targetGradingKey.type ||
      previousKey.totalPoints !== targetGradingKey.totalPoints ||
      previousKey.errorPointsToGrade !== targetGradingKey.errorPointsToGrade ||
      JSON.stringify(previousKey.gradeBoundaries) !== JSON.stringify(targetGradingKey.gradeBoundaries) ||
      JSON.stringify(previousKey.roundingRule) !== JSON.stringify(targetGradingKey.roundingRule);
    const gradesNeedRecalculation = corrections.some(correction => {
      const result = GradingKeyService.calculateGrade(correction.totalPoints, targetGradingKey);
      return String(correction.totalGrade) !== String(result.grade) || correction.percentageScore !== result.percentage;
    });
    if (updateGradingKey && (gradingChanged || gradesNeedRecalculation)) {
      const updateResult = await updateGradingKey({
        examId: nextExam.id,
        newGradingKey: targetGradingKey,
        reason: gradingChanged ? 'Notenschlüssel im Builder angepasst' : 'Bewertungen nach Rundungsregel neu berechnet'
      });
      nextExam.gradingKey = updateResult.exam.gradingKey;
      if (updateResult.affectedCorrectionsCount > 0) {
        keyUpdateStatus.value = `${updateResult.affectedCorrectionsCount} Korrekturen wurden neu berechnet.`;
      }
    }

    await examRepository.update(nextExam.id, nextExam);
    return (await examRepository.findById(nextExam.id)) ?? nextExam;
  }

  const { id: _id, createdAt: _createdAt, lastModified: _lastModified, ...createInput } = nextExam;
  const created = await examRepository.create(createInput);
  if (!created) {
    throw new Error('Prüfung konnte nicht erstellt werden');
  }
  return created;
}

const saveExam = async () => {
  if (!canSave.value || savingExam.value) return;

  saveError.value = '';
  if (store.kind === 'template' && (
    candidates.value.length > 0 ||
    store.candidateGroups.some(group => group.memberCandidateIds.length > 0)
  )) {
    saveError.value = 'Eine Prüfungsvorlage darf keine Prüflinge oder Gruppenzuordnungen enthalten. Entferne zuerst die Zuordnungen.';
    return;
  }

  savingExam.value = true;
  try {
    const savedExam = await persistExam();
    store.hydrateFromExam(savedExam);
    candidates.value = savedExam.candidates.map((candidate) => ({
      ...candidate,
      examId: savedExam.id
    }));
    examStatus.value = savedExam.status;
    printPresets.value = savedExam.printPresets;
    selectedGradingPresetId.value = matchPresetByBoundaries(savedExam.gradingKey.gradeBoundaries);
    savedFormSnapshot = currentFormSnapshot();

    await router.push(`/exams/${savedExam.id}/workspace`);
  } catch (error) {
    console.error('Failed to save exam:', error);
    saveError.value = error instanceof Error ? error.message : 'Die Prüfung konnte nicht gespeichert werden.';
  } finally {
    savingExam.value = false;
  }
};

const goBack = () => {
  router.push(isEditing.value ? `/exams/${route.params.id}/workspace` : '/exams');
};

const openSheetDesigner = () => {
  if (!store.examId) return;
  router.push(`/exams/${store.examId}/sheet-design`);
};

const openExportPage = () => {
  if (!store.examId) {
    return;
  }
  router.push(`/exams/${store.examId}/export`);
};

function currentFormSnapshot(): string {
  return JSON.stringify({
    title: store.title,
    description: store.description,
    classGroupId: store.classGroupId,
    assessmentFormat: store.assessmentFormat,
    mode: store.mode,
    pointStep: store.pointStep,
    kind: store.kind,
    tasks: store.tasks,
    parts: store.parts,
    candidateGroups: store.candidateGroups,
    candidates: candidates.value,
    date: examDateValue.value,
    allowsComments: allowsComments.value,
    allowsSupportTips: allowsSupportTips.value,
    gradingKeyType: gradingKeyType.value,
    roundingRuleType: roundingRuleType.value,
    roundingDecimalPlaces: roundingDecimalPlaces.value,
    gradeBoundaries: gradeBoundaries.value,
    examStatus: examStatus.value,
    printPresets: printPresets.value
  });
}

onBeforeRouteLeave(() => {
  if (isLoading.value || savedFormSnapshot === null || savedFormSnapshot === currentFormSnapshot()) return true;
  return window.confirm('Es gibt nicht gespeicherte Änderungen. Diese Prüfung wirklich verlassen?');
});

watch(() => store.classGroupId, async () => {
  await loadStudentsForSelectedClass();
});

watch(() => store.assessmentFormat, () => {
  syncGroupAssignments();
});

watch(candidates, () => {
  syncGroupAssignments();
}, { deep: true });

onMounted(async () => {
  store.reset();
  await loadClassGroups();
  await store.loadReusableTasks();

  if (isEditing.value) {
    const id = route.params.id as string;
    const loaded = await examRepository?.findById(id);
    if (loaded) {
      store.hydrateFromExam(loaded);
      candidates.value = loaded.candidates.map((candidate) => ({
        ...candidate,
        examId: loaded.id
      }));
      examDateValue.value = toDateInput(loaded.date);
      allowsComments.value = loaded.structure.allowsComments;
      allowsSupportTips.value = loaded.structure.allowsSupportTips;
      gradingKeyType.value = loaded.gradingKey.type;
      roundingRuleType.value = loaded.gradingKey.roundingRule.type;
      roundingDecimalPlaces.value = loaded.gradingKey.roundingRule.decimalPlaces;
      gradeBoundaries.value = loaded.gradingKey.gradeBoundaries;
      gradingKeyHistory.value = (loaded.gradingKey.history as Exams.GradingKeyChange[]) || [];
      isModifiedAfterCorrection.value = loaded.gradingKey.modifiedAfterCorrection || false;
      selectedGradingPresetId.value = matchPresetByBoundaries(loaded.gradingKey.gradeBoundaries);
      examStatus.value = loaded.status;
      printPresets.value = loaded.printPresets;
      await loadStudentsForSelectedClass();
      isLoading.value = false;
      savedFormSnapshot = currentFormSnapshot();
      return;
    }
  }

  examDateValue.value = '';
  allowsComments.value = false;
  allowsSupportTips.value = false;
  gradingKeyType.value = Exams.GradingKeyType.Points;
  roundingRuleType.value = 'nearest';
  roundingDecimalPlaces.value = 0;
  gradeBoundaries.value = [];
  selectedGradingPresetId.value = '';
  examStatus.value = 'draft';
  printPresets.value = [];
  candidates.value = [];
  await loadStudentsForSelectedClass();
  isLoading.value = false;
  savedFormSnapshot = currentFormSnapshot();
});

onUnmounted(() => {
  store.reset();
});
</script>

<style scoped src="./KBRExamBuilder.css"></style>
