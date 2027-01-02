Face models for eye control (`src/lib/eyeControl/faceReader.js`). They run in the
visitor's browser; no picture ever leaves the device.

| File | What it does |
| --- | --- |
| `face_detector.tflite` | finds a face in the camera picture |
| `face_landmarks_detector.tflite` | 478 points of that face, the irises included |
| `face_blendshapes.tflite` | how far the eyebrows are raised (only for "raise your eyebrows to press") |

They come from Google's MediaPipe Face Landmarker (`face_landmarker.task`,
Apache License 2.0). Changed: the open batch size of the last two models is set to 1,
which the browser runtime (`@litertjs/core`) needs.
