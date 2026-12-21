/**
 * Form builder rules shared by the server, the admin panel and the mobile app.
 * KEEP IN SYNC: the same file lives at admin-panel/src/lib/form-logic.ts and
 * frontend/src/utils/formLogic.ts (no imports, so it can be copied as is).
 */
export type QuestionType =
  | 'section' | 'short' | 'paragraph' | 'number' | 'mobile' | 'email' | 'choice' | 'checkboxes'
  | 'dropdown' | 'date' | 'time' | 'file' | 'rating' | 'yesno';

export type FileAccept = 'any' | 'image' | 'video' | 'audio' | 'document' | 'media';

export interface ShowIf {
  questionId: string;
  op: 'is' | 'is_not' | 'answered';
  value?: string;
}

export interface Question {
  id: string;
  type: QuestionType;
  title: string;
  help?: string;
  required?: boolean;
  options?: string[];
  accept?: FileAccept;
  maxFiles?: number;
  maxMb?: number;
  maxRating?: number;
  /** On a section, hides the whole section. */
  showIf?: ShowIf | null;
}

/** Dates are 'YYYY-MM-DD', times 'HH:MM', checkboxes and files are lists, the rest is text. */
export type Answers = Record<string, string | string[]>;

export const QUESTION_TYPES: { type: QuestionType; label: string }[] = [
  { type: 'short', label: 'Short answer' },
  { type: 'paragraph', label: 'Paragraph' },
  { type: 'number', label: 'Number' },
  { type: 'mobile', label: 'Mobile number' },
  { type: 'email', label: 'Email' },
  { type: 'choice', label: 'Multiple choice' },
  { type: 'checkboxes', label: 'Checkboxes' },
  { type: 'dropdown', label: 'Dropdown' },
  { type: 'yesno', label: 'Yes / No' },
  { type: 'date', label: 'Date' },
  { type: 'time', label: 'Time' },
  { type: 'file', label: 'File, photo, video or audio' },
  { type: 'rating', label: 'Rating' },
  { type: 'section', label: 'Section heading' },
];

export const FILE_ACCEPTS: { value: FileAccept; label: string }[] = [
  { value: 'any', label: 'Any file' },
  { value: 'image', label: 'Photos only' },
  { value: 'video', label: 'Videos only' },
  { value: 'media', label: 'Photos and videos' },
  { value: 'audio', label: 'Audio only' },
  { value: 'document', label: 'Documents (PDF, Word, Excel)' },
];

export const hasOptions = (t: QuestionType) => t === 'choice' || t === 'checkboxes' || t === 'dropdown';

export function isEmpty(v: unknown): boolean {
  return Array.isArray(v) ? v.length === 0 : String(v ?? '').trim() === '';
}

/** Questions to show for these answers, in order. A hidden question counts as unanswered. */
export function visibleQuestions(questions: Question[], answers: Answers): Question[] {
  const shown = new Set<string>();
  let sectionHidden = false;
  return questions.filter((q) => {
    const c = q.showIf;
    let ok = true;
    if (c && c.questionId) {
      const v = shown.has(c.questionId) ? answers[c.questionId] : undefined;
      const match = Array.isArray(v) ? v.includes(c.value || '') : String(v ?? '') === (c.value || '');
      ok = c.op === 'answered' ? !isEmpty(v) : c.op === 'is' ? !isEmpty(v) && match : !isEmpty(v) && !match;
    }
    if (q.type === 'section') sectionHidden = !ok;
    else if (sectionHidden) ok = false;
    if (ok) shown.add(q.id);
    return ok;
  });
}

function isRealDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Problem with one answer, or '' when it is fine. */
export function answerError(q: Question, raw: string | string[] | undefined): string {
  if (q.type === 'section') return '';
  if (isEmpty(raw)) return q.required ? 'This question is required.' : '';
  if (q.type === 'checkboxes' || q.type === 'file') {
    if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) return 'Invalid answer.';
    if (q.type === 'file') return raw.length > (q.maxFiles || 1) ? `At most ${q.maxFiles || 1} file(s).` : '';
    return raw.every((x) => (q.options || []).includes(x)) ? '' : 'Choose from the list.';
  }
  if (typeof raw !== 'string') return 'Invalid answer.';
  const v = raw.trim();
  switch (q.type) {
    case 'short': return v.length > 500 ? 'Too long (max 500 letters).' : '';
    case 'paragraph': return v.length > 5000 ? 'Too long (max 5000 letters).' : '';
    case 'number': return /^-?\d{1,15}(\.\d+)?$/.test(v) ? '' : 'Enter a number.';
    case 'mobile': return /^\d{10}$/.test(v) ? '' : 'Enter a 10-digit mobile number.';
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Enter a valid email.';
    case 'choice':
    case 'dropdown': return (q.options || []).includes(v) ? '' : 'Choose from the list.';
    case 'yesno': return v === 'Yes' || v === 'No' ? '' : 'Choose Yes or No.';
    case 'date': return isRealDate(v) ? '' : 'Enter a real date (DD/MM/YYYY).';
    case 'time': return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? '' : 'Enter a valid time.';
    case 'rating': return /^\d+$/.test(v) && +v >= 1 && +v <= (q.maxRating || 5) ? '' : 'Choose a rating.';
    default: return 'Unknown question type.';
  }
}

/** Problems by question id, for the visible questions only. */
export function validateAnswers(questions: Question[], answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const q of visibleQuestions(questions, answers)) {
    const e = answerError(q, answers[q.id]);
    if (e) errors[q.id] = e;
  }
  return errors;
}

/** Problem that stops a form from being published, or ''. */
export function questionsError(questions: Question[]): string {
  if (!questions.some((q) => q.type !== 'section')) return 'Add at least one question.';
  const seen = new Map<string, Question>();
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const name = q.title.trim() ? `"${q.title.trim()}"` : `Item ${i + 1}`;
    if (!q.title.trim()) return `Item ${i + 1} needs a title.`;
    if (hasOptions(q.type)) {
      const opts = (q.options || []).map((o) => o.trim());
      if (!opts.length || opts.some((o) => !o)) return `${name} has an empty option.`;
      if (new Set(opts).size !== opts.length) return `${name} has the same option twice.`;
    }
    if (q.showIf && q.showIf.questionId) {
      const src = seen.get(q.showIf.questionId);
      if (!src) return `${name}: "show only if" must use a question placed above it.`;
      if (q.showIf.op !== 'answered' && !q.showIf.value) return `${name}: choose the answer for "show only if".`;
      if (q.showIf.op !== 'answered' && hasOptions(src.type) && !(src.options || []).includes(q.showIf.value || '')) {
        return `${name}: "show only if" uses an option that no longer exists.`;
      }
    }
    if (q.type !== 'section') seen.set(q.id, q);
  }
  return '';
}

/** Answer as people read it (dates DD/MM/YYYY). Files give a count. */
export function displayAnswer(type: QuestionType, v: string | string[] | undefined): string {
  if (v === undefined || isEmpty(v)) return '';
  if (type === 'file') return `${(v as string[]).length} file(s)`;
  if (Array.isArray(v)) return v.join(', ');
  const d = type === 'date' && v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (d) return `${d[3]}/${d[2]}/${d[1]}`;
  if (type === 'time') {
    const [h, m] = v.split(':').map(Number);
    return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  return v;
}
