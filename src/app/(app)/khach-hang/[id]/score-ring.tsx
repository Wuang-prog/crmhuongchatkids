/**
 * Vòng điểm 0–100 — SVG thuần (server component), màu theo mức: ≥80 xanh, ≥50 chủ đạo,
 * ≥20 vàng, còn lại đỏ. Không animation để in/chụp màn hình vẫn đúng số.
 */
export function ScoreRing({
  diem,
  size = 96,
  label,
}: {
  diem: number;
  size?: number;
  label?: string;
}) {
  const r = (size - 10) / 2;
  const chuVi = 2 * Math.PI * r;
  const phan = Math.max(0, Math.min(100, diem)) / 100;
  const mau =
    diem >= 80
      ? "var(--status-chot)"
      : diem >= 50
        ? "var(--primary)"
        : diem >= 20
          ? "var(--accent-warm)"
          : "var(--status-bo)";
  return (
    <div className="flex flex-col items-center gap-1">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`Điểm khách ${diem} trên 100`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="color-mix(in oklab, var(--foreground) 8%, transparent)"
          strokeWidth={8}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={mau}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={`${chuVi * phan} ${chuVi}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <text
          x="50%"
          y="50%"
          dominantBaseline="central"
          textAnchor="middle"
          className="font-heading fill-current"
          style={{ fontSize: size * 0.28, fontWeight: 800, fill: mau }}
        >
          {diem}
        </text>
        <text
          x="50%"
          y="70%"
          dominantBaseline="central"
          textAnchor="middle"
          style={{ fontSize: size * 0.11, fill: "var(--muted-foreground)" }}
        >
          /100
        </text>
      </svg>
      {label && (
        <p className="text-center text-xs font-medium" style={{ color: mau }}>
          {label}
        </p>
      )}
    </div>
  );
}
