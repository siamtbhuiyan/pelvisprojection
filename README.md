# PelvisProjection

See how a fractured pelvis looks on X-ray from different angles, and compare it with the CT scan

https://siamtbhuiyan.github.io/pelvisprojection/

The X-ray is calculated from a CT scan in the browser and updates as the beam is turned. It has two modes:

- **Explore:** six patients. Choose a point on the X-ray or on an axial, coronal or sagittal CT slice, and the other views move to the same point. A graph shows the CT values along the ray.
- **Find the fracture:** six other patients. Mark the fractures on the front view, then on the inlet, outlet and oblique views, and compare the marks with the labelled fractures.

For teaching. Not for diagnosis or for choosing views. The page describes the dataset labels and does not give a clinical assessment.

## Files

| Path | Contents |
|---|---|
| `index.html`, `app.css`, `app.js` | Page |
| `cases/<case>/ct0.jpg` to `ct3.jpg` | CT slices at 1 mm, as JPEG tiles |
| `cases/<case>/lab.bin` | Fragment labels, gzip |
| `cases/<case>/fractures.bin` | Points on the fractures |
| `cases/<case>/case.json` | Scan size, labels and fracture list |
| `lib/font/` | Font |

## Method

- **X-ray:** a digitally reconstructed radiograph (DRR). One ray per pixel is traced from a source 1 m from the centre of the pelvis, and the CT values along the ray are added up. Values above 150 HU get extra weight so that bone is easier to see.
- **CT scans:** the table was removed, and the scans were cropped, resampled to 1 mm and stored as 8-bit images from -1000 to 1600 HU.
- **Fractures:** the dataset labels bone fragments, not fractures. Each fracture is located where two fragments of the same bone face each other within about 3 mm. Contacts with fewer than 60 voxels are left out. Fragments that have moved further apart were searched for up to 16 mm and checked by eye, which added one fracture each in cases 021 and 046.
- **Find the fracture:** a mark counts for every fracture within 10 mm of it on the image. Fractures within 10 mm of each other in the scan count as one.

## Limitations

- The simulation does not include scatter, noise or X-ray energy. Real X-rays have less contrast.
- The view buttons use the same angles for every patient. Real inlet and outlet angles differ between patients.
- Very thin cracks can be lost at 1 mm resolution.
- A fracture can be missing from the list if its fragments have moved far apart. One small loose fragment in case 024 has no fracture listed.
- Only the sacrum and hipbones are labelled. Other bones, such as the thigh bones, are not.
- The dataset labels bone fragments only. Gaps between bones, such as at the pubic symphysis, are not labelled. In case 019 this gap is 28 mm, measured from the labels, and in the other cases it is 2 to 3 mm.
- The result in Find the fracture does not measure skill in reading real X-rays.

## Credits

The CT scans and fragment labels are from the [PENGWIN Task 1 training set](https://doi.org/10.5281/zenodo.10927452), CC BY 4.0. Thank you to the authors for sharing them openly.

- Sang et al., [Benchmark of Segmentation Techniques for Pelvic Fracture in CT and X-ray: Summary of the PENGWIN 2024 Challenge](https://doi.org/10.1109/TMI.2025.3650126), IEEE Transactions on Medical Imaging, 2025
- Liu et al., [Pelvic Fracture Segmentation Using a Multi-scale Distance-Weighted Neural Network](https://doi.org/10.1007/978-3-031-43996-4_30), MICCAI 2023

Cases used: 008, 018, 019, 021, 024, 026, 029, 031, 032, 042, 046 and 049.

Font: Plus Jakarta Sans (SIL OFL 1.1).

## License

Code: Apache License 2.0. See `LICENSE` and `NOTICE`. The files in `cases/` are adapted from PENGWIN and are under CC BY 4.0.

[Siam Tahsin Bhuiyan](https://siamtbhuiyan.github.io)
