# Teacher ID scan and upload

December 9, 2026. Local implementation, not pushed to GitHub.

## How to use

1. Add food to the cart and continue to checkout.
2. Choose **Teacher** under Ordering as.
3. Select **Scan Teacher ID** for camera capture, or **Upload ID Photo** for a file.
4. Review the preview. Use Remove photo to clear it, or select another image.

The feature is optional and explicitly marked Preview only. A teacher can continue ordering while ID-verification rules are pending. No sample teacher ID, OCR rules, teacher database or approval workflow has been invented. A captured photo does not mark a teacher as verified or give staff access. Teachers should show the physical ID at pickup.

## Camera and photo handling

- Localhost/HTTPS: requests camera video only, preferring the rear camera. The user can capture a JPEG or stop the camera.
- Plain HTTP Wi-Fi addresses: browser live-camera APIs may be unavailable. Scan uses a native image-file input with capture=environment so supported phones can take a photo; other devices can choose an image. Upload remains available.
- Camera denial or missing hardware shows an explanation and offers upload as the alternative.
- Accepts JPEG, PNG and WebP up to 8 MB. Invalid MIME types, oversized files and images that fail decoding are rejected.
- Photos use temporary object URLs. They are not put in localStorage/sessionStorage, not attached to an order, and not sent to the API or staff. This is a local preview, not a server upload workflow.
- Camera tracks stop after capture, when canceled, when placing an order, or when leaving the Teacher checkout. Object URLs are released on replacement/removal/unmount. Leaving checkout clears the preview.

## Verified

- TypeScript check and production build pass. All 19 existing automated tests pass.
- Browser file tests: valid WebP preview/removal, PDF rejection, corrupted PNG rejection and an image over 8 MB rejected.
- Browser request observation: zero POST requests during photo selection/preview; order JSON contains no ID photo or blob URL.
- Simulated camera: live video display, capture, preview and stopped tracks after capture and after switching to Guest.
- Simulated permission denial: handled with a readable error.
- Actual plain HTTP Wi-Fi origin: native file-capture fallback opened, selected a test image and displayed the preview.
- Teacher checkout completed using isolated server data, and its preview cleared after order placement.
- Mobile 390 x 844 screenshot inspected; no horizontal page overflow.

Test inputs were non-ID images and synthetic video frames. No personal ID or real webcam was used. Actual camera hardware, mobile OS picker behavior and recognition of genuine teacher IDs remain unverified until the user supplies an example and an agreed verification method.
