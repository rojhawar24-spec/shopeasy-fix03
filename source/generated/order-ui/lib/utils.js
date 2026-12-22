import { clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
const merge = extendTailwindMerge({ prefix: "es" });
export function cn(...values) {
    return merge(clsx(values));
}
