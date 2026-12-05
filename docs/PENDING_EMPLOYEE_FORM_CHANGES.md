# CareLink — employee form changes (BUILT 2026-12-04)

Client request. **Built and tested on 2026-12-04.** Everything below is now in the code.

## 1. Attachments: rename only (decided)
- The 5 document types become **Attachment 1 – Attachment 5**. The client sorts out which document is which themselves.
- Each attachment can still hold **up to 5 images** (same as now).
- **Existing images stay** and are renamed. Same database slots, so no database change and no data loss:

| Old | New |
|---|---|
| Grama Niladhari certificate | Attachment 1 |
| NIC copy | Attachment 2 |
| Police certificate | Attachment 3 |
| Character certificate | Attachment 4 |
| Birth certificate | Attachment 5 |

- Update everywhere the labels appear: registration and edit form, employee profile, printed form (English + Sinhala, e.g. "ඇමුණුම 1"), and the Activity log wording.

## 2. Rules & agreement by employee Type (decided)
- **Caregiver only** gets all 6 rules:
  1. If caught intoxicated — fine Rs. 5,000.
  2. Looking after two patients without permission — fine Rs. 3,000.
  3. If caught stealing — referred to the relevant authorities for legal action.
  4. Using other people's belongings is prohibited.
  5. Causing disputes in the boarding house — fine Rs. 1,000.
  6. When leaving the company, the employee must come to the head office and hand in a resignation.
- **All other types** (Nurse, Branch Manager, Call Center, Manager) get only the last 3, numbered 1–3.
- The rules switch as soon as Type is changed on the form, on screen and on the English + Sinhala printouts.

## 3. Declaration (decided 2026-12-04)
- **Caregiver:** keeps today's declaration unchanged.
- **All other types** (Nurse, Branch Manager, Call Center, Manager): the same declaration **without** the "patients the company assigns to me" part. The planned wording:
  - EN: "I, the above-named, join <company> from the date above and agree to the rules above. I will not work dishonestly or against the company's rules. If I am found doing so, I agree to pay back to the company the money paid to me from my first day of work to my last day, and I give my consent to any legal action needed for this."
  - SI: the same change to the Sinhala text (remove the part about the patients given to me). Have it checked by a native speaker.

## 4. Changing Type (decided and built)
- Changing Type between Caregiver and any other type clears the agreement, so the employee agrees to the new rules again. The form unticks it automatically.
- Changing within the same rule set (e.g. Nurse → Call Center) keeps the agreement.
