const HEALTH_POLL_MS = 5000;

const COLORS = {
  green: '#16a34a',
  yellow: '#ca8a04',
  red: '#dc2626',
} as const;

type DotColor = keyof typeof COLORS;

export function mountHealthDot(): void {
  const brand = document.querySelector('.brand');
  if (!brand) return;

  const badge = document.createElement('span');
  badge.className = 'health-dot';
  badge.style.cssText =
    'display:inline-flex;align-items:center;gap:6px;margin-left:auto;font-size:12px;font-weight:500;color:var(--muted,#64748b);';

  const dot = document.createElement('span');
  dot.style.cssText = `width:8px;height:8px;border-radius:9999px;background:${COLORS.red};display:inline-block;flex-shrink:0;`;

  const label = document.createElement('span');
  label.textContent = 'Đang kiểm tra API...';

  badge.append(dot, label);
  brand.appendChild(badge);

  const setStatus = (color: DotColor, text: string): void => {
    dot.style.background = COLORS[color];
    label.textContent = text;
  };

  const checkHealth = async (): Promise<void> => {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) {
        setStatus('red', 'API chưa chạy (cổng 3000)');
        return;
      }
      const data = (await res.json()) as { db?: string };
      if (data.db === 'up') {
        setStatus('green', 'API đang chạy');
      } else {
        setStatus('yellow', 'API chạy, DB chưa nối');
      }
    } catch {
      setStatus('red', 'API chưa chạy (cổng 3000)');
    }
  };

  void checkHealth();
  window.setInterval(() => {
    void checkHealth();
  }, HEALTH_POLL_MS);
}
