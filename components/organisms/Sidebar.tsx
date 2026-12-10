import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useUser } from "@auth0/nextjs-auth0/client";
import type { ComponentType } from "react";
import { Modal } from "../molecules/Modal";
import { Avatar } from "../atoms/Avatar";
import { BuildBadge } from "../atoms/BuildBadge";
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Compass,
  CreditCard,
  Home,
  MoreHorizontal,
  Settings,
  TrendingUp,
  Waves,
} from "../atoms/Icons";
import type { IconProps } from "../atoms/Icons";
import { LOGOUT_HREF, useLogout } from "../../hooks/useLogout";
import { useAvatar } from "../../hooks/useAvatar";
import { useT } from "../../hooks/useT";
import { NAVIGATION_MESSAGES } from "../../messages/navigation";

type NavKey = keyof (typeof NAVIGATION_MESSAGES)["en"];

interface NavItem {
  label: NavKey;
  href: string;
  icon: ComponentType<IconProps>;
  /** What the bottom bar prints when the label doesn't fit its tab; the full label stays as the link's name. */
  short?: NavKey;
  /** Rendered in place but inert — used for sections that are hidden while in progress. */
  disabled?: boolean;
}

const DASHBOARD: NavItem = { label: "nav.dashboard", href: "/", icon: Home };

/**
 * Grouped by the question each page answers: what moves every month (cash
 * flow) and where the owner stands (net worth — the pages that also carry a
 * balance). Prospect keeps its own group: it simulates the plan rather than
 * reporting it.
 */
const NAV_SECTIONS: { title: NavKey; items: NavItem[] }[] = [
  {
    title: "section.cashFlow",
    items: [
      { label: "nav.income", href: "/incomes", icon: ArrowUp },
      { label: "nav.expenses", href: "/expenses", icon: ArrowDown },
    ],
  },
  {
    title: "section.netWorth",
    items: [
      { label: "nav.investments", href: "/investments", icon: TrendingUp },
      { label: "nav.savings", href: "/savings", icon: Circle },
      { label: "nav.debts", href: "/debts", icon: CreditCard },
    ],
  },
  {
    title: "section.whatIf",
    items: [{ label: "nav.prospect", href: "/prospect", icon: Compass }],
  },
  {
    title: "section.account",
    items: [{ label: "nav.settings", href: "/settings", icon: Settings }],
  },
];

/** Four direct tabs; everything else sits one tap away behind "More". */
const BOTTOM_NAV: NavItem[] = [
  { label: "nav.home", href: "/", icon: Home },
  { label: "nav.income", href: "/incomes", icon: ArrowUp },
  { label: "nav.expenses", href: "/expenses", icon: ArrowDown },
  {
    label: "nav.investments",
    short: "nav.investments.short",
    href: "/investments",
    icon: TrendingUp,
  },
];

const MORE_NAV: NavItem[] = [
  { label: "nav.savings", href: "/savings", icon: Circle },
  { label: "nav.debts", href: "/debts", icon: CreditCard },
  { label: "nav.prospect", href: "/prospect", icon: Compass },
  { label: "nav.settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const logout = useLogout();
  const { pathname } = useRouter();
  const { user } = useUser();
  const avatar = useAvatar();
  const [moreOpen, setMoreOpen] = useState(false);
  const t = useT(NAVIGATION_MESSAGES);

  const name = user?.name ?? user?.nickname ?? t("account.fallbackName");
  const moreActive = MORE_NAV.some((item) => item.href === pathname);

  const navLink = (item: NavItem, size: number) => {
    const Icon = item.icon;
    if (item.disabled) {
      return (
        <span key={item.href} className="nav-item is-disabled" aria-disabled="true">
          <Icon size={size} />
          <span>{t(item.label)}</span>
        </span>
      );
    }
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={pathname === item.href ? "page" : undefined}
        className={`nav-item${pathname === item.href ? " is-active" : ""}`}
      >
        <Icon size={size} />
        <span>{t(item.label)}</span>
      </Link>
    );
  };

  return (
    <>
      {/* ── Desktop sidebar ──────────────────────────── */}
      <aside className="glass glass--strong walleto-sidebar">
        <div className="logo">
          <span className="logo-mark" aria-hidden="true">
            <Waves size={22} />
          </span>
          Walleto
          <BuildBadge />
        </div>

        <nav className="nav" aria-label={t("nav.main")}>
          <div className="section">{navLink(DASHBOARD, 18)}</div>
          {NAV_SECTIONS.map((section) => (
            <div className="section" key={section.title}>
              <span className="section-title">{t(section.title)}</span>
              {section.items.map((item) => navLink(item, 18))}
            </div>
          ))}
        </nav>

        <div className="account">
          <div className="who">
            <Avatar name={name} choice={avatar} />
            <span className="who-text">
              <span className="who-name">{name}</span>
              {user?.email && <span className="who-mail">{user.email}</span>}
            </span>
          </div>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href={LOGOUT_HREF} className="logout" onClick={logout}>
            {t("account.logOut")}
          </a>
        </div>
      </aside>

      {/* ── Mobile bottom nav ────────────────────────── */}
      <nav
        className="glass glass--strong glass--raised walleto-bnav"
        aria-label={t("nav.mobile")}
        data-overlay-bottom-bar
      >
        {BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={`bnav-item${pathname === item.href ? " is-active" : ""}`}
              aria-label={item.short ? t(item.label) : undefined}
            >
              <Icon size={22} />
              <span>{t(item.short ?? item.label)}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`bnav-item bnav-more${moreActive ? " is-active" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={22} />
          <span>{t("nav.more")}</span>
        </button>
      </nav>

      <Modal open={moreOpen} title={t("nav.more")} onClose={() => setMoreOpen(false)}>
        <div className="more">
          {MORE_NAV.map((item) => {
            const Icon = item.icon;
            if (item.disabled) {
              return (
                <span key={item.href} className="more-item is-disabled" aria-disabled="true">
                  <Icon size={20} />
                  <span>{t(item.label)}</span>
                </span>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? "page" : undefined}
                className={`more-item${pathname === item.href ? " is-active" : ""}`}
                onClick={() => setMoreOpen(false)}
              >
                <Icon size={20} />
                <span>{t(item.label)}</span>
              </Link>
            );
          })}
          <div className="more-build">
            <BuildBadge />
          </div>
          <div className="more-account">
            <Avatar name={name} choice={avatar} />
            <span className="who-text">
              <span className="who-name">{name}</span>
              {user?.email && <span className="who-mail">{user.email}</span>}
            </span>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href={LOGOUT_HREF} className="logout" onClick={logout}>
              {t("account.logOut")}
            </a>
          </div>
        </div>
      </Modal>

      {/*
       * styled-jsx does not add its scoping hash to a className handed to a
       * child component, so rules targeting `Link` must go through :global()
       * from a scoped parent — otherwise they compile to dead CSS. That is
       * exactly what silently unstyled this whole sidebar before.
       */}
      <style jsx>{`
        /* A single tall pane of glass. Only the inner edge is drawn: the other
           three sit against the viewport, where a rim would read as a seam. */
        .walleto-sidebar {
          width: 236px;
          flex-shrink: 0;
          border-width: 0 1px 0 0;
          border-radius: 0;
          box-shadow:
            inset -1px 0 0 var(--glass-edge-low),
            var(--glass-shadow);
          display: flex;
          flex-direction: column;
          gap: 28px;
          padding: 24px 14px 16px;
          height: 100vh;
          position: sticky;
          top: 0;
          overflow-y: auto;
        }

        .logo {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--fg-0);
          padding: 0 10px;
          letter-spacing: -0.03em;
        }

        .logo-mark {
          display: inline-flex;
          color: var(--accent);
        }

        .nav {
          display: flex;
          flex-direction: column;
          gap: 22px;
          flex: 1;
        }

        .section {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .section-title {
          padding: 0 10px 6px;
          font-size: 0.7rem;
          font-weight: 600;
          letter-spacing: 0.02em;
          color: var(--fg-2);
        }

        .nav :global(.nav-item) {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 10px 12px;
          border-radius: var(--r-md);
          font-size: 0.9rem;
          font-weight: 500;
          line-height: 1;
          color: var(--fg-1);
          text-decoration: none;
          transition:
            background 0.15s,
            color 0.15s;
        }

        .nav :global(.nav-item:hover) {
          background: var(--glass-hover);
          color: var(--fg-0);
        }

        .nav :global(.nav-item:focus-visible) {
          outline: 2px solid var(--accent);
          outline-offset: -2px;
        }

        .nav :global(.nav-item.is-active) {
          background-color: var(--accent-soft);
          background-image: var(--glass-sheen);
          color: var(--accent);
          font-weight: 600;
          box-shadow:
            inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent),
            inset 0 1px 0 var(--glass-edge);
        }

        .nav :global(.nav-item.is-disabled) {
          color: var(--fg-2);
          opacity: 0.5;
          cursor: not-allowed;
        }

        .account {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 14px 10px 0;
          border-top: 1px solid var(--line);
        }

        .who {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }

        .who-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }

        .who-name {
          font-size: 0.82rem;
          font-weight: 600;
          color: var(--fg-0);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .who-mail {
          font-size: 0.7rem;
          color: var(--fg-2);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .logout {
          font-size: 0.8rem;
          font-weight: 500;
          color: var(--fg-1);
          text-decoration: none;
          padding: 2px 0;
        }

        .logout:hover {
          color: var(--accent-hot);
        }

        /* A floating capsule rather than a bar welded to the screen edge:
           content slides under it and is visibly refracted through it, which
           is the whole point of the material. PageLayout already reserves the
           room for it at the bottom of every page. */
        .walleto-bnav {
          position: fixed;
          bottom: calc(10px + env(safe-area-inset-bottom, 0px));
          left: 12px;
          right: 12px;
          height: 62px;
          display: none;
          align-items: stretch;
          border-radius: var(--r-2xl);
          z-index: var(--z-nav, 100);
          overflow: hidden;
        }

        .walleto-bnav :global(.bnav-item) {
          position: relative;
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          padding: 8px 4px 4px;
          color: var(--fg-2);
          text-decoration: none;
          font-size: 0.6rem;
          font-weight: 600;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          line-height: 1;
          -webkit-tap-highlight-color: transparent;
        }

        .walleto-bnav :global(.bnav-item.is-active) {
          color: var(--accent);
        }

        /* The lit lozenge behind the current tab. */
        .walleto-bnav :global(.bnav-item.is-active)::before {
          content: "";
          position: absolute;
          inset: 6px 6px;
          border-radius: var(--r-lg);
          background-color: var(--accent-soft);
          background-image: var(--glass-sheen);
          box-shadow: inset 0 1px 0 var(--glass-edge);
        }

        .walleto-bnav :global(.bnav-item) > :global(*) {
          position: relative;
        }

        .bnav-more {
          border: none;
          background: transparent;
          font-family: inherit;
          cursor: pointer;
        }

        .more {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .more :global(.more-item) {
          display: flex;
          align-items: center;
          gap: 12px;
          min-height: 48px;
          padding: 0 10px;
          border-radius: var(--r-md);
          font-size: 0.95rem;
          font-weight: 500;
          color: var(--fg-1);
          text-decoration: none;
        }

        .more :global(.more-item.is-active) {
          color: var(--accent);
          background-color: var(--accent-soft);
          background-image: var(--glass-sheen);
          box-shadow: inset 0 1px 0 var(--glass-edge);
        }

        .more :global(.more-item.is-disabled) {
          color: var(--fg-2);
          opacity: 0.5;
          cursor: not-allowed;
        }

        .more-build {
          display: flex;
          justify-content: center;
          padding-top: 14px;
        }

        .more-account {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 10px;
          padding: 14px 10px 0;
          border-top: 1px solid var(--line);
        }

        .more-account .who-text {
          flex: 1;
        }

        .more-account .logout {
          flex-shrink: 0;
          padding: 10px 12px;
          border: 1px solid var(--line);
          border-radius: var(--r-sm);
        }

        @media (max-width: 767px) {
          .walleto-sidebar {
            display: none;
          }

          .walleto-bnav {
            display: flex;
          }
        }
      `}</style>
    </>
  );
}
