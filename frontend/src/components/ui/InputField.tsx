import { InputHTMLAttributes, forwardRef } from 'react'
import clsx from 'clsx'

interface InputFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id?: string
  label?: string
  error?: string
  hint?: string
  helperText?: string
}

const InputField = forwardRef<HTMLInputElement, InputFieldProps>(
  ({ id, label, error, hint, helperText, className, ...props }, ref) => {
    const resolvedHint = helperText ?? hint

    return (
      <div className="flex flex-col gap-1" data-field-id={id}>
        {label && (
          <label htmlFor={id} className="label-base">
            {label}
            {props.required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
        )}
        <input
          ref={ref}
          id={id}
          name={id}
          className={clsx(
            'input-base',
            error && 'border-red-400 focus:ring-red-400',
            props.disabled && 'bg-slate-50 cursor-not-allowed opacity-70',
            className
          )}
          {...props}
        />
        {resolvedHint && !error && (
          <p className="text-xs text-slate-400 mt-1">{resolvedHint}</p>
        )}
        {error && <p className="error-text">{error}</p>}
      </div>
    )
  }
)
InputField.displayName = 'InputField'
export default InputField
