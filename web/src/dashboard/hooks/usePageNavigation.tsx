// Which dashboard page is open, from the URL hash (#alerts, #reports, ...).
import { useEffect, useState } from "react";
import { Icon, IconName } from "../../components/ui";
import { DashboardPage, dashboardPages, pageFromHash } from "../../navigation";
import { type CoreDataState } from "./useCoreData";

export function usePageNavigation({ isAdmin }: Pick<CoreDataState, "isAdmin">) {
  // Each sidebar link is its own page, chosen by the URL hash (#alerts, #reports, ...),
  // so Back, Refresh, and bookmarks keep working without a router library.
  const [page, setPage] = useState<DashboardPage>(() => pageFromHash(window.location.hash));

  const [hashTarget, setHashTarget] = useState(() => window.location.hash.slice(1));

  // Regular Users who open #platform-admin land on Overview instead of a blank page.
  const activePage: DashboardPage = page === "platform-admin" && !isAdmin ? "overview" : page;

  useEffect(() => {
    const onHashChange = () => {
      setPage(pageFromHash(window.location.hash));
      setHashTarget(window.location.hash.slice(1));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    // Open a page at its top, unless the link pointed at a part inside it (e.g. #machines).
    const target = hashTarget && hashTarget !== activePage ? document.getElementById(hashTarget) : null;
    // "instant": the stylesheet enables smooth scrolling, but a new page should not glide into place.
    if (target) target.scrollIntoView({ block: "start", behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
    // Keep the active link visible inside the sidebar (vertical) or phone menu (horizontal)
    // without scrollIntoView, which would also scroll the page itself.
    const nav = document.querySelector<HTMLElement>(".side-nav");
    const activeLink = nav?.querySelector<HTMLElement>("a.active");
    if (nav && activeLink) {
      const navBox = nav.getBoundingClientRect();
      const linkBox = activeLink.getBoundingClientRect();
      if (linkBox.left < navBox.left || linkBox.right > navBox.right) nav.scrollLeft += linkBox.left - navBox.left - 16;
      if (linkBox.top < navBox.top || linkBox.bottom > navBox.bottom) nav.scrollTop += linkBox.top - navBox.top - 16;
    }
    document.title = `${dashboardPages[activePage].title} - SysWatch`;
  }, [activePage, hashTarget]);

  const showPage =(...pages: DashboardPage[]) => pages.includes(activePage);

  const navLink = (section: DashboardPage, icon: IconName, label: string) => (
    <a
      href={`#${section}`}
      className={activePage === section ? "active" : undefined}
      aria-current={activePage === section ? "page" : undefined}
    >
      <Icon name={icon} /><span>{label}</span>
    </a>
  );

  return {
    page,
    setPage,
    hashTarget,
    setHashTarget,
    activePage,
    showPage,
    navLink,
  };
}

export type PageNavigationState = ReturnType<typeof usePageNavigation>;
