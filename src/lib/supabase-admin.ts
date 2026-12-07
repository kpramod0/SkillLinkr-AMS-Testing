import { pgDb } from '@/lib/pg-db';

export const supabaseAdmin = pgDb as any;
export default supabaseAdmin;
