// Fixed design classes only. No CSS string parser or external merge library.
export function cn(...tokens) {
    const values = new Set();
    for (const token of tokens)
        if (token) {
            for (const value of token.split(/\s+/))
                if (value)
                    values.add(value);
        }
    return [...values].join(' ');
}
