/** Read at each call: an empty line in an .env file means "use the default". */
export function modelSettings(env: Record<string, string | undefined>) {
  const read = (name: string) => (env[name] ?? '').trim();
  return {
    geminiKey: read('GEMINI_API_KEY'),
    geminiModel: read('GEMINI_MODEL') || 'gemini-3.8-flash',
    openaiKey: read('OPENAI_API_KEY'),
    openaiModel: read('OPENAI_MODEL') || 'gpt-4o-mini',
    ollamaUrl: read('OLLAMA_BASE_URL').replace(/\/+$/, ''),
    ollamaModel: read('OLLAMA_MODEL') || 'qwen2.5-coder:7b',
    savedAnswersDir: read('LLM_FIXTURE_DIR'),
    recordDir: read('LLM_RECORD_DIR'),
  };
}
