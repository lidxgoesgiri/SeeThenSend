# Picture credits

Every file in `images/` and where it comes from. No real person, brand or shop appears in any of them.

| Files | Source | Licence |
|---|---|---|
| `kurta-*.jpg`, `tee-*.jpg`, `dress-*.jpg`, `pullover-*.jpg` | AI-generated pictures of a plain grey garment, cut out and coloured for each variant. The garments do not exist | Made for this project, MIT like the rest of this repository |
| `model.jpg` | AI-generated picture of an adult who does not exist | Made for this project, MIT like the rest of this repository |
| `sample-shopper.jpg` | Placeholder figure drawn by `app/testkit/images.py`. It says PLACEHOLDER in the picture and in the JPEG comment, and is replaced before release | MIT, like the rest of this repository |
| `*--model.jpg` | Try-ons made from the files above with the Clothsy AI try-on API, stored exactly as they were returned | Made for this project |

The first two groups carry the IPTC label `trainedAlgorithmicMedia` in their XMP data. Try-ons carry the label that Clothsy AI
puts into them.
