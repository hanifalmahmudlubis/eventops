const KEY = 'eventops:tema';
const system = window.matchMedia('(prefers-color-scheme: dark)');

export const isDark = () => document.documentElement.dataset.theme === 'dark';
export function applyTheme(): void {
  const saved = localStorage.getItem(KEY);
  document.documentElement.dataset.theme = saved ?? (system.matches ? 'dark' : 'light');
}
export function toggleTheme(): void {
  localStorage.setItem(KEY, isDark() ? 'light' : 'dark');
  applyTheme();
}
system.addEventListener('change', applyTheme);
