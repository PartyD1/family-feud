import { useMemo, useState } from 'react';
import type { Category, Question } from '../game/types';
import { ALL_CATEGORIES, CATEGORY_LABEL } from '../game/defaults';
import { normalize } from '../game/matcher';
import { Modal } from './ui';

export function QuestionList({ questions, onPick, taken, initial = 'mixed' }: {
  questions: Question[]; onPick?: (q: Question) => void; taken?: Set<string>; initial?: Category | 'mixed';
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category | 'mixed'>(initial);
  const shown = useMemo(() => {
    const words = normalize(search).split(' ').filter(Boolean);
    return questions.filter((q) => {
      if (category !== 'mixed' && q.category !== category) return false;
      const text = normalize(`${q.id} ${q.question} ${q.answers.map((a) => a.text).join(' ')}`);
      return words.every((w) => text.includes(w));
    });
  }, [questions, search, category]);
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="field max-w-72" placeholder="Search questions and answers" aria-label="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="field max-w-52" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          <option value="mixed">All categories</option>
          {ALL_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
        <span className="muted self-center text-sm">{shown.length} questions</span>
      </div>
      <ul className="max-h-[52vh] space-y-2 overflow-auto pr-1">
        {shown.map((q) => {
          const used = taken?.has(q.id);
          return (
            <li key={q.id} className="rounded-lg bg-night p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{q.question}</p>
                  <p className="muted text-sm">
                    {CATEGORY_LABEL[q.category]}, {q.difficulty}{q.lightning ? ', finale-ready' : ''}: {q.answers.map((a) => `${a.text} ${a.points}`).join(' / ')}
                  </p>
                </div>
                {onPick && <button className="btn btn-gold shrink-0" disabled={used} onClick={() => onPick(q)}>{used ? 'In use' : 'Use'}</button>}
              </div>
            </li>
          );
        })}
        {shown.length === 0 && <li className="muted p-4">No questions match. Try a shorter search or another category.</li>}
      </ul>
    </>
  );
}

export function QuestionPicker({ title, onClose, onPick, ...rest }: {
  title: string; onClose: () => void; questions: Question[]; onPick: (q: Question) => void; taken?: Set<string>; initial?: Category | 'mixed';
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <QuestionList {...rest} onPick={(q) => { onPick(q); onClose(); }} />
    </Modal>
  );
}
