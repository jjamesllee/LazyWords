import { describe, expect, it } from 'vitest';
import { completedContext, isQualifiedNextWord, NextWordPracticeLearning, rankNextWords, startsPracticeClause } from '../../src/prediction/next-word';

describe('next-word practice', () => {
  it('ranks a full word before the user types a letter', () => {
    const context = completedContext('There are a lot ', 2);
    expect(context).toEqual(['a', 'lot']);
    const choices = rankNextWords(context);
    expect(choices[0]?.word).toBe('of');
    expect(isQualifiedNextWord(context, 'of')).toBe(true);
    expect(isQualifiedNextWord(['the', 'report'], rankNextWords(['the', 'report'])[0]!.word)).toBe(false);
    expect(completedContext('There are a lot o', 2)).toEqual([]);
  });

  it('does not join words across lines or sentence ends', () => {
    expect(completedContext('report. It’s a lot ', 3)).toEqual(["it's", 'a', 'lot']);
    expect(completedContext('long draft\nlot ', 2)).toEqual(['lot']);
    expect(rankNextWords(['a', '__proto__'])).toEqual([]);
  });

  it('uses three known words when the longer context has qualified', () => {
    const context = completedContext('in the United ', 3);
    expect(rankNextWords(context)[0]?.word).toBe('states');
    expect(isQualifiedNextWord(context, 'states')).toBe(true);
    expect(isQualifiedNextWord(context.slice(-2), 'states')).toBe(false);
  });

  it('uses a clause-start model only when the complete starting phrase is visible', () => {
    const draft = 'Earlier thought. It is ';
    const context = completedContext(draft, 3);
    expect(startsPracticeClause(draft, context)).toBe(true);
    expect(rankNextWords(context)[0]?.word).toBe('not');
    expect(rankNextWords(context, true)[0]?.word).toBe('a');
    expect(startsPracticeClause('Earlier it is ', context)).toBe(false);
    expect(startsPracticeClause('x'.repeat(140) + ' it is ', context)).toBe(false);
  });

  it('requires consistent repeated feedback, reacts to disagreement, and can be cleared', () => {
    const session = new NextWordPracticeLearning();
    const context = ['draft', 'review'];
    for (let i = 0; i < 5; i++) session.observe(context, 'tomorrow');
    expect(session.predict(context)).toBeUndefined();
    session.observe(context, 'tomorrow');
    expect(session.predict(context)).toBe('tomorrow');
    session.observe(context, 'today');
    expect(session.predict(context)).toBeUndefined();
    session.clear();
    expect(session.predict(context)).toBeUndefined();
  });

  it('adapts to a changed preference even after many older examples', () => {
    const session = new NextWordPracticeLearning();
    const context = ['draft', 'review'];
    for (let i = 0; i < 200; i++) {
      session.observe(context, 'tomorrow');
      if (i >= 5) expect(session.predict(context)).toBe('tomorrow');
    }
    for (let i = 0; i < 7; i++) {
      session.observe(context, 'today');
      expect(session.predict(context)).toBeUndefined();
    }
    session.observe(context, 'today');
    expect(session.predict(context)).toBe('today');
  });
});
