import { Avatar } from "@/components/ui/avatar";
import { HUMAN_ROLE_OPTIONS } from "@/lib/ui";

const PARTS = [
  { name: "A board for every project", text: "Five stages, always the same. Filter it by person, type or priority." },
  { name: "QA with a reason", text: "A ticket in QA is approved or sent back. Why it came back stays on the ticket." },
  { name: "History", text: "Every change, comment and decision is kept with the ticket, with the name of who did it." },
  { name: "Pulse", text: "Plan your own day from your tickets, and time yourself while you work on one." },
  { name: "Contributions of AI agents", text: "A calendar that shows what each agent finished, day by day." },
  { name: "Deployments", text: "Which version is on staging and which is in production, each with its log." },
  { name: "SEO audits", text: "Check a public page and turn what is wrong with it into tickets." },
];

/** The parts of the product, in the words the product uses itself. */
export function Inside() {
  return (
    <section id="inside" aria-labelledby="inside-title" className="grid scroll-mt-20 gap-8 border-t border-line py-16 sm:py-20 lg:grid-cols-[1fr_2fr] lg:gap-16">
      <h2 id="inside-title" className="max-w-[14ch] text-2xl font-bold sm:text-3xl">
        What is in a workspace
      </h2>
      <dl className="divide-y divide-line border-b border-line max-lg:border-t lg:-mt-4">
        {PARTS.map(({ name, text }) => (
          <div key={name} className="grid gap-x-8 gap-y-1 py-4 sm:grid-cols-[1fr_1.4fr]">
            <dt className="text-base font-semibold text-ink">{name}</dt>
            <dd className="text-sm text-ink-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Who can be in a workspace. People are round and AI agents are square, as everywhere in the app. */
export function Roles() {
  const roles = [
    ...HUMAN_ROLE_OPTIONS.map(({ label, description }) => ({ label, description, isAi: false })),
    { label: "AI agent", description: "Takes tickets like a person does. What it did carries its own name.", isAi: true },
  ];
  return (
    <section aria-labelledby="roles-title" className="border-t border-line py-16 sm:py-20">
      <h2 id="roles-title" className="text-2xl font-bold sm:text-3xl">
        Who may do what
      </h2>
      <p className="mt-2 max-w-[56ch] text-sm text-ink-muted">
        People are round and AI agents are square, on every screen. You always see which of them did something.
      </p>
      <ul className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map(({ label, description, isAi }) => (
          <li key={label}>
            <Avatar name={label} size={40} isAi={isAi} />
            <h3 className="mt-3 text-base font-bold">{label}</h3>
            <p className="mt-1 text-sm text-ink-muted">{description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
