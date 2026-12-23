'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface ChoiceOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** shadcn Select with a value/label list, so the trigger shows the label, not the raw value. */
export function Choice({ id, value, onChange, options, placeholder = 'Pilih', className, 'aria-label': ariaLabel, 'aria-invalid': invalid, 'aria-describedby': describedBy, disabled }: {
  id?: string;
  value: string | null;
  onChange: (v: string) => void;
  options: ChoiceOption[];
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  disabled?: boolean;
}) {
  return (
    <Select items={options} value={value} onValueChange={(v) => v != null && onChange(String(v))} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} aria-invalid={invalid} aria-describedby={describedBy} className={cn('h-9! w-full bg-card', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
