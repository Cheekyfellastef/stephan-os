# Babel parser source provenance

The import-structure guard uses the unchanged `package/lib/index.js` from
`@babel/parser` 7.29.2, named `shared/vendor/babel-parser-7.29.2.cjs`, and the
unchanged upstream MIT license beside it. This is a real dependency of the
provider-neutral builder and is explicitly included in the fixed source package.
It does not depend on a UI `node_modules` installation or fetch code at runtime.

The archive was recovered from the existing npm content cache without installing,
downloading or executing it. Its complete SHA512 matches the committed
`stephanos-ui/package-lock.json` entry:

```
https://registry.npmjs.org/@babel/parser/-/parser-7.29.2.tgz
sha512-4GgRzy/+fsBa72/RZVJmGKPmZu9Byn8o4MoLpmNe1m8ZfYnz5emHLQz3U4gLud6Zwl0RZIcgiLD7Uq7ySFuDLA==
```

| Member | Bytes | SHA256 |
| --- | ---: | --- |
| Archive | 438316 | `2e57664c08cf5ffcc292712313ef0d6bdb9435fee3ac1997be34c2788c6e8fc0` |
| Parser | 512070 | `ed7898f47b44af2eea53787c6e71182d9414594961f7aff60e333f4c5c6a3226` |
| License | 1086 | `2e97627cb278aa7556fb9e8817368302301a595b6c7582512b8d74c57b773652` |

The parser is self-contained executable CommonJS with no runtime require,
import, eval or Function calls. Its declared `@babel/types` dependency is for
typing. The canonical parse-only closure proof admits only this exact CJS path
and digest, compiles it with `vm.Script` without running it, and verifies the
license dependency. Other or substituted CJS remains unproven. No generic bare
dependency or module-evaluation allowance is added.

The two exact upstream files use `-text` attributes to retain their Git and
materialized byte identities. Updating either version or file requires fresh
provenance, parser tests, complete closure proof and the applicable source review;
the current package and source qualification cannot be inherited.
