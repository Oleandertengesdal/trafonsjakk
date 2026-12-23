`schibsted-punctuation.woff2`: the space, comma, full stop, colon and semicolon of Schibsted Grotesk (variable
weight), without its tabular-figures feature. Used by `tabular-nums` in `src/index.css`. Made from
`@fontsource-variable/schibsted-grotesk` with:

    pyftsubset schibsted-grotesk-latin-wght-normal.woff2 --unicodes=U+0020,U+002C,U+002E,U+003A,U+003B \
      --layout-features='' --flavor=woff2 --output-file=schibsted-punctuation.woff2

Copyright 2023 The Schibsted-Grotesk Project Authors, SIL Open Font License 1.1 (https://scripts.sil.org/OFL).
