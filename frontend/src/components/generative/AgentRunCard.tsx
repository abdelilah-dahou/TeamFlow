export interface AgentRunData {
  session_id: string;
  total_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  cost_usd?: number | string;
  duration_seconds?: number;
  model?: string;
  steps_count?: number;
}

/** What one run took: time, tokens and money. */
export function AgentRunCard({ data }: { data: AgentRunData }) {
  const cost = typeof data.cost_usd === "number" ? `$${data.cost_usd.toFixed(4)}` : data.cost_usd;
  const facts = [
    ["Time", data.duration_seconds === undefined ? undefined : `${data.duration_seconds.toFixed(1)} s`],
    ["Tokens", data.total_tokens?.toLocaleString("en-US")],
    ["Cost", cost],
    ["Model", data.model],
  ].filter(([, value]) => value);
  return (
    <section aria-label="Last run" className="rounded-card border border-line bg-surface p-4">
      <h3 className="text-base font-bold text-ink">Last run</h3>
      <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-3">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt className="text-caption text-ink-muted">{name}</dt>
            <dd className="break-all text-sm font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 break-all font-mono text-caption text-ink-muted" title="The number of this run, for the logs">
        {data.session_id}
      </p>
    </section>
  );
}
