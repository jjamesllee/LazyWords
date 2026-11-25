import {
  normalizedWord, parseCustomWords, parsePersonalization, parseWordEvent, PERSONALIZATION_KEY,
  PERSISTENT_LEARNING_KEY, recordWordEvent,
} from '../shared/personalization';
import { emptyLearningModel, hasNewerLearningModel } from '../shared/learning-model';

type LocalStorage = {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
};

export function createPersonalizationStore(storage: LocalStorage) {
  let pending: Promise<unknown> = Promise.resolve();
  let observations = 0;

  function enqueue(task: () => Promise<boolean>): Promise<boolean> {
    const result = pending.then(task);
    pending = result.catch(() => {});
    return result;
  }

  function invalidateObservations(state: ReturnType<typeof parsePersonalization>) {
    state.epoch = state.epoch >= Number.MAX_SAFE_INTEGER ? 0 : state.epoch + 1;
  }

  return {
    observe(origin: string, message: Record<string, unknown>, authorize: () => Promise<boolean>) {
      const word = normalizedWord(message.word);
      const event = parseWordEvent(message.event);
      if (!word || word !== message.word || !event || origin.length > 512 || observations >= 48) return Promise.resolve(false);
      observations++;
      return enqueue(async () => {
        const raw = await storage.get([PERSONALIZATION_KEY, PERSISTENT_LEARNING_KEY]);
        const stored = raw[PERSONALIZATION_KEY] as { ranking?: unknown } | undefined;
        if (hasNewerLearningModel(stored?.ranking)) return false;
        const state = parsePersonalization(stored);
        if (raw[PERSISTENT_LEARNING_KEY] !== true || state.epoch !== message.epoch || !await authorize()) return false;
        recordWordEvent(state, origin, word, event, message.alternative === true);
        await storage.set({ [PERSONALIZATION_KEY]: state });
        return true;
      }).finally(() => { observations--; });
    },
    update(message: Record<string, unknown>) {
      return enqueue(async () => {
        const raw = await storage.get([PERSONALIZATION_KEY]);
        const stored = raw[PERSONALIZATION_KEY] as { ranking?: unknown } | undefined;
        const state = parsePersonalization(stored);
        const ranking = hasNewerLearningModel(stored?.ranking) ? stored?.ranking : state.ranking;
        if (message.type === 'lazywords:set-persistent-learning') {
          if (typeof message.enabled !== 'boolean') return false;
          invalidateObservations(state);
          await storage.set({ [PERSONALIZATION_KEY]: { ...state, ranking }, [PERSISTENT_LEARNING_KEY]: message.enabled });
          return true;
        }
        if (message.type === 'lazywords:reset-learning') {
          state.words = {};
          state.sites = {};
          state.ranking = emptyLearningModel();
          invalidateObservations(state);
        } else if (message.type === 'lazywords:import-vocabulary') {
          const words = parseCustomWords(message.words);
          if (!words) return false;
          const merged = new Map(state.custom.map(entry => [entry.word, entry]));
          for (const entry of words) {
            merged.set(entry.word, { ...entry, protected: entry.protected || merged.get(entry.word)?.protected === true });
          }
          const custom = parseCustomWords([...merged.values()]);
          if (!custom) return false;
          state.custom = custom;
        } else if (message.type === 'lazywords:edit-word') {
          const word = normalizedWord(message.word);
          if (!word || (message.protected !== null && typeof message.protected !== 'boolean')) return false;
          const remaining = state.custom.filter(entry => entry.word !== word);
          if (typeof message.protected === 'boolean') remaining.push({ word, protected: message.protected });
          const words = parseCustomWords(remaining);
          if (!words) return false;
          state.custom = words;
        } else return false;
        await storage.set({ [PERSONALIZATION_KEY]: { ...state,
          ranking: message.type === 'lazywords:reset-learning' ? state.ranking : ranking } });
        return true;
      });
    },
  };
}
