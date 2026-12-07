# D08: saved enterprise offer qualification

Pinned site: bec734235f4ceec6ed28b26488bd68f83692a4de.
Release ZIP SHA-256: cc28dc9086e0a2c116fa4c675fe7d362d137b2a4f500a6955096fc03ab06c70a.
Run 47797074968: full adapter regression 1983/1983, continuation navigation 3/3, release identity, offline export/import and soft deletion all passed. The trash record survived restart with read_only=true. The harness incorrectly required false in UX_NATIVE_TRASH_RESTART_KERNEL.
Original Kernel contract (Faust-S/T2@49b5aa53e7441793f957b4f874ad0b7a9ae0f0f7, t2/current/final-successor/kernel-successors/k036-atomic-graph/source-overlay/src/workspace-api/lifecycle.ts, performSoftDelete/performRestore): save previous read_only, set true on soft delete, restore previous mode on restore.
The updated qualification checks the exact protected state both immediately and after restart, the original writable state immediately after restoration and again after cold restart, and unchanged project and revision history. All existing financial recovery, release, offline, exchange and offer assertions are retained. No product source changes are needed for this contract correction.
Run 47871888136: Lifecycle fully passed, including protected trash after restart and restored history. Saved enterprise offer phase reached UX_NATIVE_OFFER_PREPARE_1 and timed out. The next test isolates the applied product, money-calculation state, exact save control, actual navigation, preparation receipt, target revision and unchanged Kernel state before the explicit commit. It records fixed boolean diagnostics on failure. A recovered form is recalculated only if its visible restored-form marker and absence of a calculated save establish that the original UI requires that action. No product source defect is yet established.
Two sequential saved offers remain unqualified until the actual UI and independent Kernel readback succeed.
Purge and object deletion remain disabled. Only fixed diagnostic categories and counts leave CI.
Status: prepared, execution not yet confirmed.
