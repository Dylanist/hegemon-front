/** A square hanko seal with the clan's first character, in the clan colour. */
export function Seal({ text, color, size = 40, className = '' }: { text: string; color: string; size?: number; className?: string }) {
  const glyph = [...text][0] ?? '';
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-[5px] font-display font-bold text-gofun ${className}`}
      style={{
        width: size,
        height: size,
        background: color,
        fontSize: size * 0.58,
        boxShadow: `inset 0 0 0 ${Math.max(2, size / 14)}px ${color}, inset 0 0 0 ${Math.max(3, size / 9)}px rgb(243 238 223 / 0.85)`,
      }}
      aria-hidden="true"
    >
      {glyph}
    </span>
  );
}
