import type { ClerkProvider } from "@clerk/nextjs";

type Settings = React.ComponentProps<typeof ClerkProvider>;

/** One line of a form of ours: the same height, edge and text as components/ui/input.tsx. */
const FIELD = {
  minHeight: "2.5rem",
  border: "1px solid var(--cm-line-strong)",
  boxShadow: "none",
  fontSize: "15px",
  "@media (pointer: coarse)": { minHeight: "2.75rem", fontSize: "16px" },
};
const BUTTON = { minHeight: "2.5rem", fontSize: "15px", fontWeight: 600, "@media (pointer: coarse)": { minHeight: "2.75rem" } };
const FLAT = { background: "transparent", boxShadow: "none", border: "none" };

/**
 * Clerk's forms in TeamFlow's own look, through the settings Clerk offers for it. The colours are the chart's
 * variables, so both themes follow. "Secured by Clerk" and "Development mode" stay as Clerk shows them.
 */
export const clerkAppearance: Settings["appearance"] = {
  options: { logoPlacement: "none" },
  variables: {
    colorPrimary: "var(--cm-red)",
    colorPrimaryForeground: "var(--cm-on-red)",
    colorDanger: "var(--cm-red-text)",
    colorSuccess: "var(--cm-success-text)",
    colorWarning: "var(--cm-warning-text)",
    colorNeutral: "var(--cm-ink)",
    colorForeground: "var(--cm-ink)",
    colorMuted: "var(--cm-surface-raised)",
    colorMutedForeground: "var(--cm-ink-muted)",
    colorBackground: "var(--cm-surface)",
    colorInput: "var(--cm-surface)",
    colorInputForeground: "var(--cm-ink)",
    colorBorder: "var(--cm-line-strong)",
    colorRing: "var(--cm-focus)",
    colorModalBackdrop: "var(--cm-overlay)",
    fontFamily: "var(--font-sans)",
    fontFamilyButtons: "var(--font-sans)",
    borderRadius: "6px",
  },
  elements: {
    rootBox: { width: "100%" },
    cardBox: { ...FLAT, width: "100%", maxWidth: "none", borderRadius: 0, overflow: "visible" },
    card: { ...FLAT, padding: 0, gap: "1.5rem", borderRadius: 0 },
    header: { textAlign: "left", alignItems: "flex-start", gap: "0.25rem" },
    headerTitle: { fontFamily: "var(--font-display)", fontSize: "28px", lineHeight: "34px", fontWeight: 700, letterSpacing: "-0.015em" },
    headerSubtitle: { fontSize: "15px", color: "var(--cm-ink-muted)" },
    socialButtonsIconButton: { ...FIELD, background: "var(--cm-surface)" },
    socialButtonsBlockButton: { ...FIELD, background: "var(--cm-surface)" },
    dividerText: { color: "var(--cm-ink-muted)" },
    formFieldLabel: { fontSize: "13px", fontWeight: 600 },
    formFieldInput: FIELD,
    formButtonPrimary: {
      ...BUTTON,
      background: "var(--cm-red)",
      border: "none",
      boxShadow: "none",
      "&::after": { display: "none" },
      "&:hover": { background: "var(--cm-red-hover)" },
    },
    footer: { background: "transparent", marginTop: "1.5rem" },
    footerAction: { background: "transparent", justifyContent: "flex-start", padding: "0 0 1rem" },
    footerActionText: { fontSize: "15px", color: "var(--cm-ink-muted)" },
    footerActionLink: { fontSize: "15px", fontWeight: 600, color: "var(--cm-ink)", textDecoration: "underline", textUnderlineOffset: "4px" },
  },
};

/** The first words of Clerk's forms, in line with the page that leads to them. */
export const clerkTexts: Settings["localization"] = {
  signIn: { start: { title: "Sign in to TeamFlow", subtitle: "Use the account you made with Clerk" } },
  signUp: { start: { title: "Create an account", subtitle: "Clerk keeps your sign-in; TeamFlow opens your workspace" } },
};
