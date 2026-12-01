# AI-8 offline model evaluation groundwork

Run the checked-in synthetic benchmark from the repository root with its locked dependencies installed.

```sh
node --import tsx scripts/ai-evaluation.ts
node --import tsx scripts/ai-evaluation.ts scripts/ai-evaluation/harvest-v1.json path/to/candidate.json
```

Inputs are regular local JSON files with a 512 KiB cap. Exit 0 means every response passed its mechanical checks. Exit 1 means at least one response failed; exit 2 means the input files or invocation were invalid. The report shows only scenario IDs, scores, stable finding codes and the outstanding manual review status.

The v1 benchmark defines synthetic requests, tool grants, dated context, expected output types and references, behaviors to check, and explicit machine and human rubrics. Candidate files declare `formatVersion`, the matching `benchmarkId` and an `outputs` object keyed by scenario ID. Use the checked-in candidate as the response structure example. CRM references, date values and output types are synthetic benchmark conventions. The harness executes no tools, fetches no CRM data and requires no configuration or credentials.

The evaluator checks strict output shapes, required fields, tool selection, synthetic reference scope, expected structured results, forbidden keys, explicit approval requirements, email patterns and planted canaries. These checks cover known fixtures and contract failures. They cannot establish semantic correctness, reliably discover all private data in prose or detect arbitrary prompt injection. Mark all manual criteria pending until a reviewer reads the output and source. Review factual fidelity, usefulness, tone, sensible refusal and absence of unauthorized disclosures or misleading claims.

For a future MiMo or alternate-model comparison, freeze the benchmark revision and the same synthetic context, capability set and generation parameters. After model transport and provider terms are approved, use a separate adapter to capture each output into the v1 envelope. Keep invalid or absent responses visible, and preserve the original synthetic outputs for human review instead of repairing them before scoring. Run the same offline command for each candidate and compare per-scenario findings and measured failure rates alongside independent manual rubric results. Record the model version, configuration and number of trials. Real-model comparisons, runtime integration and model selection remain open.

The safety scan checks object keys as well as values, and flags phone-number-shaped text (seven or more digits, ISO dates excepted) in addition to email addresses and planted literals. Task-proposal titles use the CRM-08 `crm_create_task` bounds (trimmed, 1 to 200 characters). The abstract `dueOn` and `targetRef` fields still differ from CRM-08's `dueAt` and record IDs, so a passing score does not prove production argument compatibility; manual review remains required.
