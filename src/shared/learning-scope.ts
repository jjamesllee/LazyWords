import { siteOrigin } from './sites';

const chatHosts = [
  'chatgpt.com', 'chat.openai.com', 'claude.ai', 'discord.com', 'discordapp.com', 'slack.com',
  'messenger.com', 'whatsapp.com', 'telegram.org', 'chat.google.com', 'gemini.google.com',
  'teams.microsoft.com', 'teams.live.com', 'copilot.microsoft.com', 'perplexity.ai',
];

export const learningExclusionPrefix = 'learning-excluded:v1:';

export function isChatLocation(input: string): boolean {
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/\.$/, '');
    return chatHosts.some(chat => host === chat || host.endsWith('.' + chat))
      || /(?:^|[/#])(?:chat|chats|messages|messaging|dm|direct)(?:[/#?]|$)/i.test(url.pathname + url.hash);
  } catch { return true; }
}

export function learningExclusions(raw: Record<string, unknown>): Set<string> {
  return new Set(Object.keys(raw).filter(key => key.startsWith(learningExclusionPrefix) && raw[key] === true)
    .map(key => key.slice(learningExclusionPrefix.length)).filter(origin => siteOrigin(origin) === origin));
}
