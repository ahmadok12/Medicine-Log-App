# Medibook

Medibook is a mobile-friendly medication tracker prototype. This static version starts empty (no sample data) and stores changes in the current browser. It needs no build step or server-side setup.

## Publish with GitHub Pages

1. Extract the ZIP and add its contents to the root of your GitHub repository. Keep `index.html`, `app.js`, and `hero.jpg` together.
2. In the repository, open **Settings → Pages** and select **Deploy from a branch**.
3. Select your branch (usually `main`) and **/(root)**, then click **Save**.
4. Open the site URL shown in **Settings → Pages** when deployment completes.

[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Medicine photos

Open **Add medicine**, or go to **Medicines → Edit**. Choose **Take photo** to use the camera on supported phones, or **Choose photo** to pick an existing image. Save to show it on the daily medicine tile. Use **Remove** in the same form to clear the image.

Photos are resized and saved with the medicine in IndexedDB on the current browser profile. The app does not upload photos or records. A different browser, device, or site address has its own storage, and clearing site data removes the local copy. This GitHub package has no Google Sheets sync.
