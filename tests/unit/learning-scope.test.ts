import { expect, it } from 'vitest';
import { isChatLocation, learningExclusions } from '../../src/shared/learning-scope';

it.each([
  'https://app.slack.com/client/a', 'https://web.whatsapp.com/', 'https://chatgpt.com/',
  'https://example.com/messages/123', 'https://mail.google.com/mail/u/0/#chat',
  'https://www.instagram.com/direct/inbox/', 'https://www.instagram.com/direct/t/synthetic-thread/',
])('excludes chat locations: %s', url => expect(isChatLocation(url)).toBe(true));

it.each([
  'https://example.com/report', 'https://mail.google.com/mail/u/0/#inbox',
  'https://discord.com.example.net/', 'https://example.com/chatbots',
  'https://www.instagram.com/p/synthetic-post/',
])('keeps ordinary locations eligible: %s', url => expect(isChatLocation(url)).toBe(false));

it('reads only exact, explicitly excluded origins', () => {
  expect([...learningExclusions({
    'learning-excluded:v1:https://example.com': true,
    'learning-excluded:v1:https://*.example.net': true,
    'learning-excluded:v1:https://example.org': false,
  })]).toEqual(['https://example.com']);
});
