import type { WordCounts, WordEvent } from './personalization';

const VERSION = 2;
const DECAY_INTERVAL = 128;
const MAX_EVIDENCE = 96;
const MIN_EVIDENCE = -32;
const TYPED_LIMIT = 6;

export type LearningModel = { version: typeof VERSION; observations: number; evidence: Record<string, number>; typed: Record<string, number> };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function emptyLearningModel(): LearningModel {
  return { version: VERSION, observations: 0, evidence: {}, typed: {} };
}

export function hasNewerLearningModel(value: unknown): boolean {
  const { version } = object(value);
  return typeof version === 'number' && Number.isSafeInteger(version) && version > VERSION;
}

export function parseLearningModel(value: unknown, words: Record<string, WordCounts>): LearningModel {
  const model = object(value);
  if (model.version !== undefined && model.version !== 1 && model.version !== VERSION) return emptyLearningModel();
  const previous = object(model.evidence);
  const previousTyped = object(model.typed);
  const hasEvidence = Object.hasOwn(model, 'evidence');
  const evidence: [string, number][] = [];
  const typed: [string, number][] = [];
  for (const [word, row] of Object.entries(words)) {
    const saved = previous[word];
    let explicit = typeof saved === 'number' && Number.isInteger(saved)
      ? Math.max(MIN_EVIDENCE, Math.min(MAX_EVIDENCE, saved)) : 0;
    let frequency = previousTyped[word];
    if (model.version !== VERSION) {
      if (!hasEvidence) {
        explicit = Math.max(-8, Math.min(30, row.accepted * 3 - row.dismissed));
        frequency = row.typed;
      } else if (explicit > 0) {
        // Older evidence mixed typing and choices. Separate the positive score using the saved event counts.
        const typingShare = row.typed * 3 / Math.max(1, row.typed * 3 + row.accepted * 8);
        const formerTyping = Math.round(explicit * typingShare);
        frequency = formerTyping;
        explicit -= formerTyping;
      }
    }
    if (explicit) evidence.push([word, explicit]);
    if (typeof frequency === 'number' && Number.isInteger(frequency) && frequency > 0) typed.push([word, Math.min(TYPED_LIMIT, frequency)]);
  }
  const observations = model.observations;
  return { version: VERSION, evidence: Object.fromEntries(evidence), typed: Object.fromEntries(typed),
    observations: typeof observations === 'number' && Number.isInteger(observations)
    && observations >= 0 && observations < DECAY_INTERVAL ? observations : 0 };
}

export function ageEvidence(model: LearningModel) {
  model.observations++;
  if (model.observations < DECAY_INTERVAL) return;
  model.observations = 0;
  for (const [word, score] of Object.entries(model.evidence)) {
    const decayed = Math.trunc(score * 0.875);
    if (decayed) model.evidence[word] = decayed;
    else delete model.evidence[word];
  }
  for (const [word, score] of Object.entries(model.typed)) {
    if (score > 1) model.typed[word] = score - 1;
    else delete model.typed[word];
  }
}

export function evidenceFor(model: LearningModel, word: string): number {
  return Object.hasOwn(model.evidence, word) ? model.evidence[word]! : 0;
}

export function typingFor(model: LearningModel, word: string): number {
  return Object.hasOwn(model.typed, word) ? model.typed[word]! : 0;
}

export function updateEvidence(model: LearningModel, words: readonly string[], word: string, event: WordEvent, alternative: boolean) {
  const weight = event === 'typed' ? 0 : event === 'dismissed' ? -3 : alternative ? 14 : 8;
  const evidence = Math.max(MIN_EVIDENCE, Math.min(MAX_EVIDENCE, evidenceFor(model, word) + weight));
  const typing = Math.min(TYPED_LIMIT, typingFor(model, word) + Number(event === 'typed'));
  // Store bounded aggregates in alphabetical order, without per-word timestamps or an event sequence.
  model.evidence = Object.fromEntries(words.flatMap(key => {
    const score = key === word ? evidence : evidenceFor(model, key);
    return score ? [[key, score]] : [];
  }));
  model.typed = Object.fromEntries(words.flatMap(key => {
    const score = key === word ? typing : typingFor(model, key);
    return score ? [[key, score]] : [];
  }));
}

export function scoreEvidence(model: LearningModel): ReadonlyMap<string, number> {
  const words = new Set([...Object.keys(model.evidence), ...Object.keys(model.typed)]);
  return new Map([...words].map(word => {
    const score = evidenceFor(model, word);
    // Keep early confirmations responsive, then taper their influence on the base ranker.
    const feedback = score < 0 ? 16 * Math.tanh(score / 16)
      : score <= 24 ? score : 24 + 24 * (1 - Math.exp(-(score - 24) / 24));
    return [word, Math.min(48, feedback + typingFor(model, word))];
  }));
}
