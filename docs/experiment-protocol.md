# Study: are people surer about a parcel after seeing the garment worn?

Written on 22 December 2026, before the first answer. The count started again later that day, see
[The second count](#the-second-count). The study draws from seven garments of the demo catalogue, `experiment_variants` in
[catalog.json](../backend/app/catalog/data/catalog.json). Each has a recorded try-on that kept its colour. The eighth, the
plum pullover, is left out because its try-on shortened the sleeves.

## Question

A store asks a shopper "Should we send it?" before it ships a cash-on-delivery order. Does the picture in that message
change how sure she is that she would accept and pay for the parcel?

## What a participant does

1. Reads and accepts the text below. There is no sign-up. No name, contact or IP address is stored.
2. Sees six pretend orders, one after another, each for a different garment.
3. For each order, chooses to send it, to change the colour or to cancel, and says on a scale from 1 to 7 how sure she
   is.

The words are the same every time. Only the picture differs:

| Kind | Orders | Picture |
|---|---|---|
| `text` | 2 | none |
| `listing` | 2 | the product photo, with "AI-generated picture of the garment." under it |
| `worn` | 2 | the recorded try-on of that garment on a model, with "AI-generated try-on. The real fit may differ." under it |

Chance decides for every session which garment gets which kind, and in which order they appear (`plan` in
[service.py](../backend/app/experiment/service.py)). The participant is not told that there are kinds.

## Texts that stay as they are

The message, with the name, colour and price of the garment:

> Your festive cotton kurta in teal (₹1,299, cash on delivery) is ready to go. Should we send it?

The question, from 1 (not sure at all) to 7 (completely sure):

> How sure are you that you would accept and pay for this parcel at your door?

The three answers to choose from:

> Send it · Send another colour · Cancel it

The heading of the first page and the sentence under it:

> Six pretend orders
>
> Answer each one as if you had placed it.

The consent text that follows, version 2026-12-22-2:

> This is a short study with six pretend orders. Nothing is bought or sent. I am a person aged 18 or older and I answer
> for myself. My answers are anonymous and will be published only as totals. I can stop at any time by closing this page.

If one of these texts or the list of garments has to change after the first answer, the version changes too, and the
count starts again at zero.

## The second count

The first count, version 2026-12-22, was closed on 22 December 2026 with 21 finished sessions. Twenty of them came from
the same version of one browser on Linux within ten minutes, up to ten at the same moment. We could not show that they
were twenty different people, so none of its answers is used.

Its totals were known when this was decided. People were 0.62 points surer for `worn` than for `listing` (95% interval
0.12 to 1.17), and there was no clear difference between `worn` and `text` (−0.07, −0.67 to 0.52).

The second count started at zero. One sentence of the consent text changed: "I am 18 or older." became "I am a person
aged 18 or older and I answer for myself." The orders, the question, the calculation and the last day stayed the same.

## What is measured

**Main measure.** For each person who answered all six orders: the average sureness for the two `worn` orders minus the
average for the two `listing` orders. The result is the mean of these differences.

**Also reported.** The same difference between `worn` and `text`. For each kind: the number of answers, how many chose
each decision, and the average sureness.

## When it stops

On 29 December 2026 at 12:00 UTC, whatever the numbers say by then. The study can still be played through later, but
answers that arrive after that moment are not counted. The code enforces this (`EXPERIMENT_ENDS_AT` in
[config.py](../backend/app/platform/config.py)).

## How it is calculated

- Only people who finished all six orders are compared. The answers of everyone else appear in the counts per kind.
- The 95% interval is a percentile bootstrap over people with 2,000 draws and a fixed seed
  ([stats.py](../backend/app/experiment/stats.py)). The same answers always give the same interval.
- Below ten finished people only counts are published, no difference.
- If the interval lies above 0, people were surer after seeing the garment worn. If it contains 0, the study found no
  clear difference. If it lies below 0, they were less sure. All three are published in the same way.

`GET /api/v1/experiment/results` returns these totals and nothing about single people.

## What it cannot show

- These are intentions about pretend orders. Nobody pays and nobody refuses a parcel, so the study says nothing about how
  many real parcels come back.
- Participants are people who were sent the link. They are not a sample of cash-on-delivery shoppers.
- Because nothing about a person is stored, someone who takes part twice is counted twice.
- The picture shows a model. A try-on on the shopper's own photo may work better or worse.
- The page asks people to answer for themselves, but it cannot tell a person from a program.
- With few participants only large differences can be seen.
