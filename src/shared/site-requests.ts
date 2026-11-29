export const SITE_REQUESTS_KEY = 'site-requests:v1:enabled';
export const TAB_ACCESS = { permissions: ['tabs'] };

export type PermissionSelection = { permissions?: string[]; origins?: string[] };
export type HostAccessRequest = { tabId: number; pattern?: string };
