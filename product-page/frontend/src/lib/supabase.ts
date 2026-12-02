import { createClient } from '@supabase/supabase-js';
import { timedFetch } from './telemetry';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** null when no keys are set: the site still works, and the account pages say so. */
export const supabase = url && key ? createClient(url, key, { auth: { flowType: 'pkce' }, global: { fetch: timedFetch } }) : null;
