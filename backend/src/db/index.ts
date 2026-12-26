import { env, isSupabaseConfigured } from '../config/env';
import { LocalRepository } from './localRepo';
import { TournamentRepository } from './repository';
import { SupabaseRepository } from './supabaseRepo';

export const repo: TournamentRepository = isSupabaseConfigured
  ? new SupabaseRepository(env.supabaseUrl, env.supabaseServiceRoleKey)
  : new LocalRepository();
