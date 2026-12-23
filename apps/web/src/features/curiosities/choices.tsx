import { Checkbox } from '@/components/ui/checkbox';

/** A titled group of checkboxes. */
export function Choices<T extends string>({
  legend,
  options,
  selected,
  onToggle,
}: {
  legend: string;
  options: { id: T; label: string }[];
  selected: T[];
  onToggle: (id: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className={options.length > 1 ? 'grid grid-cols-2 gap-x-4' : undefined}>
        {options.map(({ id, label }) => (
          <label key={id} htmlFor={`choice-${id}`} className="flex min-h-11 items-center gap-3">
            <Checkbox
              id={`choice-${id}`}
              checked={selected.includes(id)}
              onCheckedChange={() => onToggle(id)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
