# Capacity proof rules
- Use service-only disposable fixtures with no customer/reader links; isolation prevents a benchmark from changing customer work.
- Never use parser-fixture rates as end-to-end gather capacity; source fetching, provider limits, CPU and persistence need separate measured evidence.
- Remove the temporary existing-worker probe and drop the test table/RPC after each run; keep no production test entry point.
