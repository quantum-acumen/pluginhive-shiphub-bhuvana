
## Day-43 Performance Targets

| Metric | Rates endpoint | Carrier webhook |
|---|---:|---:|
| p95 latency | < 500 ms | < 500 ms |
| p99 latency | < 1000 ms | < 1000 ms |
| Error rate | < 1% | < 1% |

### Expected traffic assumptions

| Profile | Requests/second |
|---|---:|
| Smoke | 1 |
| Load | 5 |
| Stress | 10 |
| Spike | 15 |

These are provisional test assumptions, not measured production traffic.
