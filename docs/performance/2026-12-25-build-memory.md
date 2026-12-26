# Build memory and Worker size (25 December 2026)

Preview builds of `ui-rework` were sometimes killed for memory. Measured on one machine with 4 CPUs and 16 GB; "peak" is the memory of all build
processes together, read once a second. Nothing was deployed.

## Memory

| Build | Node's limit | Type check inside | Peak | Time | Result |
| --- | --- | --- | --- | --- | --- |
| Next build | 2 GB | no | 2.5 GB | 3.7 min | out of memory while compiling |
| Next build | 4 GB | no | 6.6 GB | 7.0 min | builds |
| Next build, `webpackMemoryOptimizations` | 6 GB | no | 7.9 GB | 8.0 min | builds |
| Next build, `webpackBuildWorker` | 8 GB | no | 9.2 GB | 6.7 min | builds |
| Next build | 8 GB | yes | 8.6 GB | not measured to the end | compiles |
| Worker build | 8 GB | yes | 8.4 GB | 12.2 min | builds |
| Worker build | 4 GB | yes | 6.3 GB | 7.5 min | compiles, then the type check runs out of memory |
| Worker build, as `npm run build` does it now | 4 GB | no | 6.9 GB | 8.4 min | builds |

The first six rows are `f36cc082`, the last two `6435e84f`.

`npm run typecheck` on its own, with a 6 GB limit and nothing kept from an earlier run: 4.6 GB, 2.8 minutes. Both deploy workflows run it before the build.

- Webpack is what needs the memory: more than 700 API addresses and all pages in one process. It uses whatever Node's limit allows, plus about 2 GB outside that limit.
- Preview builds run on 2 CPUs and 8 GB, and already left the type check out. They were killed while compiling.
- So `scripts/next-build.mjs` sets 4 GB on preview builds and in GitHub Actions, and leaves the type check there to the `typecheck` job. Both are needed together: with 4 GB the type check inside the build fails. A build on your own computer is unchanged.

Not proven here: that a preview machine never kills a build again. Its own builds have to show that.

### 26 December: 4 GB is no longer enough

On `claude/package-17` (`13e19d6a`) `next build` ran out of memory on GitHub's runners at 3.9 GB of its 4 GB limit. GitHub Actions now gets 6 GB
(public runners have 16 GB); preview builds stay at 4 GB, so they are at risk of the same failure. The same machine as above, 6 GB limit, no type check
inside: **peak 8.2 GB**, 8.8 minutes. That is what webpack takes when allowed 6 GB, not the least it can do with.

Since 25 December the app grew by 17 pages, 66 API addresses and about 18,000 lines; booking and the Harvest team screens are the largest of those
additions. No build was run without them, so their share of the memory is not measured.

**Before the repository is made private** (GitHub's private runners have 8 GB) the build's memory has to come down: 8.2 GB does not fit.

## Worker size

Cloudflare's limit is 64 MiB before compression, on every plan ([limits](https://developers.cloudflare.com/workers/platform/limits/), [change of 4 September 2026](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/)); there is no compressed limit any more. At `6435e84f`: 32.6 MiB in total, 7.6 MiB compressed, `server.mjs` 26.8 MiB, 2,669 files.

`server.mjs` is loaded by the first request of a fresh Worker. `/sign-in` on a local workerd, three rounds of seven fresh starts each, the middle value of each round:

| | `server.mjs` | First request | Second request |
| --- | --- | --- | --- |
| 19 December (`6f0e4352`) | 25.5 MiB | 1408, 1414, 1548 ms | about 80 ms |
| `6435e84f` | 26.8 MiB | 1617, 1504, 1586 ms | about 85 ms |
| `6435e84f` with generated filler code | 32.0 MiB | 1903, 1904, 1933 ms | about 80 ms |

So each MiB costs the first visitor of a fresh Worker roughly 60 ms (an estimate: filler is not real code). These are figures from one machine, not from Cloudflare.

The budget for `server.mjs` is therefore 30 MiB, about 0.2 s more than today. When it is reached, look at what was added instead of raising it. The check prints the difference to today's 26.8 MiB in every run.
