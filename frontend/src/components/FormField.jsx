// Etiket + alan + hata satırı. Hata metni aria-describedby ile alana bağlanır.
export default function FormField({ id, label, required, error, hint, children }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>
        {label} {required && <span className="required" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="form-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  )
}
