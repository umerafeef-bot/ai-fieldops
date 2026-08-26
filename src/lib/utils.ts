import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merges class names, letting later Tailwind utilities win over earlier ones.
 *
 * `clsx` handles conditionals; `tailwind-merge` resolves conflicts, so a component
 * can ship `px-4` as a default and a caller can pass `px-2` without both landing in
 * the class list and the outcome depending on stylesheet order.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
