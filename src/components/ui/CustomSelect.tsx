'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import styles from './CustomSelect.module.css';

export interface SelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  id: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  hasError?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}

export function CustomSelect({
  id,
  value,
  options,
  placeholder = 'Select an option',
  hasError = false,
  onChange,
  onBlur,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        if (open) {
          setOpen(false);
          onBlur?.();
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open, onBlur]);

  const toggleOpen = () => {
    if (!open) {
      const idx = options.findIndex((o) => o.value === value);
      setActiveIndex(idx >= 0 ? idx : 0);
    } else {
      onBlur?.();
    }
    setOpen((prev) => !prev);
  };

  const selectOption = (opt: SelectOption) => {
    onChange(opt.value);
    setOpen(false);
    onBlur?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        if (!open) {
          const idx = options.findIndex((o) => o.value === value);
          setActiveIndex(idx >= 0 ? idx : 0);
          setOpen(true);
        } else {
          setActiveIndex((prev) => (prev + 1) % options.length);
        }
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        if (!open) {
          const idx = options.findIndex((o) => o.value === value);
          setActiveIndex(idx >= 0 ? idx : options.length - 1);
          setOpen(true);
        } else {
          setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
        }
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        if (open && activeIndex >= 0 && options[activeIndex]) {
          selectOption(options[activeIndex]);
        } else {
          toggleOpen();
        }
        break;
      }
      case 'Escape': {
        if (open) {
          e.preventDefault();
          setOpen(false);
          onBlur?.();
        }
        break;
      }
      case 'Tab': {
        if (open) {
          setOpen(false);
          onBlur?.();
        }
        break;
      }
    }
  };

  return (
    <div ref={rootRef} className={styles.selectRoot}>
      <button
        type="button"
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-invalid={hasError}
        className={`${styles.trigger} ${open ? styles.triggerOpen : ''} ${
          hasError ? styles.triggerError : ''
        }`}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
      >
        <span className={selectedOption ? styles.valueText : styles.placeholder}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown size={17} className={styles.chevron} aria-hidden="true" />
      </button>

      {open && (
        <ul id={listboxId} role="listbox" className={styles.menu}>
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                className={`${styles.option} ${isSelected ? styles.optionSelected : ''} ${
                  isActive ? styles.optionActive : ''
                }`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectOption(opt);
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <Check size={15} className={styles.checkIcon} aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
