import {
  CreditCard,
  FolderKanban,
  Layers,
  LayoutDashboard,
  Power,
  Rocket,
  SearchCheck,
  Settings,
  Timer,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { User } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  /** For the bar at the bottom of a phone, where a long name does not fit. */
  short?: string;
  icon: LucideIcon;
}

const WORK: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/pulse", label: "Pulse", icon: Timer },
  { href: "/team", label: "People & AI agents", short: "Team", icon: Users },
  { href: "/deployments", label: "Deployments", icon: Rocket },
  { href: "/compliance", label: "SEO audits", icon: SearchCheck },
];

/** Pages for the people who run TeamFlow itself. */
const STAFF: NavItem[] = [
  { href: "/queues", label: "Queues", icon: Layers },
  { href: "/ai-access", label: "AI access", icon: Power },
];

const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings };
const BILLING: NavItem = { href: "/billing", label: "Billing", icon: CreditCard };

/** The pages always in reach on a phone; the others are behind "More". */
export const PHONE_PAGES = ["/dashboard", "/projects", "/pulse", "/team"];

/** The server refuses everyone else; this only hides links that would lead nowhere. */
export function navGroups(user: User): { title?: string; items: NavItem[] }[] {
  const manages = user.role === "admin" || user.role === "ceo";
  return [
    { items: WORK },
    { title: "Workspace", items: manages ? [SETTINGS, BILLING] : [SETTINGS] },
    ...(user.is_staff ? [{ title: "TeamFlow staff", items: STAFF }] : []),
  ];
}

/** The pages about AI agents belong to "People & AI agents". */
export function isOpen(href: string, pathname: string): boolean {
  const within = (base: string) => pathname === base || pathname.startsWith(base + "/");
  return within(href) || (href === "/team" && within("/agents"));
}
