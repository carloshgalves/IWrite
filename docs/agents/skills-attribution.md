# Skills Attribution

The engineering workflow and several local skills under `.agents/skills/` are adapted from ideas and procedures published in:

- Matt Pocock, `mattpocock/skills` — https://github.com/mattpocock/skills

The IWrite versions are intentionally rewritten and changed to fit this repository's architecture, GitHub Issue conventions, Java/Spring + Next.js stack, PostgreSQL/Flyway validation needs, semantic security review, and provider-neutral agent workflow.

The upstream repository is distributed under the MIT License. Its license notice is reproduced below for attribution when adapted material is used.

```text
MIT License

Copyright (c) 2026 Matt Pocock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Upstream inspiration does not make Matt Pocock's repository a runtime, build, or release dependency of IWrite. Local skills are versioned with IWrite and may evolve independently.

## Everything Claude Code (original)

Selective conceptual/procedural adaptations from Affaan Mustafa's original **[ECC](https://github.com/affaan-m/ECC)**, source revision [`30b68924ae9729159f44326aa3134b1d9d67c0e2`](https://github.com/affaan-m/ECC/tree/30b68924ae9729159f44326aa3134b1d9d67c0e2):

- [`product-lens`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/product-lens/SKILL.md);
- [`market-research`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/market-research/SKILL.md);
- [`change-impact`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/change-impact/SKILL.md);
- [`browser-qa`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/browser-qa/SKILL.md);
- [`production-audit`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/production-audit/SKILL.md);
- [`canary-watch`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/canary-watch/SKILL.md);
- [`frontend-a11y`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/frontend-a11y/SKILL.md);
- [`marketing-campaign`](https://github.com/affaan-m/ECC/blob/30b68924ae9729159f44326aa3134b1d9d67c0e2/skills/marketing-campaign/SKILL.md).

These eight IWrite files are rewritten around the IWrite architecture, Issues, 10-author solo beta and data privacy rules. They do not vendor the ECC plugin, hook scripts, MCP configuration, general-purpose agent fleet or runtime. See `docs/agents/ecc-selective-adoption.md` for exclusions and acceptance scenarios.

ECC's MIT license notice (retained to satisfy upstream attribution requirements):

```text
MIT License

Copyright (c) 2026 Affaan Mustafa

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
