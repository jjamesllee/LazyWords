# Optional OpenAI prediction proposal

Reviewed 2026-11-24. Proposal only: no account, credentials, network predictor or cloud charges added. Current LazyWords uses deterministic dictionary weights, hand-authored cues and memory-only session counts; it is not trained ML and has no API usage cost.

An optional OpenAI predictor is feasible. Standard API usage is billed separately from ChatGPT subscriptions, although eligible subscriptions may grant linked API credits. A registered Sign in with ChatGPT integration may allow eligible plan inference in participating tools; LazyWords is not registered and extension eligibility/quotas have not been verified. Existing ChatGPT browser login does not automatically authorize inference.

For API keys, use a local helper or backend rather than embedding a secret in browser code. An opt-in hybrid could retain instant local predictions and request cloud alternatives only after a pause/low confidence, send explicitly bounded context, discard stale results, cap spending and fall back offline. Network latency and ranking quality need measurement; requests on every keystroke can multiply cost. Sending context to OpenAI changes the current local-only privacy boundary.

Illustrative standard GPT-6 Luna pricing: USD $0.10 per million input tokens and $0.50 per million output tokens. At 300 input and 15 billed output tokens per request, reasoning disabled and no caching, each request costs $0.0000375: 10,000 requests $0.375; 100,000 $3.75; 1,000,000 $37.50. At 1,000 requests/day for 30 days, approximately $1.13/month. These are requests, not accepted words; retries, longer context, reasoning, hosting and taxes are excluded. Model choice and actual token usage must be measured before a budget is promised.

Official sources:
- [GPT-6 Luna model and pricing](https://developers.openai.com/api/docs/models/gpt-6-luna)
- [Sign in with ChatGPT quickstart](https://developers.openai.com/siwc/quickstart)
- [ChatGPT and API billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)
- [API authentication security](https://developers.openai.com/api/reference/overview)
- [API quickstart](https://developers.openai.com/api/docs/quickstart)
