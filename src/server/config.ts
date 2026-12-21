const env = process.env;

export interface Provider { name: string; key: string; baseUrl: string; model: string; extra?: object }

/** Every provider that has a key, in the order they are tried. All speak the OpenAI format. */
function providers(): Provider[] {
  const known: Record<string, Provider> = {
    custom: { name: 'custom', key: env.LLM_API_KEY ?? '', baseUrl: (env.LLM_BASE_URL ?? '').replace(/\/$/, ''), model: env.LLM_MODEL ?? '' },
    groq: { name: 'groq', key: env.GROQ_API_KEY ?? '', baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', extra: { reasoning_effort: 'low' } },
    // Groq counts each model's daily limit separately, so a second one doubles what a free key can do.
    groq2: { name: 'groq2', key: env.GROQ_API_KEY ?? '', baseUrl: 'https://api.groq.com/openai/v1', model: 'qwen/qwen3.8-27b', extra: { reasoning_effort: 'none' } },
    gemini: { name: 'gemini', key: env.GEMINI_API_KEY ?? '', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.5-flash-lite' },
  };
  return (env.LLM_ORDER || 'custom,groq,groq2,gemini').split(',').map((n) => known[n.trim()]).filter((p) => p?.key);
}

export const config = {
  port: Number(env.PORT ?? 3000),
  databaseUrl: env.DATABASE_URL ?? 'postgres://gully@127.0.0.1:5544/gully',
  redisUrl: env.REDIS_URL ?? '',
  jwtSecret: env.JWT_SECRET ?? '',
  adminEmail: env.ADMIN_EMAIL?.toLowerCase() ?? '',
  adminPassword: env.ADMIN_PASSWORD ?? '',
  /** Creates the admin printed in the README, for people testing the live site. It may bowl 60 extra balls a minute. */
  demoAdmin: env.DEMO_ADMIN === 'on',
  /** The brief allows 3 s between balls; this leaves room for a slow commit or a leader handover. */
  tickMs: Number(env.TICK_MS ?? 2400),
  /** Fans in one fan room. Chat and cheers go only to the room they were sent in. */
  roomSize: Number(env.ROOM_SIZE ?? 1000),
  simulate: env.SIMULATE !== 'off',
  retentionHours: Number(env.BALL_RETENTION_HOURS ?? 24),
  speech: {
    key: env.GEMINI_API_KEY ?? '',
    baseUrl: (env.SPEECH_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, ''),
    models: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
    /** Any id from Gemini's voice library. This one is a young Indian podcast host, "crisp and eager". */
    voice: env.SPEECH_VOICE || 'en-in-podcaster-7',
    dailyCalls: Number(env.SPEECH_DAILY_CALLS ?? 1000),
  },
  llm: { providers: providers(), dailyCalls: Number(env.LLM_DAILY_CALLS ?? 20000) },
};
