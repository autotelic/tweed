# Handoff writer — measured report

20 held-out real sessions (opencode + pi), sampled by project.

## Size / speed

| artifact | size | cold load | per-post | throughput |
| --- | ---: | ---: | ---: | ---: |
| handoff voice pack (JSON) | 4.6 KB | 1.95 ms | 0.047 ms | ~21,000 posts/s |
| SmolLM2-360M LoRA (fp16/MPS, same weights as q8) | 364 MB | ~2.2 s (warm) | ~875 ms (MPS) | — |

The shipped q8 ONNX is 364 MB; on onnxruntime-CPU (full-sequence greedy) it ran ~7–36 s/session; in the browser (WASM) the product number is 1.9–4.8 s/post (tiny-writer.md). The fp16/MPS row is the same LoRA weights, used for outputs.

## Handoff distribution (20 sessions)

| type | action | count |
| --- | --- | ---: |
| progress | — (dropped) | 9 |
| finished | Heart (approve) | 5 |
| failure | Share (fork) | 2 |
| question | Reply (prompt) | 2 |
| blocked | Share (fork) | 1 |
| approval | Heart (approve) | 1 |

dropped as pure progress: 9/20. emitted: 11/20.

## Offline judge (1–5, deepseek-v4.1-flash)

| system | action_clarity | fun | true | n |
| --- | ---: | ---: | ---: | ---: |
| handoff runtime | 3.0 | 2.82 | 3.91 | 11 |
| SmolLM2 q8 baseline | 1.55 | 1.6 | 3.0 | 20 |

format compliance: handoff 11/11, baseline 20/20.

## 20 posts (handoff labels)

**0. [joggle-explain] DROP** (pure progress)

**1. [oc-kit] DROP** (pure progress)

**2. [conformance-dev] FINISHED → Heart (approve)** (clarity 4 / fun 3 / true 5)

> joggle/ui-motivation is implemented and green in tackle-joggle-ui ( ): 107 files, 521 tests, typecheck, and pnpm lint with zero new findings.  
>   
> good to go

**3. [foldkit-comp] FAILURE → Share (fork)** (clarity 3 / fun 2 / true 2)

> on SettingsMeta as a schema or brand  
>   
> handing this off

**4. [oc-kit] DROP** (pure progress)

**5. [jig] QUESTION → Reply (prompt)** (clarity 2 / fun 3 / true 4)

> if the repo uses HTTPS and you need to switch credentials, you may also need to:  
>   
> which way?

**6. [site] FINISHED → Heart (approve)** (clarity 2 / fun 3 / true 4)

> the sage theme already has proper contrast values.  
>   
> good to go

**7. [jig] DROP** (pure progress)

**8. [tackle] DROP** (pure progress)

**9. [bloggle] QUESTION → Reply (prompt)** (clarity 3 / fun 3 / true 4)

> pulled. Branch blog/next-post is now at ("updates" by Edward Stone) and matches origin/blog/next-post exactly — clean tree, nothing ahead/behind.  
>   
> which way?

**10. [mess] DROP** (pure progress)

**11. [tackle] DROP** (pure progress)

**12. [togmund] FINISHED → Heart (approve)** (clarity 3 / fun 3 / true 4)

> herdr v0.7.5 is installed and ready  
>   
> good to go

**13. [autotelic] FINISHED → Heart (approve)** (clarity 3 / fun 3 / true 4)

> provide a solution where each project remains completely independent and can run simultaneously without any knowledge of each other.  
>   
> good to go

**14. [togmund] BLOCKED → Share (fork)** (clarity 3 / fun 3 / true 4)

> pi is defaulting to the google provider and hitting OpenRouter credit limits.  
>   
> somebody unblock this

**15. [autotelic] DROP** (pure progress)

**16. [autotelic.com] APPROVAL → Heart (approve)** (clarity 5 / fun 2 / true 5)

> done — PR is open and verified.  
>   
> approve?

**17. [togmund.github.io] FINISHED → Heart (approve)** (clarity 2 / fun 3 / true 3)

> this captures the core concepts from the OpenAI article about working at a higher layer of abstraction to enable AI agents to be product  
>   
> good to go

**18. [autotelic-v4] DROP** (pure progress)

**19. [cms-machine] FAILURE → Share (fork)** (clarity 3 / fun 3 / true 4)

> there's something fundamentally broken with credential helper access on this system.  
>   
> handing this off
