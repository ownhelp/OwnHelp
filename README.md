# Project research archive

Historical research, evaluation, datasets, notebooks, models, logs, and local documents were moved from PRO390 into research/ with their relative layout preserved. relocation-manifest.json lists every moved file and its original path. No moved file was deleted or overwritten.

The research directory also includes the original backed-up source snapshot (commit 2906d88220bf41bdf4f0128cb99c6d52060b646a) so research imports and historical tools remain available. It is separate from the active application and has no Git metadata or copied runtime credentials. Its Python dependencies are preserved in research/pyproject.toml and research/uv.lock; an isolated environment is still required to run research commands. No experiment or environment installation was performed.

The active application retains its installed dependencies, configuration, built widget/dashboard output, preset business documents, and current demo seed status.
