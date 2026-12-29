export function PixelWindow({ title, onClose, className = '', titleAction, children }) {
  return (
    <section className={`pixel-window ${className}`.trim()}>
      <div className="titlebar">
        <div className="titlebar-brand">
          <span className="titlebar-title">{title}</span>
        </div>
        {titleAction}
        {onClose ? (
          <button type="button" className="title-x" onClick={onClose} aria-label="Close" autoFocus>
            ×
          </button>
        ) : (
          <span className="title-x" aria-hidden="true">
            ×
          </span>
        )}
      </div>
      <div className="window-body">{children}</div>
    </section>
  )
}
