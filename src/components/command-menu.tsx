"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Command, Search, X } from "lucide-react";

export interface CommandAction {
  id: string;
  label: string;
  keywords?: string[];
  section?: "Actions" | "Navigation";
  shortcut?: string;
  onSelect: () => void;
  disabled?: boolean;
}

interface CommandMenuProps {
  actions?: CommandAction[];
  triggerClassName?: string;
}

interface ResolvedItem {
  id: string;
  label: string;
  keywords: string[];
  section: "Actions" | "Navigation";
  shortcut?: string;
  onSelect: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable || target.closest("[contenteditable='true']") !== null;
}

export function CommandMenu({ actions = [], triggerClassName = "" }: CommandMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMac, setIsMac] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const platform =
      typeof navigator !== "undefined"
        ? navigator.platform || navigator.userAgent
        : "";
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(platform));
  }, []);

  const shortcutBadge = isMac ? "⌘K" : "Ctrl+K";

  const closeMenu = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);

  const openMenu = useCallback(() => {
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }, []);

  const allItems = useMemo<ResolvedItem[]>(() => {
    const pageItems: ResolvedItem[] = actions
      .filter((a) => !a.disabled)
      .map((a) => ({
        id: a.id,
        label: a.label,
        keywords: a.keywords ?? [],
        section: a.section ?? "Actions",
        shortcut: a.shortcut,
        onSelect: a.onSelect,
      }));

    const navItems: ResolvedItem[] = [
      {
        id: "nav-dashboard",
        label: "Dashboard",
        keywords: ["home", "classrooms", "courses"],
        section: "Navigation",
        shortcut: "/dashboard",
        onSelect: () => router.push("/dashboard"),
      },
      {
        id: "nav-admin",
        label: "Admin Console",
        keywords: ["admin", "retention", "overview", "profiles"],
        section: "Navigation",
        shortcut: "/dashboard/admin",
        onSelect: () => router.push("/dashboard/admin"),
      },
      {
        id: "nav-privacy",
        label: "Privacy Policy",
        keywords: ["privacy", "selfie", "data", "gdpr"],
        section: "Navigation",
        shortcut: "/privacy",
        onSelect: () => router.push("/privacy"),
      },
    ];

    return [...pageItems, ...navItems];
  }, [actions, router]);

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return allItems;
    return allItems.filter((item) => {
      if (item.label.toLowerCase().includes(normalized)) return true;
      if (item.shortcut?.toLowerCase().includes(normalized)) return true;
      return item.keywords.some((kw) => kw.toLowerCase().includes(normalized));
    });
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= filteredItems.length && filteredItems.length > 0) {
      setActiveIndex(filteredItems.length - 1);
    }
  }, [activeIndex, filteredItems.length]);

  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [open]);

  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (open && e.key === "Escape") {
        e.preventDefault();
        closeMenu();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        if (isEditableTarget(e.target) && !open) {
          return;
        }
        e.preventDefault();
        if (open) {
          closeMenu();
        } else {
          openMenu();
        }
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [open, openMenu, closeMenu]);

  function executeItem(item: ResolvedItem) {
    closeMenu();
    item.onSelect();
  }

  function handlePaletteKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      return;
    }

    if (filteredItems.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const selected = filteredItems[activeIndex];
      if (selected) {
        executeItem(selected);
      }
    }
  }

  const actionItems = filteredItems.filter((item) => item.section === "Actions");
  const navItems = filteredItems.filter((item) => item.section === "Navigation");

  return (
    <>
      <button
        type="button"
        onClick={openMenu}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Open command menu"
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-xs font-medium text-[#CBD5D4] transition hover:border-white/30 hover:text-[#F1F5F4] ${triggerClassName}`}
      >
        <Command className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
        <span className="hidden sm:inline">Command</span>
        <kbd className="rounded border border-white/15 bg-[#111B1C] px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#9FB0AE]">
          {shortcutBadge}
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-20 backdrop-blur-[2px]"
          onClick={closeMenu}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command menu"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handlePaletteKeyDown}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#111B1C] text-[#F1F5F4] shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[#9FB0AE]" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a command or search pages..."
                aria-label="Search commands"
                aria-activedescendant={
                  filteredItems[activeIndex]
                    ? `cmd-item-${filteredItems[activeIndex].id}`
                    : undefined
                }
                className="w-full bg-transparent text-sm text-[#F1F5F4] placeholder:text-[#7D918F] focus:outline-none"
              />
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close command menu"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#9FB0AE] transition hover:bg-white/10 hover:text-[#F1F5F4]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div
              role="listbox"
              aria-label="Available commands"
              className="max-h-80 overflow-y-auto p-2"
            >
              {filteredItems.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-[#9FB0AE]">
                  No matching commands found.
                </p>
              ) : (
                <>
                  {actionItems.length > 0 && (
                    <div className="mb-1">
                      <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7D918F]">
                        Actions
                      </p>
                      {actionItems.map((item) => {
                        const index = filteredItems.indexOf(item);
                        const isActive = index === activeIndex;
                        return (
                          <button
                            key={item.id}
                            id={`cmd-item-${item.id}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => executeItem(item)}
                            className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                              isActive
                                ? "bg-[#0F766E]/30 font-medium text-[#2DD4BF]"
                                : "text-[#CBD5D4] hover:bg-white/5"
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <ArrowRight
                                className={`h-3.5 w-3.5 ${
                                  isActive ? "text-[#2DD4BF]" : "text-[#7D918F]"
                                }`}
                                aria-hidden="true"
                              />
                              {item.label}
                            </span>
                            {item.shortcut && (
                              <span className="text-xs text-[#7D918F]">{item.shortcut}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {navItems.length > 0 && (
                    <div>
                      <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#7D918F]">
                        Navigation
                      </p>
                      {navItems.map((item) => {
                        const index = filteredItems.indexOf(item);
                        const isActive = index === activeIndex;
                        return (
                          <button
                            key={item.id}
                            id={`cmd-item-${item.id}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => executeItem(item)}
                            className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                              isActive
                                ? "bg-[#0F766E]/30 font-medium text-[#2DD4BF]"
                                : "text-[#CBD5D4] hover:bg-white/5"
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <ArrowRight
                                className={`h-3.5 w-3.5 ${
                                  isActive ? "text-[#2DD4BF]" : "text-[#7D918F]"
                                }`}
                                aria-hidden="true"
                              />
                              {item.label}
                            </span>
                            {item.shortcut && (
                              <span className="font-mono text-xs text-[#7D918F]">
                                {item.shortcut}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0B1112] px-4 py-2 text-[11px] text-[#9FB0AE]">
              <div className="flex items-center gap-3">
                <span>
                  <kbd className="rounded border border-white/15 bg-[#111B1C] px-1 py-0.5 font-sans">
                    ↑↓
                  </kbd>{" "}
                  Navigate
                </span>
                <span>
                  <kbd className="rounded border border-white/15 bg-[#111B1C] px-1 py-0.5 font-sans">
                    ↵
                  </kbd>{" "}
                  Select
                </span>
                <span>
                  <kbd className="rounded border border-white/15 bg-[#111B1C] px-1 py-0.5 font-sans">
                    Esc
                  </kbd>{" "}
                  Close
                </span>
              </div>
              <span>
                <kbd className="rounded border border-white/15 bg-[#111B1C] px-1 py-0.5 font-sans">
                  {shortcutBadge}
                </kbd>{" "}
                Toggle
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
