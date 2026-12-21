const env = process.env;
export const config = {
  port: Number(env.PORT ?? 3000),
  databaseUrl: env.DATABASE_URL ?? 'postgres://gully@127.0.0.1:5544/gully',
  redisUrl: env.REDIS_URL ?? '',
  jwtSecret: env.JWT_SECRET ?? '',
  adminEmail: env.ADMIN_EMAIL?.toLowerCase() ?? '',
  adminPassword: env.ADMIN_PASSWORD ?? '',
  /** The brief allows 3 s between balls; this leaves room for a slow commit or a leader handover. */
  tickMs: Number(env.TICK_MS ?? 2400),
  simulate: env.SIMULATE !== 'off',
  retentionHours: Number(env.BALL_RETENTION_HOURS ?? 24),
  llm: {
    // Any OpenAI-compatible endpoint: Gemini, Groq, OpenRouter...
    key: env.LLM_API_KEY ?? '',
    baseUrl: (env.LLM_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, ''),
    model: env.LLM_MODEL ?? 'gemini-3.1-flash-lite',
    dailyCalls: Number(env.LLM_DAILY_CALLS ?? 20000),
  },
};
