# Third-Party Notices

## Rampart

Zed's optional "Smart Scrub" (Enhanced PII Detection) feature is powered by
[Rampart](https://github.com/nationaldesignstudio/rampart), a local, client-side PII
redaction system created by **National Design Studio**.

- **Source**: https://github.com/nationaldesignstudio/rampart
- **Package**: [`@nationaldesignstudio/rampart`](https://www.npmjs.com/package/@nationaldesignstudio/rampart)
- **License**: [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- **Training data**: OpenPII 1.5M (also CC BY 4.0)

Rampart is used as an optional, off-by-default second detection pass layered on top
of Zed's own deterministic privacy scrubber. It runs entirely on-device; the only
network activity it performs is fetching its own model weights from Hugging Face
(never user prompt content). See `src/privacy/rampartAdapter.ts` for the integration.

Rampart is described by its authors as harm reduction / defence-in-depth, not a
perfect privacy guarantee - it is a probabilistic model that can miss PII or produce
false positives. Zed's deterministic rules always take precedence over Rampart's
output when the two disagree.

> Copyright National Design Studio. Licensed under CC BY 4.0. Attribution required
> for use or redistribution.
