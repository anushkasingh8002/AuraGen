import { SelectHTMLAttributes } from 'react'
import clsx from 'clsx'

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id?: string
  label?: string
  error?: string
  hint?: string
  helperText?: string
  options: { value: string; label: string }[]
  placeholder?: string
}

export default function SelectField({
  id,
  label,
  error,
  hint,
  helperText,
  options,
  placeholder,
  className,
  ...props
}: SelectFieldProps) {
  const resolvedHint = helperText ?? hint

  return (
    <div className="flex flex-col gap-1" data-field-id={id}>
      {label && (
        <label htmlFor={id} className="label-base">
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <select
        id={id}
        name={id}
        className={clsx(
          'input-base appearance-none cursor-pointer',
          error && 'border-red-400 focus:ring-red-400',
          className
        )}
        {...props}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {resolvedHint && !error && (
        <p className="text-xs text-slate-400 mt-1">{resolvedHint}</p>
      )}
      {error && <p className="error-text">{error}</p>}
    </div>
  )
}
