# OpenScope database benchmark

[Open the interactive benchmark](/benchmark) or [download the public snapshot](/benchmark.json). Each provider has a link to the original documentation and three profiles that read the first 10, the first 30 or all eligible links.

A match means the visible link label contains a keyword about getting started, migrating data or billing. Coverage divides the number of matches by three topics per provider and reading profile. Each topic contributes at most one match. The snapshot measures documentation discovery only. No sign-ups, migrations or purchases were attempted. Failed fetches are excluded.

[Review the collection script](https://github.com/ArneshBanerjee/openscope/blob/main/scripts/benchmark.mjs).

## Compare observed trials

Use **Analyze your own agent trials** on the benchmark page to open a local JSON array with one object per trial. Include provider and agent configuration names as strings, plus boolean signup, migrate and pay outcomes. Optional fields are costUsd and blocker. The file stays in the browser.

Task success is the mean of the three step rates. Costs include only trials that report a cost. Agent names are declared by the file's author.

[Read the OpenScope guide](https://github.com/ArneshBanerjee/openscope/blob/main/docs/GUIDE.md) · [Preview one page](/fetch-as-agent)
