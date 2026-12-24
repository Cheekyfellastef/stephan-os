# Private offline companion source preview

This isolated desktop tool is not imported by the normal Spatial Workspace, Quest entry, service worker, or any launcher. It is not a release or installation.

Run `node --test preview.test.mjs` in this directory. To build a standalone local inspection page, run `node build-preview.mjs /path/to/new-preview.html`. The generated HTML contains only preview source; it contains no model bytes. Do not publish the page or original models.

Open the generated local page in a compatible desktop browser, select the three original local GLB files deliberately using the file picker, then choose **Verify and render**. The page does not read those files until that trusted gesture. Names, exact byte counts, approved SHA-256 identities, and a narrow bounded GLB subset are validated before rendering. No substitute models or global network/browser file access are accepted. Models stay in memory and are not uploaded or written by this tool.

The static frame uses the authored RGB groups, original anchors/scales and the reviewed composed node/index paths. The preview stages the complete drawing off-screen and retains the last good preview when a new candidate fails. This does not certify headset appearance, room placement, performance, or commissioning.
