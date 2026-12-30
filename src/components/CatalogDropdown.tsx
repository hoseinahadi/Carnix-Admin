"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type DropdownOption = { value: string; label: string; depth?: number };

export function CatalogDropdown({
  label,
  value,
  options,
  placeholder,
  disabled = false,
  searchable = false,
  onChange,
}: {
  label?: string;
  value: string;
  options: DropdownOption[];
  placeholder: string;
  disabled?: boolean;
  searchable?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter(
    (option) =>
      !searchable ||
      option.label
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnFocusOutside = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOnFocusOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOnFocusOutside);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      if (searchable) searchRef.current?.focus();
      else rootRef.current?.querySelector<HTMLButtonElement>("[data-dropdown-option]")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, searchable]);

  const focusOption = (direction: "first" | "last" | "next" | "previous") => {
    const buttons = Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>("[data-dropdown-option]") ?? [],
    );
    if (!buttons.length) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      direction === "first"
        ? 0
        : direction === "last"
          ? buttons.length - 1
          : direction === "next"
            ? Math.min(buttons.length - 1, Math.max(0, currentIndex) + 1)
            : Math.max(0, currentIndex < 0 ? 0 : currentIndex - 1);
    buttons[index]?.focus();
  };

  const close = (restoreFocus = false) => {
    setOpen(false);
    setSearch("");
    if (restoreFocus) window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  return (
    <div
      className="catalog-dropdown"
      ref={rootRef}
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close(true);
          return;
        }
        if (searchable && event.target === searchRef.current && event.key === "ArrowDown") {
          event.preventDefault();
          focusOption("first");
          return;
        }
        if (!(event.target instanceof HTMLButtonElement) || !event.target.hasAttribute("data-dropdown-option")) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          focusOption(event.key === "ArrowDown" ? "next" : "previous");
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          focusOption(event.key === "Home" ? "first" : "last");
        }
      }}
    >
      {label && <span id={`${menuId}-label`} className="catalog-dropdown-label">{label}</span>}
      <button
        ref={triggerRef}
        type="button"
        className="catalog-dropdown-trigger"
        aria-expanded={open}
        aria-controls={menuId}
        aria-labelledby={label ? `${menuId}-label ${menuId}-value` : undefined}
        aria-label={!label ? `${placeholder}: ${selected?.label ?? "انتخاب نشده"}` : undefined}
        disabled={disabled}
        onClick={() => {
          setOpen((current) => !current);
          setSearch("");
        }}
      >
        <span id={`${menuId}-value`} className={selected ? "" : "placeholder"}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown size={16} className={open ? "rotated" : ""} />
      </button>
      {open && (
        <div id={menuId} className="catalog-dropdown-menu" role="group" aria-label={label || placeholder}>
          {searchable && (
            <div className="catalog-dropdown-search">
              <Search size={15} />
              <input
                ref={searchRef}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="جست‌وجو در گزینه‌ها..."
                aria-label="جست‌وجو در گزینه‌ها"
              />
            </div>
          )}
          <div className="catalog-dropdown-options">
            {filtered.length ? (
              filtered.map((option) => (
                <button
                  type="button"
                  data-dropdown-option
                  key={option.value}
                  className={option.value === value ? "selected" : ""}
                  style={{ paddingRight: 12 + (option.depth ?? 0) * 16 }}
                  aria-pressed={option.value === value}
                  onClick={() => {
                    onChange(option.value);
                    close(true);
                  }}
                >
                  <span>{option.depth ? <i aria-hidden="true">↳</i> : null}{option.label}</span>
                  {option.value === value && <Check size={15} aria-hidden="true" />}
                </button>
              ))
            ) : (
              <small className="catalog-dropdown-empty">گزینه‌ای پیدا نشد.</small>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
