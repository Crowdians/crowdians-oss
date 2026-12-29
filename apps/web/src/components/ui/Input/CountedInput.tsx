"use client";

import clsx from "clsx";
import { useId, useRef, type ChangeEvent, type CompositionEvent } from "react";
import { Input, type InputProps } from "./Input";
import { limitInput } from "./limit-input";
import styles from "./CountedInput.module.scss";

type Props = Pick<InputProps, "className" | "label" | "error" | "placeholder" | "autoComplete" | "name" | "disabled"> & {
  value: string;
  onChange: (value: string) => void;
  limit: number;
  multiline?: boolean;
};

export function CountedInput({ value, onChange, limit, className, multiline, ...props }: Props) {
  const id = useId();
  const composing = useRef(false);

  type Control = HTMLInputElement | HTMLTextAreaElement;

  function update(input: Control) {
    const end = input.selectionEnd ?? input.value.length;
    const next = limitInput(input.value, limit, end);
    if (next !== input.value) {
      const caret = end - (input.value.length - next.length);
      input.value = next;
      input.setSelectionRange(caret, caret);
    }
    onChange(next);
  }

  const handlers = {
    onCompositionStart() { composing.current = true; },
    onCompositionEnd(event: CompositionEvent<Control>) {
      composing.current = false;
      update(event.currentTarget);
    },
    onChange(event: ChangeEvent<Control>) {
      if (composing.current) onChange(event.currentTarget.value);
      else update(event.currentTarget);
    },
  };
  const counter = (
    <span className={styles.count} id={id}>
      {Math.min([...value].length, limit)}/{limit}
    </span>
  );

  if (multiline) {
    const { label, error, ...attributes } = props;
    return (
      <div className={clsx(styles.multiline, className)}>
        <label htmlFor={id + "-input"}>{label}</label>
        <div className={styles.box}>
          <div className={styles.sizer} data-value={value}>
            <textarea
              {...attributes}
              {...handlers}
              id={id + "-input"}
              value={value}
              rows={1}
              aria-invalid={error ? true : undefined}
              aria-describedby={id}
            />
          </div>
          {counter}
        </div>
        {error && <span role="alert">{error}</span>}
      </div>
    );
  }

  return (
    <Input
      {...props}
      {...handlers}
      className={clsx(styles.field, className)}
      value={value}
      endAdornment={counter}
    />
  );
}
