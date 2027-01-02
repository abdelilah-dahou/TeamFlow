import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

const STEPS = [
  { title: "Make a project", text: "Give it a name and say what it is for. Its board is ready at once.", link: { href: "/projects?new=1", label: "New project" } },
  { title: "Write the first ticket", text: "One thing that has to be done. Give it a priority and somebody who does it." },
  { title: "Invite the others", text: "People join by a link you send them. AI agents take tickets like people do.", link: { href: "/team", label: "Open the team" } },
];

/** What a new workspace shows in place of its figures, which would all be zero. */
export function FirstSteps() {
  return (
    <section aria-labelledby="first-steps" className="rounded-card border border-line bg-surface p-5 sm:p-8">
      <h2 id="first-steps" className="text-xl font-bold">
        Three steps and the work can start
      </h2>
      <ol className="mt-6 grid gap-6 md:grid-cols-3 md:gap-8">
        {STEPS.map(({ title, text, link }, index) => (
          <li key={title} className="flex flex-col items-start border-t-2 border-ink pt-4">
            <h3 className="text-base font-bold">
              {index + 1}. {title}
            </h3>
            <p className="mt-1 text-sm text-ink-muted">{text}</p>
            {link && (
              <Link href={link.href} className={buttonVariants({ variant: index === 0 ? "default" : "secondary", className: "mt-4" })}>
                {link.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
