import { Link, NavLink } from "@remix-run/react";
import clsx from "clsx";
import { BarChart3, Flag, LayoutDashboard, List, Plus, Users } from "lucide-react";
import type { ReactNode } from "react";

/** Intestazione delle pagine admin, nello stile delle sezioni del sito. */
export default function AdminHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="border-b border-line">
      {/* Schede delle sezioni admin: linea sotto la voce attiva, come la Navbar */}
      <nav aria-label="Sezioni admin" className="-mb-px flex gap-1 overflow-x-auto text-sm no-scrollbar">
          {[
            { to: "/admin", label: "Panoramica", icon: LayoutDashboard, end: true },
            { to: "/admin/titoli", label: "Titoli", icon: List, end: false },
            { to: "/admin/nuovo", label: "Nuovo titolo", icon: Plus, end: false },
            { to: "/admin/statistiche", label: "Statistiche", icon: BarChart3, end: false },
            { to: "/admin/segnalazioni", label: "Segnalazioni", icon: Flag, end: false },
            { to: "/admin/utenti", label: "Utenti", icon: Users, end: false },
          ].map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  "inline-flex shrink-0 items-center gap-1.5 border-b px-3 pb-3 pt-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                  isActive ? "border-white text-white" : "border-transparent text-white/50 hover:text-white",
                )
              }
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </NavLink>
          ))}
      </nav>
      <div className="flex flex-col gap-4 border-t border-line py-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-eyebrow text-white/45">Area admin</p>
          <h1 className="mt-2 font-display text-[2rem] font-semibold leading-tight tracking-[-0.03em] text-white sm:text-[2.5rem]">{title}</h1>
          <p className="mt-2 max-w-2xl text-[15px] text-white/55">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  return <main className="mx-auto min-h-[100svh] w-full max-w-page px-4 pb-20 pt-24 sm:px-8 lg:px-12">{children}</main>;
}

export const KIND_LABEL: Record<string, string> = { film: "Film", anime: "Anime", serietv: "Serie TV" };

export function NewTitleLink({ kind, className }: { kind: string; className?: string }) {
  return (
    <Link
      to={`/admin/nuovo?tipo=${kind}`}
      className={clsx(
        "inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08]",
        className,
      )}
    >
      <Plus className="h-4 w-4" aria-hidden />
      {KIND_LABEL[kind]}
    </Link>
  );
}
