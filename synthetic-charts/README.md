# Synthetic clinical charts

Every clinical document in this directory is **synthetic**. None of it describes
a real person. No protected health information (PHI) exists here, and none may
ever be placed here.

## Source and attribution

| | |
| --- | --- |
| **Source** | [Synthea™ Patient Generator](https://synthea.mitre.org/) — synthetic patient population simulator |
| **Project** | https://github.com/synthetichealth/synthea |
| **Sample set** | https://synthetichealth.github.io/synthea-sample-data/ — `synthea_sample_data_ccda_latest.zip` |
| **Downloaded** | 13 December 2026 (sample set dated 25 November 2026) |
| **Licence** | Apache License 2.0 — full text in [`LICENSE-Apache-2.0.txt`](./LICENSE-Apache-2.0.txt) |
| **Copyright** | © The MITRE Corporation. Synthea™ is a trademark of The MITRE Corporation. |

Synthea generates statistically realistic but entirely fictional patient
records from disease-progression models and public health statistics. It
contains **no real patient data of any kind**.

## What is in here

[`synthea-ccda/`](./synthea-ccda) — three unmodified C-CDA R2.1 documents taken
from the Synthea sample set. Filenames are Synthea's own
(`<given><n>_<family><n>_<uuid>.xml`); the names are generated, not real.

| File | Size | Useful for demonstrating |
| --- | --- | --- |
| `Brain142_Smith67_2f41e489-….xml` | 166 KB | A codeable acute encounter (streptococcal sore throat treated with penicillin V) alongside a long run of well-child visits. No HPI, no exam and no payer — so documentation gaps are genuine, not contrived. |
| `Glayds212_Hammes673_185bac72-….xml` | 248 KB | Allergies and adverse reactions, plan of care. |
| `Lauretta754_Grant908_bee78750-….xml` | 264 KB | Allergies, plan of care, a longer problem list. |

These files are uploaded through **AI Chart Intake** in the application exactly
as a real intake document would be.

## What must never be used

- Real patient records, in any format, de-identified or not.
- **MIMIC-IV** or any other dataset derived from real clinical care, regardless
  of its data-use agreement.
- Any document a clinician, payer or patient supplied from live operations.

ChartLedger is a Stripe test-mode demonstration. It has no authentication, no
BAA, no access controls and no retention policy, and is not HIPAA-compliant.
