# Font packaging update

The historical filename predates the local Sorani font. The current source and deployment include one Noto Sans Arabic 5.3.0 WOFF2 file and its original SIL Open Font License 1.1. Preserve both together. The Vercel build checks both SHA-256 digests. See [the exact package and file record](public/fonts/README-FONTS.md).

The stylesheet keeps system-font fallbacks for every locale when the local subset is unavailable or lacks the requested glyph. It makes no Google Fonts request.
