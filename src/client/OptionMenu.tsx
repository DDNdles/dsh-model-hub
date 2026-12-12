import React, { useMemo, useState } from 'react';
import {
  IconChevronDownOutlineRegular,
  Menu,
  type MenuItem,
} from '@deepseek-ai/dsh-client-ui-primitives';

export interface OptionMenuOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
}

export interface OptionMenuProps<T extends string = string> {
  readonly ariaLabel: string;
  readonly value: T;
  readonly options: readonly OptionMenuOption<T>[];
  readonly disabled?: boolean;
  readonly onChange: (next: T) => void;
  readonly className?: string;
}

export function OptionMenu<T extends string = string>({
  ariaLabel,
  value,
  options,
  disabled,
  onChange,
  className,
}: OptionMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value) ?? options[0];

  const items = useMemo<MenuItem[]>(
    () =>
      options.map((opt) => ({
        id: opt.value,
        disabled,
        label: opt.hint ? (
          <span className="dmh-menu-opt">
            <span className="dmh-menu-opt-title">{opt.label}</span>
            <span className="dmh-menu-opt-hint">{opt.hint}</span>
          </span>
        ) : (
          opt.label
        ),
      })),
    [disabled, options],
  );

  return (
    <Menu
      open={open && !disabled}
      onClose={() => setOpen(false)}
      portal
      align="start"
      minWidthFromAnchor
      selectedId={value}
      listClassName="dmh-option-menu"
      items={items}
      onSelect={(id) => {
        setOpen(false);
        if (id !== value) onChange(id as T);
      }}
      anchor={
        <button
          type="button"
          className={`dmh-selector${className ? ` ${className}` : ''}`}
          aria-label={ariaLabel}
          aria-haspopup="menu"
          aria-expanded={open && !disabled}
          disabled={disabled}
          onClick={() => setOpen((cur) => !cur)}
        >
          <span className="dmh-selector-label">{selected?.label ?? value}</span>
          <IconChevronDownOutlineRegular size={14} aria-hidden="true" />
        </button>
      }
    />
  );
}
